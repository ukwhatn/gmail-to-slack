/**
 * @fileoverview エントリーポイント
 * GASグローバル関数として公開する関数をエクスポート
 * gas-webpack-pluginがexportされた関数をグローバル関数に変換する
 */

import { getConfig } from './config';
import { getLabeledThreads, getThreadMessages } from './gmail-service';
import { postMessage, uploadFile, uploadTextAsFile } from './slack-client';
import {
  formatDomainHeader,
  formatEmailMessage,
} from './slack-message-formatter';
import {
  acquireLock,
  releaseLock,
  getSlackThreadTsForDomain,
  saveDomainMapping,
  isProcessed,
  markAsProcessed,
} from './spreadsheet-store';
import type { GmailMessageInfo } from './types';

/**
 * メイン関数
 * GASから直接呼び出される（トリガー設定用）
 */
export function main(): void {
  // ロック取得
  if (!acquireLock()) {
    console.log('別プロセスが実行中のため終了します');
    return;
  }

  try {
    processLabeledEmails();
  } finally {
    // 確実にロック解放
    releaseLock();
  }
}

/**
 * ラベル付きメールを処理
 */
function processLabeledEmails(): void {
  const config = getConfig();
  console.log(`設定: ラベル=${config.gmailLabelName}, 自社ドメイン=${config.ownDomain}`);

  // ラベル付きスレッドを取得
  const threads = getLabeledThreads(config.gmailLabelName);
  console.log(`対象スレッド数: ${threads.length}`);

  if (threads.length === 0) {
    console.log('処理対象のスレッドがありません');
    return;
  }

  let processedCount = 0;
  let skippedCount = 0;

  // 各スレッドを処理
  for (const thread of threads) {
    const messages = getThreadMessages(thread, config.ownDomain);

    for (const message of messages) {
      // 処理済みチェック
      if (isProcessed(message.messageId)) {
        skippedCount++;
        continue;
      }

      // 外部ドメインがない場合はスキップ
      if (!message.externalDomain) {
        console.log(`外部ドメインなし: ${message.subject}`);
        markAsProcessed(message.messageId);
        skippedCount++;
        continue;
      }

      // メッセージを処理
      const success = processMessage(message, config);
      if (success) {
        markAsProcessed(message.messageId);
        processedCount++;
      }
    }
  }

  console.log(`処理完了: ${processedCount}件処理, ${skippedCount}件スキップ`);
}

/**
 * 単一メッセージを処理
 */
function processMessage(
  message: GmailMessageInfo,
  config: {
    slackBotToken: string;
    slackChannelId: string;
  }
): boolean {
  const domain = message.externalDomain!;

  // ドメインに対応するSlackスレッドtsを取得（なければ親ポスト作成）
  const slackThreadTs = getOrCreateDomainThread(domain, config);
  if (!slackThreadTs) {
    return false;
  }

  // メールをスレッドに投稿
  return postEmailToThread(message, slackThreadTs, config);
}

/**
 * ドメインのSlackスレッドを取得または作成
 */
function getOrCreateDomainThread(
  domain: string,
  config: {
    slackBotToken: string;
    slackChannelId: string;
  }
): string | null {
  // 既存のスレッドを確認
  const existingTs = getSlackThreadTsForDomain(domain);
  if (existingTs) {
    return existingTs;
  }

  // 親ポストを作成
  const headerMessage = formatDomainHeader(domain);
  const result = postMessage(
    config.slackBotToken,
    config.slackChannelId,
    headerMessage.text,
    headerMessage.blocks
  );

  if (!result.ok || !result.ts) {
    console.log(`ドメイン親ポスト作成失敗: ${domain} - ${result.error}`);
    return null;
  }

  // マッピングを保存
  saveDomainMapping(domain, result.ts);
  console.log(`新規スレッド作成: ${domain} -> ${result.ts}`);

  return result.ts;
}

/**
 * メールをSlackスレッドに投稿
 */
function postEmailToThread(
  message: GmailMessageInfo,
  slackThreadTs: string,
  config: {
    slackBotToken: string;
    slackChannelId: string;
  }
): boolean {
  // メッセージを整形して送信
  const formattedMessage = formatEmailMessage(message);
  const postResult = postMessage(
    config.slackBotToken,
    config.slackChannelId,
    formattedMessage.text,
    formattedMessage.blocks,
    slackThreadTs
  );

  if (!postResult.ok) {
    console.log(`メッセージ送信失敗: ${message.subject} - ${postResult.error}`);
    return false;
  }

  // 本文をテキストファイルとしてアップロード
  if (formattedMessage.fullBodyForFile) {
    const textFileResult = uploadTextAsFile(
      config.slackBotToken,
      config.slackChannelId,
      formattedMessage.fullBodyForFile,
      `mail_body_${message.messageId.substring(0, 8)}.txt`,
      slackThreadTs
    );

    if (!textFileResult.ok) {
      console.log(`本文ファイルアップロード失敗: ${textFileResult.error}`);
    }
  }

  // 添付ファイルをアップロード
  for (const attachment of message.attachments) {
    const uploadResult = uploadFile(
      config.slackBotToken,
      config.slackChannelId,
      attachment,
      slackThreadTs
    );

    if (!uploadResult.ok) {
      console.log(`ファイルアップロード失敗: ${attachment.getName()} - ${uploadResult.error}`);
    }
  }

  console.log(`処理成功: ${message.subject} -> ${message.externalDomain}`);
  return true;
}

/**
 * @fileoverview Gmail操作サービス
 * ラベル付きメッセージの取得、メッセージ情報の抽出、ドメイン抽出
 */

import type { GmailMessageInfo } from './types';

/**
 * 指定ラベルが付いたスレッドを取得
 * @param labelName ラベル名
 * @returns スレッドの配列
 */
export function getLabeledThreads(
  labelName: string
): GoogleAppsScript.Gmail.GmailThread[] {
  const label = GmailApp.getUserLabelByName(labelName);

  if (!label) {
    console.log(`ラベル "${labelName}" が見つかりません`);
    return [];
  }

  // ページネーションで取得（大量データ対応）
  const threads = label.getThreads(0, 100);
  return threads;
}

/**
 * スレッド内のメッセージ情報を取得
 * @param thread Gmailスレッド
 * @param ownDomain 自社ドメイン（外部ドメイン判定用）
 * @returns メッセージ情報の配列（日時昇順、下書き除外）
 */
export function getThreadMessages(
  thread: GoogleAppsScript.Gmail.GmailThread,
  ownDomain: string
): GmailMessageInfo[] {
  const messages = thread.getMessages();
  const threadId = thread.getId();

  const messageInfos: GmailMessageInfo[] = [];

  for (let i = 0; i < messages.length; i++) {
    const message = messages[i];

    // 下書きは除外
    if (message.isDraft()) {
      continue;
    }

    const info = extractMessageInfo(message, threadId, ownDomain);
    messageInfos.push(info);
  }

  // 日時昇順でソート
  messageInfos.sort((a, b) => a.date.getTime() - b.date.getTime());

  return messageInfos;
}

/**
 * メッセージから情報を抽出
 */
function extractMessageInfo(
  message: GoogleAppsScript.Gmail.GmailMessage,
  threadId: string,
  ownDomain: string
): GmailMessageInfo {
  const from = message.getFrom();
  const to = message.getTo();

  // 外部ドメインを抽出
  const externalDomain = extractExternalDomain(from, to, ownDomain);

  return {
    messageId: message.getId(),
    threadId: threadId,
    from: from,
    to: to,
    subject: message.getSubject(),
    body: message.getPlainBody(),
    date: message.getDate() as unknown as Date,
    attachments: message.getAttachments(),
    externalDomain: externalDomain,
  };
}

/**
 * メールアドレスからドメインを抽出
 * "Name <email@domain.com>" または "email@domain.com" 形式に対応
 */
function extractDomainFromEmail(email: string): string | null {
  // "Name <email@domain.com>" 形式
  const bracketMatch = email.match(/<([^>]+)>/);
  const address = bracketMatch ? bracketMatch[1] : email;

  // email@domain.com からドメイン抽出
  const atIndex = address.indexOf('@');
  if (atIndex === -1) {
    return null;
  }

  return address.substring(atIndex + 1).toLowerCase().trim();
}

/**
 * From/Toから自社以外の外部ドメインを抽出
 * 複数アドレスがある場合は最初に見つかった外部ドメインを返す
 */
function extractExternalDomain(
  from: string,
  to: string,
  ownDomain: string
): string | null {
  const lowerOwnDomain = ownDomain.toLowerCase();

  // Fromをチェック
  const fromDomain = extractDomainFromEmail(from);
  if (fromDomain && fromDomain !== lowerOwnDomain) {
    return fromDomain;
  }

  // Toをチェック（複数アドレス対応）
  const toAddresses = to.split(',');
  for (const addr of toAddresses) {
    const toDomain = extractDomainFromEmail(addr.trim());
    if (toDomain && toDomain !== lowerOwnDomain) {
      return toDomain;
    }
  }

  return null;
}

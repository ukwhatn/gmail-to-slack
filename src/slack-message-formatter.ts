/**
 * @fileoverview Slackメッセージフォーマッター
 * GmailメッセージをBlock Kit形式に整形
 */

import type {
  GmailMessageInfo,
  FormattedMessage,
  SlackBlock,
  SlackHeaderBlock,
  SlackContextBlock,
  SlackDividerBlock,
  SlackSectionBlock,
} from './types';

/** セクションブロックの最大文字数 */
const MAX_SECTION_LENGTH = 3000;

/**
 * ドメイン親ポストをフォーマット（目立つ形式）
 */
export function formatDomainHeader(domain: string): FormattedMessage {
  const blocks: SlackBlock[] = [];

  // 目立つヘッダー
  const headerBlock: SlackHeaderBlock = {
    type: 'header',
    text: {
      type: 'plain_text',
      text: `${domain}`,
      emoji: true,
    },
  };
  blocks.push(headerBlock);

  // 説明テキスト
  const sectionBlock: SlackSectionBlock = {
    type: 'section',
    text: {
      type: 'mrkdwn',
      text: `*${domain}* とのメールスレッドです。\nこのドメインからの/へのメールはこのスレッドに集約されます。`,
    },
  };
  blocks.push(sectionBlock);

  return {
    text: `${domain} - メールスレッド`,
    blocks: blocks,
  };
}

/**
 * Gmailメッセージをリッチフォーマットに整形
 */
export function formatEmailMessage(message: GmailMessageInfo): FormattedMessage {
  const blocks: SlackBlock[] = [];

  // ヘッダー: 件名
  const headerBlock: SlackHeaderBlock = {
    type: 'header',
    text: {
      type: 'plain_text',
      text: truncateText(message.subject || '(件名なし)', 150),
      emoji: true,
    },
  };
  blocks.push(headerBlock);

  // コンテキスト: 送信者、日時
  const dateStr = formatDate(message.date);
  const contextBlock: SlackContextBlock = {
    type: 'context',
    elements: [
      {
        type: 'mrkdwn',
        text: `*From:* ${escapeSlackText(message.from)}`,
      },
      {
        type: 'mrkdwn',
        text: `*To:* ${escapeSlackText(message.to)}`,
      },
      {
        type: 'mrkdwn',
        text: `*Date:* ${dateStr}`,
      },
    ],
  };
  blocks.push(contextBlock);

  // ディバイダー
  const dividerBlock: SlackDividerBlock = {
    type: 'divider',
  };
  blocks.push(dividerBlock);

  // 本文
  const bodyText = truncateText(message.body || '(本文なし)', MAX_SECTION_LENGTH);
  const bodyBlock: SlackSectionBlock = {
    type: 'section',
    text: {
      type: 'mrkdwn',
      text: escapeSlackText(bodyText),
    },
  };
  blocks.push(bodyBlock);

  // 添付ファイル情報
  if (message.attachments.length > 0) {
    blocks.push({ type: 'divider' });

    const attachmentNames = message.attachments
      .map((a) => `• ${a.getName()}`)
      .join('\n');

    const attachmentBlock: SlackSectionBlock = {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*添付ファイル:*\n${attachmentNames}`,
      },
    };
    blocks.push(attachmentBlock);
  }

  // フォールバックテキスト
  const fallbackText = `${message.subject} - From: ${message.from}`;

  return {
    text: fallbackText,
    blocks: blocks,
  };
}

/**
 * テキストを指定長で切り詰め
 */
function truncateText(text: string, maxLength: number): string {
  if (text.length <= maxLength) {
    return text;
  }
  return text.substring(0, maxLength - 3) + '...';
}

/**
 * Slack用にテキストをエスケープ
 */
function escapeSlackText(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/**
 * 日付をフォーマット
 */
function formatDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  const hours = String(date.getHours()).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');

  return `${year}/${month}/${day} ${hours}:${minutes}`;
}

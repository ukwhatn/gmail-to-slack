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

/** セクションブロックの最大文字数（余裕を持たせる） */
const MAX_SECTION_LENGTH = 2500;

/** ヘッダーの最大文字数 */
const MAX_HEADER_LENGTH = 140;

/** コンテキスト要素の最大文字数 */
const MAX_CONTEXT_LENGTH = 200;

/** 長文判定の閾値（これを超えたらファイル添付） */
const LONG_TEXT_THRESHOLD = 2000;

/**
 * ドメイン親ポストをフォーマット（目立つ形式）
 */
export function formatDomainHeader(domain: string): FormattedMessage {
  const safeDomain = sanitizeText(domain);
  const blocks: SlackBlock[] = [];

  const headerBlock: SlackHeaderBlock = {
    type: 'header',
    text: {
      type: 'plain_text',
      text: safeDomain,
      emoji: true,
    },
  };
  blocks.push(headerBlock);

  const sectionBlock: SlackSectionBlock = {
    type: 'section',
    text: {
      type: 'mrkdwn',
      text: `*${safeDomain}* とのメールスレッドです。`,
    },
  };
  blocks.push(sectionBlock);

  return {
    text: `${safeDomain} - メールスレッド`,
    blocks: blocks,
  };
}

/**
 * Gmailメッセージをリッチフォーマットに整形
 */
export function formatEmailMessage(message: GmailMessageInfo): FormattedMessage {
  const subject = sanitizeAndTruncate(message.subject, MAX_HEADER_LENGTH) || '(件名なし)';
  const from = sanitizeAndTruncate(message.from, MAX_CONTEXT_LENGTH) || '(不明)';
  const to = sanitizeAndTruncate(message.to, MAX_CONTEXT_LENGTH) || '(不明)';
  const dateStr = formatDate(message.date);

  // 長文判定
  const rawBody = message.body || '';
  const isLongText = rawBody.length > LONG_TEXT_THRESHOLD;

  // 本文（長文の場合は冒頭のみ）
  let bodyForDisplay: string;
  let fullBodyForFile: string | undefined;

  if (isLongText) {
    bodyForDisplay = sanitizeAndTruncate(rawBody, 500) + '\n\n_(全文はファイルを参照)_';
    // ファイル用は制御文字除去のみ（Slackエスケープ不要）
    fullBodyForFile = removeControlChars(rawBody);
  } else {
    bodyForDisplay = sanitizeAndTruncate(rawBody, MAX_SECTION_LENGTH) || '(本文なし)';
  }

  const blocks: SlackBlock[] = [];

  // ヘッダー: 件名
  const headerBlock: SlackHeaderBlock = {
    type: 'header',
    text: {
      type: 'plain_text',
      text: subject,
      emoji: true,
    },
  };
  blocks.push(headerBlock);

  // コンテキスト: 送信者、日時
  const contextBlock: SlackContextBlock = {
    type: 'context',
    elements: [
      {
        type: 'mrkdwn',
        text: `*From:* ${from}`,
      },
      {
        type: 'mrkdwn',
        text: `*To:* ${to}`,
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
  const bodyBlock: SlackSectionBlock = {
    type: 'section',
    text: {
      type: 'mrkdwn',
      text: bodyForDisplay,
    },
  };
  blocks.push(bodyBlock);

  // 添付ファイル情報
  if (message.attachments.length > 0) {
    blocks.push({ type: 'divider' });

    const attachmentNames = message.attachments
      .slice(0, 10)
      .map((a) => `• ${sanitizeAndTruncate(a.getName(), 100)}`)
      .join('\n');

    const attachmentBlock: SlackSectionBlock = {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: `*添付ファイル (${message.attachments.length}件):*\n${attachmentNames}`,
      },
    };
    blocks.push(attachmentBlock);
  }

  // フォールバックテキスト
  const fallbackText = `${subject} - From: ${from}`;

  return {
    text: fallbackText,
    blocks: blocks,
    fullBodyForFile: fullBodyForFile,
  };
}

/**
 * シンプルテキストフォーマット（Block Kit失敗時のフォールバック）
 */
export function formatEmailMessageSimple(message: GmailMessageInfo): FormattedMessage {
  const subject = sanitizeAndTruncate(message.subject, 150) || '(件名なし)';
  const from = sanitizeAndTruncate(message.from, 200) || '(不明)';
  const to = sanitizeAndTruncate(message.to, 200) || '(不明)';
  const body = sanitizeAndTruncate(message.body, 2000) || '(本文なし)';
  const dateStr = formatDate(message.date);

  const text = `*${subject}*\n` +
    `From: ${from}\n` +
    `To: ${to}\n` +
    `Date: ${dateStr}\n` +
    `---\n` +
    `${body}`;

  return {
    text: text,
    blocks: [], // Block Kitなし
  };
}

/**
 * 制御文字を除去（改行・タブは保持）
 * ESLint no-control-regex対策でcharCodeAtを使用
 */
function removeControlChars(text: string): string {
  let result = '';
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    // 制御文字を除去（0x00-0x08, 0x0B, 0x0C, 0x0E-0x1F, 0x7F）
    // 0x09(タブ), 0x0A(LF), 0x0D(CR) は保持
    if (
      (code >= 0x00 && code <= 0x08) ||
      code === 0x0b ||
      code === 0x0c ||
      (code >= 0x0e && code <= 0x1f) ||
      code === 0x7f
    ) {
      continue;
    }
    result += text[i];
  }
  return result;
}

/**
 * テキストをサニタイズして切り詰め
 * 1. 制御文字を除去
 * 2. Slack特殊文字をエスケープ
 * 3. 指定長で切り詰め
 */
function sanitizeAndTruncate(text: string | null | undefined, maxLength: number): string {
  if (!text) {
    return '';
  }

  // 制御文字を除去（改行・タブは保持）
  let sanitized = removeControlChars(text);

  // Slack特殊文字をエスケープ
  sanitized = sanitized
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  // 連続する空白を削減
  sanitized = sanitized.replace(/[ \t]+/g, ' ');

  // 連続する改行を削減（最大2連続）
  sanitized = sanitized.replace(/\n{3,}/g, '\n\n');

  // 先頭・末尾の空白を除去
  sanitized = sanitized.trim();

  // 切り詰め
  if (sanitized.length > maxLength) {
    sanitized = sanitized.substring(0, maxLength - 3) + '...';
  }

  return sanitized;
}

/**
 * テキストをサニタイズ（切り詰めなし）
 */
function sanitizeText(text: string): string {
  return removeControlChars(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .trim();
}

/**
 * 日付をフォーマット
 */
function formatDate(date: Date): string {
  try {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');

    return `${year}/${month}/${day} ${hours}:${minutes}`;
  } catch {
    return '(日時不明)';
  }
}

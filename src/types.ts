/**
 * @fileoverview 型定義
 */

/** Gmail メッセージ情報 */
export interface GmailMessageInfo {
  messageId: string;
  threadId: string;
  from: string;
  to: string;
  subject: string;
  body: string;
  date: Date;
  attachments: GoogleAppsScript.Gmail.GmailAttachment[];
  /** 外部ドメイン（自社以外） */
  externalDomain: string | null;
}

/** Slack メッセージ送信結果 */
export interface SlackPostResult {
  ok: boolean;
  ts?: string;
  channel?: string;
  error?: string;
}

/** Slack ファイルアップロード結果 */
export interface SlackFileUploadResult {
  ok: boolean;
  fileId?: string;
  error?: string;
}

/** Slack アップロードURL取得結果 */
export interface SlackUploadUrlResult {
  ok: boolean;
  uploadUrl?: string;
  fileId?: string;
  error?: string;
}

/** ドメイン-スレッドマッピング */
export interface DomainThreadMapping {
  domain: string;
  slackThreadTs: string;
  createdAt: Date;
}

/** 処理済みメッセージ */
export interface ProcessedMessage {
  gmailMessageId: string;
  processedAt: Date;
}

/** アプリケーション設定 */
export interface AppConfig {
  gmailLabelName: string;
  slackBotToken: string;
  slackChannelId: string;
  ownDomain: string;
}

/** Slack Block Kit - セクションブロック */
export interface SlackSectionBlock {
  type: 'section';
  text: {
    type: 'mrkdwn' | 'plain_text';
    text: string;
  };
}

/** Slack Block Kit - ヘッダーブロック */
export interface SlackHeaderBlock {
  type: 'header';
  text: {
    type: 'plain_text';
    text: string;
    emoji?: boolean;
  };
}

/** Slack Block Kit - コンテキストブロック */
export interface SlackContextBlock {
  type: 'context';
  elements: Array<{
    type: 'mrkdwn' | 'plain_text';
    text: string;
  }>;
}

/** Slack Block Kit - ディバイダーブロック */
export interface SlackDividerBlock {
  type: 'divider';
}

/** Slack Block Kit - ブロック型 */
export type SlackBlock =
  | SlackSectionBlock
  | SlackHeaderBlock
  | SlackContextBlock
  | SlackDividerBlock;

/** フォーマット済みメッセージ */
export interface FormattedMessage {
  text: string;
  blocks: SlackBlock[];
  /** 長文の場合、ファイル添付用の全文 */
  fullBodyForFile?: string;
}

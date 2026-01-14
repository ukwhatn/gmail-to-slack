/**
 * @fileoverview Slack APIクライアント
 * メッセージ送信、ファイルアップロード（新API）
 */

import type {
  SlackPostResult,
  SlackFileUploadResult,
  SlackUploadUrlResult,
  SlackBlock,
} from './types';

/** Slack API エンドポイント */
const SLACK_API = {
  CHAT_POST_MESSAGE: 'https://slack.com/api/chat.postMessage',
  FILES_GET_UPLOAD_URL: 'https://slack.com/api/files.getUploadURLExternal',
  FILES_COMPLETE_UPLOAD: 'https://slack.com/api/files.completeUploadExternal',
} as const;

/** リトライ設定 */
const RETRY_CONFIG = {
  MAX_RETRIES: 3,
  RETRY_DELAY_MS: 1000,
} as const;

/**
 * Slackにメッセージを送信（Block Kit失敗時はシンプルテキストでリトライ）
 */
export function postMessage(
  token: string,
  channelId: string,
  text: string,
  blocks?: SlackBlock[],
  threadTs?: string
): SlackPostResult {
  // Block Kitありで試行
  if (blocks && blocks.length > 0) {
    const payload: Record<string, unknown> = {
      channel: channelId,
      text: text,
      blocks: blocks,
    };

    if (threadTs) {
      payload.thread_ts = threadTs;
    }

    const response = callSlackApi(token, SLACK_API.CHAT_POST_MESSAGE, payload);

    if (response.ok) {
      return {
        ok: true,
        ts: response.ts as string,
        channel: response.channel as string,
      };
    }

    // invalid_blocksエラーの場合、シンプルテキストでリトライ
    if (response.error === 'invalid_blocks') {
      console.log('Block Kit failed, retrying with simple text...');
      return postMessageSimple(token, channelId, text, threadTs);
    }

    return {
      ok: false,
      error: String(response.error || 'Unknown error'),
    };
  }

  // Block Kitなしの場合
  return postMessageSimple(token, channelId, text, threadTs);
}

/**
 * シンプルテキストでメッセージ送信
 */
function postMessageSimple(
  token: string,
  channelId: string,
  text: string,
  threadTs?: string
): SlackPostResult {
  const payload: Record<string, unknown> = {
    channel: channelId,
    text: text,
  };

  if (threadTs) {
    payload.thread_ts = threadTs;
  }

  const response = callSlackApi(token, SLACK_API.CHAT_POST_MESSAGE, payload);

  if (!response.ok) {
    return {
      ok: false,
      error: String(response.error || 'Unknown error'),
    };
  }

  return {
    ok: true,
    ts: response.ts as string,
    channel: response.channel as string,
  };
}

/**
 * テキストコンテンツをファイルとしてアップロード
 */
export function uploadTextAsFile(
  token: string,
  channelId: string,
  content: string,
  filename: string,
  threadTs?: string
): SlackFileUploadResult {
  const blob = Utilities.newBlob(content, 'text/plain', filename);
  const bytes = blob.getBytes();
  const fileSize = bytes.length;

  // Step 1: アップロードURL取得
  const urlResult = getUploadUrl(token, filename, fileSize);
  if (!urlResult.ok || !urlResult.uploadUrl || !urlResult.fileId) {
    return {
      ok: false,
      error: urlResult.error || 'Failed to get upload URL',
    };
  }

  // Step 2: ファイルをアップロード
  const uploadSuccess = uploadToUrl(urlResult.uploadUrl, blob, 'text/plain');
  if (!uploadSuccess) {
    return {
      ok: false,
      error: 'Failed to upload file content',
    };
  }

  // Step 3: アップロード完了・チャンネル共有
  const completeResult = completeUpload(
    token,
    urlResult.fileId,
    filename,
    channelId,
    threadTs
  );

  return completeResult;
}

/**
 * ファイルをアップロード（新API: 3ステップ）
 */
export function uploadFile(
  token: string,
  channelId: string,
  attachment: GoogleAppsScript.Gmail.GmailAttachment,
  threadTs?: string
): SlackFileUploadResult {
  const filename = attachment.getName();
  const contentType = attachment.getContentType();
  const blob = attachment.copyBlob();
  const bytes = blob.getBytes();
  const fileSize = bytes.length;

  // Step 1: アップロードURL取得
  const urlResult = getUploadUrl(token, filename, fileSize);
  if (!urlResult.ok || !urlResult.uploadUrl || !urlResult.fileId) {
    return {
      ok: false,
      error: urlResult.error || 'Failed to get upload URL',
    };
  }

  // Step 2: ファイルをアップロード
  const uploadSuccess = uploadToUrl(urlResult.uploadUrl, blob, contentType);
  if (!uploadSuccess) {
    return {
      ok: false,
      error: 'Failed to upload file content',
    };
  }

  // Step 3: アップロード完了・チャンネル共有
  const completeResult = completeUpload(
    token,
    urlResult.fileId,
    filename,
    channelId,
    threadTs
  );

  return completeResult;
}

/**
 * Step 1: アップロードURL取得
 */
function getUploadUrl(
  token: string,
  filename: string,
  length: number
): SlackUploadUrlResult {
  const payload =
    `filename=${encodeURIComponent(filename)}` +
    `&length=${encodeURIComponent(String(length))}`;

  const options: GoogleAppsScript.URL_Fetch.URLFetchRequestOptions = {
    method: 'post',
    headers: {
      Authorization: `Bearer ${token}`,
    },
    payload: payload,
    contentType: 'application/x-www-form-urlencoded',
    muteHttpExceptions: true,
  };

  const httpResponse = UrlFetchApp.fetch(SLACK_API.FILES_GET_UPLOAD_URL, options);
  const responseText = httpResponse.getContentText();

  try {
    const response = JSON.parse(responseText) as Record<string, unknown>;
    if (!response.ok) {
      return {
        ok: false,
        error: String(response.error || 'Failed to get upload URL'),
      };
    }
    return {
      ok: true,
      uploadUrl: response.upload_url as string,
      fileId: response.file_id as string,
    };
  } catch {
    return {
      ok: false,
      error: `JSON parse error: ${responseText}`,
    };
  }
}

/**
 * Step 2: ファイルをアップロード
 */
function uploadToUrl(
  uploadUrl: string,
  blob: GoogleAppsScript.Base.Blob,
  contentType: string
): boolean {
  const options: GoogleAppsScript.URL_Fetch.URLFetchRequestOptions = {
    method: 'post',
    contentType: contentType,
    payload: blob.getBytes(),
    muteHttpExceptions: true,
  };

  const response = UrlFetchApp.fetch(uploadUrl, options);
  const statusCode = response.getResponseCode();

  return statusCode >= 200 && statusCode < 300;
}

/**
 * Step 3: アップロード完了・チャンネル共有
 */
function completeUpload(
  token: string,
  fileId: string,
  title: string,
  channelId: string,
  threadTs?: string
): SlackFileUploadResult {
  // payloadを手動でURLエンコード
  let payload =
    `files=${encodeURIComponent(JSON.stringify([{ id: fileId, title: title }]))}` +
    `&channel_id=${encodeURIComponent(channelId)}`;

  if (threadTs) {
    payload += `&thread_ts=${encodeURIComponent(threadTs)}`;
  }

  console.log(`completeUpload: fileId=${fileId}, channelId=${channelId}, threadTs=${threadTs}`);
  console.log(`completeUpload payload: ${payload}`);

  const options: GoogleAppsScript.URL_Fetch.URLFetchRequestOptions = {
    method: 'post',
    headers: {
      Authorization: `Bearer ${token}`,
    },
    payload: payload,
    contentType: 'application/x-www-form-urlencoded',
    muteHttpExceptions: true,
  };

  const httpResponse = UrlFetchApp.fetch(SLACK_API.FILES_COMPLETE_UPLOAD, options);
  const responseText = httpResponse.getContentText();
  console.log(`completeUpload response: ${responseText}`);

  try {
    const response = JSON.parse(responseText) as Record<string, unknown>;
    if (!response.ok) {
      return {
        ok: false,
        error: String(response.error || 'Failed to complete upload'),
      };
    }
    return {
      ok: true,
      fileId: fileId,
    };
  } catch {
    return {
      ok: false,
      error: `JSON parse error: ${responseText}`,
    };
  }
}

/**
 * Slack API呼び出し（リトライ付き）
 */
function callSlackApi(
  token: string,
  endpoint: string,
  payload: Record<string, unknown>
): Record<string, unknown> {
  let lastError = '';

  for (let attempt = 0; attempt < RETRY_CONFIG.MAX_RETRIES; attempt++) {
    const options: GoogleAppsScript.URL_Fetch.URLFetchRequestOptions = {
      method: 'post',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json; charset=utf-8',
      },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true,
    };

    const response = UrlFetchApp.fetch(endpoint, options);
    const statusCode = response.getResponseCode();
    const responseText = response.getContentText();

    // レートリミット対応
    if (statusCode === 429) {
      const headers = response.getHeaders() as Record<string, string>;
      const retryAfter = headers['Retry-After'] || '1';
      const waitMs = parseInt(retryAfter, 10) * 1000;
      console.log(`Rate limited. Waiting ${waitMs}ms...`);
      Utilities.sleep(waitMs);
      continue;
    }

    try {
      const result = JSON.parse(responseText) as Record<string, unknown>;

      if (result.ok === false && result.error === 'ratelimited') {
        console.log('Rate limited by API response. Waiting...');
        Utilities.sleep(RETRY_CONFIG.RETRY_DELAY_MS * (attempt + 1));
        continue;
      }

      return result;
    } catch {
      lastError = `JSON parse error: ${responseText}`;
      console.log(lastError);
    }

    // リトライ間隔
    if (attempt < RETRY_CONFIG.MAX_RETRIES - 1) {
      Utilities.sleep(RETRY_CONFIG.RETRY_DELAY_MS);
    }
  }

  return {
    ok: false,
    error: lastError || 'Max retries exceeded',
  };
}

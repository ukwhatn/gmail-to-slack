/**
 * @fileoverview スクリプトプロパティ設定管理
 */

import type { AppConfig } from './types';

/** スクリプトプロパティのキー */
const PROPERTY_KEYS = {
  GMAIL_LABEL_NAME: 'GMAIL_LABEL_NAME',
  SLACK_BOT_TOKEN: 'SLACK_BOT_TOKEN',
  SLACK_CHANNEL_ID: 'SLACK_CHANNEL_ID',
  OWN_DOMAIN: 'OWN_DOMAIN',
} as const;

/**
 * スクリプトプロパティから設定を取得
 * @throws 必須プロパティが未設定の場合
 */
export function getConfig(): AppConfig {
  const props = PropertiesService.getScriptProperties();

  const gmailLabelName = props.getProperty(PROPERTY_KEYS.GMAIL_LABEL_NAME);
  const slackBotToken = props.getProperty(PROPERTY_KEYS.SLACK_BOT_TOKEN);
  const slackChannelId = props.getProperty(PROPERTY_KEYS.SLACK_CHANNEL_ID);
  const ownDomain = props.getProperty(PROPERTY_KEYS.OWN_DOMAIN);

  const missingProps: string[] = [];

  if (!gmailLabelName) {
    missingProps.push(PROPERTY_KEYS.GMAIL_LABEL_NAME);
  }
  if (!slackBotToken) {
    missingProps.push(PROPERTY_KEYS.SLACK_BOT_TOKEN);
  }
  if (!slackChannelId) {
    missingProps.push(PROPERTY_KEYS.SLACK_CHANNEL_ID);
  }
  if (!ownDomain) {
    missingProps.push(PROPERTY_KEYS.OWN_DOMAIN);
  }

  if (missingProps.length > 0) {
    throw new Error(
      `必須のスクリプトプロパティが設定されていません: ${missingProps.join(', ')}`
    );
  }

  return {
    gmailLabelName: gmailLabelName!,
    slackBotToken: slackBotToken!,
    slackChannelId: slackChannelId!,
    ownDomain: ownDomain!.toLowerCase(),
  };
}

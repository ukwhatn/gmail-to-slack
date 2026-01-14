/**
 * @fileoverview スプレッドシートストレージ操作
 * mutex機能、スレッドマッピング、処理済み管理を提供
 */

/** シート名定数 */
const SHEET_NAMES = {
  LOCK: 'ロック',
  DOMAIN_MAPPING: 'ドメイン管理',
  PROCESSED: '処理済み',
} as const;

/** ロックタイムアウト（ミリ秒）- 1時間 */
const LOCK_TIMEOUT_MS = 60 * 60 * 1000;

/**
 * シートを取得または作成
 */
function getOrCreateSheet(
  spreadsheet: GoogleAppsScript.Spreadsheet.Spreadsheet,
  sheetName: string
): GoogleAppsScript.Spreadsheet.Sheet {
  let sheet = spreadsheet.getSheetByName(sheetName);
  if (!sheet) {
    sheet = spreadsheet.insertSheet(sheetName);
  }
  return sheet;
}

/**
 * アクティブなスプレッドシートを取得
 */
function getSpreadsheet(): GoogleAppsScript.Spreadsheet.Spreadsheet {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) {
    throw new Error('アクティブなスプレッドシートが見つかりません');
  }
  return ss;
}

// =============================================================================
// Mutex機能
// =============================================================================

/**
 * ロックを取得
 * @returns true: ロック取得成功, false: 既にロック中
 */
export function acquireLock(): boolean {
  const ss = getSpreadsheet();
  const sheet = getOrCreateSheet(ss, SHEET_NAMES.LOCK);
  const cell = sheet.getRange('A1');
  const currentValue = cell.getValue();

  if (currentValue) {
    const lockTime = new Date(currentValue).getTime();
    const now = Date.now();

    if (now - lockTime < LOCK_TIMEOUT_MS) {
      // ロック中（タイムアウト前）
      console.log('別プロセスが実行中のためスキップします');
      return false;
    }

    // タイムアウト（1時間以上）- 強制解除
    console.log('ロックがタイムアウトしたため強制解除します');
  }

  // ロック取得
  cell.setValue(new Date().toISOString());
  SpreadsheetApp.flush();
  return true;
}

/**
 * ロックを解放
 */
export function releaseLock(): void {
  const ss = getSpreadsheet();
  const sheet = getOrCreateSheet(ss, SHEET_NAMES.LOCK);
  sheet.getRange('A1').setValue('');
  SpreadsheetApp.flush();
}

// =============================================================================
// ドメイン-スレッドマッピング
// =============================================================================

/**
 * ドメインに対応するSlackスレッドtsを取得
 * @returns Slackスレッドts、存在しない場合はnull
 */
export function getSlackThreadTsForDomain(domain: string): string | null {
  const ss = getSpreadsheet();
  const sheet = getOrCreateSheet(ss, SHEET_NAMES.DOMAIN_MAPPING);
  const data = sheet.getDataRange().getValues();
  const lowerDomain = domain.toLowerCase();

  for (let i = 0; i < data.length; i++) {
    if (String(data[i][0]).toLowerCase() === lowerDomain) {
      // 保存時に付けた''を除去して返す
      return String(data[i][1]).replace(/^'/, '').replace(/'$/, '');
    }
  }

  return null;
}

/**
 * ドメイン-スレッドマッピングを保存
 */
export function saveDomainMapping(domain: string, slackThreadTs: string): void {
  const ss = getSpreadsheet();
  const sheet = getOrCreateSheet(ss, SHEET_NAMES.DOMAIN_MAPPING);

  // 既存のマッピングがあれば更新しない（最初のtsを保持）
  const existing = getSlackThreadTsForDomain(domain);
  if (existing) {
    return;
  }

  // ts値を''で囲んで保存（数値解釈による精度損失を防ぐ）
  sheet.appendRow([domain.toLowerCase(), "'" + slackThreadTs + "'", new Date().toISOString()]);
}

// =============================================================================
// 処理済み管理
// =============================================================================

/**
 * メッセージが処理済みかどうかを判定
 */
export function isProcessed(messageId: string): boolean {
  const ss = getSpreadsheet();
  const sheet = getOrCreateSheet(ss, SHEET_NAMES.PROCESSED);
  const data = sheet.getDataRange().getValues();

  for (let i = 0; i < data.length; i++) {
    if (data[i][0] === messageId) {
      return true;
    }
  }

  return false;
}

/**
 * メッセージを処理済みとしてマーク
 */
export function markAsProcessed(messageId: string): void {
  const ss = getSpreadsheet();
  const sheet = getOrCreateSheet(ss, SHEET_NAMES.PROCESSED);
  sheet.appendRow([messageId, new Date().toISOString()]);
}

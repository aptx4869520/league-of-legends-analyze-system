/**
 * 轉會資料的自動同步頻率（ADR-451）：轉會期每天、其他時間每 30 天。
 * 排程每天觸發 `npm run sync:transfers -- --auto`，由這裡決定當天要不要真的向 Leaguepedia 查詢。
 *
 * 轉會期以休賽季為準：11/1（世界賽結束、合約陸續到期）到隔年 1/31（新賽季開打、名單大致底定），
 * 以台灣時間（UTC+8）判斷月份。
 */

/** 轉會期內兩次同步的最短間隔：排程每天一次，留些許誤差避免前一天晚幾分鐘跑就被略過。 */
export const WINDOW_INTERVAL_MS = 20 * 3_600_000;
/** 轉會期外兩次同步的間隔。 */
export const OFF_WINDOW_INTERVAL_MS = 30 * 24 * 3_600_000;

const TAIPEI_OFFSET_MS = 8 * 3_600_000;

/** 是否在轉會期（11 月、12 月、1 月；台灣時間）。 */
export function isTransferWindow(now: Date): boolean {
  const month = new Date(now.getTime() + TAIPEI_OFFSET_MS).getUTCMonth() + 1;
  return month >= 11 || month === 1;
}

export interface SyncDecision {
  due: boolean;
  inWindow: boolean;
  /** 不需同步時，下次會同步的時間（之後第一次排程觸發才會真的執行）。 */
  nextAt: Date | null;
}

/** 依上次取得時間判斷今天要不要同步；沒有舊資料或時間無法解析時一律同步。 */
export function transferSyncDecision(
  lastFetchedAt: string | null | undefined,
  now: Date,
): SyncDecision {
  const inWindow = isTransferWindow(now);
  const last = lastFetchedAt ? Date.parse(lastFetchedAt) : NaN;
  if (Number.isNaN(last)) return { due: true, inWindow, nextAt: null };
  const interval = inWindow ? WINDOW_INTERVAL_MS : OFF_WINDOW_INTERVAL_MS;
  const nextAt = new Date(last + interval);
  return nextAt.getTime() <= now.getTime()
    ? { due: true, inWindow, nextAt: null }
    : { due: false, inWindow, nextAt };
}

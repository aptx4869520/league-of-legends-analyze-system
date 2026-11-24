/**
 * 轉會資料的自動同步頻率（ADR-451、452）：休賽季轉會期每天、年中轉會期每週、其他時間每 30 天。
 * 排程每天觸發 `npm run sync:transfers -- --auto`，由這裡決定當天要不要真的向 Leaguepedia 查詢。
 *
 * 以台灣時間（UTC+8）判斷月份：
 * - 休賽季轉會期：11/1（世界賽結束、合約陸續到期）到隔年 1/31（新賽季開打、名單大致底定）。
 * - 年中轉會期：6/1～7/31（MSI 前後，各聯賽中期名單異動）。
 */

const HOUR = 3_600_000;
/** 各期間兩次同步的最短間隔。排程每天一次，扣掉 4 小時誤差，避免排程晚幾分鐘觸發就被延後一整天。 */
export const SYNC_INTERVAL_MS = {
  offseason: 24 * HOUR - 4 * HOUR,
  midseason: 7 * 24 * HOUR - 4 * HOUR,
  season: 30 * 24 * HOUR - 4 * HOUR,
} as const;

export type TransferPeriod = keyof typeof SYNC_INTERVAL_MS;

export const TRANSFER_PERIOD_LABEL: Record<TransferPeriod, string> = {
  offseason: "休賽季轉會期（每天同步）",
  midseason: "年中轉會期（每週同步）",
  season: "非轉會期（每 30 天同步）",
};

const TAIPEI_OFFSET_MS = 8 * HOUR;

/** 目前所在期間（台灣時間月份）。 */
export function transferPeriod(now: Date): TransferPeriod {
  const month = new Date(now.getTime() + TAIPEI_OFFSET_MS).getUTCMonth() + 1;
  if (month >= 11 || month === 1) return "offseason";
  if (month === 6 || month === 7) return "midseason";
  return "season";
}

export interface SyncDecision {
  due: boolean;
  period: TransferPeriod;
  /** 不需同步時，下次會同步的時間（之後第一次排程觸發才會真的執行）。 */
  nextAt: Date | null;
}

/** 依上次取得時間判斷今天要不要同步；沒有舊資料或時間無法解析時一律同步。 */
export function transferSyncDecision(
  lastFetchedAt: string | null | undefined,
  now: Date,
): SyncDecision {
  const period = transferPeriod(now);
  const last = lastFetchedAt ? Date.parse(lastFetchedAt) : NaN;
  if (Number.isNaN(last)) return { due: true, period, nextAt: null };
  const nextAt = new Date(last + SYNC_INTERVAL_MS[period]);
  return nextAt.getTime() <= now.getTime()
    ? { due: true, period, nextAt: null }
    : { due: false, period, nextAt };
}

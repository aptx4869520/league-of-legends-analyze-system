/**
 * 盤口時間軸（使用者 2026-11-06）：盤口會隨比賽一直變，只存最後一筆會把賽後結算價看成賽前預測。
 * 由 Polymarket 價格歷史回推各時間點：賽前一天、開賽前、每局開始前與結束後。
 * 每局的開始與結束由局內資料推算（最後畫面時間 − 已進行時間），暫停時間不計，是近似值。
 */

/** 價格歷史：[毫秒時間, 第一隊勝率]，依時間排序。 */
export type MarketHistory = ReadonlyArray<readonly [number, number]>;

export interface MarketGameWindow {
  number: number;
  startMs: number;
  endMs: number;
}

export interface MarketPoint {
  key: string;
  /** 例如「Before G2」。 */
  label: string;
  /** 每局的時間點才有。 */
  game: number | null;
  phase: "pre" | "before" | "after";
  /** 這筆價格的時間（毫秒）。 */
  at: number;
  /** 第一隊勝率（0–1）。 */
  probability: number;
}

const HOUR = 3_600_000;
/** 走勢圖從開賽前多久開始畫（使用者 2026-11-06）：更早幾乎是平線，只會壓縮比賽期間。 */
export const MARKET_CHART_LEAD_MS = 2 * HOUR;
/** 離目標時間超過這麼久就當作沒有資料：不拿太舊或太晚的價格充數（一般每 10 分鐘一點）。 */
const MAX_GAP = HOUR;

/** 目標時間之前最後一筆。 */
function lastBefore(history: MarketHistory, t: number) {
  let found: readonly [number, number] | null = null;
  for (const p of history) {
    if (p[0] > t) break;
    found = p;
  }
  return found && t - found[0] <= MAX_GAP ? found : null;
}

/** 目標時間之後第一筆：「結束後」要拿到已反映結果的價格。 */
function firstAfter(history: MarketHistory, t: number) {
  const found = history.find((p) => p[0] >= t) ?? null;
  return found && found[0] - t <= MAX_GAP ? found : null;
}

/** 由存檔的局內資料推算每局的開始與結束；沒有時間資料或還沒打完的局略過。 */
export function gameWindows(
  games: Readonly<
    Record<string, { frameAt?: string | null; elapsedMs?: number | null; state?: string | null }>
  >,
): MarketGameWindow[] {
  return Object.entries(games)
    .flatMap(([number, g]) => {
      const endMs = g.frameAt ? Date.parse(g.frameAt) : NaN;
      if (!Number.isFinite(endMs) || !g.elapsedMs || g.state !== "finished") return [];
      return [{ number: Number(number), startMs: endMs - g.elapsedMs, endMs }];
    })
    .sort((a, b) => a.number - b.number);
}

/** 各時間點的勝率；沒有對應價格的時間點略過。 */
export function marketTimeline(
  history: MarketHistory,
  scheduledMs: number,
  windows: readonly MarketGameWindow[],
): MarketPoint[] {
  const points: MarketPoint[] = [];
  const add = (
    point: readonly [number, number] | null,
    fields: Pick<MarketPoint, "key" | "label" | "game" | "phase">,
  ) => {
    if (point) points.push({ ...fields, at: point[0], probability: point[1] });
  };
  add(lastBefore(history, scheduledMs - 24 * HOUR), {
    key: "day-before",
    label: "1 Day Before",
    game: null,
    phase: "pre",
  });
  add(lastBefore(history, scheduledMs), {
    key: "pre-match",
    label: "Pre-match",
    game: null,
    phase: "pre",
  });
  for (const w of windows) {
    add(lastBefore(history, w.startMs), {
      key: `before-${w.number}`,
      label: `Before G${w.number}`,
      game: w.number,
      phase: "before",
    });
    add(firstAfter(history, w.endMs), {
      key: `after-${w.number}`,
      label: `After G${w.number}`,
      game: w.number,
      phase: "after",
    });
  }
  return points;
}

/** 右欄卡片要顯示的時間點：選了某一局時是該局開始前，否則是開賽前。 */
export function marketPointFor(
  points: readonly MarketPoint[],
  game: number | null,
): MarketPoint | null {
  return (
    points.find((p) => (game === null ? p.key === "pre-match" : p.key === `before-${game}`)) ?? null
  );
}

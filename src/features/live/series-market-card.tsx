"use client";

import { formatDateTime } from "@/lib/format";
import type { LiveScheduleItem } from "@/lib/live/live-game";
import { MARKET_CHART_LEAD_MS, marketPointFor, type MarketPoint } from "@/lib/live/market-timeline";
import type { LiveBilibiliGuess } from "@/server/services/predict/bilibili-guess-service";
import type { LiveBookmakerOdds } from "@/server/services/predict/bookmaker-odds-service";
import type { LiveKalshiOdds } from "@/server/services/predict/kalshi-service";
import type { LiveMarketOdds } from "@/server/services/predict/market-service";
import { PredictionCard } from "./prediction-card";
import type { PreGameOdds } from "@/server/services/esports/pregame-odds";
import { useSeriesGame } from "./series-game-context";

const iso = (ms: number) => new Date(ms).toISOString();

/** 三個只有單筆快照的來源各自的取得時間，寫進懸停說明。 */
function snapshotTimes(
  kalshi: LiveKalshiOdds | null,
  bookmaker: LiveBookmakerOdds | null,
  bilibili: LiveBilibiliGuess | null,
) {
  return (
    [
      kalshi && `Kalshi ${formatDateTime(kalshi.fetchedAt)}`,
      bookmaker && `Pinnacle ${formatDateTime(bookmaker.fetchedAt)}`,
      bilibili && `嗶哩嗶哩 ${formatDateTime(bilibili.fetchedAt)}`,
    ]
      .filter(Boolean)
      .join("、") || "時間不明"
  );
}

/**
 * 系列賽頁右欄的盤口（使用者 2026-11-06）：顯示賽前的預測，不是賽後結算價。
 * 跟著 BP、Analysis 的局數顯示「該局開始前」，其他分類顯示開賽前；走勢圖從開賽前 2 小時畫到那個時間點。
 * Polymarket 有走勢，顯示那個時間點的價格；Kalshi、Pinnacle、B 站只有一筆快照，照樣列出但轉淡，懸停標明是快照與取得時間（ADR-279）。
 * 沒有歷史可回推（舊存檔）時才顯示全部來源的快照，並標明是快照。
 */
export function SeriesMarketCard({
  item,
  market,
  kalshi,
  bookmaker,
  bilibili,
  points,
  preGame,
}: {
  item: LiveScheduleItem;
  market: LiveMarketOdds | null;
  kalshi: LiveKalshiOdds | null;
  bookmaker: LiveBookmakerOdds | null;
  bilibili: LiveBilibiliGuess | null;
  points: readonly MarketPoint[];
  /** 每局賽前記下的 Kalshi、Pinnacle、B 站（ADR-280）；局數 → 快照。 */
  preGame?: Record<string, PreGameOdds> | null;
}) {
  const game = useSeriesGame()?.game ?? null;
  const point = marketPointFor(points, game);
  if (market && point) {
    const p = point.probability;
    // 這個時間點對應的局（開賽前＝第 1 局）有賽前紀錄就用紀錄，沒有才退回單筆快照（轉淡、標明）。
    const pre = preGame?.[String(point.game ?? 1)] ?? null;
    const snap = `這是單筆快照（${snapshotTimes(kalshi, bookmaker, bilibili)}），不是 ${point.label} 的價格`;
    const preNote = pre
      ? `第 ${point.game ?? 1} 局開打前最後記下的價格（${formatDateTime(pre.at)}）`
      : "";
    const rowNote = (has: boolean) =>
      has ? { note: preNote, dim: false } : { note: snap, dim: true };
    return (
      <PredictionCard
        title
        item={item}
        market={{
          ...market,
          probabilities: [p, 1 - p],
          payouts: [p > 0 ? 1 / p : null, p < 1 ? 1 / (1 - p) : null],
          history:
            market.history?.filter(
              ([t]) => t >= Date.parse(item.startTime) - MARKET_CHART_LEAD_MS && t <= point.at,
            ) ?? null,
        }}
        kalshi={pre?.kalshi ?? kalshi}
        bookmaker={pre?.bookmaker ?? bookmaker}
        bilibili={pre?.bilibili ?? bilibili}
        rowNotes={{
          kalshi: rowNote(!!pre?.kalshi),
          pinnacle: rowNote(!!pre?.bookmaker),
          bilibili: rowNote(!!pre?.bilibili),
        }}
        point={{
          label: point.label,
          tip: `Polymarket 在 ${formatDateTime(iso(point.at))} 的價格（每 10 分鐘一點；每局開始時間由局內資料推算）。各時間點的變化看 Odds 分頁`,
        }}
      />
    );
  }
  // 選了某一局但這局沒有價格：不拿別的時間點充數。
  if (market && game !== null && points.length > 0)
    return (
      <PredictionCard
        title
        item={item}
        market={null}
        kalshi={kalshi}
        bookmaker={bookmaker}
        bilibili={bilibili}
        point={{ label: "Snapshot", tip: `Game ${game} 沒有盤口歷史，這裡是其他來源的單次快照` }}
      />
    );
  return (
    <PredictionCard
      title
      item={item}
      market={market}
      kalshi={kalshi}
      bookmaker={bookmaker}
      bilibili={bilibili}
      point={{
        label: "Snapshot",
        tip: "存檔時的單次快照，不一定是賽前價格；取得時間在各來源的說明裡",
      }}
    />
  );
}

"use client";

import { formatDateTime } from "@/lib/format";
import type { LiveScheduleItem } from "@/lib/live/live-game";
import { MARKET_CHART_LEAD_MS, marketPointFor, type MarketPoint } from "@/lib/live/market-timeline";
import type { LiveBilibiliGuess } from "@/server/services/predict/bilibili-guess-service";
import type { LiveBookmakerOdds } from "@/server/services/predict/bookmaker-odds-service";
import type { LiveKalshiOdds } from "@/server/services/predict/kalshi-service";
import type { LiveMarketOdds } from "@/server/services/predict/market-service";
import { PredictionCard } from "./prediction-card";
import { useSeriesGame } from "./series-game-context";

const iso = (ms: number) => new Date(ms).toISOString();

/**
 * 系列賽頁右欄的盤口（使用者 2026-11-06）：顯示賽前的預測，不是賽後結算價。
 * 跟著 BP、Analysis 的局數顯示「該局開始前」，其他分類顯示開賽前；走勢圖從開賽前 2 小時畫到那個時間點。
 * 這時只顯示有歷史的 Polymarket：其他來源只有一筆快照，時間點對不上，放在 Odds 分頁並標明時間。
 * 沒有歷史可回推（舊存檔）時才顯示全部來源的快照，並標明是快照。
 */
export function SeriesMarketCard({
  item,
  market,
  kalshi,
  bookmaker,
  bilibili,
  points,
}: {
  item: LiveScheduleItem;
  market: LiveMarketOdds | null;
  kalshi: LiveKalshiOdds | null;
  bookmaker: LiveBookmakerOdds | null;
  bilibili: LiveBilibiliGuess | null;
  points: readonly MarketPoint[];
}) {
  const game = useSeriesGame()?.game ?? null;
  const point = marketPointFor(points, game);
  if (market && point) {
    const p = point.probability;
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
        kalshi={null}
        bookmaker={null}
        bilibili={null}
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

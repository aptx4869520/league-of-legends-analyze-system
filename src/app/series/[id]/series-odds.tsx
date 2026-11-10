import { PredictionCard } from "@/features/live/prediction-card";
import { getLiveGameService } from "@/server/services/esports/live-game-service";
import { readArchive } from "@/server/services/esports/match-archive-store";
import { getBilibiliGuessService } from "@/server/services/predict/bilibili-guess-service";
import { getBookmakerOddsService } from "@/server/services/predict/bookmaker-odds-service";
import { getKalshiService } from "@/server/services/predict/kalshi-service";
import {
  getMarketService,
  marketFallback,
  marketSlugFor,
} from "@/server/services/predict/market-service";

/** 每個來源最多等多久（同 LIVE 頁）；逾時那一列不顯示，不拖住整張卡。 */
const WAIT_MS = 4_000;

const within = <T,>(p: Promise<T | null>): Promise<T | null> =>
  Promise.race([p.catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), WAIT_MS))]);

/**
 * 系列賽頁右欄的市場賠率（使用者 2026-11-10，ADR-358：放在 Sources 上方），和 LIVE 頁同一張 PredictionCard：
 * 用本機系列賽 ID 對到 LoL Esports 賽程的那一場，再並行取 Polymarket、Kalshi、Pinnacle、B 站。
 * 對不到那一場或四個來源都沒有資料時整塊不顯示（AGENTS 第 10 條）；已結束的比賽 Polymarket 改用比賽存檔的最後一筆。
 * 由頁面包在 Suspense 裡串流，不讓外部連線拖慢頁面。
 */
const swap = <T,>(pair: readonly [T, T]): [T, T] => [pair[1], pair[0]];

/**
 * LoL Esports 的隊伍順序和本機系列賽相反時，把兩隊與各來源的成對數字一起對調，
 * 卡片左右才會和系列賽頁一致（使用者 2026-11-10，ADR-359）。走勢記的是第一隊的勝率，改成 1 減原值。
 */
function mirrorOdds<
  M extends {
    probabilities: [number, number];
    payouts: [number | null, number | null];
    history: Array<[number, number]> | null;
  },
  K extends { probabilities: [number, number]; payouts: [number, number] },
  P extends { probabilities: [number, number]; payouts: [number, number] },
  B extends { probabilities: [number, number]; odds: [number, number] },
>(market: M | null, kalshi: K | null, bookmaker: P | null, bilibili: B | null) {
  return {
    market: market && {
      ...market,
      probabilities: swap(market.probabilities),
      payouts: swap(market.payouts),
      history: market.history?.map(([t, p]) => [t, 1 - p] as [number, number]) ?? null,
    },
    kalshi: kalshi && {
      ...kalshi,
      probabilities: swap(kalshi.probabilities),
      payouts: swap(kalshi.payouts),
    },
    bookmaker: bookmaker && {
      ...bookmaker,
      probabilities: swap(bookmaker.probabilities),
      payouts: swap(bookmaker.payouts),
    },
    bilibili: bilibili && {
      ...bilibili,
      probabilities: swap(bilibili.probabilities),
      odds: swap(bilibili.odds),
    },
  };
}

export async function SeriesOdds({
  seriesId,
  team1Code,
}: {
  seriesId: string;
  /** 本機系列賽的 team1 代碼：用來判斷 LoL Esports 的隊伍順序是否相反。 */
  team1Code: string | null;
}) {
  const schedule = await getLiveGameService()
    .schedule()
    .catch(() => null);
  const item = schedule?.items.find((i) => i.localSeriesId === seriesId) ?? null;
  if (!item) return null;
  const [live, kalshi, bookmaker, bilibili] = await Promise.all([
    item.state !== "completed"
      ? within(
          getMarketService().forLiveEvent({
            slug: marketSlugFor([item.eventId, item.localSeriesId]),
            startTime: item.startTime,
            teams: item.teams,
          }),
        )
      : Promise.resolve(null),
    within(getKalshiService().forLiveEvent({ startTime: item.startTime, teams: item.teams })),
    within(
      getBookmakerOddsService().forLiveEvent({ startTime: item.startTime, teams: item.teams }),
    ),
    within(
      getBilibiliGuessService().forLiveEvent({ startTime: item.startTime, teams: item.teams }),
    ),
  ]);
  const market =
    live ?? marketFallback(readArchive(item.eventId)?.market, item.state === "completed");
  const flipped =
    !!team1Code &&
    item.teams.length === 2 &&
    item.teams[1].code.toLowerCase() === team1Code.toLowerCase();
  if (!flipped)
    return (
      <PredictionCard
        title
        item={item}
        market={market}
        kalshi={kalshi}
        bookmaker={bookmaker}
        bilibili={bilibili}
      />
    );
  const m = mirrorOdds(market, kalshi, bookmaker, bilibili);
  return (
    <PredictionCard
      title
      item={{ ...item, teams: [item.teams[1], item.teams[0]] }}
      market={m.market}
      kalshi={m.kalshi}
      bookmaker={m.bookmaker}
      bilibili={m.bilibili}
    />
  );
}

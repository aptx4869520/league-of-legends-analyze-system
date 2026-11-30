import { ChartCandlestick } from "@/features/common/icons";
import { LineFade } from "@/features/common/line-fade";
import { Tip } from "@/features/common/tip";
import { formatDateTime } from "@/lib/format";
import { httpsImage, type LiveScheduleItem } from "@/lib/live/live-game";
import type { LiveBilibiliGuess } from "@/server/services/predict/bilibili-guess-service";
import type { LiveBookmakerOdds } from "@/server/services/predict/bookmaker-odds-service";
import type { LiveKalshiOdds } from "@/server/services/predict/kalshi-service";
import type { LiveMarketOdds } from "@/server/services/predict/market-service";
import { BilibiliMark } from "./bilibili-mark";
import { KalshiMark } from "./kalshi-mark";
import { PinnacleMark } from "./pinnacle-mark";
import { PolymarketMark } from "./polymarket-mark";
import { LiveTeamLogo } from "./team-logo";
import { Missing } from "@/features/common/missing";

/** 走勢圖座標（viewBox）；SVG 等比例拉伸，線寬用 non-scaling-stroke 保持細線。 */
const W = 240;
const H = 60;

/** 「$317k」：交易量縮寫。 */
function compactUsd(v: number) {
  if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `$${Math.round(v / 1_000)}k`;
  return `$${Math.round(v)}`;
}

interface SourceRow {
  key: string;
  mark: React.ReactNode;
  href: string;
  linkLabel: string;
  /** 懸停說明：來源、玩法、交易量、取得時間等。 */
  label: string;
  /** 依 item.teams 順序的勝率（相加為 1）與賠率倍數。 */
  probabilities: [number, number];
  payouts: [number | null, number | null];
  /** 已截止或連不上：Logo 轉淡。 */
  dim: boolean;
}

/** 一側的勝率與下方的賠率倍數（直接顯示，使用者 2026-11-04 指定）。 */
function Side({
  pct,
  payout,
  lead,
  align,
}: {
  pct: number;
  payout: number | null;
  lead: boolean;
  align: "left" | "right";
}) {
  return (
    <span className="row-span-2 grid grid-rows-subgrid items-center justify-items-center">
      <span
        className={`text-base leading-tight tabular-nums ${lead ? "font-bold text-foreground" : "text-muted"}`}
      >
        {pct}%
      </span>
      <Tip
        label="賠率倍數：押中時每 1 單位可得的數量（1 ÷ 價格或平台賠率）"
        mode="float"
        align={align}
      >
        <span className="text-[11px] text-muted tabular-nums">
          {payout === null ? <Missing /> : `${payout.toFixed(2)}x`}
        </span>
      </Tip>
    </span>
  );
}

/**
 * 賽前預測（ADR-049、050、051）：把 Polymarket 盤口與走勢、Kalshi、Pinnacle 賠率、嗶哩嗶哩預測整合成一張卡。
 * 兩隊 Logo 只在上方出現一次；每個來源一列（左右鏡像：勝率與賠率倍數在外側、比例條在中間，
 * 只有領先段上色），來源以 Logo 表示、說明懸停才出現；下方是縮小的 Polymarket 走勢。不納入模型。
 */
export function PredictionCard({
  item,
  market,
  kalshi,
  bookmaker,
  bilibili,
  title = false,
  point,
  rowNotes,
}: {
  item: LiveScheduleItem;
  market: LiveMarketOdds | null;
  kalshi: LiveKalshiOdds | null;
  bookmaker: LiveBookmakerOdds | null;
  bilibili: LiveBilibiliGuess | null;
  /** 卡片外顯示小標（放側欄時用，和其他欄的第一行切齊）。 */
  title?: boolean;
  /** 顯示的是哪個時間點（賽後回看時，例如 Before G2），放在兩隊 Logo 中間；即時盤口不傳。 */
  point?: { label: string; tip: string };
  /**
   * 選了某一局時，各來源附加的說明與是否轉淡（ADR-279、280）：有該局賽前紀錄就說明是賽前價格，
   * 只有單筆快照就轉淡並標明對不上那個時間點。
   */
  rowNotes?: Partial<Record<"kalshi" | "pinnacle" | "bilibili", { note: string; dim: boolean }>>;
}) {
  const rows: SourceRow[] = [];
  if (market)
    rows.push({
      key: "polymarket",
      mark: <PolymarketMark size={16} />,
      href: `https://polymarket.com/sports/league-of-legends/${encodeURIComponent(market.slug)}`,
      linkLabel: "在 Polymarket 開啟",
      label: `Polymarket · Who will win?（系列賽勝負盤價格，每 60 秒更新），交易量 $${Math.round(market.volume).toLocaleString("en-US")}${market.lowVolume ? "，交易量低、參考價值有限" : ""}${
        market.closed
          ? `；市場已收盤，顯示 ${formatDateTime(market.fetchedAt)} 最後看到的價格`
          : market.stale
            ? `；目前連不上 Polymarket，顯示 ${formatDateTime(market.fetchedAt)} 取得的資料`
            : ""
      }`,
      probabilities: market.probabilities,
      payouts: market.payouts,
      dim: !!market.closed || market.stale,
    });
  if (kalshi)
    rows.push({
      key: "kalshi",
      mark: <KalshiMark size={16} />,
      href: "https://kalshi.com/category/sports/esports",
      linkLabel: "在 Kalshi 開啟",
      label: `Kalshi · ${kalshi.title}（美國 CFTC 監管的預測市場，系列賽勝負合約買賣中價），成交量 ${Math.round(kalshi.volume).toLocaleString("en-US")} 份${kalshi.lowVolume ? "，成交量低、參考價值有限" : ""}${
        kalshi.closed
          ? `；市場已收盤，顯示 ${formatDateTime(kalshi.fetchedAt)} 最後看到的價格`
          : kalshi.stale
            ? `；目前連不上 Kalshi，顯示 ${formatDateTime(kalshi.fetchedAt)} 取得的資料`
            : ""
      }`,
      probabilities: kalshi.probabilities,
      payouts: kalshi.payouts,
      dim: kalshi.closed || kalshi.stale,
    });
  if (bookmaker)
    rows.push({
      key: "pinnacle",
      mark: <PinnacleMark size={16} />,
      href: bookmaker.url ?? "https://www.pinnacle.com/",
      linkLabel: "在 Pinnacle 開啟",
      label: `Pinnacle（經 OddsPapi）系列賽勝負盤十進位賠率；勝率為賠率倒數扣除莊家抽成 ${(bookmaker.margin * 100).toFixed(1)}% 後換算${bookmaker.changedAt ? `，莊家更新 ${formatDateTime(bookmaker.changedAt)}` : ""}${bookmaker.stale ? `；顯示 ${formatDateTime(bookmaker.fetchedAt)} 取得的資料（每月請求額度有限，約每小時更新一次）` : ""}`,
      probabilities: bookmaker.probabilities,
      payouts: bookmaker.payouts,
      dim: bookmaker.stale,
    });
  if (bilibili)
    rows.push({
      key: "bilibili",
      mark: <BilibiliMark size={16} />,
      href: "https://www.bilibili.com/v/game/match/schedule",
      linkLabel: "在嗶哩嗶哩開啟賽程",
      label: `嗶哩嗶哩賽事預測 · ${bilibili.question}（硬幣玩法賠率，含平台抽成；勝率為 1 ÷ 賠率換算）${
        bilibili.closed
          ? `；預測已截止，顯示 ${formatDateTime(bilibili.fetchedAt)} 最後看到的賠率`
          : bilibili.stale
            ? `；目前連不上嗶哩嗶哩，顯示 ${formatDateTime(bilibili.fetchedAt)} 取得的資料`
            : ""
      }`,
      probabilities: bilibili.probabilities,
      payouts: bilibili.odds,
      dim: bilibili.closed || bilibili.stale,
    });
  for (const r of rows) {
    const extra = rowNotes?.[r.key as keyof NonNullable<typeof rowNotes>];
    if (!extra) continue;
    r.label += `；${extra.note}`;
    r.dim = extra.dim;
  }
  if (rows.length === 0) return null;

  const history = market?.history && market.history.length >= 2 ? market.history : null;

  return (
    <section aria-label="賽前預測">
      {title && (
        <h2 className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted">
          <ChartCandlestick size={14} aria-hidden="true" className="shrink-0" />
          Market Odds<span className="section-sub">市場賠率</span>
        </h2>
      )}
      <div className="rounded-xl bg-surface p-4">
        {/* 兩隊 Logo 當欄位標題，和下方列同一組欄線：Logo、勝率、賠率都置中在同一欄（使用者 2026-11-06：
          貼齊外緣時，造型飽滿的 Logo 看起來會偏向外側）。 */}
        <div className="grid grid-cols-[3rem_minmax(0,1fr)_3rem] items-center justify-items-center gap-2">
          <LiveTeamLogo src={httpsImage(item.teams[0].image)} size={20} />
          {point ? (
            <Tip label={point.tip} mode="float">
              <span className="text-[11px] text-muted tabular-nums">{point.label}</span>
            </Tip>
          ) : (
            <span />
          )}
          <LiveTeamLogo src={httpsImage(item.teams[1].image)} size={20} />
        </div>
        <ul className="mt-2 space-y-3">
          {rows.map((r) => {
            // 第二隊用 100 減第一隊，避免各自四捨五入後加總變成 101%。
            const first = Math.round(r.probabilities[0] * 100);
            const pct = [first, 100 - first];
            const leader = pct[0] === pct[1] ? -1 : pct[0] > pct[1] ? 0 : 1;
            return (
              <li
                key={r.key}
                className="grid grid-cols-[3rem_minmax(0,1fr)_3rem] grid-rows-[auto_auto] gap-x-2"
              >
                <Side pct={pct[0]} payout={r.payouts[0]} lead={leader === 0} align="left" />
                {/* 三欄共用兩行列高（subgrid）：百分比對平台圖示、賠率對比例條（使用者 2026-11-06）。 */}
                <span className="row-span-2 grid grid-rows-subgrid items-center justify-items-center">
                  <Tip label={`${r.label}；不納入模型`} mode="float">
                    <a
                      href={r.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={r.linkLabel}
                      className={`inline-flex hover:text-foreground ${r.dim ? "text-muted/50" : "text-muted"}`}
                    >
                      {r.mark}
                    </a>
                  </Tip>
                  {/* 比例條：左段第一隊、右段第二隊，只有領先段上色。 */}
                  <span className="flex h-1 w-full gap-0.5" aria-hidden="true">
                    <span
                      className={`bar-grad h-full rounded-full ${leader === 0 ? "bg-foreground/70" : "bg-muted/40"}`}
                      style={{ width: `${pct[0]}%` }}
                    />
                    <span
                      className={`bar-grad-rev h-full rounded-full ${leader === 1 ? "bg-foreground/70" : "bg-muted/40"}`}
                      style={{ width: `${pct[1]}%` }}
                    />
                  </span>
                </span>
                <Side pct={pct[1]} payout={r.payouts[1]} lead={leader === 1} align="right" />
              </li>
            );
          })}
        </ul>
        {history && market && <Trend item={item} market={market} points={history} />}
      </div>
    </section>
  );
}

/** 縮小的 Polymarket 勝率走勢：第一隊與第二隊兩條線，領先方白色、落後方灰色。 */
function Trend({
  item,
  market,
  points,
}: {
  item: LiveScheduleItem;
  market: LiveMarketOdds;
  points: Array<[number, number]>;
}) {
  const t0 = points[0][0];
  const t1 = points.at(-1)![0];
  const span = Math.max(t1 - t0, 1);
  const x = (t: number) => ((t - t0) / span) * W;
  const y = (p: number) => (1 - p) * H;
  const line = (team: 0 | 1) =>
    points.map(([t, p]) => `${x(t).toFixed(1)},${y(team === 0 ? p : 1 - p).toFixed(1)}`).join(" ");
  const leader = market.probabilities[0] >= market.probabilities[1] ? 0 : 1;
  const fade = (i: 0 | 1) => `trend-${item.eventId}-${i}`;
  return (
    <figure className="mt-4 border-t border-border/60 pt-3">
      <Tip
        label={`Polymarket 勝率走勢（每 10 分鐘一點）：${item.teams[0].name} 與 ${item.teams[1].name}，${formatDateTime(new Date(t0).toISOString())} 至 ${formatDateTime(new Date(t1).toISOString())}`}
        mode="float"
        className="!flex w-full"
      >
        <svg
          viewBox={`0 0 ${W} ${H}`}
          preserveAspectRatio="none"
          className="h-14 w-full overflow-visible"
          role="img"
          aria-label="Polymarket 勝率走勢"
        >
          <defs>
            <LineFade
              id={fade(0)}
              color={leader === 0 ? "var(--foreground)" : "var(--muted)"}
              x1={0}
              x2={W}
            />
            <LineFade
              id={fade(1)}
              color={leader === 1 ? "var(--foreground)" : "var(--muted)"}
              x1={0}
              x2={W}
            />
          </defs>
          <line
            x1={0}
            x2={W}
            y1={y(0.5)}
            y2={y(0.5)}
            className="stroke-border"
            strokeDasharray="2 3"
            vectorEffect="non-scaling-stroke"
          />
          {(leader === 0 ? ([1, 0] as const) : ([0, 1] as const)).map((i) => (
            <polyline
              key={i}
              points={line(i)}
              fill="none"
              stroke={`url(#${fade(i)})`}
              strokeWidth={leader === i ? 1.5 : 1.2}
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
          ))}
        </svg>
      </Tip>
      <figcaption className="mt-1 flex justify-between text-[11px] text-muted tabular-nums">
        <span>{formatDateTime(new Date(t0).toISOString())}</span>
        <Tip label={`交易量 $${Math.round(market.volume).toLocaleString("en-US")}`} mode="float">
          <span>{compactUsd(market.volume)}</span>
        </Tip>
        <span>{formatDateTime(new Date(t1).toISOString())}</span>
      </figcaption>
    </figure>
  );
}

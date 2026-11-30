import { LineFade } from "@/features/common/line-fade";
import { NoteTip, Tip, InfoTip } from "@/features/common/tip";
import { formatDateTime } from "@/lib/format";
import { httpsImage, type LiveScheduleItem } from "@/lib/live/live-game";
import {
  MARKET_CHART_LEAD_MS,
  type MarketGameWindow,
  type MarketHistory,
  type MarketPoint,
} from "@/lib/live/market-timeline";
import type { LiveBilibiliGuess } from "@/server/services/predict/bilibili-guess-service";
import type { LiveBookmakerOdds } from "@/server/services/predict/bookmaker-odds-service";
import type { LiveKalshiOdds } from "@/server/services/predict/kalshi-service";
import { PredictionCard } from "./prediction-card";
import { LiveTeamLogo } from "./team-logo";
import { Missing } from "@/features/common/missing";

const W = 640;
const H = 140;
const iso = (ms: number) => new Date(ms).toISOString();

/** 走勢圖畫到最後一局結束後多久（使用者 2026-11-06）：結算後幾乎是平線，只會壓縮比賽期間。 */
const CHART_TAIL_MS = 30 * 60_000;

/** 走勢圖：每局標出開始到結束的區間；賽前一天的數字在下方表格。 */
function Chart({
  item,
  history,
  windows,
  scheduledMs,
}: {
  item: LiveScheduleItem;
  history: MarketHistory;
  windows: readonly MarketGameWindow[];
  scheduledMs: number;
}) {
  const from = scheduledMs - MARKET_CHART_LEAD_MS;
  const lastEnd = windows.at(-1)?.endMs;
  const to = lastEnd === undefined ? Infinity : lastEnd + CHART_TAIL_MS;
  const shown = history.filter(([t]) => t >= from && t <= to);
  if (shown.length < 2) return null;
  const t0 = shown[0]![0];
  const t1 = shown.at(-1)![0];
  const span = Math.max(t1 - t0, 1);
  const x = (t: number) => ((t - t0) / span) * W;
  const y = (p: number) => (1 - p) * H;
  const leader = shown.at(-1)![1] >= 0.5 ? 0 : 1;
  const fade = (i: 0 | 1) => `market-${item.eventId}-${i}`;
  const line = (team: 0 | 1) =>
    shown.map(([t, p]) => `${x(t).toFixed(1)},${y(team === 0 ? p : 1 - p).toFixed(1)}`).join(" ");
  return (
    <figure>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        preserveAspectRatio="none"
        className="h-36 w-full overflow-visible"
        role="img"
        aria-label={`Polymarket 勝率走勢：${item.teams[0].name} 與 ${item.teams[1].name}`}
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
        {windows.map((w) => (
          <rect
            key={w.number}
            x={x(w.startMs)}
            width={Math.max(x(w.endMs) - x(w.startMs), 1)}
            y={0}
            height={H}
            className="fill-foreground/6"
          />
        ))}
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
      {/* 局數標籤用 HTML 疊在區間上方：SVG 非等比例拉伸，文字放在裡面會變形。 */}
      <div className="relative mt-1 h-4 text-[11px] text-muted tabular-nums">
        {windows.map((w) => (
          <span
            key={w.number}
            className="absolute -translate-x-1/2"
            style={{ left: `${(x((w.startMs + w.endMs) / 2) / W) * 100}%` }}
          >
            G{w.number}
          </span>
        ))}
      </div>
      <figcaption className="flex justify-between text-[11px] text-muted tabular-nums">
        <span>{formatDateTime(iso(t0))}</span>
        <span>{formatDateTime(iso(t1))}</span>
      </figcaption>
    </figure>
  );
}

/**
 * Odds 分頁（使用者 2026-11-06）：盤口隨比賽變化的完整紀錄。上面是走勢圖，下面是各時間點的勝率
 * （左右鏡像、比例條只有領先段上色，同預測卡）；有歷史的只有 Polymarket，其他來源是單次快照，分開放並標明。
 */
export function MarketTimelineView({
  item,
  history,
  windows,
  points,
  scheduledMs,
  kalshi,
  bookmaker,
  bilibili,
}: {
  item: LiveScheduleItem;
  history: MarketHistory;
  windows: readonly MarketGameWindow[];
  points: readonly MarketPoint[];
  scheduledMs: number;
  kalshi: LiveKalshiOdds | null;
  bookmaker: LiveBookmakerOdds | null;
  bilibili: LiveBilibiliGuess | null;
}) {
  const hasSnapshots = !!(kalshi || bookmaker || bilibili);
  return (
    <div className="mt-4 space-y-6">
      {points.length > 0 ? (
        <section aria-label="盤口時間軸" className="space-y-4 rounded-xl bg-surface p-4">
          <p className="flex items-center gap-2 text-xs text-muted">
            <span className="bp-label">Polymarket</span>
            <InfoTip label="系列賽勝負盤的價格歷史，每 10 分鐘一點。每局開始與結束由局內資料推算（最後畫面時間 − 已進行時間，暫停不計），是近似值。開始前取該時間之前最後一筆，結束後取之後第一筆。資料模式：歷史；不納入模型。" />
          </p>
          <Chart item={item} history={history} windows={windows} scheduledMs={scheduledMs} />
          <div>
            <div className="grid grid-cols-[6rem_3rem_minmax(0,1fr)_3rem_3rem] items-center justify-items-center gap-x-3 pb-2 text-[11px] text-muted">
              <span />
              <LiveTeamLogo src={httpsImage(item.teams[0].image)} size={18} />
              <span />
              <LiveTeamLogo src={httpsImage(item.teams[1].image)} size={18} />
              <Tip
                label={`和上一個時間點比，${item.teams[0].name} 的勝率變化（百分點）`}
                mode="float"
              >
                <span>Change</span>
              </Tip>
            </div>
            <ul className="divide-y divide-border/40">
              {points.map((p, i) => {
                const first = Math.round(p.probability * 100);
                const pct = [first, 100 - first];
                const leader = pct[0] === pct[1] ? -1 : pct[0] > pct[1] ? 0 : 1;
                const prev = i > 0 ? Math.round(points[i - 1]!.probability * 100) : null;
                const change = prev === null ? null : first - prev;
                return (
                  <li
                    key={p.key}
                    className="grid grid-cols-[6rem_3rem_minmax(0,1fr)_3rem_3rem] items-center justify-items-center gap-x-3 py-2"
                  >
                    <Tip
                      label={`Polymarket 在 ${formatDateTime(iso(p.at))} 的價格`}
                      mode="float"
                      className="justify-self-start"
                    >
                      <span
                        className={`text-xs ${p.phase === "after" ? "text-muted" : "text-foreground/85"}`}
                      >
                        {p.label}
                      </span>
                    </Tip>
                    <span
                      className={`text-sm tabular-nums ${leader === 0 ? "font-bold text-foreground" : "text-muted"}`}
                    >
                      {pct[0]}%
                    </span>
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
                    <span
                      className={`text-sm tabular-nums ${leader === 1 ? "font-bold text-foreground" : "text-muted"}`}
                    >
                      {pct[1]}%
                    </span>
                    <span
                      className={`text-xs tabular-nums ${!change ? "text-muted" : change > 0 ? "text-win" : "text-loss"}`}
                    >
                      {change === null ? <Missing /> : change > 0 ? `+${change}` : change}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        </section>
      ) : (
        <p className="flex items-center gap-2 rounded-xl bg-surface p-6 text-sm text-muted">
          No market history
          <NoteTip label="這場的存檔沒有 Polymarket 價格歷史，無法回推各時間點。" />
        </p>
      )}
      {hasSnapshots && (
        <div className="max-w-md">
          <PredictionCard
            item={item}
            market={null}
            kalshi={kalshi}
            bookmaker={bookmaker}
            bilibili={bilibili}
            point={{
              label: "Snapshot",
              tip: "這些來源只有存檔時的單次快照，不是某個固定時間點；取得時間在各來源的說明裡（滑到來源圖示）",
            }}
          />
        </div>
      )}
    </div>
  );
}

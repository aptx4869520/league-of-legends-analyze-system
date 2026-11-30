import { RecordText } from "@/features/common/record-text";
import Link from "next/link";
import type { SeriesView, Team } from "@/lib/domain/esports";
import {
  edgePath,
  FLOW_CARD_HEIGHT,
  layoutFlow,
  layoutSwiss,
  SWISS_METRICS,
  type GraphEdge,
  type SwissNode,
} from "@/lib/esports/stage-graph";
import { formatDateTime } from "@/lib/format";
import { TeamLogoLink, TeamMark } from "./team-mark";
import { Missing } from "@/features/common/missing";

function Edges({ edges, width, height }: { edges: GraphEdge[]; width: number; height: number }) {
  return (
    <svg
      aria-hidden="true"
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 h-full w-full"
      fill="none"
    >
      {edges.map((e, i) => (
        <path
          key={i}
          d={edgePath(e)}
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
          strokeDasharray={e.kind === "lose" ? "3 3" : undefined}
          className={
            e.kind === "win"
              ? "stroke-foreground/45"
              : e.kind === "lose"
                ? "stroke-muted/50"
                : "stroke-border"
          }
        />
      ))}
    </svg>
  );
}

/** 版面座標換成百分比：寬螢幕時欄與間距一起伸展，高度維持固定。 */
const pct = (value: number, total: number) => `${(value / total) * 100}%`;

const winnerSide = (s: SeriesView) =>
  s.status === "completed" && s.team1Score !== null && s.team2Score !== null
    ? s.team1Score > s.team2Score
      ? 1
      : s.team2Score > s.team1Score
        ? 2
        : null
    : null;

/**
 * 瑞士輪（使用者 2026-11-06，參考官方樹狀圖）：依戰績分組，0-0 → 1-0／0-1 → … → 晉級／淘汰。
 * 最窄 872px（兩欄版面的主欄在 1280 寬是 920px，放得下），比這寬就跟著伸展，字級也放大（使用者 2026-11-06）。
 */
export function SwissBoard({
  columns,
  teams,
}: {
  columns: SwissNode<SeriesView>[][];
  teams: Map<string, Team>;
}) {
  const layout = layoutSwiss(columns);
  const { width, header, row } = SWISS_METRICS;
  return (
    <div className="@container overflow-x-auto pb-2">
      <div
        role="group"
        aria-label="瑞士輪"
        className="relative w-full"
        style={{ minWidth: layout.width, height: layout.height }}
      >
        <Edges edges={layout.edges} width={layout.width} height={layout.height} />
        {layout.boxes.map(({ node, x, y, height }) => (
          <div
            key={`${x}-${node.key}`}
            className="motion-rise absolute overflow-hidden rounded-md bg-surface"
            style={{
              left: pct(x, layout.width),
              top: y,
              width: pct(width, layout.width),
              height,
            }}
          >
            {node.kind === "pool" ? (
              <>
                <p
                  className="flex items-center justify-between border-b border-border bg-surface-raised px-1.5 text-[10px] text-muted"
                  style={{ height: header }}
                >
                  <span>Bo{node.matches[0]?.bestOf}</span>
                  <span className="text-xs font-semibold text-foreground tabular-nums">
                    <RecordText wins={node.wins} losses={node.losses} />
                  </span>
                  <span className="invisible">Bo{node.matches[0]?.bestOf}</span>
                </p>
                {node.matches.map((s) => (
                  <SwissRow key={s.id} series={s} height={row} />
                ))}
              </>
            ) : (
              <>
                <p
                  className={`flex items-center justify-between border-b border-border px-1.5 text-[10px] ${
                    node.kind === "advance"
                      ? "bg-accent/15 font-semibold text-accent"
                      : "bg-surface-raised text-muted"
                  }`}
                  style={{ height: header }}
                >
                  {node.kind === "advance" ? "Advances" : "Eliminated"}
                  <span className="text-xs tabular-nums">
                    <RecordText wins={node.wins} losses={node.losses} />
                  </span>
                </p>
                <span
                  className={`flex items-center justify-center gap-3 ${node.kind === "eliminate" ? "opacity-60" : ""}`}
                  style={{ height: row }}
                >
                  {node.teamIds.map((id) => (
                    <TeamLogoLink key={id} team={teams.get(id) ?? null} size={20} />
                  ))}
                </span>
              </>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

function SwissRow({ series, height }: { series: SeriesView; height: number }) {
  const w = winnerSide(series);
  const side = (team: Team | null, won: boolean, lost: boolean, reverse: boolean) => (
    <span
      className={`flex min-w-0 items-center gap-[3px] ${reverse ? "flex-row-reverse" : ""} ${lost ? "text-muted opacity-60" : ""} ${won ? "font-semibold" : ""}`}
    >
      <TeamMark team={team} size={14} />
      <span className="truncate">{team?.code ?? "TBD"}</span>
    </span>
  );
  return (
    <Link
      href={`/series/${series.id}`}
      title={formatDateTime(series.scheduledAt)}
      className="hover-glow grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-0.5 border-t border-border/50 px-[3px] text-[10px] first-of-type:border-t-0 @min-[1040px]:px-1.5 @min-[1040px]:text-xs"
      style={{ height }}
    >
      {side(series.team1, w === 1, w === 2, false)}
      <span className="text-muted tabular-nums">
        {series.team1Score ?? <Missing inline />}-{series.team2Score ?? <Missing inline />}
      </span>
      {side(series.team2, w === 2, w === 1, true)}
    </Link>
  );
}

/**
 * 入圍賽與雙敗賽的樹狀圖：線是由「同一隊的下一場」推算的實際路徑，實線是勝隊、虛線是敗隊。
 * 回傳 null 表示這些比賽之間沒有任何連線（交給一般版面）。
 */
export function FlowBoard({ series }: { series: SeriesView[] }) {
  const wide = { width: 176, gapX: 44, gapY: 14 };
  // 六欄（MSI 雙敗）剛好放進三欄版面的主欄。
  const narrow = { width: 112, gapX: 20, gapY: 12 };
  const first = layoutFlow(series, wide);
  const metrics = first.width > 776 ? narrow : wide;
  const layout = metrics === wide ? first : layoutFlow(series, narrow);
  if (layout.edges.length === 0) return null;
  return (
    <div className="overflow-x-auto pb-2">
      <div
        role="group"
        aria-label="樹狀圖"
        className="relative w-full"
        style={{ minWidth: layout.width, maxWidth: layout.width * 1.6, height: layout.height }}
      >
        <Edges edges={layout.edges} width={layout.width} height={layout.height} />
        {layout.boxes.map(({ node: s, x, y }) => (
          <FlowCard
            key={s.id}
            series={s}
            style={{
              left: pct(x, layout.width),
              top: y,
              width: pct(metrics.width, layout.width),
              height: FLOW_CARD_HEIGHT,
            }}
          />
        ))}
      </div>
    </div>
  );
}

function FlowCard({ series, style }: { series: SeriesView; style: React.CSSProperties }) {
  const w = winnerSide(series);
  const side = (team: Team | null, score: number | null, won: boolean, lost: boolean) => (
    <span
      className={`flex h-7 items-center gap-2 px-2 text-sm ${won ? "bg-surface-raised font-semibold" : lost ? "text-muted" : ""}`}
    >
      <TeamMark team={team} size={18} />
      <span className="min-w-0 flex-1 truncate">{team?.code ?? "TBD"}</span>
      <span className="tabular-nums">{score ?? <Missing />}</span>
    </span>
  );
  return (
    <div className="motion-rise absolute" style={style}>
      <p className="mb-0.5 h-5 truncate text-[11px] leading-5 text-muted tabular-nums">
        {formatDateTime(series.scheduledAt)}
      </p>
      <Link
        href={`/series/${series.id}`}
        aria-label={`${series.team1?.name ?? "TBD"} 對 ${series.team2?.name ?? "TBD"}：系列賽頁`}
        className="hover-glow block divide-y divide-border overflow-hidden rounded-md bg-surface"
      >
        {side(series.team1, series.team1Score, w === 1, w === 2)}
        {side(series.team2, series.team2Score, w === 2, w === 1)}
      </Link>
    </div>
  );
}

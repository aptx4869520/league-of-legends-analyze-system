import Link from "next/link";
import type { SeriesView, Team } from "@/lib/domain/esports";
import type { BracketColumn } from "@/lib/esports/bracket";
import { formatDateTime } from "@/lib/format";
import { TeamLogoLink } from "./team-mark";
import { Missing } from "@/features/common/missing";

/**
 * 對戰樹（賽事總覽，參考 Sheep Tournament）。
 * 各欄等高、場次平均分布；本欄 2 場對下一欄 1 場時畫「]」形連接線。
 * 連接線只表示版面上的晉級關係，資料未記錄實際晉級來源（見 lib/esports/bracket.ts）。
 */
export function Bracket({ columns }: { columns: BracketColumn<SeriesView>[] }) {
  return (
    <div className="overflow-x-auto pb-2">
      <div
        className="grid min-w-max gap-10"
        style={{ gridTemplateColumns: `repeat(${columns.length}, 13.5rem)` }}
      >
        {columns.map((col, ci) => (
          <section key={col.stage} aria-label={col.stage} className="flex flex-col">
            {/* 賽段名稱「階段 · 輪次」只顯示輪次（例如 Main Event · Quarterfinals → Quarterfinals）。 */}
            <h3 className="mb-3 text-xs tracking-wide text-muted uppercase" title={col.stage}>
              {col.stage.split(" · ").at(-1)}
            </h3>
            <div className="flex flex-1 flex-col">
              {col.feedsNext
                ? pairs(col.matches).map((pair, pi) => (
                    <div key={pi} className="relative flex flex-1 flex-col">
                      {pair.map((s, k) => (
                        <div key={s.id} className="flex flex-1 items-center py-1.5">
                          <MatchCard series={s} index={ci * 4 + pi * 2 + k} />
                        </div>
                      ))}
                      {pair.length === 2 && (
                        <span
                          aria-hidden="true"
                          className="absolute top-1/4 -right-5 bottom-1/4 w-5 rounded-r border-y border-r border-border"
                        >
                          <span className="absolute top-1/2 left-full h-px w-5 bg-border" />
                        </span>
                      )}
                    </div>
                  ))
                : col.matches.map((s, k) => (
                    <div key={s.id} className="flex flex-1 items-center py-1.5">
                      <MatchCard series={s} index={ci * 4 + k} />
                    </div>
                  ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

/**
 * 入圍賽、瑞士輪、小組賽（使用者 2026-11-06）：沒有晉級連接線，每輪一欄、由上往下排。
 * 只有一個賽段時（例如 EWC 的 Group Stage 20 場）自動換欄，不拉成一條長欄。
 */
export function StageBoard({ columns }: { columns: BracketColumn<SeriesView>[] }) {
  if (columns.length === 1) {
    return (
      <div className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-x-4 gap-y-3">
        {columns[0].matches.map((s, k) => (
          <MatchCard key={s.id} series={s} index={k} />
        ))}
      </div>
    );
  }
  return (
    <div className="overflow-x-auto pb-2">
      <div
        className="grid gap-3"
        style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(8.5rem, 1fr))` }}
      >
        {columns.map((col, ci) => (
          <section key={col.stage} aria-label={col.stage}>
            <h3 className="mb-3 text-xs tracking-wide text-muted uppercase" title={col.stage}>
              {col.stage.split(" · ").at(-1)}
            </h3>
            <div className="space-y-3">
              {col.matches.map((s, k) => (
                <MatchCard key={s.id} series={s} index={ci * 4 + k} />
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}

function pairs<T>(list: T[]): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += 2) out.push(list.slice(i, i + 2));
  return out;
}

function MatchCard({ series, index }: { series: SeriesView; index: number }) {
  const scored = series.team1Score !== null && series.team2Score !== null;
  const winner =
    series.status === "completed" && scored
      ? series.team1Score! > series.team2Score!
        ? 1
        : 2
      : null;
  return (
    <div className="motion-rise w-full" style={{ "--i": index } as React.CSSProperties}>
      <p className="mb-1 text-xs text-muted tabular-nums">
        {formatDateTime(series.scheduledAt)}
        {series.status === "in_progress" && <span className="ml-1.5 text-loss">● Live</span>}
      </p>
      {/* 延伸連結：透明連結蓋住卡片（到系列賽頁），隊伍 Logo 另外連到隊伍頁；連結放最後，不影響 Side 的 first: 分隔線。 */}
      <div className="motion-lift relative block overflow-hidden rounded-md bg-surface hover-glow">
        <Side
          team={series.team1}
          score={series.team1Score}
          won={winner === 1}
          lost={winner === 2}
        />
        <Side
          team={series.team2}
          score={series.team2Score}
          won={winner === 2}
          lost={winner === 1}
        />
        <Link
          href={`/series/${series.id}`}
          aria-label={`${series.team1?.name ?? "TBD"} 對 ${series.team2?.name ?? "TBD"}：系列賽頁`}
          className="absolute inset-0 focus-visible:outline-none"
        />
      </div>
    </div>
  );
}

function Side({
  team,
  score,
  won,
  lost,
}: {
  team: Team | null;
  score: number | null;
  won: boolean;
  lost: boolean;
}) {
  return (
    <span
      className={`flex items-center gap-2 px-3 py-2 text-sm first:border-b first:border-border ${
        won ? "bg-surface-raised font-semibold" : lost ? "text-muted" : ""
      }`}
    >
      <TeamLogoLink team={team} size={20} />
      <span className="min-w-0 flex-1 truncate">{team?.code ?? "TBD"}</span>
      <span className="tabular-nums">{score ?? <Missing />}</span>
    </span>
  );
}

import Link from "next/link";
import type { SeriesView, Team } from "@/lib/domain/esports";
import { StatusBadge } from "@/features/common/data-mode-badge";
import { formatTime } from "@/lib/format";
import { TeamMark } from "./team-mark";

/** 比賽列（UI_DESIGN §5.1，參考 Sheep Matches）。 */
export function MatchRow({
  series,
  team1Probability = null,
}: {
  series: SeriesView;
  /** 模型估計的 team1 系列賽勝率；樣本不足或不適用時為 null（不顯示）。 */
  team1Probability?: number | null;
}) {
  const finished = series.status === "completed";
  const winner =
    finished && series.team1Score !== null && series.team2Score !== null
      ? series.team1Score > series.team2Score
        ? 1
        : 2
      : null;
  return (
    <Link
      href={`/series/${series.id}`}
      className={`block px-4 py-3 hover:bg-surface-raised ${
        series.status === "in_progress" ? "border-l-2 border-win" : "border-l-2 border-transparent"
      }`}
    >
      <div className="flex items-center justify-between gap-2 text-xs text-muted">
        <span className="flex items-center gap-2">
          <span className="tabular-nums text-foreground">{formatTime(series.scheduledAt)}</span>
          <StatusBadge status={series.status} dataMode={series.dataMode} />
        </span>
        <span>
          {series.competition.code}
          {series.stage && ` · ${series.stage}`} · BO{series.bestOf}
        </span>
      </div>
      <div className="mt-2 space-y-1.5">
        <TeamLine
          team={series.team1}
          score={series.team1Score}
          won={winner === 1}
          dim={winner === 2}
          probability={team1Probability}
        />
        <TeamLine
          team={series.team2}
          score={series.team2Score}
          won={winner === 2}
          dim={winner === 1}
          probability={team1Probability === null ? null : 1 - team1Probability}
        />
      </div>
    </Link>
  );
}

function TeamLine({
  team,
  score,
  won,
  dim,
  probability,
}: {
  team: Team | null;
  score: number | null;
  won: boolean;
  dim: boolean;
  probability: number | null;
}) {
  return (
    <div className={`flex items-center gap-3 ${dim ? "text-muted" : ""}`}>
      <TeamMark team={team} />
      <span className={`min-w-0 flex-1 truncate ${won ? "font-semibold" : ""}`}>
        {team ? team.name : "待定"}
      </span>
      <span className={`w-6 text-right tabular-nums ${won ? "font-semibold" : ""}`}>
        {score ?? "–"}
      </span>
      {probability !== null && (
        <span
          className={`w-14 text-right text-sm tabular-nums ${probability > 0.5 ? "font-semibold" : "text-muted"}`}
          title="模型估計的系列賽勝率，非預言"
        >
          {probability > 0.5 && <span aria-hidden="true">◂ </span>}
          {Math.round(probability * 100)}%<span className="sr-only">（模型估計勝率）</span>
        </span>
      )}
    </div>
  );
}

import Link from "next/link";
import type { SeriesView, Team } from "@/lib/domain/esports";
import { StatusBadge } from "@/features/common/data-mode-badge";
import { TeamMark } from "./team-mark";

const time = new Intl.DateTimeFormat("zh-TW", {
  timeZone: "Asia/Taipei",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** 比賽列（UI_DESIGN §5.1，參考 Sheep Matches）。 */
export function MatchRow({ series }: { series: SeriesView }) {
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
          <span className="tabular-nums text-foreground">
            {time.format(new Date(series.scheduledAt))}
          </span>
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
        />
        <TeamLine
          team={series.team2}
          score={series.team2Score}
          won={winner === 2}
          dim={winner === 1}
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
}: {
  team: Team | null;
  score: number | null;
  won: boolean;
  dim: boolean;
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
    </div>
  );
}

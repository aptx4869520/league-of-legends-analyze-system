import Link from "next/link";
import type { StandingRow } from "@/server/services/esports/schedule-service";
import { TeamMark } from "./team-mark";

export function StandingsTable({
  rows,
  highlightTeamId,
}: {
  rows: StandingRow[];
  highlightTeamId?: string;
}) {
  if (rows.length === 0) return <p className="text-sm text-muted">尚無已結束的系列賽。</p>;
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="text-xs text-muted">
          <th scope="col" className="w-6 pb-2 text-left font-normal">
            #
          </th>
          <th scope="col" className="pb-2 text-left font-normal">
            隊伍
          </th>
          <th scope="col" className="w-8 pb-2 text-right font-normal">
            勝
          </th>
          <th scope="col" className="w-8 pb-2 text-right font-normal">
            敗
          </th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, i) => (
          <tr
            key={r.team.id}
            aria-current={r.team.id === highlightTeamId ? "true" : undefined}
            className={`border-t border-border ${r.team.id === highlightTeamId ? "bg-surface-raised font-semibold" : ""}`}
          >
            <td className="py-2 tabular-nums text-muted">{i + 1}</td>
            <td className="py-2">
              <Link
                href={`/teams/${r.team.id}`}
                className="flex items-center gap-2 hover:underline"
              >
                <TeamMark team={r.team} size={20} />
                {r.team.code}
              </Link>
            </td>
            <td className="py-2 text-right tabular-nums text-win">{r.wins}</td>
            <td className="py-2 text-right tabular-nums text-loss">{r.losses}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

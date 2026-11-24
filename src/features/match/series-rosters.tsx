import Link from "next/link";
import { TeamMark } from "@/features/schedule/team-mark";
import { RosterCard, type RosterEntryView } from "@/features/team/roster-card";
import { ROLES, type Team } from "@/lib/domain/esports";

const order = (r: RosterEntryView) => {
  const i = ROLES.indexOf(r.role as (typeof ROLES)[number]);
  return i === -1 ? ROLES.length : i;
};

/**
 * 系列賽兩隊先發（使用者 2026-11-10：放在 Head to Head 下方，比照隊伍頁 Roster）。
 * 卡片和隊伍頁共用 RosterCard；左右鏡像（右隊由輔助排到上路），兩隊上路貼外側。
 */
export function SeriesRosters({
  team1,
  team2,
  roster1,
  roster2,
  ageOf,
  showGames = false,
}: {
  team1: Team;
  team2: Team;
  roster1: RosterEntryView[];
  roster2: RosterEntryView[];
  ageOf: (playerId: string) => number | null;
  /** 卡片多一行出場數（完整比對頁）。 */
  showGames?: boolean;
}) {
  const side = (team: Team, roster: RosterEntryView[], mirrored: boolean) => {
    const starters = roster
      .filter((r) => r.status === "starter")
      .sort((a, b) => order(a) - order(b));
    return (
      <div className="min-w-0">
        <Link
          href={`/teams/${team.id}`}
          className={`hover-glow mb-3 flex items-center gap-2 text-sm ${mirrored ? "lg:flex-row-reverse" : ""}`}
        >
          <TeamMark team={team} size={20} />
          <span className="truncate font-semibold">{team.name}</span>
        </Link>
        {starters.length === 0 ? (
          <p className="text-sm text-muted">沒有出場紀錄。</p>
        ) : (
          <ul className={`flex gap-2 *:min-w-0 *:flex-1 ${mirrored ? "lg:flex-row-reverse" : ""}`}>
            {starters.map((r) => (
              <RosterCard
                key={`${r.playerId}-${r.startDate}`}
                r={r}
                age={ageOf(r.playerId)}
                compact
                games={showGames}
              />
            ))}
          </ul>
        )}
      </div>
    );
  };
  return (
    <div className="grid gap-x-8 gap-y-6 lg:grid-cols-2">
      {side(team1, roster1, false)}
      {side(team2, roster2, true)}
    </div>
  );
}

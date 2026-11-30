/**
 * 各路線前五名（使用者 2026-11-26，原為前三，排行頁 Players 分頁右欄、賽區強度下面）：
 * 依選手評分，每條路線五人（跟著目前的賽區、年份篩選）；名次前三暗黃、第一名金色流光（topRankTone），
 * 評分用 Score 色階。伺服器端元件。
 */
import Link from "next/link";
import { RoleIcon } from "@/features/common/viz";
import { TeamMark } from "@/features/schedule/team-mark";
import type { Role, Team } from "@/lib/domain/esports";
import { scoreTone, topRankTone } from "@/lib/stats/metric-tone";
import { CoachHeadsetRole } from "@/features/common/icons";
import { Tip } from "@/features/common/tip";
import type { PlayerRankingRow } from "@/server/services/esports/player-rankings";

const ROLES: Role[] = ["top", "jungle", "mid", "bot", "support"];
const ROLE_LABEL: Record<Role, string> = {
  top: "Top",
  jungle: "Jungle",
  mid: "Mid",
  bot: "Bot",
  support: "Support",
};

export function RoleLeaders({
  rows,
  coaches = [],
}: {
  rows: PlayerRankingRow[];
  /** 國際分數最高的現役教練（topCoachesByIntlScore，使用者 2026-11-26 由國際賽勝率改），放在路線之後。 */
  coaches?: Array<{
    playerId: string;
    handle: string;
    team: Team | null;
    score: number;
    parts: Partial<Record<"F" | "M" | "W", number>>;
  }>;
}) {
  const groups = ROLES.map((role) => ({
    role,
    top: rows.filter((r) => r.role === role).slice(0, 5),
  })).filter((g) => g.top.length > 0);
  if (groups.length === 0) return null;
  return (
    <div className="divide-y divide-border/50 rounded-xl bg-surface px-4 py-1">
      {groups.map((g) => (
        <div key={g.role} className="py-3">
          {/* 路線標題與名單之間多留一點（使用者 2026-11-26）。 */}
          <p className="mb-3.5 flex items-center gap-1.5 text-sm text-muted">
            <RoleIcon role={g.role} size={15} />
            {ROLE_LABEL[g.role]}
          </p>
          <ol className="space-y-1.5">
            {g.top.map((r, i) => (
              <li key={r.playerId} className="flex items-center gap-2.5 text-[0.9375rem]">
                <span className={`w-3.5 text-sm font-semibold tabular-nums ${topRankTone(i + 1)}`}>
                  {i + 1}
                </span>
                <TeamMark team={r.team} size={18} />
                <Link
                  href={`/players/${r.playerId}`}
                  className="min-w-0 flex-1 truncate hover:text-accent"
                >
                  {r.handle}
                </Link>
                <span className={`text-sm font-semibold tabular-nums ${scoreTone(r.base)}`}>
                  {r.base.toFixed(1)}
                </span>
              </li>
            ))}
          </ol>
        </div>
      ))}
      {coaches.length > 0 && (
        <div className="py-3">
          <p className="mb-3.5 flex items-center gap-1.5 text-sm text-muted">
            <CoachHeadsetRole size={15} aria-hidden="true" />
            Coach
          </p>
          <ol className="space-y-1.5">
            {coaches.map((c, i) => {
              const parts = (
                [
                  ["F", "FST"],
                  ["M", "MSI"],
                  ["W", "WLD"],
                ] as const
              )
                .flatMap(([k, label]) =>
                  c.parts[k] !== undefined ? [`${label} ${c.parts[k]!.toFixed(1)}`] : [],
                )
                .join("、");
              return (
                <li key={c.playerId} className="flex items-center gap-2.5 text-[0.9375rem]">
                  <span
                    className={`w-3.5 text-sm font-semibold tabular-nums ${topRankTone(i + 1)}`}
                  >
                    {i + 1}
                  </span>
                  <TeamMark team={c.team} size={18} />
                  <Link
                    href={`/players/${c.playerId}`}
                    className="min-w-0 flex-1 truncate hover:text-accent"
                  >
                    {c.handle}
                  </Link>
                  <Tip
                    label={`國際分數 ${c.score.toFixed(1)}：教練評分裡國際賽賽段依權重加權（${parts}），主教練時期全額、其他教練算一半`}
                    mode="float"
                  >
                    <span className={`text-sm font-semibold tabular-nums ${scoreTone(c.score)}`}>
                      {c.score.toFixed(1)}
                    </span>
                  </Tip>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </div>
  );
}

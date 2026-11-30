/**
 * 排行頁 Teams 分頁右欄的隊伍前五（使用者 2026-11-26）：戰隊評分前五、單局勝率前五，
 * 樣式同 Players 分頁的各路前五（名次前三暗黃、第一名金色流光）。伺服器端元件。
 */
import Link from "next/link";
import { Tip } from "@/features/common/tip";
import { TeamMark } from "@/features/schedule/team-mark";
import type { Team } from "@/lib/domain/esports";
import { topRankTone } from "@/lib/stats/metric-tone";

export interface TeamLeader {
  key: string;
  team: Team | null;
  name: string;
  value: string;
  /** 數字的顏色 class。 */
  tone: string;
  tip: string;
}

export function TeamLeaders({ items }: { items: TeamLeader[] }) {
  if (items.length === 0) return null;
  return (
    <ol className="space-y-1.5 rounded-xl bg-surface px-4 py-3">
      {items.map((t, i) => {
        const name = <span className="min-w-0 flex-1 truncate">{t.name}</span>;
        return (
          <li key={t.key} className="flex items-center gap-2.5 text-[0.9375rem]">
            <span className={`w-3.5 text-sm font-semibold tabular-nums ${topRankTone(i + 1)}`}>
              {i + 1}
            </span>
            <TeamMark team={t.team} size={18} />
            {t.team ? (
              <Link href={`/teams/${t.team.id}`} className="flex min-w-0 flex-1 hover:text-accent">
                {name}
              </Link>
            ) : (
              name
            )}
            <Tip label={t.tip} mode="float" align="right">
              <span className={`text-sm font-semibold tabular-nums ${t.tone}`}>{t.value}</span>
            </Tip>
          </li>
        );
      })}
    </ol>
  );
}

import Link from "next/link";
import { PlayerPhoto } from "@/features/common/player-photo";
import { RoleBadge } from "@/features/common/viz";
import { formatKda } from "@/lib/stats/kda";
import type { TeamService } from "@/server/services/esports/team-service";

export type RosterEntryView = NonNullable<ReturnType<TeamService["profile"]>>["roster"][number];

// 先發固定五人一排（sm 以上 5 欄）；卡片內容隨欄寬縮放。
export const ROSTER_GRID = "grid grid-cols-2 gap-2 sm:grid-cols-5";

/**
 * 現役名單：去背照直接放在頁面上、底部淡出，不做成卡片（使用者 2026-11-05，比照選手頁 Teammates）；
 * 名字在照片下方，再下一列年齡、KDA、局數（數字亮、單位暗，隨賽事分段篩選）。
 */
export function RosterCard({
  r,
  age,
  compact = false,
  games = false,
  dimKda = false,
  hideRole = false,
}: {
  r: RosterEntryView;
  age: number | null;
  /** 窄卡（系列賽頁一排十張）：只留 KDA，年齡與局數懸停名字時看。 */
  compact?: boolean;
  /** 精簡卡片在 KDA 下方另起一行顯示出場數（比對頁，使用者 2026-11-10：數據要保留）。 */
  games?: boolean;
  /** 同位置比較時 KDA 較低的一方：KDA 數字轉灰（比對頁上下排列，ADR-343）。 */
  dimKda?: boolean;
  /** 不顯示左上角路線（比對頁上下排列：中間已有一列路線圖示，ADR-344）。 */
  hideRole?: boolean;
}) {
  return (
    <li>
      <Link href={`/players/${r.playerId}`} className="group flex h-full flex-col text-center">
        <span className="relative block aspect-[4/5] overflow-hidden">
          {/* !important 蓋過照片元件的固定尺寸與圓形裁切，改成滿版。 */}
          <PlayerPhoto
            playerId={r.playerId}
            size={128}
            cutout
            className="!h-full !w-full !rounded-none !bg-transparent object-cover object-top [mask-image:linear-gradient(to_bottom,black_72%,transparent)] transition group-hover:scale-105"
          />
          {!hideRole && (
            <span className="absolute top-2 left-2">
              <RoleBadge role={r.role} size={16} lang="en" />
            </span>
          )}
        </span>
        <span
          className="mt-1 truncate px-2 font-semibold transition-colors group-hover:text-warn"
          title={
            compact
              ? `${r.player.handle} · ${age !== null ? `${age} y · ` : ""}${r.games} G`
              : r.player.handle
          }
        >
          {r.player.handle}
        </span>
        <span className="mt-1 flex justify-center gap-x-3 text-[0.625rem] whitespace-nowrap text-muted tabular-nums">
          {!compact && age !== null && (
            <span>
              <span className="text-xs font-semibold text-foreground">{age}</span> y
            </span>
          )}
          <span>
            <span className={`text-xs font-semibold ${dimKda ? "text-muted" : "text-foreground"}`}>
              {r.kda.ratio === null ? "—" : formatKda(r.kda.ratio, 2)}
            </span>{" "}
            KDA
          </span>
          {!compact && (
            <span>
              <span className="text-xs font-semibold text-foreground">{r.games}</span> G
            </span>
          )}
        </span>
        {compact && games && (
          <span className="mt-0.5 text-[0.625rem] whitespace-nowrap text-muted tabular-nums">
            <span className="text-xs font-semibold text-foreground">{r.games}</span> G
          </span>
        )}
      </Link>
    </li>
  );
}

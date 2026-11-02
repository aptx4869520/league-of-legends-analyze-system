import type { Team } from "@/lib/domain/esports";

/** 隊伍標誌位置；目前一律顯示縮寫方塊（不抓取他站 logo，ADR-014）。 */
export function TeamMark({ team, size = 24 }: { team: Team | null; size?: number }) {
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center rounded bg-surface-raised text-[0.6rem] font-bold text-muted"
      style={{ width: size, height: size }}
    >
      {team ? team.code.slice(0, 3) : "?"}
    </span>
  );
}

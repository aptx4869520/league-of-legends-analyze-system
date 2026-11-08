import Link from "next/link";
import type { Team } from "@/lib/domain/esports";
import { AdaptiveLogo } from "@/features/common/adaptive-logo";
import { teamLogoSrc } from "@/server/services/media/media-service";

/**
 * 隊伍標誌：有 Logo（Leaguepedia 縮圖，npm run sync:media，ADR-025）時顯示圖片，否則顯示縮寫方塊。
 * 伺服器元件：從本機媒體索引查路徑。
 */
export function TeamMark({
  team,
  size = 24,
  lit = false,
}: {
  team: Team | null;
  size?: number;
  /** 立體光影（大圖用，例如系列賽頁看板）。 */
  lit?: boolean;
}) {
  const src = team ? teamLogoSrc(team.id) : null;
  // 深色單色 Logo 在用戶端轉成淺灰剪影（AdaptiveLogo，使用者 2026-11-05）。
  if (src) return <AdaptiveLogo src={src} size={size} lit={lit} />;
  // 隊伍未定：虛線細圈加問號，不放底色（使用者 2026-11-06）。
  if (!team)
    return (
      <svg
        aria-hidden="true"
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="shrink-0 text-muted"
      >
        <circle cx="12" cy="12" r="9.5" strokeWidth="1" strokeDasharray="2 3" opacity="0.55" />
        <path d="M9.6 9.4a2.5 2.5 0 0 1 4.8.8c0 1.6-2.4 2-2.4 3.5" strokeWidth="1.4" />
        <path d="M12 16.6h.01" strokeWidth="1.8" />
      </svg>
    );
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center rounded bg-surface-raised text-[0.6rem] font-bold text-muted"
      style={{ width: size, height: size }}
    >
      {team.code.slice(0, 3)}
    </span>
  );
}

/**
 * 可點的隊伍標誌：連到隊伍頁。用在整列本身也是連結的地方（比賽列、對戰圖）時，
 * 外層要改成「延伸連結」（透明連結蓋住整列），這裡用 relative z-10 疊在上層，避免連結包連結。
 */
export function TeamLogoLink({
  team,
  size = 24,
  lit = false,
}: {
  team: Team | null;
  size?: number;
  lit?: boolean;
}) {
  if (!team) return <TeamMark team={team} size={size} />;
  return (
    <Link
      href={`/teams/${team.id}`}
      aria-label={`${team.name}：隊伍頁`}
      className="relative z-10 inline-flex shrink-0 rounded-sm hover:opacity-80 focus-visible:opacity-80 focus-visible:outline-none"
    >
      <TeamMark team={team} size={size} lit={lit} />
    </Link>
  );
}

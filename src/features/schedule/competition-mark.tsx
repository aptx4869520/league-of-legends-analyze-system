import type { Competition } from "@/lib/domain/esports";
import { AdaptiveLogo } from "@/features/common/adaptive-logo";
import { EventLaurel } from "@/features/common/icons";
import { competitionLogoSrc } from "@/server/services/media/competition-logos";

/**
 * 賽事標誌：有 Logo（lolesports，npm run sync:logos）時顯示圖片，否則顯示通用賽事圖示（桂冠，使用者 2026-11-25）。
 * 伺服器元件：從本機媒體索引查路徑。
 */
export function CompetitionMark({
  competition,
  size = 20,
}: {
  competition: Pick<Competition, "id">;
  size?: number;
}) {
  const src = competitionLogoSrc(competition.id);
  if (!src) return <EventLaurel size={size} aria-hidden="true" className="shrink-0 text-muted" />;
  // 單色賽事 Logo（Demacia Cup、LCK Season Opening…）和背景同色時轉剪影，同隊伍 Logo（使用者 2026-11-25）。
  return <AdaptiveLogo src={src} size={size} />;
}

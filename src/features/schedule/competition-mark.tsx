import type { Competition } from "@/lib/domain/esports";
import { Trophy } from "@/features/common/icons";
import { competitionLogoSrc } from "@/server/services/media/competition-logos";

/**
 * 賽事標誌：有 Logo（lolesports，npm run sync:logos）時顯示圖片，否則顯示獎盃圖示。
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
  if (!src) return <Trophy size={size} aria-hidden="true" className="shrink-0 text-muted" />;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- 本機小縮圖，不需要 next/image 最佳化
    <img
      src={src}
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      loading="lazy"
      className="shrink-0 object-contain"
      style={{ width: size, height: size }}
    />
  );
}

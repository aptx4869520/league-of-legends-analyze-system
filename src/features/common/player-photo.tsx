import { playerPhotoSrc } from "@/server/services/media/media-service";
import { playerCutoutSrc } from "@/server/services/media/player-cutouts";

/**
 * 選手照片（Leaguepedia 縮圖，npm run sync:media 下載，ADR-025）；沒有照片時顯示剪影。
 * 伺服器元件：從本機媒體索引查路徑。
 */
export function PlayerPhoto({
  playerId,
  size = 56,
  height,
  shape = "circle",
  cutout = false,
  className = "",
}: {
  playerId: string;
  /** 寬度（圓形時也是高度）。 */
  size?: number;
  /** 方形照片的高度（選手頁看板、隊友卡片）；省略時與寬度相同。 */
  height?: number;
  shape?: "circle" | "rect";
  /** 優先用官網去背照（ADR-058，透明背景、不加底色）；沒有時退回 Leaguepedia 照片。 */
  cutout?: boolean;
  className?: string;
}) {
  const cut = cutout ? playerCutoutSrc(playerId) : null;
  const src = cut ?? playerPhotoSrc(playerId);
  const h = height ?? size;
  // 去背照不加圓框與底色，直接顯示人像（使用者 2026-11-05：選手不要再有一個圓圈）；只有一般照片才裁成圓形或圓角。
  // 要求去背照但官網沒有時（使用者 2026-11-06：還有很多圓形照），一般照片不裁圓，改四周柔和漸淡，接近去背的觀感。
  const soft = cutout && !cut;
  const round = cut || soft ? "" : shape === "circle" ? "rounded-full" : "rounded-lg";
  const fill = cut
    ? ""
    : soft
      ? "[mask-image:radial-gradient(ellipse_62%_70%_at_50%_42%,#000_45%,transparent_78%)]"
      : "bg-surface-raised";
  if (src) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- 本機小縮圖，不需要 next/image 最佳化
      <img
        src={src}
        alt=""
        width={size}
        height={h}
        loading="lazy"
        className={`shrink-0 ${round} ${fill} object-cover object-top ${className}`}
        style={{ width: size, height: h }}
      />
    );
  }
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 48 48"
      className={`shrink-0 text-surface-raised ${className}`}
      style={{ width: size, height: h }}
      fill="currentColor"
    >
      <circle cx="24" cy="17" r="9" />
      <path d="M6 44c0-10 8-16 18-16s18 6 18 16z" />
    </svg>
  );
}

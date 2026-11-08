import { localImage } from "@/lib/media/lolesports-image";
/** 即時分析用的隊伍小 Logo（lolesports 圖片）；沒有圖片時不佔位，只留隊名。 */
export function LiveTeamLogo({ src, size = 18 }: { src?: string | null; size?: number }) {
  const url = localImage(src);
  if (!url) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- lolesports 隊伍小圖
    <img
      src={url}
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      className="inline-block shrink-0 object-contain"
      style={{ width: size, height: size }}
    />
  );
}

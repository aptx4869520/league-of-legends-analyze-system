"use client";

import { useLogoColor } from "@/features/common/logo-glow";

/** 黑白 Logo 取不到主色時的中性光暈，與 LogoGlow 相同。 */
const NEUTRAL = "rgb(150 152 162)";

/** 排行榜的一列：把隊伍 Logo 主色交給 CSS，懸停時從 Logo 位置暈開並呼吸（.rank-row）。 */
export function RankRow({
  logo,
  search,
  glowAt,
  pinned = false,
  className = "",
  children,
}: {
  /** 只傳本站的 Logo：外部圖片會汙染 canvas，取不到顏色。 */
  logo: string | null;
  /** 排行頁搜尋用的文字（data-team-search）；數據表等不需要搜尋的地方省略。 */
  search?: string;
  /** 光暈中心離列左緣的距離（Logo 的位置），預設 6.5rem（排行頁）。 */
  glowAt?: string;
  /** 固定亮著（戰績表標示本隊，使用者 2026-11-26：底色和表頭一樣容易混淆，改用隊伍色光暈）。 */
  pinned?: boolean;
  className?: string;
  children: React.ReactNode;
}) {
  const found = useLogoColor(logo);
  const color = logo ? found : null;
  return (
    <tr
      data-team-search={search}
      aria-current={pinned ? "true" : undefined}
      className={`rank-row group/rank border-t border-border/60 ${className}`}
      style={
        {
          ...(color === undefined ? {} : { "--team": color ?? NEUTRAL }),
          ...(glowAt ? { "--glow-shape": `ellipse 44rem 1.8rem at ${glowAt} 50%` } : {}),
          ...(pinned ? { "--rank-glow": "24%" } : {}),
        } as React.CSSProperties
      }
    >
      {children}
    </tr>
  );
}

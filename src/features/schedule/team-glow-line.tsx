"use client";

import { useLogoColor } from "@/features/common/logo-glow";

/** 黑白 Logo 取不到主色時的中性光暈，與 LogoGlow 相同。 */
const NEUTRAL = "rgb(150 152 162)";

/**
 * 賽程卡片裡的一隊：把隊伍 Logo 主色交給 CSS，滑過卡片時從 Logo 位置暈開並呼吸（.team-line，使用者 2026-11-06）。
 * 隊伍未定（TBD）不發光。
 */
export function TeamGlowLine({
  known,
  logo,
  className = "",
  children,
}: {
  known: boolean;
  /** 只傳本站的 Logo：外部圖片會汙染 canvas，取不到顏色。 */
  logo: string | null;
  className?: string;
  children: React.ReactNode;
}) {
  const found = useLogoColor(logo);
  const color = logo ? found : null;
  const team = !known || color === undefined ? undefined : (color ?? NEUTRAL);
  return (
    <div
      className={`team-line ${className}`}
      style={team ? ({ "--team": team } as React.CSSProperties) : undefined}
    >
      {children}
    </div>
  );
}

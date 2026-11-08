"use client";

import { useLogoColor } from "@/features/common/logo-glow";

/** 黑白 Logo 取不到主色時的中性光暈，與 LogoGlow 相同。 */
const NEUTRAL = "rgb(150 152 162)";

/**
 * 轉會卡片懸停時的光暈（使用者 2026-11-06）：顏色依隊伍 Logo，放在卡片內容後方，呼吸由 CSS 處理。
 * 外層負責淡入淡出，內層負責呼吸，兩個透明度動畫才不會互相覆蓋（見 .transfer-glow）。
 */
export function TransferCardGlow({ src }: { src: string | null }) {
  const found = useLogoColor(src);
  const color = src ? found : null;
  if (color === undefined) return null;
  return (
    <span
      aria-hidden="true"
      className="transfer-glow"
      style={{ "--team": color ?? NEUTRAL } as React.CSSProperties}
    >
      <span className="glow-grain" />
    </span>
  );
}

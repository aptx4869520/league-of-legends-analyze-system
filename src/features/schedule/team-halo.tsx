"use client";

import { useLogoColor } from "@/features/common/logo-glow";

/**
 * 以隊伍 Logo 為起點的懸停光暈（賽事頁對戰列，使用者 2026-11-08：拉長、更細緻）：
 * 以 Logo 為中心的細長橢圓（40rem × 4rem），緩動漸層（同排行頁 .rank-row）在自己範圍內淡到全透明、不切方框；
 * 再用線性遮罩讓朝中線那一側很快淡掉，只留往隊名方向延伸的長光，兩隊的光不在中間疊成一團。
 * 外層 `group/match` 滑過時才亮；黑白 Logo 取不到主色時用中性銀灰。
 */
export function TeamHalo({ src, side }: { src: string | null; side: 1 | 2 }) {
  const found = useLogoColor(src);
  if (!src || found === undefined) return null;
  const color = found ?? "rgb(150 152 162)";
  const mix = (pct: number) => `color-mix(in oklab, ${color} ${pct}%, transparent)`;
  // 左隊的中線在右邊、右隊在左邊：遮罩從中線那側透明，過了 Logo 才完全顯示。
  const mask = `linear-gradient(to ${side === 1 ? "left" : "right"}, transparent 30%, black 52%)`;
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute top-1/2 left-1/2 -z-10 h-16 w-[40rem] -translate-1/2 opacity-0 transition-opacity duration-500 group-hover/match:opacity-100"
      style={{
        background: `radial-gradient(closest-side, ${mix(32)} 0%, ${mix(28)} 20%, ${mix(19)} 42%, ${mix(10)} 64%, ${mix(3)} 84%, transparent 100%)`,
        maskImage: mask,
        WebkitMaskImage: mask,
      }}
    />
  );
}

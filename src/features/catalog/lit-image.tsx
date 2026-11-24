"use client";

import { GameImage } from "./game-image";

/**
 * 有立體光感的大圖（英雄個人頁頭像、物品頁圖片，使用者 2026-11-06）：比照召喚師技能的亮部輝光
 * （同一張圖高對比只留亮部、模糊後以 screen 疊回），但是靜態、不閃爍、不溢出圓角；
 * 再加左上受光、下緣背光的明暗，讓圖片本身有立體感。外圍光暈另由 className（例如 portrait-glow）決定。
 */
export function LitImage({
  src,
  label,
  size,
  className = "",
}: {
  src: string;
  label: string;
  size: number;
  className?: string;
}) {
  return (
    <span className={`icon-lit ${className}`} style={{ width: size, height: size }}>
      <GameImage src={src} alt="" label={label} size={size} />
      {/* eslint-disable-next-line @next/next/no-img-element -- 同一張圖的亮部疊層，純裝飾 */}
      <img
        src={src}
        alt=""
        aria-hidden="true"
        className="icon-lit-bloom"
        onError={(e) => (e.currentTarget.style.display = "none")}
      />
      <span aria-hidden="true" className="icon-lit-shade" />
    </span>
  );
}

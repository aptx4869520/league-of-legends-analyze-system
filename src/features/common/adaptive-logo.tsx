"use client";
import { localImage } from "@/lib/media/lolesports-image";

import { useEffect, useState } from "react";

/** 同一頁重複出現的 Logo 只判斷一次（src → 是否為深色單色 Logo）。 */
const cache = new Map<string, boolean>();

/**
 * 深色 Logo 判斷：縮成 24×24 畫進 canvas，只看不透明像素；平均亮度近乎全黑，或很暗且幾乎沒有彩度時視為「黑色 Logo」
 * （例如 GIANTX、Vitality、NAVI），在深色頁面上幾乎看不見。Logo 由本站 /media 提供（同來源），canvas 可讀像素。
 */
function isDarkMono(img: HTMLImageElement): boolean {
  const size = 24;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return false;
  ctx.drawImage(img, 0, 0, size, size);
  const { data } = ctx.getImageData(0, 0, size, size);
  let lum = 0;
  let sat = 0;
  let n = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 160) continue;
    const [r, g, b] = [data[i] / 255, data[i + 1] / 255, data[i + 2] / 255];
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    lum += 0.2126 * r + 0.7152 * g + 0.0722 * b;
    sat += max === 0 ? 0 : (max - min) / max;
    n++;
  }
  if (n === 0) return false;
  // 近乎全黑（例如 GIANTX 的深紫黑）不管彩度都算；稍亮的則要幾乎無彩度才算（避免把深色彩色 Logo 洗掉）。
  const l = lum / n;
  return l < 0.08 || (l < 0.22 && sat / n < 0.3);
}

/**
 * 隊伍 Logo 圖片（使用者 2026-11-05：黑色 Logo 在深色頁面看不見，比照深色模式的處理）：
 * 判斷為深色單色時轉成淺灰剪影（brightness(0) invert(0.82)），其他 Logo 原樣顯示。
 */
export function AdaptiveLogo({
  src: rawSrc,
  size,
  lit = false,
}: {
  src: string;
  size: number;
  /** 立體光影（比照英雄頁的疊圖）：亮部輝光＋上亮下暗，都以 Logo 本身遮罩，不外溢、不出方框。 */
  lit?: boolean;
}) {
  // lolesports 官方圖改走本機快取（同源，載入快，也能讀像素判斷深色）。
  const src = localImage(rawSrc) ?? rawSrc;
  // 判斷結果跟著 src 走，不存在元件狀態裡：同一個位置換隊（BP 頁 Swap）時，才不會沿用上一張 Logo 的結果。
  const [, setChecked] = useState(0);
  const dark = cache.get(src) ?? false;
  useEffect(() => {
    if (cache.has(src)) return;
    let alive = true;
    const img = new Image();
    img.onload = () => {
      cache.set(src, isDarkMono(img));
      if (alive) setChecked((n) => n + 1);
    };
    img.src = src;
    return () => {
      alive = false;
    };
  }, [src]);
  const image = (
    // eslint-disable-next-line @next/next/no-img-element -- 本機小縮圖，不需要 next/image 最佳化
    <img
      src={src}
      alt=""
      aria-hidden="true"
      width={size}
      height={size}
      loading="lazy"
      className="shrink-0 object-contain"
      style={{
        width: size,
        height: size,
        filter: dark ? "brightness(0) invert(0.82)" : undefined,
      }}
    />
  );
  if (!lit) return image;
  return (
    <span
      className="logo-lit"
      style={
        {
          width: size,
          height: size,
          "--logo-mask": `url("${src}")`,
          // 輝光的模糊量跟著尺寸：小 Logo 用固定值會糊成一團。
          "--logo-blur": `${(size * 0.05).toFixed(1)}px`,
        } as React.CSSProperties
      }
    >
      {image}
      {/* 深色單色 Logo 已轉成剪影，同一張圖的亮部疊層會是黑的，不加輝光。 */}
      {!dark && (
        // eslint-disable-next-line @next/next/no-img-element -- 同一張圖的亮部疊層，純裝飾
        <img src={src} alt="" aria-hidden="true" className="logo-lit-bloom" />
      )}
      <span aria-hidden="true" className="logo-lit-shade" />
    </span>
  );
}

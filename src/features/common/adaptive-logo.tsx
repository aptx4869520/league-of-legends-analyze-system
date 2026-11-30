"use client";
import { localImage } from "@/lib/media/lolesports-image";

import { useEffect, useState, useSyncExternalStore } from "react";

/** 同一頁重複出現的 Logo 只判斷一次（src → 單色類型：深色單色、淺色單色，或都不是）。 */
type Mono = "dark" | "light" | null;
const cache = new Map<string, Mono>();

/**
 * 深色 Logo 判斷：縮成 24×24 畫進 canvas，只看不透明像素；平均亮度近乎全黑，或很暗且幾乎沒有彩度時視為「黑色 Logo」
 * （例如 GIANTX、Vitality、NAVI），在深色頁面上幾乎看不見。Logo 由本站 /media 提供（同來源），canvas 可讀像素。
 */
function monoKind(img: HTMLImageElement): Mono {
  const size = 24;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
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
  if (n === 0) return null;
  // 近乎全黑（例如 GIANTX 的深紫黑）不管彩度都算；稍亮的則要幾乎無彩度才算（避免把深色彩色 Logo 洗掉）。
  const l = lum / n;
  if (l < 0.08 || (l < 0.22 && sat / n < 0.3)) return "dark";
  // 白色或很淺的單色 Logo（DK、iG、DRX…）：淺色主題下看不見（使用者 2026-11-25）。
  if (l > 0.82 && sat / n < 0.15) return "light";
  return null;
}

/**
 * 目前實際的主題（data-theme 為 system 時看系統設定），主題切換時跟著更新。
 * 全頁共用一個監聽（Logo 可能上百個，不讓每個 Logo 各掛一個 MutationObserver）。
 */
const themeListeners = new Set<() => void>();
let stopThemeWatch: (() => void) | null = null;
const isLightNow = () => {
  const t = document.documentElement.dataset.theme;
  return (
    t === "light" || (t === "system" && window.matchMedia("(prefers-color-scheme: light)").matches)
  );
};
function subscribeTheme(onChange: () => void) {
  themeListeners.add(onChange);
  if (!stopThemeWatch) {
    const notify = () => themeListeners.forEach((f) => f());
    const observer = new MutationObserver(notify);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme"],
    });
    const media = window.matchMedia("(prefers-color-scheme: light)");
    media.addEventListener("change", notify);
    stopThemeWatch = () => {
      observer.disconnect();
      media.removeEventListener("change", notify);
    };
  }
  return () => {
    themeListeners.delete(onChange);
    if (themeListeners.size === 0) {
      stopThemeWatch?.();
      stopThemeWatch = null;
    }
  };
}
function useIsLightTheme(): boolean {
  return useSyncExternalStore(subscribeTheme, isLightNow, () => false);
}

/**
 * 隊伍 Logo 圖片（使用者 2026-11-05：黑色 Logo 在深色頁面看不見，比照深色模式的處理）：
 * 深色主題下深色單色 Logo 轉淺灰剪影（brightness(0) invert(0.82)）；淺色主題下白色單色 Logo 轉深灰剪影
 * （brightness(0) invert(0.32)，使用者 2026-11-25）；其他 Logo 原樣顯示。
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
  const mono = cache.get(src) ?? null;
  const lightTheme = useIsLightTheme();
  // 單色 Logo 和背景同色時轉成剪影：深色主題下深色 Logo 轉淺灰、淺色主題下白色 Logo 轉深灰（使用者 2026-11-25）。
  const dark = mono === "dark" && !lightTheme;
  const pale = mono === "light" && lightTheme;
  useEffect(() => {
    if (cache.has(src)) return;
    let alive = true;
    const img = new Image();
    img.onload = () => {
      cache.set(src, monoKind(img));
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
        filter: dark
          ? "brightness(0) invert(0.82)"
          : pale
            ? "brightness(0) invert(0.32)"
            : undefined,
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
      {!dark && !pale && (
        // eslint-disable-next-line @next/next/no-img-element -- 同一張圖的亮部疊層，純裝飾
        <img src={src} alt="" aria-hidden="true" className="logo-lit-bloom" />
      )}
      <span aria-hidden="true" className="logo-lit-shade" />
    </span>
  );
}

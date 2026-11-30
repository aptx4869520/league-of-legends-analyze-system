"use client";

import { useEffect, useState } from "react";

/** 同一頁重複出現的 Logo 只算一次。 */
const cache = new Map<string, string | null>();

/**
 * 從 Logo 取主色（使用者 2026-11-04：背景依隊伍 Logo 配色）：縮成 24×24 畫進 canvas，
 * 只取不透明、夠飽和、不太暗的像素，取出現最多的色相再平均並提亮。黑白 Logo 取不到顏色時回傳 null。
 * Logo 由本站 /media 提供（同來源），canvas 可以讀像素；不需要伺服器端影像處理套件。
 */
export function logoColor(img: HTMLImageElement): string | null {
  const size = 24;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, size, size);
  return dominantLogoColor(ctx.getImageData(0, 0, size, size).data);
}

/** 白色 Logo 的光暈色。 */
export const WHITE_LOGO_GLOW = "rgb(232 234 240)";
/** 明亮的中性色超過彩色的這個倍數，才算白色 Logo：彩色只是點綴（G2 的紅眼睛）。 */
const WHITE_LOGO_RATIO = 4;

/** 從 RGBA 像素取主色；白色 Logo 回傳 WHITE_LOGO_GLOW，黑色或灰暗的 Logo 取不到顏色時回傳 null。 */
export function dominantLogoColor(data: ArrayLike<number>): string | null {
  // 依色相分 12 格累計（飽和度平方加權），取最多的那一格再平均：藍紅雙色 Logo（例如 LGD）直接平均會變成
  // 很暗的紫色，看不出光暈（使用者 2026-11-05 回報）。
  const BINS = 12;
  const bins = Array.from({ length: BINS }, () => ({ r: 0, g: 0, b: 0, w: 0 }));
  let colored = 0;
  let brightNeutral = 0;
  for (let i = 0; i < data.length; i += 4) {
    const [pr, pg, pb, pa] = [data[i], data[i + 1], data[i + 2], data[i + 3]];
    if (pa < 160) continue;
    const max = Math.max(pr, pg, pb);
    const min = Math.min(pr, pg, pb);
    const sat = max === 0 ? 0 : (max - min) / max;
    if (sat < 0.25 && max >= 170) brightNeutral++;
    if (max < 50 || sat < 0.25) continue;
    colored++;
    const d = max - min;
    let hue = max === pr ? ((pg - pb) / d) % 6 : max === pg ? (pb - pr) / d + 2 : (pr - pg) / d + 4;
    hue = (hue * 60 + 360) % 360;
    const bin = bins[Math.floor(hue / (360 / BINS)) % BINS]!;
    const weight = sat * sat;
    bin.r += pr * weight;
    bin.g += pg * weight;
    bin.b += pb * weight;
    bin.w += weight;
  }
  // 只看彩色會被一點點綴決定（G2 的 Logo 有 57% 是白色，卻取到眼睛的紅色，使用者 2026-11-06）。
  if (brightNeutral > colored * WHITE_LOGO_RATIO) return WHITE_LOGO_GLOW;
  const top = bins.reduce((a, c) => (c.w > a.w ? c : a));
  if (top.w === 0) return null;
  let [r, g, b] = [top.r / top.w, top.g / top.w, top.b / top.w];
  // 提亮到最亮的通道至少 200，避免深色主色混黑後整塊看不見。
  const peak = Math.max(r, g, b);
  if (peak < 200) [r, g, b] = [r, g, b].map((v) => (v * 200) / peak);
  return `rgb(${Math.round(r)} ${Math.round(g)} ${Math.round(b)})`;
}

/** 讀取 Logo 主色；載入前為 undefined，取不到顏色（黑白 Logo）時為 null。 */
export function useLogoColor(src: string | null | undefined): string | null | undefined {
  const [color, setColor] = useState<string | null | undefined>(() =>
    src && cache.has(src) ? cache.get(src) : undefined,
  );
  useEffect(() => {
    if (!src || cache.has(src)) return;
    let alive = true;
    const img = new Image();
    img.onload = () => {
      const c = logoColor(img);
      cache.set(src, c);
      if (alive) setColor(c);
    };
    img.src = src;
    return () => {
      alive = false;
    };
  }, [src]);
  return color;
}

/**
 * Logo 主色的柔和光暈（放在 relative 容器裡當背景）；`at` 為光暈中心（CSS 位置）。
 * 外層加 `group` 時，滑鼠移上光暈變亮（使用者 2026-11-04）。取到顏色後才淡入，避免閃一下灰色。
 */
export function LogoGlow({
  src,
  at = "50% 50%",
  strength = 28,
  dim = "opacity-45",
  bright = "group-hover:opacity-100",
  reach = 70,
  tone = "light",
  className = "",
}: {
  src: string | null | undefined;
  at?: string;
  /** 光暈中心的顏色濃度（%）。 */
  strength?: number;
  /** 平常的透明度與滑鼠移上（外層 group）時的透明度：平常暗、移上亮，拉高對比（使用者 2026-11-04）。 */
  dim?: string;
  bright?: string;
  /** 光暈淡到透明的距離（%）。 */
  reach?: number;
  /**
   * light：顏色混透明（在灰底上會偏白）；dark：顏色先混頁面底色再漸層到透明，
   * 在深色底上呈「暗紅漸層到黑」，不會透白（選手頁看板，使用者 2026-11-04）；淺色主題下自動變淡色（2026-11-25）。
   */
  tone?: "light" | "dark";
  className?: string;
}) {
  // 黑白 Logo 取不到主色時改用中性銀灰光暈，背景不會整塊空白（使用者 2026-11-05）。
  const found = useLogoColor(src);
  const color = found === null ? "rgb(150 152 162)" : found;
  return (
    <div
      aria-hidden="true"
      className={`glow-grain pointer-events-none absolute inset-0 transition-opacity duration-700 ${
        color ? `${dim} ${bright}` : "opacity-0"
      } ${className}`}
      style={
        color
          ? {
              background:
                tone === "dark"
                  ? // 混頁面底色而不是寫死黑色（使用者 2026-11-25：淺色主題下變成一片暗紅褐色）：
                    // 深色主題底色近黑，效果和原本相同；淺色主題變成淡淡的隊色。
                    `radial-gradient(ellipse at ${at}, color-mix(in oklab, ${color} ${strength}%, var(--background)), transparent ${reach}%)`
                  : `radial-gradient(ellipse at ${at}, color-mix(in oklab, ${color} ${strength}%, transparent), transparent ${reach}%)`,
            }
          : undefined
      }
    />
  );
}

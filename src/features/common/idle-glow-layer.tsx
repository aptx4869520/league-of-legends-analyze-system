"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * 平常黑底、每隔一段時間緩慢亮起再暗下的光暈層（使用者 2026-11-10，ADR-314：系列賽看板比照 LIVE 的黑色基底）。
 * 一個週期 14 秒：前半段全暗，之後約 4 秒慢慢亮到 60%，再慢慢暗回去。用 Web Animations，不必改全站 CSS。
 *
 * 滑過時另一層約 1.6 秒緩慢亮到 100%（ADR-318；ADR-319 放慢）：呼吸層的透明度由動畫控制，
 * CSS 改不動，所以滑過用同樣內容的第二層，外層容器需有 `group` 類別。
 */
export function IdleGlowLayer({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el?.animate) return;
    const anim = el.animate(
      [
        { opacity: 0, offset: 0 },
        { opacity: 0, offset: 0.4 },
        { opacity: 0.6, offset: 0.68 },
        { opacity: 0, offset: 0.95 },
        { opacity: 0, offset: 1 },
      ],
      { duration: 14_000, iterations: Infinity, easing: "ease-in-out" },
    );
    return () => anim.cancel();
  }, []);
  return (
    <>
      <span
        ref={ref}
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10"
        style={{ opacity: 0 }}
      >
        {children}
      </span>
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 opacity-0 transition-opacity duration-[1600ms] ease-out group-hover:opacity-100"
      >
        {children}
      </span>
    </>
  );
}

"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * 平常黑底、每隔一段時間緩慢亮起再暗下的光暈層（使用者 2026-11-10，ADR-314：系列賽看板比照 LIVE 的黑色基底）。
 * 一個週期 14 秒：前半段全暗，之後約 4 秒慢慢亮到 75%，再慢慢暗回去。用 Web Animations，不必改全站 CSS。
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
        { opacity: 0.75, offset: 0.68 },
        { opacity: 0, offset: 0.95 },
        { opacity: 0, offset: 1 },
      ],
      { duration: 14_000, iterations: Infinity, easing: "ease-in-out" },
    );
    return () => anim.cancel();
  }, []);
  return (
    <span
      ref={ref}
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 -z-10"
      style={{ opacity: 0 }}
    >
      {children}
    </span>
  );
}

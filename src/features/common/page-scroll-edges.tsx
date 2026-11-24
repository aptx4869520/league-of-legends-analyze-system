"use client";

import { useEffect, useState } from "react";

/** 捲過這個距離才顯示上方暗角：內容真的進到頂部列底下才需要，否則會蓋暗第一列。 */
const TOP_AT = 12;
/** 離底部小於這個距離就收掉下方暗角，最後一列才不會被蓋暗。 */
const BOTTOM_AT = 8;

/**
 * 整頁捲動的模糊暗角（排行頁，使用者 2026-11-06）：沒有收合標頭的頁面也能用，樣式與
 * CollapsingHero 的 edges 相同（.scroll-edge-top、.scroll-edge-bottom）。不攔截點擊。
 */
export function PageScrollEdges({ top = "3.5rem" }: { top?: string }) {
  const [edges, setEdges] = useState({ top: false, bottom: false });

  useEffect(() => {
    const measure = () => {
      const y = window.scrollY;
      const top = y > TOP_AT;
      const bottom = document.documentElement.scrollHeight - window.innerHeight - y > BOTTOM_AT;
      setEdges((e) => (e.top === top && e.bottom === bottom ? e : { top, bottom }));
    };
    const frame = requestAnimationFrame(measure);
    window.addEventListener("scroll", measure, { passive: true });
    // 內容晚一點才載入或視窗改變時，頁面高度會變。
    const resize = new ResizeObserver(measure);
    resize.observe(document.body);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", measure);
      resize.disconnect();
    };
  }, []);

  return (
    <>
      {/* 高度 0 的定位容器：貼齊頂部列（或頁面上固定的表頭）下緣，暗角從這裡往下。 */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 z-10 h-0"
        style={{ top }}
      >
        <span
          className={`scroll-edge-top block transition-opacity duration-300 ${edges.top ? "opacity-100" : "opacity-0"}`}
        />
      </div>
      <span
        aria-hidden="true"
        className={`scroll-edge-bottom ${edges.bottom ? "opacity-100" : "opacity-0"}`}
      />
    </>
  );
}

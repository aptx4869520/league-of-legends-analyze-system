"use client";

import { useLayoutEffect, useRef, useState } from "react";

/**
 * 單行文字自適應縮小（使用者 2026-11-12：只差一點點字就變成「…」，改成自適應調整）：
 * 放得下時維持原字級；放不下時每次縮 0.5px，最小到 min；仍放不下時，有 fallback（例如隊伍代碼 NS）
 * 就改顯示 fallback，沒有才截斷成「…」。容器寬度改變（視窗縮放、欄位重排）時重新計算。
 * 字級以 px 計，max 預設 14（text-sm）。
 */
export function FitText({
  children,
  max = 14,
  min = 11,
  className = "",
  fallback,
}: {
  children: React.ReactNode;
  max?: number;
  min?: number;
  className?: string;
  /** 縮到最小字級仍放不下時改顯示的短文字；沒給就截斷成「…」。 */
  fallback?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  // 量測用：隱形、絕對定位的完整文字，固定最小字級，用來判斷要不要換成 fallback。
  const probe = useRef<HTMLSpanElement>(null);
  const [size, setSize] = useState(max);
  const [short, setShort] = useState(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      const tooLong = Boolean(fallback) && (probe.current?.offsetWidth ?? 0) > el.clientWidth;
      setShort(tooLong);
      if (tooLong) {
        setSize(max);
        return;
      }
      // 從最大字級往下試，直到不再溢出。
      let s = max;
      el.style.fontSize = `${s}px`;
      while (s > min && el.scrollWidth > el.clientWidth) {
        s -= 0.5;
        el.style.fontSize = `${s}px`;
      }
      setSize(s);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(el);
    return () => observer.disconnect();
  }, [max, min, children, fallback]);

  return (
    <span
      ref={ref}
      className={`relative block truncate ${className}`}
      style={{ fontSize: `${size}px` }}
    >
      {short ? fallback : children}
      {fallback && (
        <span
          ref={probe}
          aria-hidden="true"
          className="pointer-events-none invisible absolute top-0 left-0 whitespace-nowrap"
          style={{ fontSize: `${min}px` }}
        >
          {children}
        </span>
      )}
    </span>
  );
}

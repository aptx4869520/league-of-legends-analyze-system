"use client";

import { useLayoutEffect, useRef, useState } from "react";

/**
 * 單行文字自適應縮小（使用者 2026-11-12：只差一點點字就變成「…」，改成自適應調整）：
 * 放得下時維持原字級；放不下時每次縮 0.5px，最小到 min；仍放不下才截斷成「…」。
 * 容器寬度改變（視窗縮放、欄位重排）時重新計算。字級以 px 計，max 預設 14（text-sm）。
 */
export function FitText({
  children,
  max = 14,
  min = 11,
  className = "",
}: {
  children: React.ReactNode;
  max?: number;
  min?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [size, setSize] = useState(max);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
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
  }, [max, min, children]);

  return (
    <span ref={ref} className={`block truncate ${className}`} style={{ fontSize: `${size}px` }}>
      {children}
    </span>
  );
}

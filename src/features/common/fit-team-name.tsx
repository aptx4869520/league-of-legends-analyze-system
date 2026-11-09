"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { Tip } from "@/features/common/tip";

/** 全名的縮寫：沒有隊伍代碼時取每個字的字首（CTBC Flying Oyster → CFO）。 */
export function initials(name: string): string {
  return name
    .split(/[\s\-_.]+/)
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase())
    .join("");
}

/** 離右側內容太近也算放不下（像素）；避免名字貼著比分。 */
const MARGIN = 8;

/**
 * 隊名放得下就顯示全名，會被截斷或貼到尾端時改顯示代碼（使用者 2026-11-09：例如 CFO、HLE），
 * 懸停看全名。實際量測全名寬度，容器寬度改變（視窗縮放、側欄收合）時重新判斷。
 */
export function FitTeamName({
  name,
  code,
  className = "",
}: {
  name: string;
  /** 官方代碼；沒有時用字首縮寫。 */
  code?: string | null;
  className?: string;
}) {
  const box = useRef<HTMLSpanElement>(null);
  const probe = useRef<HTMLSpanElement>(null);
  const [short, setShort] = useState(false);
  const abbr = code?.trim() || initials(name);

  useLayoutEffect(() => {
    const el = box.current;
    const full = probe.current;
    if (!el || !full) return;
    const check = () => setShort(full.offsetWidth > el.clientWidth - MARGIN);
    check();
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [name]);

  return (
    <span ref={box} className={`relative block min-w-0 flex-1 ${className}`}>
      {/* 量測用：不顯示、不佔位，只拿全名的寬度。 */}
      <span
        ref={probe}
        aria-hidden="true"
        className="pointer-events-none invisible absolute top-0 left-0 whitespace-nowrap"
      >
        {name}
      </span>
      {short && abbr !== name ? (
        <Tip label={name} mode="float" nowrap>
          <span className="whitespace-nowrap">{abbr}</span>
        </Tip>
      ) : (
        <span className="block truncate">{name}</span>
      )}
    </span>
  );
}

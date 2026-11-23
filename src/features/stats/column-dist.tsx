"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { ScatterFormat } from "@/features/common/scatter-chart";

export interface DistPoint {
  /** 分組（例如位置 Top、Mid）；不分組時傳同一個值。 */
  g: string;
  /** 名稱（選手、隊伍）。 */
  n: string;
  v: number;
}

const fmt = (v: number, f: ScatterFormat) =>
  f === "pct"
    ? `${(v * 100).toFixed(1)}%`
    : f === "int"
      ? Math.round(v).toLocaleString()
      : f === "dec1"
        ? v.toFixed(1)
        : f === "dec2"
          ? v.toFixed(2)
          : `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(Math.round(v)).toLocaleString()}`;

const median = (vals: number[]) => {
  const s = [...vals].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** 懸停多久才出現（ms）：欄名也是排序連結，掃過時不跳卡片。 */
const DELAY = 280;

/**
 * 統計表欄名的分佈卡（使用者 2026-11-23，ADR-505）：懸停或鍵盤聚焦欄名時浮出，
 * 依分組（位置）各一列點狀分佈，每個點是一位選手或一支隊伍，白線是該組中位數、虛線是全體中位數，
 * 各組最高者標名字。按下（排序）即隱藏、不殘留（UI 原則 34）。表格本身不變。
 * 卡片用 portal 掛在 body：表格外層可橫向捲動（會裁切），整頁回彈時的 translate 也會改變 fixed 的定位基準。
 */
export function ColumnDist({
  title,
  points,
  groups,
  format,
  children,
}: {
  title: string;
  points: DistPoint[];
  /** 分組順序；省略時依資料出現順序。 */
  groups?: readonly string[];
  format: ScatterFormat;
  children: ReactNode;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const W = 400;
  const open = (delay: number) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const r = ref.current?.getBoundingClientRect();
      if (!r) return;
      const left = Math.max(8, Math.min(window.innerWidth - W - 40, r.left + r.width / 2 - W / 2));
      setPos({ left, top: r.bottom + 8 });
    }, delay);
  };
  const close = () => {
    window.clearTimeout(timer.current);
    setPos(null);
  };
  useEffect(() => {
    if (!pos) return;
    window.addEventListener("scroll", close, { passive: true, capture: true });
    return () => window.removeEventListener("scroll", close, { capture: true });
  }, [pos]);

  const valid = points.filter((p) => Number.isFinite(p.v));
  const order = groups ?? [...new Set(valid.map((p) => p.g))];
  const rows = order
    .map((g) => ({ g, pts: valid.filter((p) => p.g === g) }))
    .filter((r) => r.pts.length > 0);

  let card: ReactNode = null;
  if (pos && valid.length >= 3) {
    const vals = valid.map((p) => p.v);
    const lo = Math.min(...vals);
    const hi = Math.max(...vals);
    const pad = (hi - lo) * 0.05 || Math.abs(hi) * 0.1 || 1;
    const L = rows.length > 1 ? 62 : 8;
    const R = 12;
    const ROW = 40;
    const T = 22;
    const H = T + rows.length * ROW + 26;
    const x = (v: number) => L + ((v - (lo - pad)) / (hi - lo + pad * 2)) * (W - L - R);
    const all = median(vals);
    card = createPortal(
      <div
        aria-hidden="true"
        className="pointer-events-none fixed z-50 rounded-lg bg-[var(--surface-raised)] px-3.5 py-3 text-xs shadow-xl ring-1 shadow-black/50 ring-border tabular-nums"
        style={{ left: pos.left, top: pos.top, width: W + 28 }}
      >
        <p className="mb-1">
          <span className="font-semibold text-foreground">{title}</span>
          <span className="text-muted"> · 每個點是一位{rows.length > 1 ? "選手" : "隊伍"}</span>
        </p>
        <svg width={W} height={H} className="block overflow-visible">
          <line
            x1={x(all)}
            x2={x(all)}
            y1={T - 6}
            y2={T + rows.length * ROW - 8}
            stroke="var(--muted)"
            strokeDasharray="3 3"
          />
          <text x={x(all)} y={T - 10} textAnchor="middle" fontSize={10} fill="var(--muted)">
            全體中位數 {fmt(all, format)}
          </text>
          {rows.map((row, ri) => {
            const cy = T + ri * ROW + 12;
            const m = median(row.pts.map((p) => p.v));
            const top = row.pts.reduce((a, b) => (b.v > a.v ? b : a));
            return (
              <g key={row.g}>
                {rows.length > 1 && (
                  <text x={0} y={cy + 4} fontSize={11} fill="var(--muted)">
                    {row.g}
                  </text>
                )}
                <line x1={L} x2={W - R} y1={cy} y2={cy} stroke="var(--border)" />
                {row.pts.map((p, j) => (
                  <circle
                    key={`${p.n}-${j}`}
                    cx={x(p.v)}
                    cy={cy + ((j % 3) - 1) * 5}
                    r={2.75}
                    fill="var(--foreground)"
                    fillOpacity={p === top ? 1 : 0.4}
                  />
                ))}
                <line
                  x1={x(m)}
                  x2={x(m)}
                  y1={cy - 11}
                  y2={cy + 11}
                  stroke="var(--foreground)"
                  strokeWidth={2}
                />
                <text
                  x={Math.min(x(top.v), W - R)}
                  y={cy - 13}
                  textAnchor={x(top.v) > W - 80 ? "end" : "middle"}
                  fontSize={10}
                  fill="var(--kw-gold)"
                >
                  {top.n} {fmt(top.v, format)}
                </text>
              </g>
            );
          })}
          {[lo, (lo + hi) / 2, hi].map((v, i) => (
            <text
              key={i}
              x={x(v)}
              y={H - 6}
              textAnchor={i === 0 ? "start" : i === 2 ? "end" : "middle"}
              fontSize={10}
              fill="var(--muted)"
            >
              {fmt(v, format)}
            </text>
          ))}
        </svg>
        <p className="mt-1 text-muted">
          白線＝該{rows.length > 1 ? "位置" : "組"}中位數，金字＝最高
        </p>
      </div>,
      document.body,
    );
  }

  return (
    <span
      ref={ref}
      onPointerEnter={() => open(DELAY)}
      onPointerLeave={close}
      onPointerDown={close}
      onFocus={(e) => {
        if (e.target.matches(":focus-visible")) open(0);
      }}
      onBlur={close}
      className="inline-flex"
    >
      {children}
      {card}
    </span>
  );
}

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
    // 刻度兩端往外取到整齊的數字、且和最低／最高的點留一點距離（使用者 2026-11-24，比照轉會頁陣容對照的點圖）：
    // 原本兩端剛好是資料的最低與最高，那兩個點會疊在端點上。
    // 本來就不會是負的數值（勝率、KDA…）刻度不往 0 以下延伸，百分比不超過 100%。
    const vmin = Math.min(...vals);
    const vmax = Math.max(...vals);
    const [lo, hi] = niceRange(vmin, vmax, {
      floor: vmin >= 0 ? 0 : undefined,
      ceil: format === "pct" && vmax <= 1 ? 1 : undefined,
    });
    // 端點畫在刻度外側一點點：刻度被 0 或 100% 擋住時，剛好落在端點的點才不會疊在端點上。
    const CAP = 7;
    const L = rows.length > 1 ? 62 : 8;
    const R = 12;
    const ROW = 40;
    const T = 22;
    const H = T + rows.length * ROW + 26;
    const x = (v: number) => L + CAP + ((v - lo) / (hi - lo || 1)) * (W - L - R - CAP * 2);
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
                <line
                  x1={x(lo) - CAP}
                  x2={x(hi) + CAP}
                  y1={cy}
                  y2={cy}
                  stroke="var(--foreground)"
                  strokeOpacity={0.25}
                />
                {/* 兩端：短的紡錘形，中間粗、上下收細（同轉會頁陣容對照的點圖）。 */}
                {[x(lo) - CAP, x(hi) + CAP].map((ex) => (
                  <polygon
                    key={ex}
                    points={`${ex},${cy - 6} ${ex + 1},${cy} ${ex},${cy + 6} ${ex - 1},${cy}`}
                    fill="var(--foreground)"
                    fillOpacity={0.6}
                  />
                ))}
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
          {/* 只標兩端的數值，對準端點（同轉會頁陣容對照的點圖）。 */}
          {[lo, hi].map((v, i) => (
            <text
              key={i}
              x={i === 0 ? x(lo) - CAP : x(hi) + CAP}
              y={H - 6}
              textAnchor="middle"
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

/**
 * 刻度兩端：往外取到整齊的數字（1、2、2.5、5 乘 10 的次方為一格），並和資料的最低、最高至少留 3% 的距離，
 * 兩端的點才不會疊在端點上；bounds 限制不能超過的範圍（例如勝率不低於 0、不高於 100%）。
 */
export function niceRange(
  min: number,
  max: number,
  bounds: { floor?: number; ceil?: number } = {},
): [number, number] {
  const span = max - min || Math.abs(max) || 1;
  const raw = span / 6;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * mag).find((v) => v >= raw) ?? 10 * mag;
  const gap = span * 0.03;
  // 修掉浮點誤差（0.7000000000000001 → 0.7）。
  const clean = (v: number) => Number(v.toPrecision(12));
  const lo = clean(Math.floor((min - gap) / step) * step);
  const hi = clean(Math.ceil((max + gap) / step) * step);
  return [
    bounds.floor === undefined ? lo : Math.max(lo, bounds.floor),
    bounds.ceil === undefined ? hi : Math.min(hi, bounds.ceil),
  ];
}

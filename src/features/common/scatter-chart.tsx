"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { AdaptiveLogo } from "./adaptive-logo";

/** 數值格式（伺服器元件不能把函式傳進用戶端元件，所以用種類代替）。 */
export type ScatterFormat = "pct" | "int" | "dec1" | "dec2" | "signed";

export interface ScatterPoint {
  id: string;
  label: string;
  /** 懸停卡第二行（例如隊伍、位置、局數）。 */
  sub?: string;
  x: number;
  y: number;
  href?: string;
  /** 有 Logo 時以 Logo 取代圓點（隊伍）。 */
  logo?: string | null;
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

/** 0–1 之間取「好看」的刻度間距（1、2、2.5、5 × 10^n）。 */
function niceStep(span: number, count: number) {
  const raw = span / count;
  const pow = 10 ** Math.floor(Math.log10(raw));
  const n = raw / pow;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * pow;
}

function ticks(min: number, max: number, count: number) {
  const step = niceStep(max - min || 1, count);
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(+v.toFixed(10));
  return out;
}

const median = (vals: number[]) => {
  const s = [...vals].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/**
 * 散點圖（使用者 2026-11-23，ADR-502）：兩個指標放在 X、Y 軸，看兩者的關係（例如拿多少經濟、打出多少傷害）。
 * 虛線十字＝兩軸中位數，把圖切成四個象限；離中位數最遠的幾個點直接標名字，其餘懸停才出現。
 * 懸停吸附最近的點（同雷達圖的互動，原則 28），浮出名稱與兩軸數值；點擊進入該選手／隊伍頁。
 */
export function ScatterChart({
  points,
  xLabel,
  yLabel,
  xFormat,
  yFormat,
  height = 440,
  labelCount = 6,
}: {
  points: ScatterPoint[];
  xLabel: string;
  yLabel: string;
  xFormat: ScatterFormat;
  yFormat: ScatterFormat;
  height?: number;
  labelCount?: number;
}) {
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const L = 60;
  const R = 16;
  const T = 12;
  const B = 36;
  const W = Math.max(width, 1);
  const H = height;

  const scale = useMemo(() => {
    if (points.length === 0) return null;
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    const pad = (lo: number, hi: number) => {
      const span = hi - lo || Math.abs(hi) || 1;
      return [lo - span * 0.06, hi + span * 0.06] as const;
    };
    const [x0, x1] = pad(Math.min(...xs), Math.max(...xs));
    const [y0, y1] = pad(Math.min(...ys), Math.max(...ys));
    return { x0, x1, y0, y1, mx: median(xs), my: median(ys) };
  }, [points]);

  if (!scale) return <p className="py-10 text-center text-sm text-muted">沒有足夠的資料</p>;
  const { x0, x1, y0, y1, mx, my } = scale;
  const px = (v: number) => L + ((v - x0) / (x1 - x0)) * (W - L - R);
  const py = (v: number) => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);

  // 直接標名字的點：以各軸的分布正規化後，由離中位數最遠的往內挑；
  // 標籤框（約 7px × 字數 寬、12px 高）和已放的標籤重疊就跳過，避免擠在同一群（Logo 點不標名字）。
  const sx = (x1 - x0) / 2 || 1;
  const sy = (y1 - y0) / 2 || 1;
  const labeled = new Set<number>();
  const boxes: Array<[number, number, number, number]> = [];
  // 先標四個方向的極端值（最高、最右、最低、最左），再依離中位數的距離補足；同一群擠在一起時只會標到一兩個。
  const byDist = points
    .map((p, i) => ({ i, d: ((p.x - mx) / sx) ** 2 + ((p.y - my) / sy) ** 2 }))
    .sort((a, b) => b.d - a.d)
    .map((v) => v.i);
  const argBy = (f: (p: ScatterPoint) => number) =>
    points.reduce((best, p, i) => (f(p) > f(points[best]) ? i : best), 0);
  const order = [
    ...new Set([
      argBy((p) => p.y),
      argBy((p) => p.x),
      argBy((p) => -p.y),
      argBy((p) => -p.x),
      ...byDist,
    ]),
  ];
  for (const i of order) {
    if (labeled.size >= labelCount) break;
    const p = points[i];
    if (p.logo) continue;
    const bx = px(p.x) + 6;
    const by = py(p.y) - 15;
    const bw = p.label.length * 6.5;
    const hit = boxes.some(
      ([x, y, w, h]) => bx < x + w + 4 && bx + bw + 4 > x && by < y + h && by + 12 > y,
    );
    if (hit) continue;
    boxes.push([bx, by, bw, 12]);
    labeled.add(i);
  }

  const nearest = (cx: number, cy: number) => {
    let best: number | null = null;
    let bestD = 28 ** 2;
    points.forEach((p, i) => {
      const d = (px(p.x) - cx) ** 2 + (py(p.y) - cy) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    return best;
  };
  const onMove = (e: React.PointerEvent) => {
    const r = box.current?.getBoundingClientRect();
    if (r) setActive(nearest(e.clientX - r.left, e.clientY - r.top));
  };
  const a = active === null ? null : points[active];

  return (
    <div ref={box} className="relative w-full select-none" style={{ height: H }}>
      {width > 0 && (
        <svg
          viewBox={`0 0 ${W} ${H}`}
          width={W}
          height={H}
          role="img"
          aria-label={`${xLabel} 與 ${yLabel} 的散點圖，共 ${points.length} 筆`}
          onPointerMove={onMove}
          onPointerLeave={() => setActive(null)}
          onClick={() => a?.href && router.push(a.href)}
          className={`block ${a?.href ? "cursor-pointer" : ""}`}
        >
          {/* 格線與刻度：極淡細線，只當閱讀輔助。 */}
          {ticks(x0, x1, 6).map((v) => (
            <g key={`x${v}`}>
              <line
                x1={px(v)}
                x2={px(v)}
                y1={T}
                y2={H - B}
                stroke="var(--border)"
                strokeOpacity={0.5}
              />
              <text x={px(v)} y={H - B + 14} textAnchor="middle" fontSize={10} fill="var(--muted)">
                {fmt(v, xFormat)}
              </text>
            </g>
          ))}
          {ticks(y0, y1, 5).map((v) => (
            <g key={`y${v}`}>
              <line
                x1={L}
                x2={W - R}
                y1={py(v)}
                y2={py(v)}
                stroke="var(--border)"
                strokeOpacity={0.5}
              />
              <text x={L - 6} y={py(v) + 3} textAnchor="end" fontSize={10} fill="var(--muted)">
                {fmt(v, yFormat)}
              </text>
            </g>
          ))}
          {/* 中位數十字線。 */}
          <line
            x1={px(mx)}
            x2={px(mx)}
            y1={T}
            y2={H - B}
            stroke="var(--foreground)"
            strokeOpacity={0.3}
            strokeDasharray="3 3"
          />
          <line
            x1={L}
            x2={W - R}
            y1={py(my)}
            y2={py(my)}
            stroke="var(--foreground)"
            strokeOpacity={0.3}
            strokeDasharray="3 3"
          />
          <text x={(L + W - R) / 2} y={H - 4} textAnchor="middle" fontSize={11} fill="var(--muted)">
            {xLabel} →
          </text>
          <text
            x={8}
            y={(T + H - B) / 2}
            textAnchor="middle"
            fontSize={11}
            fill="var(--muted)"
            transform={`rotate(-90 8 ${(T + H - B) / 2})`}
          >
            {yLabel} →
          </text>
          {points.map((p, i) => {
            const on = active === i;
            const x = px(p.x);
            const y = py(p.y);
            return (
              <g key={p.id} opacity={active === null || on ? 1 : 0.45}>
                {p.logo ? (
                  // Logo 疊在下面的 HTML 層（深色單色 Logo 要轉淺色剪影，SVG image 做不到）；這裡只留命中用的透明圈。
                  <circle cx={x} cy={y} r={10} fill="transparent" />
                ) : (
                  <circle
                    cx={x}
                    cy={y}
                    r={on ? 4.5 : 3}
                    fill="var(--foreground)"
                    fillOpacity={on ? 1 : 0.6}
                    className={on ? "mark-glow" : undefined}
                  />
                )}
                {(labeled.has(i) || on) && !p.logo && (
                  <text
                    x={x + 6}
                    y={y - 5}
                    fontSize={10}
                    fill={on ? "var(--foreground)" : "var(--muted)"}
                  >
                    {p.label}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      )}
      {width > 0 && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          {points.map((p, i) =>
            p.logo ? (
              <span
                key={p.id}
                className={`absolute transition-[transform,opacity,filter] duration-200 ${active === i ? "mark-glow" : ""}`}
                style={{
                  left: px(p.x),
                  top: py(p.y),
                  transform: `translate(-50%, -50%) scale(${active === i ? 1.3 : 1})`,
                  opacity: active === null || active === i ? 1 : 0.45,
                }}
              >
                <AdaptiveLogo src={p.logo} size={20} />
              </span>
            ) : null,
          )}
        </div>
      )}
      {a && active !== null && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute z-40 w-max rounded-md bg-surface-raised/95 px-2.5 py-1.5 text-xs shadow-lg ring-1 shadow-black/40 ring-border tabular-nums"
          style={{
            left: Math.min(W - 180, px(a.x) + 14),
            top: Math.max(0, py(a.y) - 52),
          }}
        >
          <span className="block font-semibold text-foreground">{a.label}</span>
          {a.sub && <span className="block text-muted">{a.sub}</span>}
          <span className="mt-0.5 block">
            <span className="text-muted">{xLabel}</span>{" "}
            <span className="text-foreground">{fmt(a.x, xFormat)}</span>
            <span className="text-muted"> · {yLabel}</span>{" "}
            <span className="text-foreground">{fmt(a.y, yFormat)}</span>
          </span>
        </span>
      )}
    </div>
  );
}

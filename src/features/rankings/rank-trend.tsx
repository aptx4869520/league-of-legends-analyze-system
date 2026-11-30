"use client";

import { useId, useRef, useState } from "react";
import { LineFade } from "@/features/common/line-fade";
import { Missing } from "@/features/common/missing";

export interface TrendPoint {
  date: string;
  rank: number;
  score: number;
}

/**
 * 排行頁的名次走勢（使用者 2026-11-08：放大、標高低點、懸停看日期）：
 * 線條由舊到新變亮（UI_DESIGN 第 38 條），下方淡淡的面積；今年最好名次標點與名次；
 * 懸停吸附最近一次更新，顯示日期、名次、分數。上升（最新名次比第一筆好）綠、下降紅。
 */
export function RankTrend({
  points,
  width = 168,
  height = 34,
}: {
  points: TrendPoint[];
  width?: number;
  height?: number;
}) {
  const id = useId().replace(/:/g, "");
  const ref = useRef<SVGSVGElement>(null);
  const [active, setActive] = useState<number | null>(null);
  if (points.length < 2) return <Missing className="text-xs" />;
  const W = width;
  const H = height;
  const PAD_TOP = 9; // 最好名次的標籤放在線上方
  const ranks = points.map((p) => p.rank);
  const best = Math.min(...ranks);
  const worst = Math.max(...ranks);
  const y = (r: number) =>
    worst === best
      ? (PAD_TOP + H) / 2
      : PAD_TOP + ((r - best) / (worst - best)) * (H - PAD_TOP - 2);
  const x = (i: number) => 2 + (i / (points.length - 1)) * (W - 4);
  const line = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.rank).toFixed(1)}`)
    .join("");
  const area = `${line}L${x(points.length - 1).toFixed(1)},${H}L${x(0).toFixed(1)},${H}Z`;
  const up = points[0].rank >= points.at(-1)!.rank;
  const color = up ? "var(--win)" : "var(--loss)";
  const bestIndex = ranks.lastIndexOf(best);
  const last = points.length - 1;

  const onMove = (e: React.PointerEvent) => {
    const box = ref.current?.getBoundingClientRect();
    if (!box) return;
    const rx = ((e.clientX - box.left) / box.width) * W;
    const i = Math.round(((rx - 2) / (W - 4)) * last);
    setActive(Math.max(0, Math.min(last, i)));
  };
  const a = active === null ? null : points[active];

  return (
    <span className="relative block" style={{ width: W }}>
      <svg
        ref={ref}
        viewBox={`0 0 ${W} ${H}`}
        width={W}
        height={H}
        role="img"
        aria-label={`Rank trend: #${points[0].rank} → #${points[last].rank}, best #${best}, worst #${worst}`}
        onPointerMove={onMove}
        onPointerLeave={() => setActive(null)}
        className="block overflow-visible"
      >
        <defs>
          <LineFade id={`${id}-line`} color={color} x1={0} x2={W} />
          <linearGradient id={`${id}-area`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" style={{ stopColor: color, stopOpacity: 0.16 }} />
            <stop offset="1" style={{ stopColor: color, stopOpacity: 0 }} />
          </linearGradient>
        </defs>
        <path d={area} fill={`url(#${id}-area)`} />
        <path
          d={line}
          fill="none"
          stroke={`url(#${id}-line)`}
          strokeWidth={1.5}
          strokeLinejoin="round"
        />
        {/* 今年最好名次：小點＋名次（與最後一點重疊時只畫最後一點）。 */}
        {bestIndex !== last && (
          <>
            <circle cx={x(bestIndex)} cy={y(best)} r={1.75} fill="var(--foreground)" />
            <text
              x={x(bestIndex)}
              y={y(best) - 3.5}
              textAnchor={bestIndex < 2 ? "start" : bestIndex > last - 2 ? "end" : "middle"}
              fontSize={8}
              fill="var(--muted)"
            >
              #{best}
            </text>
          </>
        )}
        <circle cx={x(last)} cy={y(points[last].rank)} r={2.25} fill={color} />
        {a && active !== null && (
          <>
            <line
              x1={x(active)}
              x2={x(active)}
              y1={PAD_TOP - 4}
              y2={H}
              stroke="var(--foreground)"
              strokeOpacity={0.35}
              strokeDasharray="2 2"
              vectorEffect="non-scaling-stroke"
            />
            <circle
              cx={x(active)}
              cy={y(a.rank)}
              r={2.75}
              fill="var(--foreground)"
              className="mark-glow"
            />
          </>
        )}
        {/* 透明的命中區：整塊都能觸發吸附。 */}
        <rect x={0} y={0} width={W} height={H} fill="transparent" />
      </svg>
      {a && active !== null && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-full z-40 mb-1.5 w-max -translate-x-1/2 rounded-md bg-surface-raised/95 px-2 py-1 text-[0.6875rem] whitespace-nowrap shadow-lg ring-1 shadow-black/40 ring-border tabular-nums"
          style={{ left: Math.max(36, Math.min(W - 36, x(active))) }}
        >
          <span className="text-muted">{a.date.slice(0, 10)}</span>{" "}
          <span className="font-semibold text-foreground">#{a.rank}</span>{" "}
          <span className="text-muted">{a.score} pts</span>
        </span>
      )}
    </span>
  );
}

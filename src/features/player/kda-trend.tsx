"use client";

import { useEffect, useId, useRef, useState } from "react";
import { LineFade } from "@/features/common/line-fade";
import { formatKda, kdaRatio } from "@/lib/stats/kda";

export interface KdaTrendGame {
  gameId: string;
  scheduledAt: string;
  result: "W" | "L" | null;
  opponent: string | null;
  kills: number | null;
  deaths: number | null;
  assists: number | null;
}

/** 刻度上限：Perfect 或極高的 KDA 頂到這裡，不讓一局把整條線壓扁。 */
const CAP = 10;

/**
 * 近期對局的 KDA 走勢（使用者 2026-11-23，ADR-502）：每局一點、由舊到新，點的顏色標勝（綠）敗（紅）；
 * 線條由舊到新變亮（原則 38），虛線是這段期間的平均 KDA。懸停吸附最近一局，顯示日期、對手、K/D/A。
 * games 依時間由新到舊傳入（與下方列表相同），沒有 K/D/A 的局略過；少於 3 局不畫。
 */
export function KdaTrend({ games, height = 70 }: { games: KdaTrendGame[]; height?: number }) {
  const id = useId().replace(/:/g, "");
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

  const points = games
    .filter((g) => g.kills !== null && g.deaths !== null && g.assists !== null)
    .map((g) => {
      const kda = kdaRatio(g.kills!, g.deaths!, g.assists!);
      return { ...g, kda, y: kda === "perfect" ? CAP : Math.min(CAP, kda) };
    })
    .reverse();
  if (points.length < 3) return null;

  const W = Math.max(width, 1);
  const H = height;
  // 上方留一塊空白給平均值標籤（使用者 2026-11-23：Avg 太近，放在上方空白處置中）。
  const TOP = 22;
  const BOTTOM = 4;
  const max = Math.max(...points.map((p) => p.y), 1);
  const x = (i: number) => 4 + (i / (points.length - 1)) * (W - 8);
  const y = (v: number) => TOP + (1 - v / max) * (H - TOP - BOTTOM);
  const line = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)},${y(p.y).toFixed(1)}`)
    .join("");
  const last = points.length - 1;
  const area = `${line}L${x(last).toFixed(1)},${H}L${x(0).toFixed(1)},${H}Z`;
  const avg = points.reduce((s, p) => s + p.y, 0) / points.length;

  const onMove = (e: React.PointerEvent) => {
    const r = box.current?.getBoundingClientRect();
    if (!r) return;
    const i = Math.round(((e.clientX - r.left - 4) / (W - 8)) * last);
    setActive(Math.max(0, Math.min(last, i)));
  };
  const a = active === null ? null : points[active];

  return (
    <div ref={box} className="relative" style={{ height: H + 16 }}>
      {width > 0 && (
        <svg
          viewBox={`0 0 ${W} ${H}`}
          width={W}
          height={H}
          role="img"
          aria-label={`近 ${points.length} 局 KDA 走勢，平均 ${avg.toFixed(1)}`}
          onPointerMove={onMove}
          onPointerLeave={() => setActive(null)}
          className="block overflow-visible"
        >
          <defs>
            <LineFade id={`${id}-line`} color="var(--foreground)" x1={0} x2={W} />
            <linearGradient id={`${id}-area`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" style={{ stopColor: "var(--foreground)", stopOpacity: 0.08 }} />
              <stop offset="1" style={{ stopColor: "var(--foreground)", stopOpacity: 0 }} />
            </linearGradient>
          </defs>
          <path d={area} fill={`url(#${id}-area)`} />
          <line
            x1={0}
            x2={W}
            y1={y(avg)}
            y2={y(avg)}
            stroke="var(--muted)"
            // 懸停時虛線變亮（使用者 2026-11-23：頂端一行＋懸停）。
            strokeOpacity={active === null ? 0.5 : 0.9}
            strokeDasharray="2 3"
          />
          <path
            d={line}
            fill="none"
            stroke={`url(#${id}-line)`}
            strokeWidth={1.25}
            strokeLinejoin="round"
          />
          {points.map((p, i) => (
            <circle
              key={p.gameId}
              cx={x(i)}
              cy={y(p.y)}
              r={active === i ? 3 : 2}
              fill={
                p.result === "W" ? "var(--win)" : p.result === "L" ? "var(--loss)" : "var(--muted)"
              }
              // 懸停的點發光（UI 原則 43）。
              className={active === i ? "mark-glow" : undefined}
              style={
                {
                  "--mark-color":
                    p.result === "W" ? "var(--win)" : p.result === "L" ? "var(--loss)" : undefined,
                } as React.CSSProperties
              }
            />
          ))}
          {active !== null && (
            <line
              x1={x(active)}
              x2={x(active)}
              y1={0}
              y2={H}
              stroke="var(--foreground)"
              strokeOpacity={0.3}
              strokeDasharray="2 2"
            />
          )}
          <rect x={0} y={0} width={W} height={H} fill="transparent" />
        </svg>
      )}
      {/* 頂端：左＝畫的是什麼（KDA），右＝平均（虛線圖例＋數值）。 */}
      <span className="pointer-events-none absolute inset-x-1 -top-2 flex h-5 items-center justify-between text-[10px] text-muted tabular-nums">
        <span>KDA</span>
        {/* 平均：前面一小段和圖上同樣的虛線，對照就知道虛線是平均（使用者 2026-11-23 選定放回頂端一行）。 */}
        <span className="flex items-center gap-1.5">
          <svg width="14" height="2" aria-hidden="true" className="overflow-visible">
            <line
              x1={0}
              x2={14}
              y1={1}
              y2={1}
              stroke="var(--muted)"
              strokeOpacity={0.8}
              strokeDasharray="2 3"
            />
          </svg>
          <span>Avg {avg.toFixed(1)}</span>
        </span>
      </span>
      {/* 底部兩端日期：像時間軸一樣看得出左舊右新。 */}
      <span className="pointer-events-none absolute inset-x-1 bottom-0 flex justify-between text-[10px] text-muted tabular-nums">
        <span>{points[0].scheduledAt.slice(5, 10).replace("-", "/")}</span>
        <span>{points[last].scheduledAt.slice(5, 10).replace("-", "/")}</span>
      </span>
      {a && active !== null && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute bottom-full z-40 mb-1.5 w-max rounded-md bg-surface-raised/95 px-2 py-1 text-[0.6875rem] whitespace-nowrap shadow-lg ring-1 shadow-black/40 ring-border tabular-nums"
          // 以點為中心，但靠近兩端時往內收、不超出圖的寬度；比圖還寬時換行（使用者 2026-11-23：資訊卡跑出卡片外）。
          style={{
            left: x(active),
            transform: `translateX(clamp(${-x(active)}px, -50%, calc(${W - x(active)}px - 100%)))`,
          }}
        >
          <span className="text-muted">{a.scheduledAt.slice(5, 10).replace("-", "/")}</span>{" "}
          <span className={a.result === "W" ? "text-win" : "text-loss"}>{a.result}</span>{" "}
          <span className="text-muted">vs {a.opponent ?? "TBD"}</span>{" "}
          <span className="text-foreground">
            {a.kills}/{a.deaths}/{a.assists}
          </span>{" "}
          {/* Perfect（零死亡）用暗黃色標出（使用者 2026-11-23）。 */}
          <span
            className={`font-semibold ${a.kda === "perfect" ? "text-kw-gold" : "text-foreground"}`}
          >
            {formatKda(a.kda)}
          </span>{" "}
          <span className="text-muted">(Avg {avg.toFixed(1)})</span>
        </span>
      )}
    </div>
  );
}

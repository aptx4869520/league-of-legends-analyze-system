"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import type { BuildPath } from "@/lib/stats/build-paths";
import { pct, wilson } from "@/lib/stats/rates";
import { BuildPathLabel, confidentTone, PATH_COLOR } from "./build-path-label";

export interface OffMetaPoint {
  id: string;
  name: string;
  image: string;
  href: string;
  path: BuildPath;
  games: number;
  wins: number;
  share: number;
  core: Array<{ id: string; name: string; image: string | null }>;
}

const PATHS = ["AP", "AD", "Tank"] as const;
const X_TICKS = [0.005, 0.01, 0.02, 0.05, 0.1, 0.15];
const X_MIN = 0.005;
const X_MAX = 0.15;
const PAD = { left: 44, right: 26, top: 24, bottom: 44 };

/**
 * 全英雄冷門流派探索圖（使用者 2026-12-11 從樣張選 E，ADR-518）：橫軸使用率（對數）、縱軸勝率，
 * 頭像大小是場數、外圈顏色是流派。懸停看核心出裝，點擊進英雄頁並停在該流派。
 */
export function OffMetaMap({ points }: { points: OffMetaPoint[] }) {
  const router = useRouter();
  const clip = useId();
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<string | null>(null);
  const [off, setOff] = useState<ReadonlySet<BuildPath>>(new Set());
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const narrow = width < 640;
  const W = Math.max(width, 1);
  const H = narrow ? 420 : 500;
  const rates = points.map((p) => p.wins / p.games);
  const yMin = Math.min(0.45, ...rates) - 0.03;
  const yMax = Math.max(0.55, ...rates) + 0.03;
  const x = (share: number) =>
    PAD.left +
    16 +
    (Math.log(Math.max(X_MIN, Math.min(X_MAX, share)) / X_MIN) / Math.log(X_MAX / X_MIN)) *
      (W - PAD.left - PAD.right - 16);
  const y = (rate: number) =>
    PAD.top + ((yMax - rate) / (yMax - yMin)) * (H - PAD.top - PAD.bottom);
  const radius = (games: number) =>
    (9 + Math.min(13, Math.sqrt(games) / 1.7)) * (narrow ? 0.72 : 1);
  const yTicks = [0.3, 0.4, 0.5, 0.6, 0.7, 0.8].filter((t) => t > yMin && t < yMax);
  const shown = points.filter((p) => !off.has(p.path));
  const a = shown.find((p) => p.id === active) ?? null;
  const card = a
    ? {
        left: Math.max(0, Math.min(W - 230, x(a.share) - 115)),
        below: y(a.wins / a.games) < 170,
      }
    : null;
  const ci = a ? wilson(a.wins, a.games)! : null;

  return (
    <div>
      <div role="group" aria-label="Build paths" className="mb-2 flex flex-wrap gap-5">
        {PATHS.map((p) => (
          <button
            key={p}
            type="button"
            aria-pressed={!off.has(p)}
            onClick={() =>
              setOff((prev) => {
                const next = new Set(prev);
                if (!next.delete(p)) next.add(p);
                return next;
              })
            }
            className={`inline-flex h-8 cursor-pointer items-center transition-opacity duration-200 ${off.has(p) ? "opacity-40 hover:opacity-70" : ""}`}
          >
            <BuildPathLabel path={p} />
          </button>
        ))}
      </div>
      <div ref={box} className="relative w-full select-none" style={{ height: H }}>
        {width > 0 && (
          <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block">
            <defs>
              <clipPath id={clip} clipPathUnits="objectBoundingBox">
                <circle cx="0.5" cy="0.5" r="0.5" />
              </clipPath>
            </defs>
            <g aria-hidden="true" fontSize={11} fill="var(--muted)" className="tabular-nums">
              {yTicks.map((t) => (
                <g key={t}>
                  <line
                    x1={PAD.left}
                    x2={W - 4}
                    y1={y(t)}
                    y2={y(t)}
                    stroke={t === 0.5 ? "var(--muted)" : "var(--border)"}
                    strokeOpacity={t === 0.5 ? 0.6 : 0.7}
                    strokeDasharray={t === 0.5 ? "4 4" : undefined}
                  />
                  <text x={PAD.left - 8} y={y(t) + 4} textAnchor="end">
                    {pct(t, 0)}
                  </text>
                </g>
              ))}
              {X_TICKS.map((t) => (
                <text key={t} x={x(t)} y={H - 24} textAnchor="middle">
                  {pct(t, t < 0.01 ? 1 : 0)}
                </text>
              ))}
              <text x={PAD.left} y={12}>
                Win Rate
              </text>
              <text x={W - 4} y={H - 6} textAnchor="end">
                Pick Share →
              </text>
            </g>
            {points.map((p) => {
              const hidden = off.has(p.path);
              const r = radius(p.games);
              const on = a?.id === p.id;
              return (
                <g key={p.id} transform={`translate(${x(p.share)} ${y(p.wins / p.games)})`}>
                  <a
                    href={p.href}
                    aria-label={`${p.name} ${p.path}，勝率 ${pct(p.wins / p.games)}，使用率 ${pct(p.share)}，${p.games} 場`}
                    aria-hidden={hidden || undefined}
                    tabIndex={hidden ? -1 : 0}
                    onClick={(e) => {
                      if (e.metaKey || e.ctrlKey || e.shiftKey) return;
                      e.preventDefault();
                      router.push(p.href);
                    }}
                    onPointerEnter={() => setActive(p.id)}
                    onPointerLeave={() => setActive(null)}
                    onFocus={(e) => {
                      if (e.currentTarget.matches(":focus-visible")) setActive(p.id);
                    }}
                    onBlur={() => setActive(null)}
                    className="outline-none transition-opacity duration-200"
                    style={{
                      opacity: hidden ? 0 : a && !on ? 0.2 : 1,
                      pointerEvents: hidden ? "none" : undefined,
                    }}
                  >
                    <image
                      href={p.image}
                      x={-r}
                      y={-r}
                      width={2 * r}
                      height={2 * r}
                      clipPath={`url(#${clip})`}
                    />
                    <circle
                      r={r}
                      fill="none"
                      stroke={PATH_COLOR[p.path]}
                      strokeWidth={on ? 3 : 2}
                      style={
                        on ? { filter: `drop-shadow(0 0 6px ${PATH_COLOR[p.path]})` } : undefined
                      }
                    />
                  </a>
                </g>
              );
            })}
          </svg>
        )}
        {a && card && ci && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute z-40 w-[230px] rounded-lg bg-surface-raised/95 px-3 py-2.5 text-xs shadow-lg shadow-black/30 backdrop-blur-sm tabular-nums"
            style={{
              left: card.left,
              ...(card.below
                ? { top: y(a.wins / a.games) + radius(a.games) + 10 }
                : { bottom: H - y(a.wins / a.games) + radius(a.games) + 10 }),
            }}
          >
            <div className="flex items-center justify-between gap-4">
              <span className="text-sm font-semibold text-foreground">{a.name}</span>
              <BuildPathLabel path={a.path} />
            </div>
            <div className="my-2 flex items-center gap-1.5">
              {a.core.map((i, n) => (
                <span key={i.id} className="inline-flex items-center gap-1.5">
                  {n > 0 && <span className="text-muted">›</span>}
                  {i.image ? (
                    // eslint-disable-next-line @next/next/no-img-element -- Data Dragon 小圖示
                    <img src={i.image} alt={i.name} width={28} height={28} className="rounded" />
                  ) : (
                    i.name
                  )}
                </span>
              ))}
            </div>
            <div>
              <span className={`font-semibold ${confidentTone(a.wins, a.games)}`}>
                {pct(a.wins / a.games)}
              </span>
              <span className="text-muted">｜</span>
              {pct(a.share)}
              <span className="text-muted">｜</span>
              {a.games.toLocaleString()} G
            </div>
            <div className="mt-1 text-muted">
              實際勝率可能落在 {pct(ci.low, 0)}～{pct(ci.high, 0)}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

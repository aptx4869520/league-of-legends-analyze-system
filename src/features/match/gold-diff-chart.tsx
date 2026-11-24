"use client";

import { useRef, useState } from "react";
import type { GoldPoint } from "@/lib/match/events";
import { LineFade } from "@/features/common/line-fade";
import { NoteTip } from "@/features/common/tip";

const W = 640;
const H = 220;
const PAD = { left: 48, right: 12, top: 12, bottom: 24 };

function formatK(v: number): string {
  if (v === 0) return "0";
  return `${v > 0 ? "+" : "−"}${(Math.abs(v) / 1000).toFixed(1)}k`;
}

/**
 * 經濟差折線（藍 − 紅）：零線以上為藍方領先、以下為紅方領先（Sheep Gold Difference）。
 * 純 SVG；最新差距與雙方最高領先直接標在圖上（使用者 2026-11-04：圖下不再另佔一行文字），
 * 完整摘要以 sr-only 提供給螢幕閱讀器。
 * 互動與雷達圖相同：滑鼠在圖內移動時吸附到最近的時間點、該點閃動，資訊卡緩慢跟在游標旁，移出圖才消失。
 */
export function GoldDiffChart({
  points,
  blueName,
  redName,
  blueLogo,
  redLogo,
}: {
  points: GoldPoint[];
  blueName: string;
  redName: string;
  /** 圖例用的隊伍 Logo；省略時顯示色點。 */
  blueLogo?: string | null;
  redLogo?: string | null;
}) {
  const svgRef = useRef<SVGSVGElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<number | null>(null);
  const [pointer, setPointer] = useState<{ left: number; top: number } | null>(null);
  if (points.length < 2) {
    return <NoteTip label="尚無足夠的經濟差紀錄（需至少一筆有遊戲時間的經濟差事件）。" />;
  }
  const maxT = Math.max(...points.map((p) => p.gameTimeMs), 60_000);
  const peak = Math.max(...points.map((p) => Math.abs(p.diff)), 1000);
  const step = peak <= 3000 ? 1000 : peak <= 6000 ? 2000 : 5000;
  const bound = Math.ceil(peak / step) * step;
  const innerW = W - PAD.left - PAD.right;
  const innerH = H - PAD.top - PAD.bottom;
  const x = (t: number) => PAD.left + (t / maxT) * innerW;
  const y = (d: number) => PAD.top + ((bound - d) / (2 * bound)) * innerH;
  const zero = y(0);
  const line = points.map((p, i) => `${i ? "L" : "M"}${x(p.gameTimeMs)},${y(p.diff)}`).join("");
  const area = `${line}L${x(points.at(-1)!.gameTimeMs)},${zero}L${x(0)},${zero}Z`;
  // 折線用全部資料；圓點只在與上一個圓點相距至少 1/40 橫軸時才畫（最後一點一定畫），
  // 避免補齊走勢時每分鐘落在相鄰兩格、圓點兩兩擠成一團。
  const markers: GoldPoint[] = [];
  for (const [i, p] of points.entries()) {
    const prev = markers.at(-1);
    if (!prev || i === points.length - 1 || p.gameTimeMs - prev.gameTimeMs >= maxT / 40)
      markers.push(p);
  }
  const ticks: number[] = [];
  for (let v = -bound; v <= bound; v += step) ticks.push(v);
  const minuteStep = maxT > 30 * 60_000 ? 10 : 5;
  const minutes: number[] = [];
  for (let m = 0; m * 60_000 <= maxT; m += minuteStep) minutes.push(m);
  const last = points.at(-1)!;
  const peakBlue = Math.max(...points.map((p) => p.diff));
  const peakRed = Math.min(...points.map((p) => p.diff));
  const id = `gold-${points.length}-${last.gameTimeMs}`;
  const peakBlueAt = points.findIndex((p) => p.diff === peakBlue);
  const peakRedAt = points.findIndex((p) => p.diff === peakRed);
  // 最高領先標籤：至少 1k、且不跟最新一點重疊（相距 1/12 橫軸以上）才標。
  const peakLabels = [
    { at: peakBlueAt, show: peakBlue >= 1000 },
    { at: peakRedAt, show: peakRed <= -1000 },
  ].filter(
    ({ at, show }) =>
      show && last.gameTimeMs - points[at].gameTimeMs >= maxT / 12 && at !== points.length - 1,
  );

  // 依游標的橫向位置吸附到最近的時間點。
  const onMove = (e: React.PointerEvent) => {
    const box = svgRef.current?.getBoundingClientRect();
    if (!box) return;
    const t = ((((e.clientX - box.left) / box.width) * W - PAD.left) / innerW) * maxT;
    let best = 0;
    for (const [i, p] of points.entries())
      if (Math.abs(p.gameTimeMs - t) < Math.abs(points[best].gameTimeMs - t)) best = i;
    if (best !== active) setActive(best);
    const w = cardRef.current?.offsetWidth ?? 150;
    const h = cardRef.current?.offsetHeight ?? 60;
    const gap = 16;
    setPointer({
      left: Math.max(16, Math.min(e.clientX + gap, window.innerWidth - w - 16)),
      top: Math.max(16, Math.min(e.clientY + gap, window.innerHeight - h - 16)),
    });
  };
  const hit = active !== null ? points[active] : null;
  const prevHit = active ? points[active - 1] : null;

  return (
    <figure
      className="relative"
      onPointerMove={onMove}
      onPointerLeave={() => {
        setActive(null);
        setPointer(null);
      }}
    >
      {/* 圖例只放 Logo＋隊名（零線以上藍方、以下紅方，由顏色區分）。 */}
      <div className="mb-2 flex flex-wrap justify-end gap-4 text-xs">
        <span className="inline-flex items-center gap-1.5">
          <LegendMark logo={blueLogo} color="bg-blue-side" />
          <span className="font-semibold text-blue-side">{blueName}</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <LegendMark logo={redLogo} color="bg-red-side" />
          <span className="font-semibold text-red-side">{redName}</span>
        </span>
      </div>
      <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" aria-hidden="true">
        <defs>
          <clipPath id={`${id}-above`}>
            <rect x="0" y="0" width={W} height={zero} />
          </clipPath>
          <clipPath id={`${id}-below`}>
            <rect x="0" y={zero} width={W} height={H - zero} />
          </clipPath>
        </defs>
        {ticks.map((v) => (
          <g key={v}>
            <line
              x1={PAD.left}
              x2={W - PAD.right}
              y1={y(v)}
              y2={y(v)}
              stroke="var(--border)"
              strokeDasharray={v === 0 ? undefined : "3 4"}
            />
            <text x={PAD.left - 6} y={y(v) + 3} textAnchor="end" fontSize="10" fill="var(--muted)">
              {formatK(v)}
            </text>
          </g>
        ))}
        {minutes.map((m) => (
          <text
            key={m}
            x={x(m * 60_000)}
            y={H - 6}
            textAnchor="middle"
            fontSize="10"
            fill="var(--muted)"
          >
            {m}
          </text>
        ))}
        <path d={area} fill="var(--blue-side)" opacity=".18" clipPath={`url(#${id}-above)`} />
        <path d={area} fill="var(--red-side)" opacity=".18" clipPath={`url(#${id}-below)`} />
        <defs>
          <LineFade
            id={`${id}-fade-blue`}
            color="var(--blue-side)"
            x1={PAD.left}
            x2={W - PAD.right}
          />
          <LineFade
            id={`${id}-fade-red`}
            color="var(--red-side)"
            x1={PAD.left}
            x2={W - PAD.right}
          />
        </defs>
        <path
          d={line}
          fill="none"
          stroke={`url(#${id}-fade-blue)`}
          strokeWidth="1.25"
          clipPath={`url(#${id}-above)`}
          pathLength={1}
          className="motion-draw"
          style={{ "--path-length": 1 } as React.CSSProperties}
        />
        <path
          d={line}
          fill="none"
          stroke={`url(#${id}-fade-red)`}
          strokeWidth="1.25"
          clipPath={`url(#${id}-below)`}
          pathLength={1}
          className="motion-draw"
          style={{ "--path-length": 1 } as React.CSSProperties}
        />
        {markers.map((p) => (
          <circle
            key={p.gameTimeMs}
            cx={x(p.gameTimeMs)}
            cy={y(p.diff)}
            r="2.5"
            fill={p.diff >= 0 ? "var(--blue-side)" : "var(--red-side)"}
          />
        ))}
        {/* 雙方最高領先：點旁的小字。 */}
        {peakLabels.map(({ at }) => {
          const p = points[at];
          return (
            <text
              key={at}
              x={x(p.gameTimeMs)}
              y={y(p.diff) + (p.diff > 0 ? -8 : 14)}
              textAnchor="middle"
              fontSize="9"
              fill="var(--muted)"
              className="tabular-nums"
            >
              最高 {formatK(Math.abs(p.diff)).replace("−", "+")}
            </text>
          );
        })}
        {/* 最新差距：最後一點旁的暗黃數字。 */}
        <text
          x={x(last.gameTimeMs) - 6}
          y={y(last.diff) + (last.diff >= 0 ? -8 : 16)}
          textAnchor="end"
          fontSize="11"
          fontWeight="600"
          fill="var(--warn)"
          className="tabular-nums"
        >
          {last.diff === 0 ? "持平" : formatK(Math.abs(last.diff)).replace("−", "+")}
        </text>
        {/* 吸附中的點：垂直參考線＋外圈脈動。 */}
        {hit && (
          <g>
            <line
              x1={x(hit.gameTimeMs)}
              x2={x(hit.gameTimeMs)}
              y1={PAD.top}
              y2={H - PAD.bottom}
              stroke="var(--foreground)"
              strokeOpacity="0.3"
              strokeDasharray="3 3"
            />
            <circle
              cx={x(hit.gameTimeMs)}
              cy={y(hit.diff)}
              r="3.5"
              fill={hit.diff >= 0 ? "var(--blue-side)" : "var(--red-side)"}
              className="mark-glow"
              style={
                {
                  "--mark-color": hit.diff >= 0 ? "var(--blue-side)" : "var(--red-side)",
                } as React.CSSProperties
              }
            />
            <circle
              cx={x(hit.gameTimeMs)}
              cy={y(hit.diff)}
              r="5"
              fill="none"
              stroke={hit.diff >= 0 ? "var(--blue-side)" : "var(--red-side)"}
              strokeWidth="1.5"
            >
              <animate attributeName="r" values="4;10;4" dur="1.2s" repeatCount="indefinite" />
              <animate
                attributeName="opacity"
                values="0.9;0;0.9"
                dur="1.2s"
                repeatCount="indefinite"
              />
            </circle>
          </g>
        )}
        {/* 透明的命中區：整個圖都能觸發吸附。 */}
        <rect x={0} y={0} width={W} height={H} fill="transparent" />
      </svg>
      {hit && pointer && (
        <div
          ref={cardRef}
          aria-hidden="true"
          className="pointer-events-none fixed z-50 w-max min-w-36 rounded-lg bg-surface-raised px-3 py-2.5 text-xs shadow-xl ring-1 shadow-black/40 ring-border transition-[left,top] duration-500 ease-[cubic-bezier(0.2,0.8,0.25,1)]"
          style={{ left: pointer.left, top: pointer.top }}
        >
          <p className="text-muted tabular-nums">{clock(hit.gameTimeMs)}</p>
          <p className="mt-1.5 flex items-center gap-1.5 border-t border-border/60 pt-1.5">
            {hit.diff === 0 ? (
              <span className="text-foreground">持平</span>
            ) : (
              <>
                <LegendMark
                  logo={hit.diff > 0 ? blueLogo : redLogo}
                  color={hit.diff > 0 ? "bg-blue-side" : "bg-red-side"}
                />
                <span
                  className={`font-semibold ${hit.diff > 0 ? "text-blue-side" : "text-red-side"}`}
                >
                  {hit.diff > 0 ? blueName : redName}
                </span>
                <span className="ml-auto pl-3 text-sm font-semibold text-warn tabular-nums">
                  {formatK(Math.abs(hit.diff)).replace("−", "+")}
                </span>
              </>
            )}
          </p>
          {prevHit && hit.diff !== prevHit.diff && (
            <p className="mt-1 text-muted tabular-nums">
              Change{" "}
              <span className={hit.diff > prevHit.diff ? "text-blue-side" : "text-red-side"}>
                {hit.diff > prevHit.diff ? blueName : redName}{" "}
                {formatK(Math.abs(hit.diff - prevHit.diff)).replace("−", "+")}
              </span>
            </p>
          )}
        </div>
      )}
      <figcaption className="sr-only">
        橫軸為分鐘。{blueName} 最高領先 {peakBlue > 0 ? formatK(peakBlue) : "無"}；{redName}{" "}
        最高領先 {peakRed < 0 ? formatK(-peakRed) : "無"}；最新{" "}
        {Math.round(last.gameTimeMs / 60_000)} 分{" "}
        {last.diff === 0
          ? "持平"
          : `${last.diff > 0 ? blueName : redName} 領先 ${formatK(Math.abs(last.diff))}`}
        。
      </figcaption>
    </figure>
  );
}

const clock = (ms: number) => {
  const sec = Math.round(ms / 1000);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
};

/** 圖例用的隊伍小 Logo；沒有圖片時用色點。 */
function LegendMark({ logo, color }: { logo?: string | null; color: string }) {
  if (!logo) return <span aria-hidden="true" className={`h-2 w-2 rounded-full ${color}`} />;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- 隊伍小圖
    <img
      src={logo}
      alt=""
      aria-hidden="true"
      width={16}
      height={16}
      className="size-4 object-contain"
    />
  );
}

"use client";

import { useRef, useState } from "react";
import { RoleIcon } from "@/features/common/viz";
import { Tip } from "@/features/common/tip";
import { LiveSection } from "./live-detail-panels";
import {
  laneRadars,
  RADAR_AXES,
  ROLE_LABEL,
  type LaneRadar,
  type LiveGameView,
} from "@/lib/live/live-game";
import { Missing, orMissing } from "@/features/common/missing";

/**
 * 五路對位雷達：每一路一張，藍紅兩名選手疊在同一張六角圖上（傷轉、參團、經濟、KDA、補刀、傷害）。
 * 各軸以全場十人的最大值為外圈，五張之間可以互相比較；每一軸都是越外圈越好。
 * 即時來源沒有承傷，以經濟代替。
 * 互動與隊伍頁雷達圖相同（UI_DESIGN 原則 28）：游標吸附最近的軸、雙方該軸頂點閃動，資訊卡緩慢跟在游標旁。
 */
export function LaneRadars({ view }: { view: LiveGameView }) {
  const radars = laneRadars(view.players);
  return (
    <LiveSection title="Lane Radar" sub="對位雷達" className="p-4">
      {/* 五路固定排成一排；版面太窄時橫向捲動，不換行。 */}
      <div className="overflow-x-auto">
        <div className="grid min-w-[36rem] grid-cols-5 gap-2">
          {radars.map((r) => (
            <RadarCard key={r.role} radar={r} />
          ))}
        </div>
      </div>
    </LiveSection>
  );
}

// 外圍留 34 單位給軸名，字不會擠到圖或被裁掉。
const SIZE = 172;
const CENTER = SIZE / 2;
const RADIUS = 50;
const RING_STEPS = [0.25, 0.5, 0.75, 1];

const point = (i: number, r: number) => {
  // 第一個軸在正上方，順時針排列。
  const angle = -Math.PI / 2 + (i * 2 * Math.PI) / RADAR_AXES.length;
  return [CENTER + Math.cos(angle) * r, CENTER + Math.sin(angle) * r] as const;
};
const polygon = (values: readonly number[]) =>
  values.map((v, i) => point(i, Math.max(0.04, v) * RADIUS).join(",")).join(" ");

const formatRaw = (key: (typeof RADAR_AXES)[number]["key"], v: number | null) =>
  v === null
    ? "–"
    : key === "killParticipation" || key === "damageShare"
      ? `${Math.round(v * 100)}%`
      : key === "conversion"
        ? v.toFixed(2)
        : key === "kda"
          ? v.toFixed(1)
          : key === "gold"
            ? `${(v / 1000).toFixed(1)}k`
            : String(v);

/**
 * 每個軸表現較好的一方（每一軸都是越高越好），用暗黃色頂點標示；
 * 相同或有一方沒有資料時不標。
 */
function bestSide(radar: LaneRadar, axis: number): "blue" | "red" | null {
  const b = radar.values.blue?.raw[axis];
  const r = radar.values.red?.raw[axis];
  if (b == null || r == null || b === r) return null;
  return b > r ? "blue" : "red";
}

function RadarCard({ radar }: { radar: LaneRadar }) {
  const { blue, red, values } = radar;
  const svgRef = useRef<SVGSVGElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState<number | null>(null);
  const [pointer, setPointer] = useState<{ left: number; top: number } | null>(null);
  const n = RADAR_AXES.length;
  // 依游標相對圓心的角度吸附到最近的軸；卡片放游標右下方，超出視窗時往內收。
  const onMove = (e: React.PointerEvent) => {
    const box = svgRef.current?.getBoundingClientRect();
    if (!box) return;
    const dx = ((e.clientX - box.left) / box.width) * SIZE - CENTER;
    const dy = ((e.clientY - box.top) / box.height) * SIZE - CENTER;
    const angle = Math.atan2(dy, dx) + Math.PI / 2;
    const i = Math.round(((angle + Math.PI * 2) % (Math.PI * 2)) / ((Math.PI * 2) / n)) % n;
    if (i !== active) setActive(i);
    const w = cardRef.current?.offsetWidth ?? 170;
    const h = cardRef.current?.offsetHeight ?? 80;
    setPointer({
      left: Math.max(16, Math.min(e.clientX + 16, window.innerWidth - w - 16)),
      top: Math.max(16, Math.min(e.clientY + 16, window.innerHeight - h - 16)),
    });
  };
  const summary = (side: "blue" | "red") => {
    const p = side === "blue" ? blue : red;
    const v = values[side];
    if (!p || !v) return "";
    return `${p.name}：${RADAR_AXES.map((a, i) => `${a.label} ${formatRaw(a.key, v.raw[i])}`).join("、")}`;
  };
  return (
    <figure
      className="relative flex min-w-0 flex-col"
      onPointerMove={onMove}
      onPointerLeave={() => {
        setActive(null);
        setPointer(null);
      }}
    >
      <span className="absolute top-0 left-0">
        <Tip label={ROLE_LABEL[radar.role]} mode="float">
          <RoleIcon role={radar.role === "bottom" ? "bot" : radar.role} size={16} />
        </Tip>
      </span>
      <svg
        ref={svgRef}
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        className="w-full"
        role="img"
        aria-label={`${ROLE_LABEL[radar.role]}對位雷達。${summary("blue")}。${summary("red")}。`}
      >
        {/* 底層與隊伍頁雷達圖（RadarChart）相同：最外圈稍亮並帶極淡底色、中間一圈虛線，其他圈很淡。 */}
        {RING_STEPS.map((step) => (
          <polygon
            key={step}
            points={polygon(RADAR_AXES.map(() => step))}
            fill={step === 1 ? "var(--foreground)" : "none"}
            fillOpacity={step === 1 ? 0.035 : undefined}
            stroke="var(--foreground)"
            strokeOpacity={step === 1 ? 0.28 : step === 0.5 ? 0.24 : 0.12}
            strokeWidth="1"
            strokeDasharray={step === 0.5 ? "3 3" : undefined}
          />
        ))}
        {RADAR_AXES.map((a, i) => {
          const [x, y] = point(i, RADIUS);
          const [lx, ly] = point(i, RADIUS + 18);
          return (
            <g key={a.key}>
              <line
                x1={CENTER}
                y1={CENTER}
                x2={x}
                y2={y}
                stroke="var(--foreground)"
                strokeOpacity={i === active ? 0.5 : 0.12}
                strokeDasharray={i === active ? "3 3" : undefined}
                strokeWidth="1"
              />
              <text
                x={lx}
                y={ly}
                textAnchor="middle"
                dominantBaseline="middle"
                fontSize="9"
                fill={i === active ? "var(--foreground)" : "var(--muted)"}
              >
                {a.label}
              </text>
            </g>
          );
        })}
        {(["red", "blue"] as const).map((side) => {
          const v = values[side];
          if (!v) return null;
          const color = side === "blue" ? "var(--blue-side)" : "var(--red-side)";
          return (
            <g key={side}>
              <polygon
                points={polygon(v.norm)}
                fill={color}
                fillOpacity="0.18"
                stroke={color}
                strokeWidth="1.25"
                strokeLinejoin="round"
              />
              {v.norm.map((n, i) => {
                const [x, y] = point(i, Math.max(0.04, n) * RADIUS);
                const best = bestSide(radar, i) === side;
                return (
                  <g key={i}>
                    <circle
                      cx={x}
                      cy={y}
                      r={best ? 2.75 : 1.75}
                      fill={best ? "var(--warn)" : color}
                      className={i === active ? "mark-glow" : undefined}
                      style={
                        { "--mark-color": best ? "var(--warn)" : color } as React.CSSProperties
                      }
                    />
                    {i === active && (
                      <circle cx={x} cy={y} r="4" fill="none" stroke={color} strokeWidth="1.25">
                        <animate
                          attributeName="r"
                          values="3;8;3"
                          dur="1.2s"
                          repeatCount="indefinite"
                        />
                        <animate
                          attributeName="opacity"
                          values="0.9;0;0.9"
                          dur="1.2s"
                          repeatCount="indefinite"
                        />
                      </circle>
                    )}
                  </g>
                );
              })}
            </g>
          );
        })}
        {/* 透明的命中區：整張圖都能觸發吸附。 */}
        <rect x={0} y={0} width={SIZE} height={SIZE} fill="transparent" />
      </svg>
      {active !== null && pointer && (
        <div
          ref={cardRef}
          aria-hidden="true"
          className="pointer-events-none fixed z-50 w-max min-w-40 rounded-lg bg-surface-raised px-3 py-2.5 text-xs shadow-xl ring-1 shadow-black/40 ring-border transition-[left,top] duration-500 ease-[cubic-bezier(0.2,0.8,0.25,1)]"
          style={{ left: pointer.left, top: pointer.top }}
        >
          <p className="font-semibold text-foreground">
            {ROLE_LABEL[radar.role]} · {RADAR_AXES[active].label}
          </p>
          <div className="mt-2 space-y-1 border-t border-border/60 pt-2">
            {(["blue", "red"] as const).map((side) => {
              const p = side === "blue" ? blue : red;
              const v = values[side]?.raw[active] ?? null;
              const best = bestSide(radar, active) === side;
              return (
                <p key={side} className="flex items-center justify-between gap-4">
                  <span
                    className={`font-semibold ${side === "blue" ? "text-blue-side" : "text-red-side"}`}
                  >
                    {p?.name ?? <Missing />}
                  </span>
                  <span
                    className={`tabular-nums ${best ? "text-sm font-semibold text-warn" : "text-foreground"}`}
                  >
                    {orMissing(formatRaw(RADAR_AXES[active].key, v))}
                  </span>
                </p>
              );
            })}
          </div>
        </div>
      )}
      {/* 選手名稱縮小、並排在左下角（藍方在前）。 */}
      <figcaption className="flex min-w-0 gap-2 text-[10px] leading-tight">
        <span className="truncate font-semibold text-blue-side">{blue?.name ?? <Missing />}</span>
        <span className="truncate font-semibold text-red-side">{red?.name ?? <Missing />}</span>
      </figcaption>
    </figure>
  );
}

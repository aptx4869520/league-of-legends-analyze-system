"use client";

import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { RadarAxis } from "@/lib/stats/radar";
import { Missing, orMissing } from "@/features/common/missing";

const pctText = (p: number) => `${Math.round(p * 100)}`;

/**
 * 同範圍百分位雷達圖（全站共用）。未知的軸畫在圓心並以虛線點標示。
 * 互動（使用者 2026-11-04）：滑鼠在圖內移動時吸附到最近的軸頂點、該點閃動，
 * 浮出資訊卡（數值、名次、中位數）；卡片以緩動慢慢跟在游標旁（不限左右），移出圖形範圍才消失。
 */
export function RadarChart({
  axes,
  size = 280,
  pad = 56,
  padX,
  inlineValues = false,
  labelRatio = 1.18,
  labelCenterBand = 4,
  className = "h-auto w-full max-w-sm",
  medianLabel = true,
  color = "var(--accent)",
  subject = "本隊",
  values = true,
  dots = "all",
  labelSize = 13,
  fillOpacity = 0.16,
  gridFill = 0.035,
  gridStrength = 1,
  compare,
}: {
  axes: RadarAxis[];
  size?: number;
  /** 圖形外留給軸標籤的空間（viewBox 單位）；小圖可縮小讓圖形佔比變大。 */
  pad?: number;
  /** 左右的留白，預設與 pad 相同；軸多、標籤長時加寬，不必把整張圖放大。 */
  padX?: number;
  /** 數值和軸名放同一行：軸多時上下相鄰的兩行字會互相壓到。 */
  inlineValues?: boolean;
  /** 軸標籤離圓心的距離（相對半徑）；軸多時拉遠，相鄰標籤才有距離。 */
  labelRatio?: number;
  /** 水平距離圓心小於這個值的軸，標籤置中；軸多時靠近上下的標籤才不會擠向同一側。 */
  labelCenterBand?: number;
  className?: string;
  medianLabel?: boolean;
  /** 圖形顏色（隊伍頁用白色）。 */
  color?: string;
  /** 資訊卡上「本隊／選手」那一列的名稱。 */
  subject?: string;
  /** 軸名下方是否顯示數值（選手頁看板只放軸名，數值看資訊卡，使用者 2026-11-04 參考 Sheep Esports）。 */
  values?: boolean;
  /** 頂點：全部畫，或只畫吸附中的那一點（圖形只留白色外框）。 */
  dots?: "all" | "active";
  labelSize?: number;
  /** 圖形填色與最外圈底色的濃度（看板上調暗，使用者 2026-11-04）。 */
  fillOpacity?: number;
  gridFill?: number;
  /** 格線與軸線的亮度倍數（看板上調暗，使用者 2026-11-05）。 */
  gridStrength?: number;
  /**
   * 比對頁的第二組（ADR-188）：依軸 key 對齊，畫在主圖形下方；資訊卡同時列出雙方。
   * 不傳時與原本完全相同。
   */
  compare?: { axes: RadarAxis[]; color: string; subject: string };
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const [active, setActive] = useState<number | null>(null);
  // 游標位置（視窗座標）：資訊卡以緩動跟在游標旁，不固定在點的左右兩側。
  const [pointer, setPointer] = useState<{ left: number; top: number } | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const sidePad = padX ?? pad;
  const cx = size / 2 + sidePad;
  const cy = size / 2 + pad;
  const r = size / 2;
  const n = axes.length;
  const viewW = size + sidePad * 2;
  const viewH = size + pad * 2;
  const at = (i: number, ratio: number) => {
    const angle = -Math.PI / 2 + (i / n) * Math.PI * 2;
    return [cx + Math.cos(angle) * r * ratio, cy + Math.sin(angle) * r * ratio] as const;
  };
  const ring = (ratio: number) => axes.map((_, i) => at(i, ratio).join(",")).join(" ");
  const shape = axes.map((a, i) => at(i, a.percentile ?? 0).join(",")).join(" ");
  const other = compare ? new Map(compare.axes.map((a) => [a.key, a])) : null;
  const otherShape = other
    ? axes.map((a, i) => at(i, other.get(a.key)?.percentile ?? 0).join(",")).join(" ")
    : null;

  // 依滑鼠相對圓心的角度吸附到最近的軸。
  const onMove = (e: React.PointerEvent) => {
    const box = svgRef.current?.getBoundingClientRect();
    if (!box || n === 0) return;
    const x = ((e.clientX - box.left) / box.width) * viewW - cx;
    const y = ((e.clientY - box.top) / box.height) * viewH - cy;
    const angle = Math.atan2(y, x) + Math.PI / 2;
    const i = Math.round(((angle + Math.PI * 2) % (Math.PI * 2)) / ((Math.PI * 2) / n)) % n;
    if (i !== active) setActive(i);
    // 卡片放游標右下方 16px，超出視窗時往內收（尺寸在事件中量，不在 render 讀 ref）。
    const w = cardRef.current?.offsetWidth ?? 180;
    const h = cardRef.current?.offsetHeight ?? 90;
    const gap = 16;
    setPointer({
      left: Math.max(16, Math.min(e.clientX + gap, window.innerWidth - w - 16)),
      top: Math.max(16, Math.min(e.clientY + gap, window.innerHeight - h - 16)),
    });
  };

  // 位置變化用較慢的緩動（使用者 2026-11-04：緩慢跟隨，不限左右）。
  const card = active !== null && pointer ? { a: axes[active], ...pointer } : null;
  const rankTone = (a: RadarAxis) =>
    a.rank === null || a.total === 0
      ? "bg-surface-raised text-muted"
      : // 前三名金色優先，其餘照三等分（使用者 2026-11-24：和轉會頁的名次同一套）。
        a.rank <= 3
        ? "bg-surface-raised text-accent"
        : a.rank <= a.total / 3
          ? "bg-surface-raised text-win"
          : a.rank > (a.total * 2) / 3
            ? "bg-surface-raised text-loss"
            : "bg-surface-raised text-foreground";

  return (
    <div
      ref={wrapRef}
      className={`relative ${className}`}
      onPointerMove={onMove}
      onPointerLeave={() => {
        setActive(null);
        setPointer(null);
      }}
    >
      <svg
        ref={svgRef}
        viewBox={`0 0 ${viewW} ${viewH}`}
        className="h-full w-full"
        role="img"
        aria-label={`百分位雷達圖：${axes
          .map(
            (a) =>
              `${a.label} ${a.percentile === null ? "無資料" : `第 ${pctText(a.percentile)} 百分位`}`,
          )
          .join("、")}`}
      >
        {/*
          底層格線：小圖（隊伍頁標頭）縮放後線會變細、邊框色又太暗，所以線寬固定為螢幕 1px（non-scaling-stroke），
          顏色用前景色低透明度；最外圈稍亮並帶極淡底色，標出圖形範圍；中位數（50%）為虛線。
        */}
        {[1, 0.75, 0.5, 0.25].map((ratio) => (
          <polygon
            key={ratio}
            points={ring(ratio)}
            fill={ratio === 1 ? "var(--foreground)" : "none"}
            fillOpacity={ratio === 1 ? gridFill : undefined}
            stroke="var(--foreground)"
            strokeOpacity={(ratio === 1 ? 0.28 : ratio === 0.5 ? 0.24 : 0.12) * gridStrength}
            strokeWidth={1}
            strokeDasharray={ratio === 0.5 ? "3 3" : undefined}
            vectorEffect="non-scaling-stroke"
          />
        ))}
        {axes.map((_, i) => {
          const [x, y] = at(i, 1);
          return (
            <line
              key={i}
              x1={cx}
              y1={cy}
              x2={x}
              y2={y}
              stroke="var(--foreground)"
              strokeOpacity={(i === active ? 0.5 : 0.12) * gridStrength}
              strokeDasharray={i === active ? "3 3" : undefined}
              vectorEffect="non-scaling-stroke"
            />
          );
        })}
        <g
          className="motion-pop"
          style={{ transformBox: "view-box", transformOrigin: `${cx}px ${cy}px` }}
        >
          {compare && otherShape && (
            <>
              <polygon
                points={otherShape}
                fill={compare.color}
                fillOpacity={fillOpacity}
                stroke={compare.color}
                strokeWidth={1.5}
                strokeLinejoin="round"
              />
              {axes.map((a, i) => {
                const p = other!.get(a.key)?.percentile;
                if (p == null || (dots !== "all" && i !== active)) return null;
                const [x, y] = at(i, p);
                return (
                  <circle
                    key={`cmp-${a.key}`}
                    cx={x}
                    cy={y}
                    r={i === active ? 5.5 : 3.5}
                    fill={compare.color}
                    stroke="var(--surface)"
                    strokeWidth={1.25}
                    className={i === active ? "mark-glow" : undefined}
                    style={
                      {
                        transition: "r 160ms ease",
                        "--mark-color": compare.color,
                      } as React.CSSProperties
                    }
                  />
                );
              })}
            </>
          )}
          <polygon
            points={shape}
            fill={color}
            fillOpacity={fillOpacity}
            stroke={color}
            strokeWidth={1.5}
            strokeLinejoin="round"
          />
          {axes.map((a, i) => {
            const [x, y] = at(i, a.percentile ?? 0);
            const on = i === active;
            return (
              <g key={a.key}>
                {/* 選中的點：外圈脈動（閃動）＋放大。 */}
                {on && (
                  <circle cx={x} cy={y} r={6} fill="none" stroke={color} strokeWidth={1.5}>
                    <animate
                      attributeName="r"
                      values="5;11;5"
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
                {(dots === "all" || on) && (
                  <circle
                    cx={x}
                    cy={y}
                    r={on ? 5.5 : 3.5}
                    fill={
                      a.percentile === null ? "var(--surface)" : on ? "var(--foreground)" : color
                    }
                    stroke={a.percentile === null ? "var(--muted)" : "var(--surface)"}
                    strokeWidth={1.25}
                    strokeDasharray={a.percentile === null ? "2 2" : undefined}
                    className={on ? "mark-glow" : undefined}
                    style={{ transition: "r 160ms ease" }}
                  />
                )}
              </g>
            );
          })}
        </g>
        {axes.map((a, i) => {
          const [x, y] = at(i, labelRatio);
          const anchor = Math.abs(x - cx) < labelCenterBand ? "middle" : x > cx ? "start" : "end";
          // 兩行文字（名稱＋數值）往圖形外側堆疊：正上方的軸整塊往上、正下方的往下，
          // 左右兩側置中；避免數值行落進圖形，蓋到百分位 100% 的頂點。
          const dy =
            !values || inlineValues
              ? "0.35em"
              : anchor !== "middle"
                ? "-0.2em"
                : y < cy
                  ? "-1.2em"
                  : "0.8em";
          return (
            <text
              key={a.key}
              x={x}
              y={y}
              textAnchor={anchor}
              fontSize={labelSize}
              fontWeight={values ? undefined : 600}
              fill={i === active ? "var(--foreground)" : "var(--muted)"}
            >
              <tspan x={x} dy={dy}>
                {a.label}
              </tspan>
              {values && (
                <tspan
                  x={inlineValues ? undefined : x}
                  dx={inlineValues ? "0.4em" : undefined}
                  dy={inlineValues ? undefined : "1.25em"}
                  fill="var(--foreground)"
                  fontWeight={600}
                >
                  {a.display}
                </tspan>
              )}
            </text>
          );
        })}
        {medianLabel && (
          <text x={cx + 4} y={cy - r / 2 - 4} fontSize={10} fill="var(--muted)">
            中位數
          </text>
        )}
        {/* 透明的命中區：整個圖形範圍都能觸發吸附。 */}
        <rect x={0} y={0} width={viewW} height={viewH} fill="transparent" />
      </svg>
      {/* 掛到 body：祖先有 transform、filter 等屬性時，fixed 會改以該祖先定位，卡片就不在游標旁。 */}
      {card &&
        createPortal(
          <div
            ref={cardRef}
            aria-hidden="true"
            className="pointer-events-none fixed z-50 w-max min-w-40 rounded-lg bg-surface-raised px-3 py-2.5 text-xs shadow-xl ring-1 shadow-black/40 ring-border transition-[left,top] duration-500 ease-[cubic-bezier(0.2,0.8,0.25,1)]"
            style={{ left: card.left, top: card.top }}
          >
            <p className="font-semibold text-foreground">{card.a.label}</p>
            <div className="mt-2 border-t border-border/60 pt-2">
              <p className="flex items-center justify-between gap-4">
                <span className="flex items-center gap-1.5 text-muted">
                  {compare && (
                    <span
                      aria-hidden="true"
                      className="size-2 rounded-full"
                      style={{ background: color }}
                    />
                  )}
                  {subject}
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="text-sm font-semibold text-foreground tabular-nums">
                    {orMissing(card.a.display)}
                  </span>
                  {card.a.rank !== null && (
                    <span
                      className={`rounded px-1.5 py-0.5 text-[0.6875rem] font-semibold tabular-nums ${rankTone(card.a)}`}
                    >
                      第 {card.a.rank}／{card.a.total}
                    </span>
                  )}
                </span>
              </p>
              {compare &&
                (() => {
                  const o = other!.get(card.a.key);
                  return (
                    <p className="mt-1 flex items-center justify-between gap-4">
                      <span className="flex items-center gap-1.5 text-muted">
                        <span
                          aria-hidden="true"
                          className="size-2 rounded-full"
                          style={{ background: compare.color }}
                        />
                        {compare.subject}
                      </span>
                      <span className="flex items-center gap-1.5">
                        <span className="text-sm font-semibold text-foreground tabular-nums">
                          {o?.display ?? <Missing />}
                        </span>
                        {o && o.rank !== null && (
                          <span
                            className={`rounded px-1.5 py-0.5 text-[0.6875rem] font-semibold tabular-nums ${rankTone(o)}`}
                          >
                            第 {o.rank}／{o.total}
                          </span>
                        )}
                      </span>
                    </p>
                  );
                })()}
              {/* 沒有母體可比（例如英雄頁的官方 1–3 分評分）時不顯示中位數列。 */}
              {(medianLabel || card.a.median !== null) && (
                <p className="mt-1 flex items-center justify-between gap-4">
                  <span className="text-muted">中位數</span>
                  <span className="text-muted tabular-nums">{card.a.median ?? <Missing />}</span>
                </p>
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

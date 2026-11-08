"use client";

import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { LineFade } from "@/features/common/line-fade";
import { Tip } from "@/features/common/tip";

export interface EloBoardTeam {
  id: string;
  code: string;
  name: string;
  /** 伺服器算好的 Logo（用戶端不能讀媒體快取索引）。 */
  logo: ReactNode;
  rating: number;
  delta: number;
  games: number;
  recentWins: number;
  recentGames: number;
  points: Array<{ x: number; y: number }>;
}

/** 預設上色的隊數；其他隊是灰色背景線，懸停或點圓點才亮。 */
const DEFAULT_LIT = 5;
const PLOT = 1000;
const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");

const formatDay = (ms: number, withYear: boolean) => {
  const d = new Date(ms);
  const md = `${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")}`;
  return withYear ? `${d.getFullYear()}/${md}` : md;
};
const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(Math.round(n))}`;

/** 最後一個 x ≤ target 的點；還沒開始比賽回傳 null。 */
function pointAt(points: EloBoardTeam["points"], target: number) {
  let lo = 0;
  let hi = points.length - 1;
  let found: EloBoardTeam["points"][number] | null = null;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (points[mid].x <= target) {
      found = points[mid];
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}

/**
 * Elo 排行＋走勢：只讓前幾隊上色，其餘淡成背景線；懸停排行列突顯該隊，點圓點開關。
 * 圖用可伸展的 viewBox（線寬固定），文字與 Logo 是 HTML，字不會跟著圖縮放。
 */
export function EloBoard({ teams, year }: { teams: EloBoardTeam[]; year: string | null }) {
  const [lit, setLit] = useState(() => new Set(teams.slice(0, DEFAULT_LIT).map((t) => t.id)));
  const [focus, setFocus] = useState<string | null>(null);
  const [hoverX, setHoverX] = useState<number | null>(null);
  const fadeId = useId();
  const svgRef = useRef<SVGSVGElement>(null);

  // 顏色依隊伍 id 固定（同一隊切換篩選時盡量不換色，不依排名）。
  const colors = useMemo(() => {
    const sorted = [...teams].sort((a, b) => a.id.localeCompare(b.id));
    return new Map(sorted.map((t, i) => [t.id, `var(--series-${(i % 8) + 1})`]));
  }, [teams]);

  const { xs, minX, maxX, minY, maxY, ticks } = useMemo(() => {
    const all = teams.flatMap((t) => t.points);
    const ys = all.map((p) => p.y);
    const span = Math.max(...ys) - Math.min(...ys);
    const step = span > 900 ? 200 : 100;
    const low = Math.floor((Math.min(...ys) - 15) / step) * step;
    const high = Math.ceil((Math.max(...ys) + 15) / step) * step;
    const yTicks: number[] = [];
    for (let v = low; v <= high; v += step) yTicks.push(v);
    const sorted = [...new Set(all.map((p) => p.x))].sort((a, b) => a - b);
    return {
      xs: sorted,
      minX: sorted[0],
      maxX: sorted.at(-1)!,
      minY: low,
      maxY: high,
      ticks: yTicks,
    };
  }, [teams]);

  // 進場由左往右展開；切換年份或賽區時整個元件重建（key），會再播一次。
  useEffect(() => {
    svgRef.current?.animate(
      { clipPath: ["inset(0 100% 0 0)", "inset(0 0 0 0)"] },
      { duration: 800, easing: "cubic-bezier(0.16, 1, 0.3, 1)" },
    );
  }, []);

  const sx = (x: number) => (maxX === minX ? PLOT / 2 : ((x - minX) / (maxX - minX)) * PLOT);
  const sy = (y: number) => PLOT - ((y - minY) / (maxY - minY)) * PLOT;

  const xTicks = useMemo(() => {
    const out: Array<{ x: number; label: string }> = [];
    const first = new Date(minX);
    const last = new Date(maxX);
    if (year) {
      for (let m = first.getUTCMonth() + 1; m <= last.getUTCMonth(); m++)
        out.push({ x: Date.UTC(first.getUTCFullYear(), m, 1), label: MONTHS[m] });
    } else {
      const span = last.getUTCFullYear() - first.getUTCFullYear();
      const step = span > 8 ? 2 : 1;
      for (let y = last.getUTCFullYear(); y > first.getUTCFullYear(); y -= step)
        out.push({ x: Date.UTC(y, 0, 1), label: String(y) });
    }
    return out;
  }, [minX, maxX, year]);

  const isOn = (id: string) => lit.has(id) || focus === id;
  const toggle = (id: string) =>
    setLit((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // 線尾 Logo 避開重疊：依 y 排序後至少相隔 6.5%（約一個 Logo 高）。
  const ends = teams
    .filter((t) => isOn(t.id))
    .map((t) => ({ t, y: sy(t.rating) / 10 }))
    .sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) ends[i].y = Math.max(ends[i].y, ends[i - 1].y + 6.5);

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const target = minX + ((e.clientX - rect.left) / rect.width) * (maxX - minX);
    let lo = 0;
    let hi = xs.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (xs[mid] <= target) lo = mid;
      else hi = mid;
    }
    setHoverX(target - xs[lo] < xs[hi] - target ? xs[lo] : xs[hi]);
  };

  const hoverValues =
    hoverX === null
      ? []
      : teams
          .filter((t) => isOn(t.id))
          .map((t) => ({ t, y: pointAt(t.points, hoverX)?.y ?? null }))
          .filter((v): v is { t: EloBoardTeam; y: number } => v.y !== null)
          .sort((a, b) => b.y - a.y);
  const hoverRight = hoverX !== null && sx(hoverX) > PLOT / 2;

  // 背景線先畫、上色的後畫、突顯的最後畫，亮的線才不會被蓋住。
  const drawOrder = [...teams].sort(
    (a, b) =>
      Number(isOn(a.id)) +
      Number(focus === a.id) * 2 -
      Number(isOn(b.id)) -
      Number(focus === b.id) * 2,
  );

  return (
    <div className="grid gap-x-8 gap-y-6 xl:grid-cols-[23rem_minmax(0,1fr)]">
      <table className="w-full self-start text-sm tabular-nums">
        <caption className="sr-only">各隊 Elo 排行</caption>
        <thead>
          <tr className="text-xs text-muted">
            <th scope="col" className="w-7 py-1.5 text-left font-normal">
              <span className="sr-only">開關線條</span>
            </th>
            <th scope="col" className="py-1.5 text-left font-normal">
              Team
            </th>
            <th scope="col" className="py-1.5 text-right font-normal">
              Elo
            </th>
            <th scope="col" className="py-1.5 text-right font-normal">
              <Tip label="這段期間第一局到最後一局的評分變化" mode="float" side="bottom" focusable>
                Δ
              </Tip>
            </th>
            <th scope="col" className="py-1.5 text-right font-normal">
              <Tip label="最近 10 局的勝–負" mode="float" side="bottom" focusable>
                L10
              </Tip>
            </th>
            <th scope="col" className="py-1.5 text-right font-normal">
              <Tip label="這段期間的局數" mode="float" side="bottom" align="right" focusable>
                G
              </Tip>
            </th>
          </tr>
        </thead>
        <tbody>
          {teams.map((t) => {
            const on = lit.has(t.id);
            return (
              <tr
                key={t.id}
                onPointerEnter={() => setFocus(t.id)}
                onPointerLeave={() => setFocus(null)}
                className={`border-t border-border transition-opacity ${focus && focus !== t.id ? "opacity-60" : ""}`}
              >
                <td className="py-2">
                  <button
                    type="button"
                    onClick={() => toggle(t.id)}
                    aria-pressed={on}
                    aria-label={`${on ? "隱藏" : "顯示"} ${t.code} 的線條`}
                    className="flex h-5 w-5 cursor-pointer items-center justify-center focus-visible:outline-none"
                  >
                    <span
                      aria-hidden="true"
                      className="h-2.5 w-2.5 rounded-full transition-colors"
                      style={{ background: on ? colors.get(t.id) : "var(--surface-raised)" }}
                    />
                  </button>
                </td>
                <th scope="row" className="py-2 text-left font-normal">
                  <Link
                    href={`/teams/${t.id}`}
                    aria-label={`${t.name}：隊伍頁`}
                    className="hover-glow inline-flex items-center gap-2 focus-visible:outline-none"
                  >
                    {t.logo}
                    <span className={on || focus === t.id ? "text-foreground" : "text-muted"}>
                      {t.code}
                    </span>
                  </Link>
                </th>
                <td className="py-2 text-right font-semibold">{Math.round(t.rating)}</td>
                <td
                  className={`py-2 text-right ${t.delta > 0 ? "text-win" : t.delta < 0 ? "text-loss" : "text-muted"}`}
                >
                  {signed(t.delta)}
                </td>
                <td className="py-2 text-right">
                  {t.recentWins}
                  <span className="text-muted">–{t.recentGames - t.recentWins}</span>
                </td>
                <td className="py-2 text-right text-muted">{t.games.toLocaleString("en-US")}</td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <div className="relative h-[22rem] pr-10 pb-6 pl-11 sm:h-[27rem]">
        <div
          className="relative h-full"
          onPointerMove={onMove}
          onPointerLeave={() => setHoverX(null)}
        >
          {ticks.map((v) => (
            <div key={v}>
              <div
                className="absolute inset-x-0 border-t border-border"
                style={{ top: `${sy(v) / 10}%` }}
              />
              <span
                className="absolute right-full mr-2 -translate-y-1/2 text-xs text-muted tabular-nums"
                style={{ top: `${sy(v) / 10}%` }}
              >
                {v}
              </span>
            </div>
          ))}
          {xTicks.map((tick) => (
            <span
              key={tick.x}
              className="absolute top-full mt-1.5 -translate-x-1/2 text-xs text-muted tabular-nums"
              style={{ left: `${sx(tick.x) / 10}%` }}
            >
              {tick.label}
            </span>
          ))}

          <svg
            ref={svgRef}
            viewBox={`0 0 ${PLOT} ${PLOT}`}
            preserveAspectRatio="none"
            className="absolute inset-0 h-full w-full overflow-visible"
            role="img"
            aria-label={`${year ?? "全部年份"} Elo 走勢：${teams.map((t) => `${t.code} ${Math.round(t.rating)}`).join("、")}`}
          >
            <defs>
              {teams.map((t) => (
                <LineFade
                  key={t.id}
                  id={`${fadeId}-${t.id}`}
                  color={colors.get(t.id)!}
                  x1={0}
                  x2={PLOT}
                />
              ))}
            </defs>
            {drawOrder.map((t) => {
              const on = isOn(t.id);
              const focused = focus === t.id;
              const dim = focus !== null && !focused;
              const last = t.points.at(-1)!;
              const stroke = on ? `url(#${fadeId}-${t.id})` : "var(--off)";
              return (
                <g key={t.id} opacity={on ? (dim ? 0.3 : 1) : dim ? 0.08 : 0.22}>
                  <polyline
                    points={t.points.map((p) => `${sx(p.x)},${sy(p.y)}`).join(" ")}
                    fill="none"
                    stroke={stroke}
                    strokeWidth={focused ? 2.5 : on ? 1.75 : 1}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                  {/* 被淘汰、季後沒再比賽：評分不變，用淡虛線延伸到右端。 */}
                  {last.x < maxX && on && (
                    <line
                      x1={sx(last.x)}
                      y1={sy(last.y)}
                      x2={PLOT}
                      y2={sy(last.y)}
                      stroke={colors.get(t.id)}
                      strokeOpacity={0.4}
                      strokeDasharray="2 4"
                      vectorEffect="non-scaling-stroke"
                    />
                  )}
                </g>
              );
            })}
          </svg>

          {ends.map(({ t, y }) => (
            <span
              key={t.id}
              className="absolute left-full ml-2 flex -translate-y-1/2 items-center"
              style={{ top: `${y}%`, opacity: focus && focus !== t.id ? 0.4 : 1 }}
            >
              {t.logo}
            </span>
          ))}

          {hoverX !== null && (
            <>
              <div
                className="pointer-events-none absolute inset-y-0 w-px bg-muted/60"
                style={{ left: `${sx(hoverX) / 10}%` }}
              />
              {hoverValues.map(({ t, y }) => (
                <span
                  key={t.id}
                  aria-hidden="true"
                  className="pointer-events-none absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full"
                  style={{
                    left: `${sx(hoverX) / 10}%`,
                    top: `${sy(y) / 10}%`,
                    background: colors.get(t.id),
                  }}
                />
              ))}
              <div
                className="pointer-events-none absolute top-2 z-10 min-w-36 rounded-md bg-surface-raised px-3 py-2 text-xs shadow-lg"
                style={{
                  left: `${sx(hoverX) / 10}%`,
                  transform: hoverRight ? "translateX(calc(-100% - 12px))" : "translateX(12px)",
                }}
              >
                <p className="mb-1 text-muted tabular-nums">{formatDay(hoverX, year === null)}</p>
                {hoverValues.map(({ t, y }) => (
                  <p key={t.id} className="flex items-center justify-between gap-4 tabular-nums">
                    <span className="flex items-center gap-1.5">
                      <span
                        aria-hidden="true"
                        className="h-2 w-2 rounded-full"
                        style={{ background: colors.get(t.id) }}
                      />
                      {t.code}
                    </span>
                    <span className="font-semibold">{Math.round(y)}</span>
                  </p>
                ))}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

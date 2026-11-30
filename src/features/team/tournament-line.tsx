"use client";

import { RecordText } from "@/features/common/record-text";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { LineFade } from "@/features/common/line-fade";

export interface TournamentLinePoint {
  key: string;
  /** 分段名稱（例如 Cup、Rounds 1–2）。 */
  label: string;
  /** 賽事代碼（例如 LCK、MSI）。 */
  code: string;
  year: number;
  wins: number;
  games: number;
  rate: number | null;
  /** 名次文字（例如 #4、Regular #2）；最終名次前三名用 medal。 */
  place: string | null;
  medal: 1 | 2 | 3 | null;
  href: string;
}

const MEDAL = {
  1: { color: "var(--kw-gold)", text: "1st" },
  2: { color: "#aab4c0", text: "2nd" },
  3: { color: "#c47f45", text: "3rd" },
} as const;

/**
 * 賽事歷程折線（使用者 2026-11-23，ADR-505：表格保留，可切換成折線看各分段勝率起伏）：
 * 由舊到新，點的大小＝局數、綠＝過半、紅＝未過半，虛線＝50%，點下方是最終名次（冠亞季金銀銅）。
 * 懸停吸附最近的分段，點擊與表格列相同（篩選整頁）。分段多時橫軸名稱只標一部分，其餘懸停看。
 */
export function TournamentLine({ points }: { points: TournamentLinePoint[] }) {
  const id = useId().replace(/:/g, "");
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

  const data = points.filter((p) => p.rate !== null);
  const H = 300;
  if (data.length < 2)
    return <p className="py-10 text-center text-sm text-muted">分段太少，看表格即可</p>;
  const W = Math.max(width, 1);
  const L = 48;
  const R = 40;
  const T = 30;
  const B = 52;
  const rates = data.map((p) => p.rate!);
  const lo = Math.max(0, Math.floor((Math.min(...rates, 0.5) - 0.08) * 10) / 10);
  const hi = Math.min(1, Math.ceil((Math.max(...rates, 0.5) + 0.08) * 10) / 10);
  const last = data.length - 1;
  const x = (i: number) => L + (i / last) * (W - L - R);
  const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const r = (games: number) => 2.5 + Math.sqrt(games) * 0.8;
  // 橫軸名稱：寬度放得下就全標，否則間隔標（最後一個一定標）。
  const step = Math.max(1, Math.ceil(data.length / Math.max(1, Math.floor((W - L - R) / 80))));
  const showLabel = (i: number) => i % step === 0 || i === last;
  const ticks: number[] = [];
  for (let v = Math.ceil(lo * 10) / 10; v <= hi + 1e-9; v += 0.2) ticks.push(+v.toFixed(1));
  const tone = (v: number) =>
    v > 0.5 ? "var(--win)" : v < 0.5 ? "var(--loss)" : "var(--foreground)";
  const pct = (v: number) => `${Math.round(v * 1000) / 10}%`;

  const onMove = (e: React.PointerEvent) => {
    const b = box.current?.getBoundingClientRect();
    if (!b) return;
    const i = Math.round(((e.clientX - b.left - L) / (W - L - R)) * last);
    setActive(Math.max(0, Math.min(last, i)));
  };
  const a = active === null ? null : data[active];

  return (
    <div ref={box} className="relative select-none" style={{ height: H }}>
      {width > 0 && (
        <svg
          viewBox={`0 0 ${W} ${H}`}
          width={W}
          height={H}
          role="img"
          aria-label={`各賽事分段的單局勝率走勢，共 ${data.length} 個分段`}
          onPointerMove={onMove}
          onPointerLeave={() => setActive(null)}
          onClick={() => a && router.push(a.href, { scroll: false })}
          className="block cursor-pointer"
        >
          <defs>
            <LineFade id={`${id}-line`} color="var(--foreground)" x1={L} x2={W - R} />
          </defs>
          {ticks.map((v) => (
            <g key={v}>
              <line
                x1={L}
                x2={W - R}
                y1={y(v)}
                y2={y(v)}
                stroke="var(--border)"
                strokeOpacity={0.6}
              />
              <text x={L - 8} y={y(v) + 4} textAnchor="end" fontSize={11} fill="var(--muted)">
                {Math.round(v * 100)}%
              </text>
            </g>
          ))}
          <line
            x1={L}
            x2={W - R}
            y1={y(0.5)}
            y2={y(0.5)}
            stroke="var(--muted)"
            strokeOpacity={0.6}
            strokeDasharray="3 3"
          />
          <polyline
            fill="none"
            stroke={`url(#${id}-line)`}
            strokeWidth={1.5}
            strokeLinejoin="round"
            points={data.map((p, i) => `${x(i).toFixed(1)},${y(p.rate!).toFixed(1)}`).join(" ")}
          />
          {active !== null && (
            <line
              x1={x(active)}
              x2={x(active)}
              y1={T - 10}
              y2={H - B + 4}
              stroke="var(--foreground)"
              strokeOpacity={0.25}
              strokeDasharray="2 2"
            />
          )}
          {data.map((p, i) => {
            const v = p.rate!;
            const rr = r(p.games);
            const dense = data.length > 10;
            return (
              <g key={p.key}>
                <circle
                  cx={x(i)}
                  cy={y(v)}
                  r={active === i ? rr + 1.5 : rr}
                  fill={tone(v)}
                  fillOpacity={0.85}
                  className={active === i ? "mark-glow" : undefined}
                  style={{ "--mark-color": tone(v) } as React.CSSProperties}
                />
                {(!dense || active === i) && (
                  <text x={x(i)} y={y(v) - rr - 6} textAnchor="middle" fontSize={12} fill={tone(v)}>
                    {pct(v)}
                  </text>
                )}
                {p.medal ? (
                  <text
                    x={x(i)}
                    y={y(v) + rr + 15}
                    textAnchor="middle"
                    fontSize={11}
                    fill={MEDAL[p.medal].color}
                  >
                    {MEDAL[p.medal].text}
                  </text>
                ) : (
                  p.place &&
                  !dense && (
                    <text
                      x={x(i)}
                      y={y(v) + rr + 15}
                      textAnchor="middle"
                      fontSize={11}
                      fill="var(--muted)"
                    >
                      {p.place}
                    </text>
                  )
                )}
                {showLabel(i) && (
                  <>
                    <text
                      x={x(i)}
                      y={H - 26}
                      textAnchor="middle"
                      fontSize={12}
                      fill="var(--foreground)"
                    >
                      {p.label}
                    </text>
                    <text x={x(i)} y={H - 10} textAnchor="middle" fontSize={10} fill="var(--muted)">
                      {p.code} · <RecordText wins={p.wins} losses={p.games - p.wins} />
                    </text>
                  </>
                )}
              </g>
            );
          })}
          <rect x={0} y={0} width={W} height={H} fill="transparent" />
        </svg>
      )}
      {a && active !== null && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute z-40 w-max -translate-x-1/2 rounded-md bg-surface-raised/95 px-2.5 py-1.5 text-xs shadow-lg ring-1 shadow-black/40 ring-border tabular-nums"
          style={{ left: Math.max(90, Math.min(W - 90, x(active))), top: 0 }}
        >
          <span className="font-semibold text-foreground">
            {a.code} {a.year} {a.label}
          </span>{" "}
          <span style={{ color: tone(a.rate!) }}>{pct(a.rate!)}</span>{" "}
          <span className="text-muted">
            <RecordText wins={a.wins} losses={a.games - a.wins} /> · {a.games} Games
            {a.medal ? ` · ${MEDAL[a.medal].text}` : a.place ? ` · ${a.place}` : ""}
          </span>
        </span>
      )}
    </div>
  );
}

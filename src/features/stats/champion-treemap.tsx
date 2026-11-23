"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { squarify } from "@/lib/stats/squarify";

export interface TreemapChampion {
  id: string;
  name: string;
  slug: string | null;
  /** 原畫網址（置中版原畫，沒有時是直式原畫）。 */
  art: string;
  /** 原畫裡臉的位置（%），讓臉落在格子中間。 */
  focus: [number, number];
  games: number;
  wins: number;
}

export interface TreemapRole {
  role: string;
  label: string;
  champions: TreemapChampion[];
}

/** 樣本少於這個數的勝率不上紅綠（同全站 MIN_SAMPLE 的精神，樹狀圖格子小，門檻放低）。 */
const MIN_GAMES = 5;
const GAP = 2;

const tone = (c: TreemapChampion) => {
  const r = c.wins / c.games;
  return c.games < MIN_GAMES || r === 0.5 ? "var(--muted)" : r > 0.5 ? "var(--win)" : "var(--loss)";
};
const pct = (c: TreemapChampion) => `${Math.round((c.wins / c.games) * 100)}%`;

/**
 * 英雄選用樹狀圖（使用者 2026-11-23，ADR-506：賽事 Champions 第三種檢視，要放英雄圖片）：
 * 每個位置一欄，欄內每隻英雄的面積＝選用次數，格子鋪英雄原畫（臉對準焦點），
 * 底部是名稱、場數與勝率，底邊細條依勝率綠／紅（樣本少於 5 場灰）。格子太小只留圖，懸停看資訊；點擊進入英雄頁。
 * 窄螢幕改成每個位置一列、上下排列。
 */
export function ChampionTreemap({ roles }: { roles: TreemapRole[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<{ c: TreemapChampion; x: number; y: number } | null>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const shown = roles.filter((r) => r.champions.length > 0);
  const narrow = width > 0 && width < 640;
  const LABEL = 22;
  // 寬螢幕：位置並排成欄；窄螢幕：每個位置一列，高度依寬度。單一位置時整塊放大。
  const colW =
    narrow || shown.length === 1 ? width : (width - GAP * 4 * (shown.length - 1)) / shown.length;
  const colH = narrow ? Math.round(width * 0.62) : shown.length === 1 ? 520 : 560;
  const H = narrow ? shown.length * (colH + LABEL + 12) : colH + LABEL;

  return (
    <div
      ref={box}
      className="relative select-none"
      style={{ height: width > 0 ? H : 560 }}
      onPointerLeave={() => setHover(null)}
      // 按下即隱藏（UI 原則 34），點擊進入英雄頁時不殘留。
      onPointerDown={() => setHover(null)}
    >
      {width > 0 &&
        shown.map((r, ri) => {
          const x0 = narrow || shown.length === 1 ? 0 : ri * (colW + GAP * 4);
          const y0 = narrow ? ri * (colH + LABEL + 12) : 0;
          const cells = squarify(
            r.champions.map((c) => ({ ...c, value: c.games })),
            { x: x0, y: y0 + LABEL, w: colW, h: colH },
          );
          return (
            <div key={r.role}>
              <span className="absolute text-xs text-muted" style={{ left: x0 + 2, top: y0 + 2 }}>
                {r.label}
              </span>
              {cells.map((c) => {
                const w = c.w - GAP;
                const h = c.h - GAP;
                const big = w >= 64 && h >= 44;
                const tile = (
                  <span
                    // 懸停的格子外圈亮起、柔光帶勝率色（UI 原則 43）。
                    className="mark-cell absolute block overflow-hidden rounded-[3px] bg-surface-raised"
                    style={
                      {
                        left: c.x,
                        top: c.y,
                        width: w,
                        height: h,
                        "--mark-color": tone(c),
                      } as React.CSSProperties
                    }
                    onPointerEnter={(e) => {
                      const b = box.current?.getBoundingClientRect();
                      if (b) setHover({ c, x: e.clientX - b.left, y: e.clientY - b.top });
                    }}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element -- 本機快取的 Data Dragon 原畫，依格子大小裁切 */}
                    <img
                      src={c.art}
                      alt=""
                      loading="lazy"
                      className="absolute inset-0 size-full object-cover opacity-80 transition-[opacity,transform] duration-300 hover:scale-105 hover:opacity-100"
                      style={{ objectPosition: `${c.focus[0]}% ${c.focus[1]}%` }}
                    />
                    {big && (
                      <span className="pointer-events-none absolute inset-x-0 bottom-0 bg-linear-to-t from-black/85 via-black/45 to-transparent px-1.5 pt-4 pb-1.5 text-left leading-tight">
                        <span className="block truncate text-xs font-semibold text-white">
                          {c.name}
                        </span>
                        <span className="block text-[10px] text-white/75 tabular-nums">
                          {c.games} · <span style={{ color: tone(c) }}>{pct(c)}</span>
                        </span>
                      </span>
                    )}
                    {/* 底邊勝率細條：小格子也看得出好壞。 */}
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-0 bottom-0 h-[3px]"
                      style={{ background: tone(c), opacity: 0.85 }}
                    />
                  </span>
                );
                return c.slug ? (
                  <Link
                    key={c.id}
                    href={`/champions/${c.slug}`}
                    aria-label={`${c.name}：${c.games} 場，勝率 ${pct(c)}`}
                  >
                    {tile}
                  </Link>
                ) : (
                  <span key={c.id}>{tile}</span>
                );
              })}
            </div>
          );
        })}
      {hover && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute z-40 w-max rounded-md bg-[var(--surface-raised)] px-2.5 py-1.5 text-xs shadow-lg ring-1 shadow-black/40 ring-border tabular-nums"
          style={{
            left: Math.min(Math.max(0, width - 170), hover.x + 12),
            top: Math.max(0, hover.y - 44),
          }}
        >
          <span className="font-semibold text-foreground">{hover.c.name}</span>{" "}
          <span className="text-muted">{hover.c.games} 場 ·</span>{" "}
          <span style={{ color: tone(hover.c) }}>勝率 {pct(hover.c)}</span>{" "}
          <span className="text-muted">
            （{hover.c.wins}–{hover.c.games - hover.c.wins}）
          </span>
        </span>
      )}
    </div>
  );
}

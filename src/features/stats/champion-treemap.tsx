"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { squarify } from "@/lib/stats/squarify";
import { RoleIcon } from "@/features/common/viz";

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

/**
 * 上色用的勝率依場數往 50% 收縮（使用者 2026-11-24 選「收縮 6 場」）：先加 6 場勝率 50% 的虛擬場次再算，
 * 場數越少越接近 50%、顏色越淡（1 場 100% → 57%），25 場以上幾乎不變。原本少於 5 場一律不上色，
 * 邊邊的小格子一片灰；直接照原始勝率又會讓 1～4 場的 0%／100% 比大樣本還搶眼。
 */
const PRIOR_GAMES = 6;
const GAP = 2;

/** 上色用的勝率（已收縮）。 */
const colorRate = (c: TreemapChampion) => (c.wins + PRIOR_GAMES / 2) / (c.games + PRIOR_GAMES);

const tone = (c: TreemapChampion) => {
  const r = colorRate(c);
  return r === 0.5 ? "var(--muted)" : r > 0.5 ? "var(--win)" : "var(--loss)";
};
const pct = (c: TreemapChampion) => `${Math.round((c.wins / c.games) * 100)}%`;

/**
 * 英雄選用樹狀圖（使用者 2026-11-23，ADR-506：賽事 Champions 第三種檢視，要放英雄圖片）：
 * 每個位置一欄，欄內每隻英雄的面積＝選用次數，格子鋪壓暗的英雄原畫（臉對準焦點）並疊勝率色光澤漸層（TileFace），
 * 大格子底部是名稱、場數與勝率，小格子只留圖與顏色，懸停看資訊；點擊進入英雄頁。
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
              {/* 位置名稱前加官方路線圖示、置中在該欄上方（使用者 2026-11-23）。 */}
              <span
                className="absolute flex items-center justify-center gap-1.5 text-xs text-muted"
                style={{ left: x0, width: colW, top: y0 + 1 }}
              >
                <RoleIcon role={r.role} size={13} />
                {r.label}
              </span>
              {cells.map((c) => {
                const w = c.w - GAP;
                const h = c.h - GAP;
                const big = w >= 64 && h >= 44;
                const tile = (
                  <span
                    // 懸停不畫外框（使用者 2026-11-24）：格子位置不動，往外擴散一圈柔和陰影並疊到最上層，
                    // 看起來浮在旁邊的格子上；名字數字浮出（TileFace）。
                    className="group/tile absolute block overflow-hidden rounded-[3px] bg-surface-raised transition-shadow duration-500 ease-out hover:z-10 hover:shadow-[0_10px_22px_-6px_rgb(0_0_0/0.85),0_0_14px_2px_rgb(0_0_0/0.55)]"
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
                    <TileFace c={c} big={big} featured={cells.indexOf(c) < 2} />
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
            // 多一行收縮說明時再往上一些，不蓋到游標。
            top: Math.max(
              0,
              hover.y -
                (Math.abs(colorRate(hover.c) - hover.c.wins / hover.c.games) >= 0.01 ? 62 : 44),
            ),
          }}
        >
          <span className="font-semibold text-foreground">{hover.c.name}</span>{" "}
          <span className="text-muted">{hover.c.games} 場 ·</span>{" "}
          <span style={{ color: tone(hover.c) }}>勝率 {pct(hover.c)}</span>{" "}
          <span className="text-muted">
            （{hover.c.wins}–{hover.c.games - hover.c.wins}）
          </span>
          {/* 顏色用的是依場數收縮後的勝率；場數少、和原始勝率差 1 個百分點以上時標出來。 */}
          {Math.abs(colorRate(hover.c) - hover.c.wins / hover.c.games) >= 0.01 && (
            <span className="block text-[11px] text-muted">
              場數少，顏色依 {Math.round(colorRate(hover.c) * 100)}% 上色（往 50% 修正）
            </span>
          )}
        </span>
      )}
    </div>
  );
}

/**
 * 格子內容（使用者 2026-11-23：四種樣式比較後選「原畫壓暗＋勝率疊色」，紅綠用光澤漸層；
 * 試過緞面直向漸層、文字在左上後改回這版）：
 * - 每格都鋪壓暗、降彩度的原畫，上面疊勝率色的光澤漸層：左上較亮往右下漸深，頂端一道淡高光；
 *   上色用的勝率先依場數往 50% 收縮（`colorRate`），離 50% 越遠顏色越濃，剛好 50% 用中性灰。
 * - 變化（使用者選「主力保留彩色」並降低強度）：每個位置選用最多的兩隻（featured）原畫保留部分彩色；
 *   懸停的格子原畫在 1.2 秒內慢慢恢復飽和、變亮。主力格子原本約 9 秒一次的斜向反光，使用者 2026-11-24 要求取消。
 * - 大格子底部放名稱、場數、勝率；小格子只有原畫與顏色（不需要小圖示），懸停看資訊。
 */
function TileFace({ c, big, featured }: { c: TreemapChampion; big: boolean; featured: boolean }) {
  const r = colorRate(c);
  const neutral = r === 0.5;
  const base = neutral ? "var(--foreground)" : r > 0.5 ? "var(--win)" : "var(--loss)";
  // 濃度（使用者 2026-11-24 選 D）：0.06 起，離 50% 越遠越濃，到 25%／75% 才最濃，中間層次多、
  // 小樣本的極端勝率之間仍分得出差別；紅色乘 0.8，因為同濃度下紅色看起來比綠色重（42% 的紅原本比 53% 的綠深很多）。
  // 平方根曲線（使用者 2026-11-24 選 1）：小偏離就先上色（53% 約 18%，原本線性只有 9%，接近 50% 的看不出來），往兩端增加變慢。
  const lean = neutral ? 0 : Math.sqrt(Math.min(1, Math.abs(r - 0.5) * 2));
  const a = neutral ? 0.06 : (0.06 + lean * 0.5) * (r < 0.5 ? 0.8 : 1);
  const mix = (k: number) =>
    `color-mix(in oklab, ${base} ${Math.round(Math.min(1, a * k) * 100)}%, transparent)`;
  const gloss = [
    // 頂端高光（釉面反光）
    "linear-gradient(to bottom, rgb(255 255 255 / 0.1), rgb(255 255 255 / 0.02) 28%, transparent 46%)",
    // 斜向主色：左上亮、右下深
    `linear-gradient(150deg, ${mix(1.45)} 0%, ${mix(1)} 48%, ${mix(0.55)} 100%)`,
  ].join(", ");
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- 本機快取的 Data Dragon 原畫，依格子大小裁切 */}
      <img
        src={c.art}
        alt=""
        loading="lazy"
        className="absolute inset-0 size-full object-cover [filter:var(--art)] transition-[filter] duration-[1200ms] ease-out group-hover/tile:[filter:grayscale(0)_brightness(0.62)_saturate(1.1)]"
        style={
          {
            objectPosition: `${c.focus[0]}% ${c.focus[1]}%`,
            "--art": featured
              ? "grayscale(0.3) brightness(0.55)"
              : "grayscale(0.6) brightness(0.5)",
          } as React.CSSProperties
        }
      />
      <span aria-hidden="true" className="absolute inset-0" style={{ background: gloss }} />
      {big && (
        <>
          <span
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 h-2/3 bg-linear-to-t from-black/70 to-transparent"
          />
          {/* 名字與數字浮出：上移 4px、放大 6%、柔和陰影。 */}
          <span className="pointer-events-none absolute inset-x-0 bottom-0 origin-bottom-left px-1.5 pb-1.5 text-left leading-tight transition-[transform,filter] duration-500 ease-[cubic-bezier(0.2,0.8,0.2,1)] group-hover/tile:-translate-y-1 group-hover/tile:scale-[1.06] group-hover/tile:drop-shadow-[0_5px_5px_rgb(0_0_0/0.75)]">
            <span className="block truncate text-xs font-semibold text-white">{c.name}</span>
            <span className="block text-[10px] text-white/75 tabular-nums">
              {c.games} · <span style={{ color: tone(c) }}>{pct(c)}</span>
            </span>
          </span>
        </>
      )}
    </>
  );
}

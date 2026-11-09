"use client";

/**
 * 符文配置（ADR-079、080，使用者 2026-11-05：依騰訊官方符文頁製作，後改為接近遊戲用戶端的樣子）：
 * - 總覽：五欄滿高，疊官方素材（該系光柱 glow、裝飾線 lines、圓環 ring、圖示 icon，懸停換成旋轉光環 vfx）；
 *   文字平常偏暗、懸停變亮；基石 2×2。點欄位選主系，點基石直接選主系＋基石。
 * - 配置：背景為該系官方循環影片，右側雕塑（中心依基石、副系疊圖）。左右兩條「直線串圓格」：
 *   主系＝符文系圓環＋基石＋三層，副系＝選副系＋兩格；點圓格展開該層候選（上下細線），選完自動跳到下一個空格。
 *   屬性碎片在副系下方。按住 Shift 顯示詳細說明，左上返回總覽、右上重設；配置同步到網址 `?p=`。
 *   軌道為粗線，已選的路徑亮起閃爍白線；圓格平常有旋轉光環（展開中）、懸停時呼吸（使用者 2026-11-05）。
 * 圓環、細線為本頁刻意的例外（UI_DESIGN 原則 32）。素材經本機快取路由 `/cdragon/perks/`。
 */
import { type CSSProperties, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { HighlightNumbers } from "@/features/common/highlight-numbers";
import { ArrowLeft, RotateCcw } from "@/features/common/icons";
import { Tip } from "@/features/common/tip";
import { HoverLabel, PerkHover } from "./perk-card";
import {
  decodePage,
  EMPTY_PAGE,
  encodePage,
  pickSecondary,
  type PerkData,
  type PerkStyle,
  type PerkView,
  type RunePage,
} from "@/lib/map/perks";
import { styleColor, styleGradient } from "./style-colors";

const SLUGS: Record<number, string> = {
  8000: "precision",
  8100: "domination",
  8200: "sorcery",
  8300: "inspiration",
  8400: "resolve",
};
const asset = (p: string) => `/cdragon/perks/${p}`;
/** 總覽欄素材（211 寬）：glow-p.png、icon-p.png、vfx-p.png…（字母為符文系英文名首字）。 */
const columnAsset = (id: number, kind: "glow" | "icon" | "vfx") =>
  asset(`images/${SLUGS[id]}/${kind}-${SLUGS[id][0]}.png`);

/** 關鍵符文周圍的閃爍光點：[左 %, 上 %, 延遲秒]，多數落在圓框外。 */
const SPARKS: Array<[number, number, number]> = [
  [-22, 18, 0],
  [112, 8, 0.5],
  [118, 62, 1.1],
  [-14, 78, 0.8],
  [46, -26, 1.5],
  [70, 118, 0.3],
  [8, -8, 1.9],
  [96, 104, 1.3],
];

/**
 * 符文圖示的不規則閃爍節奏（使用者 2026-11-05）：依序號錯開週期與起點，相鄰圖示不同步。
 * 動畫本身在 globals.css 的 .rune-icon-flicker。
 */
const flicker = (i: number): CSSProperties => ({
  animationDuration: `${(6 + ((i * 7) % 5) * 0.8).toFixed(2)}s`,
  animationDelay: `-${(((i * 13) % 7) * 0.9).toFixed(1)}s`,
});

/** 符文圖示先切掉幾乎透明的圓盤底（根版面 LitToneFilter 的 #rune-alpha-cut），外層光暈才不會畫出圓環。 */
const ALPHA_CUT: CSSProperties = { filter: "url(#rune-alpha-cut)" };

/** 目前展開候選的位置：主系第幾格（0＝基石）、副系選擇、副系格子、碎片。 */
type Active =
  | { kind: "primary"; index: number }
  | { kind: "sub" }
  | { kind: "secondary" }
  | { kind: "shards" }
  | null;

/** 主系選完一格後，跳到下一個還沒選的格子（都選了就收起）。 */
function nextPrimary(page: RunePage): Active {
  if (!page.keystone) return { kind: "primary", index: 0 };
  const i = page.rows.findIndex((v) => !v);
  if (i >= 0) return { kind: "primary", index: i + 1 };
  if (!page.secondary) return { kind: "sub" };
  if (page.secondaryPicks.length < 2) return { kind: "secondary" };
  return null;
}

export function RuneBuilder({ data, initial }: { data: PerkData; initial: string }) {
  const [page, setPage] = useState<RunePage>(() => decodePage(initial, data));
  const [active, setActive] = useState<Active>(() => nextPrimary(decodePage(initial, data)));
  // 詳細說明只在按住 Shift 時顯示（使用者 2026-11-05 移除勾選框）。
  const [detail, setShift] = useState(false);

  // 按住 Shift 暫時顯示詳細說明（與用戶端相同）。
  useEffect(() => {
    const down = (e: KeyboardEvent) => e.key === "Shift" && setShift(true);
    const up = (e: KeyboardEvent) => e.key === "Shift" && setShift(false);
    const blur = () => setShift(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", blur);
    };
  }, []);

  // 配置寫進網址（保留其他參數），複製網址即可分享。
  useEffect(() => {
    const url = new URL(window.location.href);
    const code = encodePage(page);
    if (code) url.searchParams.set("p", code);
    else url.searchParams.delete("p");
    window.history.replaceState(window.history.state, "", url);
  }, [page]);

  const primary = data.styles.find((s) => s.id === page.primary) ?? null;
  const secondary = data.styles.find((s) => s.id === page.secondary) ?? null;

  /** 更新配置後，依新配置決定下一個展開的格子。 */
  const update = (fn: (p: RunePage) => RunePage) =>
    setPage((pg) => {
      const next = fn(pg);
      setActive(nextPrimary(next));
      return next;
    });

  if (!primary)
    return (
      <StyleOverview
        data={data}
        onPick={(style, keystone) => {
          const next = { ...EMPTY_PAGE, primary: style, keystone: keystone ?? null };
          setPage(next);
          setActive(nextPrimary(next));
        }}
      />
    );

  const isActive = (a: Active) => JSON.stringify(a) === JSON.stringify(active);
  const toggle = (a: Active) => setActive(isActive(a) ? null : a);
  const color = styleColor(primary.id);
  const subColor = styleColor(secondary?.id ?? primary.id);

  return (
    <section aria-label={`${primary.name}符文配置`} className="relative isolate">
      <StyleBackdrop primary={primary} keystone={page.keystone} secondary={secondary?.id ?? null} />
      <div className="relative grid min-h-[40rem] gap-10 px-4 pt-16 pb-16 sm:px-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,0.75fr)]">
        {/* 主系：符文系圓環＋基石＋三層 */}
        <Track
          color={color}
          filled={[true, !!page.keystone, ...page.rows.map(Boolean)]}
          next={active?.kind === "primary" ? active.index + 1 : undefined}
        >
          <TrackHeader
            ring={
              <StyleRing
                style={primary}
                label="回到總覽，換主系"
                onClick={() => {
                  setPage(EMPTY_PAGE);
                  setActive(null);
                }}
              />
            }
            title={
              <span
                className="bg-clip-text text-transparent"
                style={{ backgroundImage: styleGradient(primary.id) }}
              >
                {primary.name}
              </span>
            }
            subtitle={primary.tooltip}
          />
          <SlotRow
            big
            color={color}
            label={`選擇${primary.keystones.label}`}
            perk={page.keystone ? data.perks[page.keystone] : undefined}
            detail={detail}
            open={isActive({ kind: "primary", index: 0 })}
            onToggle={() => toggle({ kind: "primary", index: 0 })}
            onClear={() => setPage((pg) => ({ ...pg, keystone: null }))}
          >
            <Choices
              perks={primary.keystones.perks}
              selected={page.keystone ? [page.keystone] : []}
              data={data}
              color={color}
              size={52}
              where={`${primary.name}・${primary.keystones.label}`}
              onPick={(id) => update((pg) => ({ ...pg, keystone: pg.keystone === id ? null : id }))}
            />
          </SlotRow>
          {primary.rows.map((row, i) => (
            <SlotRow
              key={row.label}
              color={color}
              label={`選擇${row.label}符文`}
              perk={page.rows[i] ? data.perks[page.rows[i]!] : undefined}
              detail={detail}
              open={isActive({ kind: "primary", index: i + 1 })}
              onToggle={() => toggle({ kind: "primary", index: i + 1 })}
              onClear={() =>
                setPage((pg) => ({ ...pg, rows: pg.rows.map((v, j) => (j === i ? null : v)) }))
              }
            >
              <Choices
                perks={row.perks}
                selected={page.rows[i] ? [page.rows[i]!] : []}
                data={data}
                color={color}
                size={40}
                where={`${primary.name}・${row.label}`}
                onPick={(id) =>
                  update((pg) => ({
                    ...pg,
                    rows: pg.rows.map((v, j) => (j === i ? (v === id ? null : id) : v)),
                  }))
                }
              />
            </SlotRow>
          ))}
        </Track>

        {/* 副系：選副系＋兩格，下方屬性碎片 */}
        <div className="space-y-8">
          <Track
            color={subColor}
            filled={[!!secondary, !!page.secondaryPicks[0], !!page.secondaryPicks[1]]}
            next={
              active?.kind === "secondary" && page.secondaryPicks.length < 2
                ? 1 + page.secondaryPicks.length
                : undefined
            }
          >
            <TrackHeader
              ring={
                secondary ? (
                  <StyleRing
                    style={secondary}
                    label="換副系"
                    onClick={() => toggle({ kind: "sub" })}
                  />
                ) : (
                  <EmptyRing
                    color={subColor}
                    label="選擇副系"
                    onClick={() => toggle({ kind: "sub" })}
                  />
                )
              }
              title={
                secondary ? (
                  <span
                    className="bg-clip-text text-transparent"
                    style={{ backgroundImage: styleGradient(secondary.id) }}
                  >
                    {secondary.name}
                  </span>
                ) : (
                  "選擇副系"
                )
              }
              subtitle={secondary?.tooltip}
            >
              {isActive({ kind: "sub" }) && (
                <div className="motion-pop mt-2 flex flex-wrap gap-2">
                  {primary.subStyles.map((id) => {
                    const s = data.styles.find((x) => x.id === id);
                    if (!s) return null;
                    return (
                      <Tip key={id} label={`${s.name}：${s.tooltip}`} mode="float">
                        <button
                          type="button"
                          aria-label={`副系：${s.name}`}
                          aria-pressed={id === page.secondary}
                          onClick={() =>
                            update((pg) => ({
                              ...pg,
                              secondary: pg.secondary === id ? null : id,
                              secondaryPicks: [],
                            }))
                          }
                          className={`block transition hover:scale-110 ${id === page.secondary ? "" : "opacity-70 hover:opacity-100"}`}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element -- Data Dragon 符文系圖示 */}
                          <img src={s.icon} alt="" width={32} height={32} className="size-8" />
                        </button>
                      </Tip>
                    );
                  })}
                </div>
              )}
            </TrackHeader>
            {[0, 1].map((slot) => (
              <SlotRow
                key={slot}
                color={subColor}
                label={secondary ? "選擇副系符文" : "副系符文"}
                hint={secondary ? "從副系的兩層各選一個" : "選擇上方的副系以選取副系中的符文"}
                perk={page.secondaryPicks[slot] ? data.perks[page.secondaryPicks[slot]] : undefined}
                detail={detail}
                open={!!secondary && slot === 0 && isActive({ kind: "secondary" })}
                onToggle={() => secondary && toggle({ kind: "secondary" })}
                onClear={() =>
                  setPage((pg) => ({
                    ...pg,
                    secondaryPicks: pg.secondaryPicks.filter((_, j) => j !== slot),
                  }))
                }
              >
                {secondary && (
                  <div className="space-y-2">
                    {secondary.rows.map((row) => (
                      <Choices
                        key={row.label}
                        perks={row.perks}
                        selected={page.secondaryPicks.filter((id) => row.perks.includes(id))}
                        data={data}
                        color={subColor}
                        size={34}
                        where={`${secondary.name}・${row.label}`}
                        onPick={(id) => update((pg) => pickSecondary(pg, secondary, id))}
                      />
                    ))}
                  </div>
                )}
              </SlotRow>
            ))}
          </Track>

          <Shards
            data={data}
            page={page}
            color={color}
            onPick={(i, id) =>
              update((pg) => ({
                ...pg,
                shards: pg.shards.map((v, j) => (j === i ? (v === id ? null : id) : v)),
              }))
            }
          />
        </div>
      </div>

      <div className="absolute top-0 left-3 z-10 sm:left-7">
        <Tip label="Back to Runes" mode="float" side="bottom">
          <button
            type="button"
            aria-label="Back to Runes"
            onClick={() => {
              setPage(EMPTY_PAGE);
              setActive(null);
            }}
            className="flex size-8 items-center justify-center text-foreground/70 drop-shadow-[0_1px_3px_rgb(0_0_0/0.8)] transition hover:text-foreground hover:drop-shadow-[0_0_6px_var(--glow)]"
            style={{ ["--glow" as string]: color }}
          >
            <ArrowLeft size={18} />
          </button>
        </Tip>
      </div>

      <div className="absolute top-3 right-3 z-10">
        <Tip label="重設：清除這一系的所有選擇" mode="float" align="right" side="bottom">
          <button
            type="button"
            aria-label="重設"
            onClick={() => {
              const next = { ...EMPTY_PAGE, primary: primary.id };
              setPage(next);
              setActive(nextPrimary(next));
            }}
            className="flex size-9 items-center justify-center text-foreground/70 drop-shadow-[0_1px_3px_rgb(0_0_0/0.8)] transition hover:text-foreground hover:drop-shadow-[0_0_6px_var(--glow)]"
            style={{ ["--glow" as string]: color }}
          >
            <RotateCcw size={18} />
          </button>
        </Tip>
      </div>
    </section>
  );
}

/* ---------------- 總覽 ---------------- */

/** 各欄閃爍節奏不同，避免五欄同步（使用者 2026-11-05：平常不規則呼吸閃爍）。 */
const FLICKER: CSSProperties[] = [
  { animationDuration: "3.4s", animationDelay: "-1.2s" },
  { animationDuration: "2.8s", animationDelay: "-1.9s" },
  { animationDuration: "3.9s", animationDelay: "-0.6s" },
  { animationDuration: "3.1s", animationDelay: "-2.1s" },
  { animationDuration: "3.6s", animationDelay: "-0.3s" },
];

function StyleOverview({
  data,
  onPick,
}: {
  data: PerkData;
  onPick: (style: number, keystone?: number) => void;
}) {
  return (
    <ul className="grid sm:grid-cols-2 lg:grid-cols-5">
      {data.styles.map((s, i) => (
        <li key={s.id} className="min-w-0">
          <div
            role="button"
            tabIndex={0}
            aria-label={`選擇${s.name}為主系`}
            onClick={() => onPick(s.id)}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onPick(s.id)}
            className="group relative flex h-full min-h-[40rem] cursor-pointer flex-col items-center justify-center px-3 py-16 text-center"
          >
            {/* 官方素材：該系光柱＋裝飾線，比欄位上下各多延伸 6rem 並長距離漸隱，不留切邊（使用者 2026-11-05）。
                平常各欄以不同節奏不規則閃爍，懸停時整欄改為呼吸發光。 */}
            {/* eslint-disable-next-line @next/next/no-img-element -- 用戶端符文頁素材 */}
            <img
              src={columnAsset(s.id, "glow")}
              alt=""
              aria-hidden="true"
              style={FLICKER[i % FLICKER.length]}
              className="rune-column-fade rune-flicker pointer-events-none absolute inset-x-0 -top-24 h-[calc(100%+12rem)] w-full"
            />
            {/* eslint-disable-next-line @next/next/no-img-element -- 用戶端符文頁素材 */}
            <img
              src={asset("images/style-picker-column/lines.png")}
              alt=""
              aria-hidden="true"
              className="rune-column-fade pointer-events-none absolute inset-x-0 -top-24 h-[calc(100%+12rem)] w-full opacity-60"
            />
            <span className="relative block aspect-[211/246] w-full max-w-[11rem]">
              {/* eslint-disable-next-line @next/next/no-img-element -- 用戶端符文頁素材：平常灰色圓環 */}
              <img
                src={asset("images/style-picker-column/ring.png")}
                alt=""
                aria-hidden="true"
                className="absolute inset-0 size-full opacity-60 grayscale transition-opacity group-hover:opacity-0"
              />
              {/* 懸停時的發光圓環（緩慢旋轉＋呼吸；使用者 2026-11-05 偏好整層光環旋轉，不另加細光點）。素材的圓心不在圖片中心：以圓擬合（亮像素到圓心距離
                  變異最小）得光環圓心 (104, 108)、灰圓環圓心 (104, 113)，所以下移 5px（2.03%）對齊，
                  並以光環圓心為旋轉軸（用外框中心估會差 1.5px，旋轉時看起來偏移晃動）。 */}
              <span className="absolute inset-x-0 top-[2.03%] aspect-[211/246] opacity-0 transition-opacity duration-300 group-hover:opacity-100">
                <span className="rune-ring-breathe block size-full">
                  {/* eslint-disable-next-line @next/next/no-img-element -- 用戶端符文頁素材 */}
                  <img
                    src={columnAsset(s.id, "vfx")}
                    alt=""
                    aria-hidden="true"
                    className="rune-vfx-inner-mask size-full origin-[49.29%_43.9%] animate-[spin_14s_linear_infinite]"
                  />
                </span>
              </span>
              {/* eslint-disable-next-line @next/next/no-img-element -- 用戶端符文頁素材：符文系圖示 */}
              <img
                src={columnAsset(s.id, "icon")}
                alt=""
                aria-hidden="true"
                className="absolute inset-0 size-full opacity-80 transition group-hover:opacity-100"
              />
            </span>
            <p className="relative text-xl tracking-[0.2em] text-foreground/60 transition-colors group-hover:text-foreground">
              {s.name}
            </p>
            <p className="relative mt-1 text-xs text-muted/70 transition-colors group-hover:text-foreground/85">
              {s.slogan}
            </p>
            <ul className="relative mt-10 flex w-full max-w-[10rem] flex-wrap justify-center gap-y-5">
              {s.keystones.perks.map((id, k) => {
                const p = data.perks[id];
                if (!p) return null;
                return (
                  <li key={id} className="flex w-1/2 justify-center">
                    <PerkHover
                      perk={p}
                      color={styleColor(s.id)}
                      where={`${s.name}・${s.keystones.label}`}
                    >
                      <button
                        type="button"
                        aria-label={`${s.name}：${p.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onPick(s.id, id);
                        }}
                        className="block transition hover:scale-110"
                      >
                        {/* 閃爍與光暈放外層、圖片先切掉幾乎透明的圓盤底（ALPHA_CUT），光暈才不會畫出圓環。 */}
                        <span
                          className="rune-icon-flicker rune-key-lit block size-13"
                          style={{
                            ...flicker(i * 4 + k),
                            ["--glow" as string]: styleColor(s.id),
                          }}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element -- Data Dragon 符文圖示 */}
                          <img
                            src={p.icon}
                            alt=""
                            width={52}
                            height={52}
                            className="size-13"
                            style={ALPHA_CUT}
                          />
                        </span>
                      </button>
                    </PerkHover>
                  </li>
                );
              })}
            </ul>
            {/* 定位說明放在欄底（仿官方符文頁）。 */}
            <p className="relative mt-14 text-xs tracking-wider text-muted/60 transition-colors group-hover:text-foreground/80">
              {s.tooltip}
            </p>
          </div>
        </li>
      ))}
    </ul>
  );
}

/* ---------------- 配置畫面元件 ---------------- */

/** 背景：該系官方循環影片（靜態場景當首格），右側雕塑＋基石光芒＋副系裝飾疊圖。 */
function StyleBackdrop({
  primary,
  keystone,
  secondary,
}: {
  primary: PerkStyle;
  keystone: number | null;
  secondary: number | null;
}) {
  const base = `images/construct/${primary.id}`;
  return (
    <div
      aria-hidden="true"
      className="rune-backdrop-fade pointer-events-none absolute inset-0 -z-10 overflow-hidden"
    >
      <video
        key={primary.id}
        src={asset(`video/${SLUGS[primary.id]}/background_loop.webm`)}
        poster={asset(`${base}/environment.jpg`)}
        autoPlay
        muted
        loop
        playsInline
        className="motion-pop absolute inset-0 size-full object-cover opacity-75"
      />
      {/* 左側壓暗讓文字清楚；右側留給雕塑與場景。 */}
      <div className="absolute inset-0 bg-gradient-to-r from-[#08090c]/90 via-[#08090c]/55 to-transparent" />
      <div className="absolute inset-y-0 right-0 hidden w-[36%] items-center justify-center lg:flex">
        <div className="relative aspect-[700/720] w-full max-w-[30rem]">
          {/* eslint-disable-next-line @next/next/no-img-element -- 用戶端符文頁雕塑 */}
          <img src={asset(`${base}/construct.png`)} alt="" className="absolute inset-0 size-full" />
          {secondary && (
            // eslint-disable-next-line @next/next/no-img-element -- 副系裝飾
            <img
              key={secondary}
              src={asset(`${base}/second/${secondary}.png`)}
              alt=""
              onError={(e) => (e.currentTarget.style.display = "none")}
              className="motion-pop absolute inset-0 size-full"
            />
          )}
          {keystone && (
            // eslint-disable-next-line @next/next/no-img-element -- 基石光芒
            <img
              key={keystone}
              src={asset(`${base}/keystones/${keystone}.png`)}
              alt=""
              onError={(e) => (e.currentTarget.style.display = "none")}
              className="motion-pop rune-glow-breathe absolute inset-0 size-full"
            />
          )}
        </div>
      </div>
    </div>
  );
}

/**
 * 一條「粗線串圓格」：左側粗軌道穿過各圓格中心（data-track-node），已選的相鄰兩格之間亮起閃爍的白線
 * （仿用戶端）。圓格高度會隨展開、說明長短改變，所以量測各節點中心後再畫，尺寸變動時重新量。
 */
function Track({
  color,
  filled,
  next,
  children,
}: {
  color: string;
  /** 依序：標題圓環、各圓格是否已選。 */
  filled: boolean[];
  /** 正在選擇的圓格（節點序號）：白線也接到這一格，暗示下一步（使用者 2026-11-05）。 */
  next?: number;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [ys, setYs] = useState<number[]>([]);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = () => {
      const top = el.getBoundingClientRect().top;
      const next = [...el.querySelectorAll("[data-track-node]")].map((n) => {
        const r = n.getBoundingClientRect();
        return Math.round(r.top + r.height / 2 - top);
      });
      setYs((prev) => (prev.join() === next.join() ? prev : next));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const first = ys[0] ?? 0;
  const last = ys[ys.length - 1] ?? 0;
  return (
    <div ref={ref} className="relative space-y-11">
      {ys.length > 1 && (
        <span
          aria-hidden="true"
          className="absolute left-8 w-2 -translate-x-1/2 rounded-full bg-[#14161c]"
          style={{
            top: first,
            height: last - first,
            boxShadow: `inset 0 0 0 1px color-mix(in oklab, ${color} 35%, transparent)`,
          }}
        />
      )}
      {ys.slice(0, -1).map((y, i) =>
        filled[i] && (filled[i + 1] || next === i + 1) ? (
          <span
            key={i}
            aria-hidden="true"
            className="rune-rail motion-pop absolute left-8 w-1 -translate-x-1/2 rounded-full"
            style={{
              top: y,
              height: ys[i + 1]! - y,
              ["--glow" as string]: color,
              ["--seg" as string]: i,
            }}
          />
        ) : null,
      )}
      {children}
    </div>
  );
}

function TrackHeader({
  ring,
  title,
  subtitle,
  children,
}: {
  ring: React.ReactNode;
  title: React.ReactNode;
  subtitle?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="relative flex gap-4">
      {ring}
      <div className="min-w-0 pt-2">
        <p className="text-2xl font-semibold tracking-wider">{title}</p>
        {subtitle && <p className="mt-0.5 text-sm text-foreground/75">{subtitle}</p>}
        {children}
      </div>
    </div>
  );
}

/**
 * 符文系圓環外的「一圈一圈包裹」裝飾（仿用戶端）：略偏移的外環＋下方兩道弧線，各自錯開節奏閃爍。
 * dim 用於還沒選副系的空圓環。
 */
function RingWraps({ color, dim = false }: { color: string; dim?: boolean }) {
  const c = (pct: number) => `color-mix(in oklab, ${color} ${dim ? pct * 0.6 : pct}%, transparent)`;
  return (
    <>
      {/* 與主環同尺寸、往右上與左下各偏移一圈（對稱），兩圈在主環外交叉，形成「一圈一圈包裹」（仿用戶端，
          使用者 2026-11-05）。這些圈畫在圓環按鈕「後面」，按鈕的實心底會蓋住圓內那段，不壓到符文圖示。 */}
      <span
        aria-hidden="true"
        className="rune-wrap-flicker pointer-events-none absolute -inset-[2px] translate-x-[7px] -translate-y-[6px] rounded-full border-[1.5px]"
        style={{ borderColor: c(75), animationDelay: "-0.4s" }}
      />
      <span
        aria-hidden="true"
        className="rune-wrap-flicker pointer-events-none absolute -inset-[2px] -translate-x-[6px] translate-y-[5px] rounded-full border-[1.5px]"
        style={{ borderColor: c(55), animationDelay: "-1.7s" }}
      />
      {/* 下方兩道弧線：兩端漸隱（rune-arc-fade）。 */}
      <span
        aria-hidden="true"
        className="rune-wrap-flicker rune-arc-fade pointer-events-none absolute -inset-[7px] translate-y-[4px] rounded-full border-2"
        style={{ borderColor: c(80), animationDelay: "-1.3s" }}
      />
      <span
        aria-hidden="true"
        className="rune-wrap-flicker rune-arc-fade pointer-events-none absolute -inset-[12px] translate-y-[8px] rounded-full border"
        style={{ borderColor: c(50), animationDelay: "-2.1s" }}
      />
    </>
  );
}

/** 符文系圓環：粗細雙環＋外圍包裹弧線（RingWraps），中間符文系圖示。 */
function StyleRing({
  style,
  label,
  onClick,
}: {
  style: PerkStyle;
  label: string;
  onClick: () => void;
}) {
  const color = styleColor(style.id);
  return (
    <HoverLabel label={label} color={color}>
      <span className="relative mx-1 flex size-14 shrink-0">
        <RingWraps color={color} />
        <button
          type="button"
          data-track-node
          aria-label={label}
          onClick={onClick}
          className="relative flex size-14 items-center justify-center rounded-full bg-[#0b0d12] transition hover:scale-105"
          style={{ boxShadow: `0 0 0 2px ${color}, 0 0 22px -4px ${color}` }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- Data Dragon 符文系圖示 */}
          <img
            key={style.id}
            src={style.icon}
            alt=""
            width={36}
            height={36}
            className="rune-fill-in size-9"
          />
        </button>
      </span>
    </HoverLabel>
  );
}

function EmptyRing({
  color,
  label,
  onClick,
}: {
  color: string;
  label: string;
  onClick: () => void;
}) {
  return (
    <HoverLabel label={label} color={color}>
      <span className="relative mx-1 flex size-14 shrink-0">
        <RingWraps color={color} dim />
        <button
          type="button"
          data-track-node
          aria-label={label}
          onClick={onClick}
          className="relative size-14 rounded-full bg-[#0b0d12] transition hover:scale-105"
          style={{ boxShadow: `0 0 0 2px color-mix(in oklab, ${color} 70%, transparent)` }}
        />
      </span>
    </HoverLabel>
  );
}

/**
 * 一個圓格：空的時候是暗色圓＋細環，旁邊寫「選擇…」（與圓格垂直置中）；選了就放該符文、旁邊名稱＋說明。
 * 展開時（open）圓格外有一道光不斷繞行，右側候選與上下延伸線從圓格往右「彈出」，收起時「彈回」
 * （使用者 2026-11-05；收起動畫跑完才卸載）。懸停圓格時外圈呼吸。選定時符文由大縮小「填入」再微微閃爍。
 * 關鍵符文列（big）：上下一直有該系顏色的折線框住（仿用戶端），填入時閃出該系顏色的光爆，圖示溢出圓框。
 */
function SlotRow({
  big = false,
  color,
  label,
  hint,
  perk,
  detail,
  open,
  onToggle,
  onClear,
  children,
}: {
  big?: boolean;
  color: string;
  label: string;
  hint?: string;
  perk: PerkView | undefined;
  detail: boolean;
  open: boolean;
  onToggle: () => void;
  /** 展開中且已有符文時，點圓格把符文拿掉（放回候選列）。 */
  onClear?: () => void;
  children: React.ReactNode;
}) {
  // 收起時先播「彈回」動畫，播完（onAnimationEnd）才卸載候選列。
  const [prevOpen, setPrevOpen] = useState(open);
  const [closing, setClosing] = useState(false);
  if (prevOpen !== open) {
    setPrevOpen(open);
    setClosing(!open);
  }
  const showChoices = open || closing;
  const size = big ? "size-16" : "size-12";
  return (
    <div className="relative flex items-center gap-4" style={{ ["--glow" as string]: color }}>
      <span className="flex w-16 shrink-0 justify-center">
        <HoverLabel
          color={color}
          label={
            open && perk ? `拿掉${perk.name}` : open ? "收起" : perk ? `換掉${perk.name}` : label
          }
          hint={open && perk ? "放回候選列，可改選其他符文" : !perk && !open ? hint : undefined}
        >
          <button
            type="button"
            data-track-node
            aria-label={label}
            aria-expanded={open}
            onClick={open && perk && onClear ? onClear : onToggle}
            className={`group/slot relative flex ${size} items-center justify-center rounded-full bg-[#0b0d12] transition hover:scale-105`}
            style={{
              boxShadow: `0 0 0 2px color-mix(in oklab, ${color} ${open || perk || big ? 90 : 60}%, transparent)`,
            }}
          >
            <span
              aria-hidden="true"
              className="rune-slot-pulse pointer-events-none absolute -inset-2 rounded-full"
            />
            {open && (
              <span
                aria-hidden="true"
                className="rune-slot-orbit pointer-events-none absolute -inset-[3px] rounded-full"
              />
            )}
            {/* 展開時已選的符文留在圓格裡，候選列中它原本的位置變成空圈；點圓格可拿掉（使用者 2026-11-05）。 */}
            {perk && big && (
              <span
                key={`b${perk.id}`}
                aria-hidden="true"
                className="pointer-events-none absolute inset-0"
              >
                <span className="rune-burst absolute -inset-4 rounded-full" />
                <span className="rune-burst-ring absolute inset-0 rounded-full" />
                {SPARKS.map(([x, y, d], i) => (
                  <span
                    key={i}
                    className="rune-spark absolute size-1 rounded-full"
                    style={{ left: `${x}%`, top: `${y}%`, animationDelay: `${d}s` }}
                  />
                ))}
              </span>
            )}
            {perk && (
              <span
                key={perk.id}
                className={`pointer-events-none flex items-center justify-center ${big ? "rune-keystone-pop absolute size-[172%]" : "rune-fill-in size-[88%]"}`}
              >
                <span
                  className={`rune-icon-flicker block size-full ${big ? "opacity-90" : ""}`}
                  style={flicker(perk.id)}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- Data Dragon 符文圖示 */}
                  <img src={perk.icon} alt="" className="size-full" style={ALPHA_CUT} />
                </span>
              </span>
            )}
          </button>
        </HoverLabel>
      </span>
      <div className={`relative min-w-0 flex-1 ${big ? "py-5" : ""}`}>
        {/* 關鍵符文列：上下固定的該系顏色折線。 */}
        {big && (
          <>
            <StepLine className="top-0" />
            <StepLine className="bottom-0" flip />
          </>
        )}
        {showChoices ? (
          <div
            className={`relative py-4 ${closing ? "rune-collapse" : "rune-expand"}`}
            // 一般列等延伸線縮回、關鍵符文列（沒有延伸線）等候選彈回，再卸載。
            onAnimationEnd={(e) =>
              e.animationName === (big ? "rune-pop-out" : "rune-line-shrink") && setClosing(false)
            }
          >
            {!big && <SlotLine className="top-0" />}
            {children}
            {!big && <SlotLine className="bottom-0" />}
          </div>
        ) : perk ? (
          <div key={perk.id} className="motion-pop text-xs leading-relaxed">
            <p className="text-base font-semibold" style={{ color }}>
              {perk.name}
            </p>
            {(detail ? perk.long : perk.short).map((line, i) => (
              <p key={i} className="text-foreground/80">
                <HighlightNumbers text={line} />
              </p>
            ))}
          </div>
        ) : (
          // 空圓格不寫文字，「選擇…」改由懸停浮出說明（HoverLabel）提示。
          <div className={big ? "h-12" : "h-10"} />
        )}
      </div>
    </div>
  );
}

/**
 * 關鍵符文列的折線（仿用戶端）：從圓格左側出發，略低的一段、斜折上去後一路延伸到右側；
 * 再加一條平行細線。該系顏色、帶光暈、呼吸閃爍。flip 為下方那條（折向下）。
 */
function StepLine({ className, flip = false }: { className: string; flip?: boolean }) {
  const y = flip ? "-top-[4px]" : "top-[4px]";
  return (
    <span
      aria-hidden="true"
      className={`rune-line-flicker rune-line-rich pointer-events-none absolute -left-24 right-4 h-px ${className}`}
    >
      <span
        className={`absolute -left-0 w-[calc(6rem+4%)] ${y} h-px`}
        style={{
          background:
            "linear-gradient(to right, transparent, color-mix(in oklab, var(--glow) 80%, transparent))",
        }}
      />
      <span
        className={`absolute left-[calc(6rem+4%)] h-[5px] w-[5px] ${flip ? "-top-[4px] border-b" : "top-0 border-t"} border-l-0 border-[var(--glow)]`}
        style={{
          background: `linear-gradient(${flip ? "to top right" : "to bottom right"}, transparent calc(50% - 0.5px), var(--glow) 50%, transparent calc(50% + 0.5px))`,
          borderWidth: 0,
        }}
      />
      <span
        className="absolute top-0 right-0 left-[calc(6rem+4%+5px)] h-px"
        style={{
          background:
            "linear-gradient(to right, var(--glow), color-mix(in oklab, var(--glow) 55%, transparent) 75%, transparent)",
        }}
      />
      <span
        className={`absolute right-[6%] left-[calc(6rem+12%)] h-px opacity-50 ${flip ? "-top-[3px]" : "top-[3px]"}`}
        style={{
          background: "linear-gradient(to right, transparent, var(--glow) 20%, transparent)",
        }}
      />
    </span>
  );
}

/**
 * 一般列的候選延伸線：從圓格邊緣往右延伸、兩端小菱形（仿用戶端），展開時彈出、收起時彈回，
 * 平常呼吸閃爍（顏色取外層 --glow）。外層負責彈出（rune-line-grow），內層負責閃爍，避免兩個動畫互蓋。
 */
function SlotLine({ className }: { className: string }) {
  return (
    <span
      aria-hidden="true"
      className={`rune-line-grow pointer-events-none absolute -left-9 right-4 h-px ${className}`}
    >
      <span
        className="rune-line-flicker absolute inset-0"
        style={{
          background:
            "linear-gradient(to right, transparent, color-mix(in oklab, var(--glow) 75%, transparent) 12%, color-mix(in oklab, var(--glow) 45%, transparent) 70%, transparent)",
        }}
      >
        <span className="absolute top-1/2 left-[12%] size-1.5 -translate-1/2 rotate-45 bg-[var(--glow)]" />
        <span className="absolute top-1/2 right-[18%] size-1 -translate-y-1/2 rotate-45 bg-[color-mix(in_oklab,var(--glow)_60%,transparent)]" />
      </span>
    </span>
  );
}

/**
 * 一排候選符文：每個放在該系顏色細圓框裡（仿用戶端），全彩；選中的外框亮起＋光暈。
 * 展開時依序由左往右彈出（data-choice＋--i 錯開），收起時反向彈回。
 * 圖示不規則閃爍；懸停顯示符文資訊卡（掛在 body，不被裁切）。關鍵符文排得較緊，其他層間距較寬。
 */
function Choices({
  perks,
  selected,
  data,
  color,
  size,
  where,
  onPick,
}: {
  perks: number[];
  selected: number[];
  data: PerkData;
  color: string;
  size: number;
  where: string;
  onPick: (id: number) => void;
}) {
  return (
    <div
      className={`flex flex-wrap items-center ${size >= 48 ? "gap-1.5" : "gap-x-7 gap-y-2"}`}
      style={{ ["--glow" as string]: color }}
    >
      {perks.map((id, i) => {
        const p = data.perks[id];
        if (!p) return null;
        const on = selected.includes(id);
        return (
          <PerkHover key={id} perk={p} color={color} where={where}>
            <button
              type="button"
              data-choice
              aria-pressed={on}
              aria-label={p.name}
              onClick={() => onPick(id)}
              className={`flex items-center justify-center rounded-full bg-[#0b0d12]/80 p-0.5 transition hover:scale-110 ${!on && selected.length > 0 ? "opacity-55 grayscale hover:opacity-100 hover:grayscale-0" : ""}`}
              style={{
                ["--i" as string]: i,
                boxShadow: on
                  ? `0 0 0 2px ${color}, 0 0 16px -1px ${color}`
                  : `0 0 0 1.5px color-mix(in oklab, ${color} 75%, transparent)`,
              }}
            >
              {/* 已放進圓格的符文，在候選列原位留下空圈（點它同樣可拿掉）。 */}
              {on ? (
                <span className="block rounded-full" style={{ width: size, height: size }} />
              ) : (
                <span
                  className="rune-icon-flicker block rounded-full"
                  style={{ width: size, height: size, ...flicker(id) }}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element -- Data Dragon 符文圖示 */}
                  <img
                    src={p.icon}
                    alt=""
                    width={size}
                    height={size}
                    className="size-full"
                    style={ALPHA_CUT}
                  />
                </span>
              )}
            </button>
          </PerkHover>
        );
      })}
    </div>
  );
}

/** 屬性碎片：三列，每列標籤＋三個細圓框圖示，選中亮起並閃爍，右側顯示效果。 */
function Shards({
  data,
  page,
  color,
  onPick,
}: {
  data: PerkData;
  page: RunePage;
  color: string;
  onPick: (row: number, id: number) => void;
}) {
  return (
    <div className="space-y-3 pt-4 lg:pl-12">
      <p className="flex items-center gap-3 text-sm tracking-[0.2em] text-foreground/80">
        屬性碎片
        <span
          aria-hidden="true"
          className="h-px max-w-40 flex-1"
          style={{ background: `linear-gradient(to right, ${color}, transparent)` }}
        />
      </p>
      {data.shards.map((row, i) => {
        const picked = page.shards[i] ? data.perks[page.shards[i]!] : undefined;
        return (
          <div key={row.label} className="flex items-center gap-3">
            <span className="w-8 shrink-0 text-xs text-muted">{row.label}</span>
            <Choices
              perks={row.perks}
              selected={page.shards[i] ? [page.shards[i]!] : []}
              data={data}
              color={color}
              size={24}
              where={`屬性碎片・${row.label}`}
              onPick={(id) => onPick(i, id)}
            />
            {picked && (
              <span className="motion-pop min-w-0 text-xs text-foreground/80">
                <HighlightNumbers text={picked.short.join(" ")} />
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

/* ---------------- 搜尋 ---------------- */

/** 搜尋：跨所有符文系列出名稱或說明符合的符文（含屬性碎片），標出所屬符文系與層。 */
export function PerkSearch({ data, query }: { data: PerkData; query: string }) {
  const found = useMemo(() => {
    const out: Array<{ p: PerkView; where: string; color: string }> = [];
    const seen = new Set<number>();
    for (const s of data.styles)
      for (const row of [s.keystones, ...s.rows])
        for (const id of row.perks) {
          const p = data.perks[id];
          if (!p || seen.has(id)) continue;
          if ([p.name, ...p.long].some((t) => t.toLowerCase().includes(query))) {
            seen.add(id);
            out.push({ p, where: `${s.name}・${row.label}`, color: styleColor(s.id) });
          }
        }
    for (const row of data.shards)
      for (const id of row.perks) {
        const p = data.perks[id];
        if (!p || seen.has(id)) continue;
        if ([p.name, ...p.long].some((t) => t.toLowerCase().includes(query))) {
          seen.add(id);
          out.push({ p, where: `屬性碎片・${row.label}`, color: "var(--muted)" });
        }
      }
    return out;
  }, [data, query]);
  if (found.length === 0)
    return (
      <p className="rounded-xl bg-surface p-6 text-sm text-muted">沒有符合「{query}」的符文</p>
    );
  return (
    <ul className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
      {found.map(({ p, where, color }) => (
        <li key={p.id} className="flex gap-3 rounded-xl bg-surface p-3">
          {/* eslint-disable-next-line @next/next/no-img-element -- Data Dragon 符文圖示 */}
          <img src={p.icon} alt="" width={32} height={32} className="size-8 shrink-0" />
          <div className="min-w-0 text-xs leading-relaxed text-foreground/80">
            <p className="text-sm font-semibold text-foreground">
              {p.name}
              <span className="ml-2 text-xs font-normal" style={{ color }}>
                {where}
              </span>
            </p>
            {p.long.map((line, j) => (
              <p key={j} className="mt-0.5">
                <HighlightNumbers text={line} />
              </p>
            ))}
          </div>
        </li>
      ))}
    </ul>
  );
}

"use client";

/**
 * 地圖內容頁的召喚師技能與地圖物件分頁（ADR-078）；依搜尋字串篩選（RiftView 管理）。符文分頁在 rune-builder。
 * 依 UI_DESIGN：細線無框、數字依語境加亮（HighlightNumbers）、備註用三角驚嘆號（NoteTip，放在 RiftView 第二列）。
 */
import { DragonIcon, DragonSoulIcon } from "@/features/common/dragon-icon";
import { minimapIcon, scoreboardIcon } from "@/features/common/game-icons";
import { HighlightNumbers } from "@/features/common/highlight-numbers";
import { TimerReset, AlarmClock, RotateCw } from "@/features/common/icons";
import { Tip } from "@/features/common/tip";
import { useLogoColor } from "@/features/common/logo-glow";
import { useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { Runs } from "@/features/catalog/item-text-view";
import { DRAGON_LABELS } from "@/lib/match/events";
import {
  DRAKE_ELEMENTS,
  MAP_OBJECTIVES,
  WIKI_BASE,
  type ObjectiveIconRef,
} from "@/lib/map/objectives";
import { objectiveArtSrc } from "@/lib/map/objective-art";
import type { SpellScaling } from "@/lib/map/spell-upgrades";
import type { SpellRef } from "@/server/services/catalog/rune-catalog";

/** 不分大小寫的包含比對；空字串視為全部符合。 */
export const matches = (q: string, ...texts: Array<string | undefined>) =>
  !q || texts.some((t) => t?.toLowerCase().includes(q));

const Empty = ({ q }: { q: string }) => (
  <p className="rounded-xl bg-surface p-6 text-sm text-muted">沒有符合「{q}」的內容</p>
);

/* ---------------- 召喚師技能 ---------------- */

const spellText = (s: SpellRef) =>
  s.lines ? s.lines.map((l) => l.map((r) => r.text).join("")).join(" ") : s.description;

/**
 * 左格右面板（使用者 2026-11-05：召喚師技能與地圖物件比照改版頁）：整塊在可用高度內垂直置中，
 * 圖示格靠左、面板靠右並各內縮一點；兩欄頂端對齊，面板固定最小高度，切換時整塊不會因內容長短上下跳動。
 */
const PANE_LAYOUT =
  "grid gap-6 lg:min-h-[calc(100dvh-12rem)] lg:grid-cols-[auto_minmax(0,46rem)] lg:content-center lg:justify-between lg:gap-16 lg:px-8";
const PANE_ASIDE = "lg:min-h-[26rem]";

/** 光暈閃爍的節奏：每個圖示的週期與起點不同（同符文頁 rune-builder 的 flicker()），不會一起閃。 */
const glowFlicker = (i: number): React.CSSProperties => ({
  // 放慢（使用者 2026-11-05）：週期 10–14.8 秒。
  animationDuration: `${(10 + ((i * 7) % 5) * 1.2).toFixed(2)}s`,
  animationDelay: `-${(((i * 13) % 7) * 1.4).toFixed(1)}s`,
});

/**
 * 火焰／熱氣擾動濾鏡（.icon-flame 用）：分形雜訊不斷變化，位移亮部像火光晃動。SMIL 動畫，
 * 不需要 JS；整頁只放一份（隱藏的 SVG）。
 */
function FlameFilter() {
  return (
    <svg aria-hidden="true" width="0" height="0" className="absolute">
      <filter id="icon-flame" x="-40%" y="-40%" width="180%" height="180%">
        <feTurbulence type="fractalNoise" baseFrequency="0.035 0.09" numOctaves="2" seed="4">
          <animate
            attributeName="baseFrequency"
            dur="3.5s"
            values="0.035 0.09;0.05 0.14;0.03 0.1;0.035 0.09"
            repeatCount="indefinite"
          />
        </feTurbulence>
        <feDisplacementMap
          in="SourceGraphic"
          scale="17"
          xChannelSelector="R"
          yChannelSelector="G"
        />
      </filter>
    </svg>
  );
}

/** 圖示格：圖示在上、名稱在下；選中的發光、名稱暗黃。 */
function PickGrid({
  items,
  selected,
  onPick,
  label,
  aura = false,
  bloom = false,
}: {
  items: Array<{ key: string; name: string; icon: React.ReactNode }>;
  selected: string;
  onPick: (key: string) => void;
  label?: string;
  /** 去背圖示加自身顏色的呼吸光暈與立體陰影（方形圖片不適用）。 */
  aura?: boolean;
  /** 方形圖片的亮部輝光（只讓圖中亮處發光，限制在圓角內）。 */
  bloom?: boolean;
}) {
  return (
    <ul
      aria-label={label}
      className="grid grid-cols-[repeat(4,4rem)] content-start gap-x-3 gap-y-4 sm:grid-cols-[repeat(5,4rem)]"
    >
      {items.map((it, i) => (
        <li key={it.key}>
          <button
            type="button"
            onClick={() => onPick(it.key)}
            aria-pressed={it.key === selected}
            className="group flex w-16 flex-col items-center gap-1.5"
          >
            <span
              className={`patch-pick relative flex size-[3.25rem] items-center justify-center rounded-lg p-0.5 ${it.key === selected ? "is-picked orbit" : ""}`}
              style={{ ["--verdict" as string]: "var(--accent)" }}
            >
              {aura ? (
                <span className="icon-aura-wrap">
                  <span aria-hidden="true" className="icon-aura" style={glowFlicker(i)}>
                    {it.icon}
                  </span>
                  <span className="icon-face">{it.icon}</span>
                </span>
              ) : bloom ? (
                <span className="icon-bloom-wrap">
                  {it.icon}
                  <span aria-hidden="true" className="icon-bloom" style={glowFlicker(i)}>
                    {it.icon}
                  </span>
                </span>
              ) : (
                it.icon
              )}
              {/* 選中的技能：亮部放大後套擾動濾鏡（#icon-flame）晃動，不受方框裁切，光可溢出圖示外。 */}
              {bloom && it.key === selected && (
                <span aria-hidden="true" className="icon-flame">
                  {it.icon}
                </span>
              )}
            </span>
            <span
              className={`text-center text-xs ${it.key === selected ? "text-warn" : "text-muted group-hover:text-foreground"}`}
            >
              {it.name}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/**
 * 召喚師技能（使用者 2026-11-05：版面比照改版頁，參考 LoL Wiki 補細節）：左側圖示格（名稱在下），
 * 點選後右側固定面板顯示說明、隨等級變化的數值（1–18 級逐級長條）與升級／變體（重擊、傳送、閃現）。
 */
export function SpellList({ spells, query }: { spells: SpellRef[]; query: string }) {
  const shown = spells.filter((s) =>
    matches(query, s.name, spellText(s), ...(s.upgrades ?? []).map((u) => u.name)),
  );
  const [picked, setPicked] = useState<string | null>(null);
  if (shown.length === 0) return <Empty q={query} />;
  const selected = shown.find((s) => s.name === picked) ?? shown[0];
  return (
    <div className={PANE_LAYOUT}>
      <FlameFilter />
      <PickGrid
        items={shown.map((s) => ({
          key: s.name,
          name: s.name,
          icon: (
            // eslint-disable-next-line @next/next/no-img-element -- Data Dragon 技能圖示
            <img src={s.icon} alt="" width={48} height={48} className="size-12 rounded-md" />
          ),
        }))}
        selected={selected.name}
        onPick={setPicked}
        bloom
      />
      <aside className={PANE_ASIDE}>
        <SpellDetail key={selected.name} s={selected} />
      </aside>
    </div>
  );
}

/** 地圖物件與元素龍的代表色（圖示來自 CommunityDragon，跨網域讀不到像素，改用遊戲內配色）。 */
const OBJECTIVE_GLOW: Record<string, string> = {
  blue: "#4fa3ff",
  red: "#e2533a",
  drake: "#d9913f",
  grubs: "#a463e0",
  herald: "#b55ee8",
  baron: "#9a5bd8",
  elder: "#b9c6ec",
};
const DRAKE_GLOW: Record<string, string> = {
  infernal: "#f07a3a",
  mountain: "#b9906a",
  ocean: "#5fc9b0",
  cloud: "#a9c6f2",
  hextech: "#5aa6dc",
  chemtech: "#93c84c",
};

/** 只用來區分伺服器與瀏覽器渲染（伺服器沒有 document，不能 createPortal）。 */
const noopSubscribe = () => () => {};

/** 詳細面板外殼：整頁背景鋪主色的閃爍漸層光（page-glow，掛在 body），內容的裝飾線也取同一個主色。 */
function GlowPanel({
  color,
  art,
  children,
}: {
  color: string | null | undefined;
  /** 整頁背景的半透明美術圖（地圖物件）；沒有時只有光暈。 */
  art?: string | null;
  children: React.ReactNode;
}) {
  // 光暈鋪滿整頁背景（使用者 2026-11-05）：掛在 body、固定定位，不受面板動畫的 transform 影響；
  // 換項目時以 key 重新掛載，跟著淡入。
  const mounted = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
  return (
    <div className="motion-pop space-y-4">
      {mounted &&
        createPortal(
          <>
            <span
              key={color ?? "none"}
              aria-hidden="true"
              className="page-glow"
              style={color ? ({ "--glow": color } as React.CSSProperties) : undefined}
            />
            {art && (
              // eslint-disable-next-line @next/next/no-img-element -- 本機快取的 Wiki 渲染圖，當背景裝飾
              <img
                key={art}
                src={art}
                alt=""
                aria-hidden="true"
                className="page-art"
                // 沒同步（npm run sync:objective-art）時整張隱藏，只留光暈（規則 10：不留破圖）。
                onError={(e) => (e.currentTarget.style.display = "none")}
              />
            )}
          </>,
          document.body,
        )}
      <div
        className="pane-halo space-y-4"
        style={color ? ({ "--glow": color } as React.CSSProperties) : undefined}
      >
        {children}
      </div>
    </div>
  );
}

/** 名稱兩側加漸淡細線（「— 鬼步 —」）。 */
function DecoratedName({ name }: { name: string }) {
  return (
    <p className="flex min-w-0 flex-1 items-center gap-2.5 text-lg font-semibold">
      <span aria-hidden="true" className="name-deco" />
      <span className="truncate">{name}</span>
      <span aria-hidden="true" className="name-deco" />
    </p>
  );
}

function SpellDetail({ s }: { s: SpellRef }) {
  // 技能圖示走本站代理（同來源），可以從圖片取主色。
  const glow = useLogoColor(s.icon);
  return (
    <GlowPanel color={glow}>
      <div className="flex items-center gap-3 border-b border-border/60 pb-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- Data Dragon 技能圖示 */}
        <img src={s.icon} alt="" width={56} height={56} className="size-14 rounded-lg" />
        <DecoratedName name={s.name} />
        {s.cooldown && (
          <Tip label="冷卻時間" mode="float" align="right">
            <span className="inline-flex items-center gap-1 text-sm text-muted tabular-nums">
              <TimerReset size={14} aria-hidden="true" />
              <HighlightNumbers text={`${s.cooldown}秒`} />
            </span>
          </Tip>
        )}
      </div>
      <div className="space-y-1 text-sm leading-relaxed text-foreground/85">
        {s.lines ? (
          s.lines.map((line, i) => (
            <p key={i}>
              <Runs runs={line} />
            </p>
          ))
        ) : (
          <p>
            <HighlightNumbers text={s.description} />
          </p>
        )}
      </div>
      {s.scaling && s.scaling.length > 0 && (
        <section aria-label="隨等級變化" className="space-y-3">
          <h3 className="text-xs text-muted">隨英雄等級變化</h3>
          {s.scaling.map((sc) => (
            <LevelBars key={sc.label} scaling={sc} />
          ))}
        </section>
      )}
      {s.upgrades && s.upgrades.length > 0 && (
        <section aria-label="升級與變體" className="space-y-3">
          <h3 className="text-xs text-muted">升級與變體</h3>
          <ol className="space-y-3">
            {s.upgrades.map((u) => (
              <li key={u.name} className="flex gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element -- CommunityDragon 遊戲內技能圖示 */}
                <img
                  src={u.icon}
                  alt=""
                  width={40}
                  height={40}
                  className="size-10 shrink-0 rounded-md"
                />
                <div className="min-w-0 space-y-1 text-sm leading-relaxed">
                  <p className="flex flex-wrap items-baseline gap-x-2">
                    <span className="font-semibold">{u.name}</span>
                    <span className="text-xs text-muted">
                      <HighlightNumbers text={u.when} />
                    </span>
                  </p>
                  <p className="text-foreground/85">
                    <HighlightNumbers text={u.text} />
                  </p>
                  {u.variants && (
                    // 三種寵物各一列：大圖示＋寵物色名稱＋被動（使用者 2026-11-08：三個重擊的功能都列出來）。
                    // 三列等高（取最高的那列），說明行數不同時圖示仍等距（使用者 2026-11-08：間隔固定）。
                    <ul className="grid auto-rows-fr gap-3 pt-2">
                      {u.variants.map((v) => (
                        <li key={v.name} className="flex gap-3">
                          {/* eslint-disable-next-line @next/next/no-img-element -- CommunityDragon 遊戲內技能圖示 */}
                          <img
                            src={v.icon}
                            alt=""
                            width={40}
                            height={40}
                            className="size-10 shrink-0 rounded-md"
                          />
                          <div className="min-w-0 space-y-0.5">
                            <p className="font-semibold" style={{ color: v.color }}>
                              {v.name}
                            </p>
                            {v.text && (
                              // 精簡版維持一行（使用者 2026-11-08），寬度不夠時尾端省略；完整句子懸停浮出。
                              <Tip
                                label={v.detail ?? v.text}
                                mode="float"
                                className="block min-w-0"
                              >
                                <p className="truncate text-foreground/85">
                                  <span className="text-muted">被動：</span>
                                  <HighlightNumbers text={v.text} />
                                </p>
                              </Tip>
                            )}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}
    </GlowPanel>
  );
}

const fmtValue = (v: number, percent: boolean) =>
  percent ? `${Math.round(v * 1000) / 10}%` : String(Math.round(v));

/** 1–18 級逐級長條：高度依數值比例，懸停顯示該級數值；兩端標出 1 級與 18 級。 */
function LevelBars({ scaling: sc }: { scaling: SpellScaling }) {
  const max = Math.max(...sc.values);
  return (
    <div>
      <p className="mb-1.5 flex items-baseline justify-between text-xs text-muted tabular-nums">
        <span>{sc.label}</span>
        <span>
          <HighlightNumbers
            text={`${fmtValue(sc.values[0], sc.percent)} → ${fmtValue(sc.values[sc.values.length - 1], sc.percent)}`}
          />
        </span>
      </p>
      <ol className="flex h-12 items-end gap-0.5">
        {sc.values.map((v, i) => (
          <li key={i} className="flex h-full flex-1 items-end">
            <Tip
              label={`${i + 1} 級：${fmtValue(v, sc.percent)}`}
              mode="float"
              className="h-full w-full [&>span:first-child]:h-full [&>span:first-child]:w-full [&>span:first-child]:items-end"
            >
              <span
                className="bar-column block w-full rounded-sm"
                style={{ height: `${Math.max(8, (v / max) * 100)}%` }}
              />
            </Tip>
          </li>
        ))}
      </ol>
      <p className="mt-1 flex justify-between text-[0.625rem] text-muted tabular-nums">
        <span>Lv 1</span>
        <span>Lv 18</span>
      </p>
    </div>
  );
}

/* ---------------- 地圖物件 ---------------- */

const iconSrc = (i: ObjectiveIconRef) =>
  i.set === "scoreboard" ? scoreboardIcon(i.file) : minimapIcon(i.file);

type ObjectivePick =
  | { kind: "objective"; o: (typeof MAP_OBJECTIVES)[number] }
  | { kind: "drake"; d: (typeof DRAKE_ELEMENTS)[number] };

/**
 * 地圖物件（使用者 2026-11-05：比照召喚師技能的左格右面板）：左側依出現順序的物件與元素龍兩組圖示，
 * 右側面板顯示出現／重生時間、Buff 與重點，元素龍為擊殺 Buff 與龍魂。
 */
export function ObjectiveList({ query }: { query: string }) {
  const objectives = MAP_OBJECTIVES.filter((o) =>
    matches(query, o.name, o.buff?.name, o.spawn, o.despawn, ...o.notes),
  );
  const drakes = DRAKE_ELEMENTS.filter((d) =>
    matches(query, DRAGON_LABELS[d.type], d.slayer, d.soul, "龍魂"),
  );
  const [picked, setPicked] = useState<string | null>(null);
  if (objectives.length === 0 && drakes.length === 0) return <Empty q={query} />;
  const picks = new Map<string, ObjectivePick>([
    ...objectives.map((o) => [`o:${o.key}`, { kind: "objective", o }] as const),
    ...drakes.map((d) => [`d:${d.type}`, { kind: "drake", d }] as const),
  ]);
  const selectedKey = picked && picks.has(picked) ? picked : [...picks.keys()][0];
  const selected = picks.get(selectedKey)!;
  return (
    <div className={PANE_LAYOUT}>
      {/* 兩組各有小標（英文主標＋淡色中文副標，UI_DESIGN 第 36 條），組間拉開（使用者 2026-11-05）。 */}
      <div className="space-y-9">
        {objectives.length > 0 && (
          <section aria-labelledby="objective-heading">
            <h3
              id="objective-heading"
              className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
            >
              Objectives<span className="section-sub">地圖物件</span>
            </h3>
            <PickGrid
              label="地圖物件"
              aura
              items={objectives.map((o) => ({
                key: `o:${o.key}`,
                name: o.name,
                icon: (
                  // eslint-disable-next-line @next/next/no-img-element -- CommunityDragon 遊戲介面圖示
                  <img src={iconSrc(o.icon)} alt="" width={36} height={36} className="size-9" />
                ),
              }))}
              selected={selectedKey}
              onPick={setPicked}
            />
          </section>
        )}
        {drakes.length > 0 && (
          <section aria-labelledby="drake-heading">
            <h3
              id="drake-heading"
              className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
            >
              Drakes<span className="section-sub">元素龍與龍魂</span>
            </h3>
            <PickGrid
              label="元素龍"
              aura
              items={drakes.map((d) => ({
                key: `d:${d.type}`,
                name: DRAGON_LABELS[d.type],
                icon: <DragonIcon type={d.type} size={34} tip={false} />,
              }))}
              selected={selectedKey}
              onPick={setPicked}
            />
          </section>
        )}
      </div>
      <aside className={PANE_ASIDE}>
        {selected.kind === "objective" ? (
          <ObjectiveDetail key={selectedKey} o={selected.o} />
        ) : (
          <DrakeDetail key={selectedKey} d={selected.d} />
        )}
      </aside>
    </div>
  );
}

function ObjectiveDetail({ o }: { o: (typeof MAP_OBJECTIVES)[number] }) {
  return (
    <GlowPanel color={OBJECTIVE_GLOW[o.key]} art={objectiveArtSrc(o.key)}>
      <div className="flex items-center gap-3 border-b border-border/60 pb-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- CommunityDragon 遊戲介面圖示 */}
        <img src={iconSrc(o.icon)} alt="" width={48} height={48} className="size-12" />
        <div className="min-w-0 flex-1">
          <DecoratedName name={o.name} />
          {o.buff && (
            <p className="text-xs text-muted" lang="en">
              {o.buff.name}
              {o.buff.duration && (
                <span lang="zh-Hant">
                  {" · "}
                  <HighlightNumbers text={o.buff.duration} />
                </span>
              )}
            </p>
          )}
        </div>
        <span className="flex flex-col items-end gap-1 text-sm text-muted tabular-nums">
          <Tip label="出現" mode="float" align="right">
            <span className="inline-flex items-center gap-1">
              <AlarmClock size={14} aria-hidden="true" />
              <span className="text-foreground">{o.spawn.length > 6 ? "條件" : o.spawn}</span>
            </span>
          </Tip>
          {o.respawn && (
            <Tip label="重生時間" mode="float" align="right">
              <span className="inline-flex items-center gap-1">
                <RotateCw size={14} aria-hidden="true" />
                <span className="text-foreground">{o.respawn}</span>
              </span>
            </Tip>
          )}
        </span>
      </div>
      <ul className="space-y-1.5 text-sm leading-relaxed text-foreground/85">
        {o.spawn.length > 6 && <li>出現：{o.spawn}</li>}
        {o.despawn && (
          <li>
            消失：
            <HighlightNumbers text={o.despawn} />
          </li>
        )}
        {o.notes.map((n, i) => (
          <li key={i}>
            <HighlightNumbers text={n} />
          </li>
        ))}
      </ul>
      <a
        href={`${WIKI_BASE}${o.wiki}`}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-block text-xs text-muted hover:text-foreground"
      >
        Details ↗
      </a>
    </GlowPanel>
  );
}

function DrakeDetail({ d }: { d: (typeof DRAKE_ELEMENTS)[number] }) {
  return (
    <GlowPanel color={DRAKE_GLOW[d.type]} art={objectiveArtSrc(`drake-${d.type}`)}>
      <div className="flex items-center gap-3 border-b border-border/60 pb-3">
        <DragonIcon type={d.type} size={44} tip={false} />
        <DecoratedName name={DRAGON_LABELS[d.type]} />
      </div>
      <div className="space-y-3 text-sm leading-relaxed text-foreground/85">
        <div>
          <h3 className="mb-1 text-xs text-muted">擊殺 Buff（每層）</h3>
          <p>
            <HighlightNumbers text={d.slayer} />
          </p>
        </div>
        <div>
          <h3 className="mb-1 flex items-center gap-1.5 text-xs text-muted">
            <DragonSoulIcon element={d.type} size={16} />
            龍魂
          </h3>
          <p>
            <HighlightNumbers text={d.soul} />
          </p>
        </div>
      </div>
    </GlowPanel>
  );
}

"use client";

import Link from "next/link";
import { useState } from "react";
import { HighlightNumbers } from "@/features/common/highlight-numbers";
import { PATCH_KIND_ICONS, PATCH_VERDICT_ICONS } from "@/features/common/icons";
import { RoleIcon } from "@/features/common/viz";
import { ScrollArea } from "@/features/common/scroll-area";
import { Tip } from "@/features/common/tip";
import {
  PATCH_VERDICTS,
  patchTone,
  patchVerdict,
  type PatchVerdict,
} from "@/lib/catalog/patch-tone";

export interface BoardChange {
  label: string | null;
  before: string | null;
  after: string;
}

export type BoardKind = "champion" | "item" | "rune" | "map";

/** 段落順序與名稱（名稱懸停才出現）。 */
const KINDS: ReadonlyArray<{ key: BoardKind; label: string }> = [
  { key: "champion", label: "英雄" },
  { key: "item", label: "道具" },
  { key: "rune", label: "符文與召喚師技能" },
  { key: "map", label: "地圖物件與系統" },
];

export interface BoardEntity {
  id: string;
  kind: BoardKind;
  name: string;
  icon: string | null;
  /** 沒有圖片、但是角色或路線調整（例如「ADC魔防」）時的路線圖示。 */
  role?: string | null;
  /** 小地圖圖示本身很小、四周透明，放進底色方格裡。 */
  iconFramed?: boolean;
  href: string | null;
  summary: string | null;
  groups: Array<{ title: string | null; icon: string | null; changes: BoardChange[] }>;
}

const VERDICT_TONE: Record<PatchVerdict, string> = {
  buff: "text-win",
  nerf: "text-loss",
  adjust: "text-kw-gold",
  rework: "text-accent",
};

/** 圖示外框與光暈用的顏色（同 VERDICT_TONE 的語意：加強綠、削弱紅、調整金、重製暗黃）。 */
const VERDICT_COLOR: Record<PatchVerdict, string> = {
  buff: "var(--win)",
  nerf: "var(--loss)",
  adjust: "var(--kw-gold)",
  rework: "var(--accent)",
};

/**
 * 改版看板（使用者 2026-11-04：先分類、只列圖示）：左側依「英雄／道具 × 加強／削弱／調整／重製」列圖示，
 * 名稱懸停出現；點圖示在右側固定面板看完整改動（長內容在面板內捲動，不撐長整頁）。
 */
export function PatchBoard({ entities }: { entities: BoardEntity[] }) {
  const [selectedId, setSelectedId] = useState(entities[0]?.id ?? null);
  const selected = entities.find((e) => e.id === selectedId) ?? null;
  const verdicts = new Map(entities.map((e) => [e.id, patchVerdict(e)]));
  // 左欄寬度跟著圖示走（每行最多 9 個），詳細面板緊貼在旁；整塊靠左，空白留在頁邊而不是中間。
  return (
    <div className="grid gap-6 lg:grid-cols-[auto_minmax(0,36rem)] lg:gap-10">
      <div className="space-y-6">
        {KINDS.map(({ key: kind, label: kindLabel }) => {
          const list = entities.filter((e) => e.kind === kind);
          if (list.length === 0) return null;
          const KindIcon = PATCH_KIND_ICONS[kind];
          return (
            <section key={kind} aria-label={kindLabel}>
              <h2 className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted">
                <Tip label={kindLabel} mode="float">
                  <KindIcon size={15} aria-hidden="true" />
                </Tip>
                <span className="sr-only">{kindLabel}</span>
                <span className="tabular-nums">{list.length}</span>
              </h2>
              <div className="space-y-2">
                {PATCH_VERDICTS.map((v) => {
                  const items = list.filter((e) => verdicts.get(e.id) === v.key);
                  if (items.length === 0) return null;
                  const VerdictIcon = PATCH_VERDICT_ICONS[v.key];
                  return (
                    <div key={v.key} className="flex items-start gap-3">
                      <span className="flex w-10 shrink-0 items-center gap-1 pt-3 text-xs">
                        <Tip label={v.label} mode="float">
                          <VerdictIcon
                            size={15}
                            className={VERDICT_TONE[v.key]}
                            aria-hidden="true"
                          />
                        </Tip>
                        <span className="sr-only">{v.label}</span>
                        <span className="text-muted tabular-nums">{items.length}</span>
                      </span>
                      <ul className="flex max-w-[27.75rem] flex-wrap gap-1.5">
                        {items.map((e) => (
                          <li key={e.id}>
                            <Tip label={e.name} mode="float">
                              <button
                                type="button"
                                onClick={() => setSelectedId(e.id)}
                                aria-pressed={e.id === selectedId}
                                aria-label={e.name}
                                // 選取：該判定顏色的發光（外框＋光暈）；懸停：依加強／削弱等判定顯示對應顏色的細外框
                                //（使用者 2026-11-05）。
                                className={`patch-pick lit-host block rounded-lg p-0.5 ${e.id === selectedId ? "is-picked" : ""}`}
                                style={{ ["--verdict" as string]: VERDICT_COLOR[v.key] }}
                              >
                                <EntityIcon e={e} />
                              </button>
                            </Tip>
                          </li>
                        ))}
                      </ul>
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
      <aside className="lg:sticky lg:top-20 lg:self-start">
        {selected && <Detail e={selected} verdict={verdicts.get(selected.id)!} />}
      </aside>
    </div>
  );
}

/**
 * 詳細面板：每條改動分兩行（欄位一行；舊值淡色、新值依加強／削弱上色另一行），長的數值不會擠成一團；
 * 設計說明預設收合三行。內容很多時（例如梅爾重製）在面板內捲動。
 */
function Detail({ e, verdict }: { e: BoardEntity; verdict: PatchVerdict }) {
  const label = PATCH_VERDICTS.find((v) => v.key === verdict)!.label;
  const VerdictIcon = PATCH_VERDICT_ICONS[verdict];
  return (
    <div key={e.id}>
      <div className="flex items-center gap-3 border-b border-border/60 pb-3">
        <EntityIcon e={e} />
        <span className="min-w-0 flex-1">
          {e.href ? (
            <Link href={e.href} className="font-semibold hover:text-warn">
              {e.name}
            </Link>
          ) : (
            <span className="font-semibold">{e.name}</span>
          )}
        </span>
        <Tip label={label} mode="float" align="right">
          <VerdictIcon size={16} className={VERDICT_TONE[verdict]} aria-hidden="true" />
        </Tip>
        <span className="sr-only">{label}</span>
      </div>
      <ScrollArea snap={false} className="max-h-[calc(100vh-11rem)] py-3">
        {e.summary && (
          <details className="group/summary mb-3 text-xs leading-relaxed text-muted">
            <summary className="line-clamp-3 cursor-pointer list-none group-open/summary:line-clamp-none [&::-webkit-details-marker]:hidden">
              {e.summary}
            </summary>
          </details>
        )}
        {/* 每個技能（群組）一個淡底方框、標題下一條細線，技能之間清楚分開（使用者 2026-11-05：避免閱讀困難）。
            比照英雄頁技能的懸停聚焦：滑過某個技能時其他技能淡出，該技能圖示微放大發光。 */}
        <div className="group/skills space-y-2.5">
          {e.groups.map((g, gi) => (
            <section
              key={gi}
              className={
                g.title
                  ? "group/skill rounded-lg bg-gradient-to-b from-surface-raised/70 to-surface-raised/30 px-3 pt-2 pb-1 ring-1 ring-border/50 transition-opacity duration-200 group-hover/skills:opacity-45 hover:!opacity-100"
                  : ""
              }
            >
              {g.title && (
                <h3 className="flex items-center gap-2 border-b border-border/50 pb-1.5 text-[13px] font-medium text-accent">
                  {g.icon && (
                    // eslint-disable-next-line @next/next/no-img-element -- 官方說明附的技能圖示
                    <img
                      src={g.icon}
                      alt=""
                      className="size-6 rounded transition duration-200 group-hover/skill:scale-115 group-hover/skill:drop-shadow-[0_0_6px_color-mix(in_oklab,var(--accent)_55%,transparent)]"
                    />
                  )}
                  {g.title}
                </h3>
              )}
              <ul className="divide-y divide-border/40">
                {g.changes.map((c, ci) => (
                  <ChangeRow key={ci} c={c} />
                ))}
              </ul>
            </section>
          ))}
        </div>
      </ScrollArea>
    </div>
  );
}

/** 項目圖示：官方附圖或遊戲內圖示；角色調整用路線圖示；都沒有時用段落圖示，一律 40px 方格。 */
function EntityIcon({ e }: { e: BoardEntity }) {
  // 英雄頭像：與 BP 卡片同一套立體光感，懸停按鈕（.lit-host）才淡入、停留後呼吸（使用者 2026-11-08）。
  if (e.kind === "champion" && e.icon && !e.iconFramed) {
    return (
      <span className="icon-lit bp-lit size-10 rounded-md">
        {/* eslint-disable-next-line @next/next/no-img-element -- Data Dragon 英雄頭像 */}
        <img src={e.icon} alt="" className="size-10 object-cover" />
        {/* eslint-disable-next-line @next/next/no-img-element -- 同一張圖的亮部疊層，純裝飾 */}
        <img src={e.icon} alt="" aria-hidden="true" className="icon-lit-bloom" />
        <span aria-hidden="true" className="icon-lit-shade" />
      </span>
    );
  }
  if (e.icon && !e.iconFramed) {
    // eslint-disable-next-line @next/next/no-img-element -- Data Dragon／官方說明附圖
    return <img src={e.icon} alt="" className="size-10 shrink-0 rounded-md object-contain" />;
  }
  const KindIcon = PATCH_KIND_ICONS[e.kind];
  return (
    <span className="flex size-10 shrink-0 items-center justify-center rounded-md bg-surface-raised text-muted">
      {e.icon ? (
        // eslint-disable-next-line @next/next/no-img-element -- 遊戲小地圖圖示（CommunityDragon）
        <img src={e.icon} alt="" className="size-8 object-contain" />
      ) : e.role ? (
        <RoleIcon role={e.role} size={26} />
      ) : (
        <KindIcon size={20} aria-hidden="true" />
      )}
    </span>
  );
}

const TONE = { buff: "win", nerf: "loss", neutral: "gold" } as const;

function ChangeRow({ c }: { c: BoardChange }) {
  const tone = TONE[patchTone(c.label, c.before, c.after)];
  return (
    <li className="py-1.5 text-[13px] leading-relaxed">
      {c.label && <p className="text-xs text-muted">{c.label}</p>}
      {c.before !== null ? (
        <p>
          <span className="text-muted">{c.before}</span>
          <span className="mx-1.5 text-muted/70">⇒</span>
          <span className="font-medium">
            <HighlightNumbers text={c.after} tone={() => tone} />
          </span>
        </p>
      ) : (
        <p className="text-foreground/80">
          <HighlightNumbers text={c.after} />
        </p>
      )}
    </li>
  );
}

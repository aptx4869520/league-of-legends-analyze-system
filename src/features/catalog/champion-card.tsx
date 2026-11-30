"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { orMissing } from "@/features/common/missing";
import { createPortal } from "react-dom";
import { championImageUrl, passiveImageUrl, spellImageUrl } from "@/lib/catalog/images";
import { CHAMPION_TAG_LABELS } from "@/lib/catalog/labels";
import type { Champion } from "@/lib/domain/catalog";
import { GameImage } from "./game-image";
import { HighlightNumbers } from "@/features/common/highlight-numbers";
import { isEmptyDiff, type ChampionDiff } from "@/lib/catalog/diff";

const CARD_WIDTH = 360;
const GAP = 8;

/** 技能說明是 Data Dragon 的 HTML 片段：去掉標記、合併空白，卡片只顯示前兩行。 */
const plain = (html: string) =>
  html
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();

/**
 * 英雄懸停資訊卡（與道具卡同樣掛在 body）：頭像、名稱與稱號、定位，以及被動與 QWER 技能
 * （圖示、名稱、冷卻、前兩行說明）。預設在圖示右側，空間不足改到左側，上下夾在視窗內。
 */
export function ChampionCard({
  champion,
  anchor,
  note,
  details,
  changes,
}: {
  champion: Champion;
  anchor: DOMRect;
  /** 標題下方的補充，例如選手名稱。 */
  note?: string;
  /** 數據區塊（例如系統 Tier 的該路、全部路線、BP%），每組為 [標題, 內容]；內容可用換行分成多行。 */
  details?: Array<[string, string]>;
  /** 與前一個已同步版本的差異（API 一併回傳）；沒有前一版或沒有差異時不顯示。 */
  changes?: { fromVersion: string; diff: ChampionDiff } | null;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const height = ref.current?.offsetHeight ?? 0;
    const right = anchor.right + GAP;
    const left =
      right + CARD_WIDTH <= window.innerWidth - GAP
        ? right
        : Math.max(GAP, anchor.left - GAP - CARD_WIDTH);
    const top = Math.min(Math.max(GAP, anchor.top), window.innerHeight - height - GAP);
    setPos({ left, top: Math.max(GAP, top) });
  }, [anchor, champion]);

  const v = champion.version;
  return createPortal(
    <div
      ref={ref}
      role="tooltip"
      className="motion-card pointer-events-none fixed z-50 max-h-[calc(100vh-16px)] overflow-hidden rounded-xl bg-surface-raised p-4 text-sm shadow-2xl shadow-black/50 ring-1 ring-border"
      style={{
        width: CARD_WIDTH,
        left: pos?.left ?? -9999,
        top: pos?.top ?? 0,
        visibility: pos ? "visible" : "hidden",
      }}
    >
      <div className="flex items-start gap-3">
        <GameImage
          src={championImageUrl(v, champion.image)}
          alt=""
          label={champion.name}
          size={44}
        />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">
            {champion.name}
            <span className="ml-2 text-xs font-normal text-muted">{champion.title}</span>
          </p>
          <p className="mt-0.5 text-xs text-muted">
            {champion.tags.map((t) => CHAMPION_TAG_LABELS[t] ?? t).join("・")}
            {note && <span className="ml-2 text-foreground/80">{note}</span>}
          </p>
        </div>
      </div>
      {/* 數據分區塊（參考使用者 2026-11-04 提供的樣式）：標題淡色、內容的數字依語境加亮。 */}
      {details && details.length > 0 && (
        <div className="mt-3 space-y-1.5">
          {details.map(([k, v]) => (
            <section key={k} className="rounded-lg bg-surface px-3 py-2">
              <h3 className="text-[11px] text-muted">{k}</h3>
              {v.split("\n").map((line) => (
                <p key={line} className="mt-0.5 text-[13px] text-foreground/80">
                  <HighlightNumbers text={line} />
                </p>
              ))}
            </section>
          ))}
        </div>
      )}
      {changes && !isEmptyDiff(changes.diff) && (
        <PatchChanges changes={changes} version={champion.version} />
      )}
      {/* 有數據區塊時（例如 Tier）卡片聚焦數據與改版，不再列技能，避免過長。 */}
      {!details?.length && (
        <ol className="mt-3 space-y-2.5 border-t border-border pt-3">
          {champion.abilities.map((a) => (
            <li key={a.key} className="flex gap-2.5">
              <GameImage
                src={a.key === "P" ? passiveImageUrl(v, a.image) : spellImageUrl(v, a.image)}
                alt=""
                label={a.key}
                size={28}
              />
              <div className="min-w-0 flex-1">
                <p className="flex items-baseline gap-1.5 text-[13px]">
                  <span className="w-3 shrink-0 text-center text-xs font-semibold text-accent">
                    {a.key}
                  </span>
                  <span className="truncate font-medium">{a.name}</span>
                  {a.cooldown && (
                    <span className="ml-auto shrink-0 text-[11px] text-muted tabular-nums">
                      冷卻 <HighlightNumbers text={a.cooldown} />
                    </span>
                  )}
                </p>
                <p className="mt-0.5 line-clamp-2 text-xs leading-relaxed text-muted">
                  <HighlightNumbers text={plain(a.description)} />
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </div>,
    document.body,
  );
}

/** 數值變大是否為加強：冷卻與消耗變大是削弱，其餘數值變大是加強。 */
const buffWhenUp = (field: string) => field !== "冷卻" && field !== "消耗";
/** 多段數值（例如冷卻「9/8/7/6/5」）取平均比較，只有第一段相同時也判斷得出增減。 */
const averageNumber = (v: string | null) => {
  const nums = v?.match(/\d+(?:\.\d+)?/g)?.map(Number) ?? [];
  return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
};
const toneOf = (from: number | null, to: number | null, upIsBuff: boolean) =>
  from === null || to === null || from === to
    ? "text-kw-gold"
    : to > from === upIsBuff
      ? "text-win"
      : "text-loss";

/** 改版區塊：前一版 → 本版的數值與技能欄位變化；加強綠色、削弱紅色（Data Dragon 比對，官方說明文字不在內）。 */
function PatchChanges({
  changes,
  version,
}: {
  changes: { fromVersion: string; diff: ChampionDiff };
  version: string;
}) {
  const short = (v: string) => v.split(".").slice(0, 2).join(".");
  const lines = [
    ...changes.diff.stats.map((st) => ({
      key: st.key,
      label: st.label,
      from: st.from === null ? "–" : String(st.from),
      to: st.to === null ? "–" : String(st.to),
      tone: toneOf(st.from, st.to, true),
    })),
    ...changes.diff.abilities.flatMap((a) =>
      a.fields.length > 0
        ? a.fields.map((f) => ({
            key: `${a.key}-${f.field}`,
            label: `${a.name}（${a.key}）${f.field}`,
            from: f.from ?? "–",
            to: f.to ?? "–",
            tone: toneOf(averageNumber(f.from), averageNumber(f.to), buffWhenUp(f.field)),
          }))
        : [
            {
              key: `${a.key}-desc`,
              label: `${a.name}（${a.key}）`,
              from: "",
              to: "說明有調整",
              tone: "text-kw-gold",
            },
          ],
    ),
  ];
  return (
    <section className="mt-1.5 rounded-lg bg-surface px-3 py-2">
      <h3 className="text-[11px] text-muted">
        改版 {short(changes.fromVersion)} → {short(version)}
      </h3>
      <ul className="mt-0.5 space-y-0.5 text-[12px] leading-relaxed">
        {lines.slice(0, 6).map((l) => (
          <li key={l.key} className="text-foreground/80">
            {l.label}：
            {l.from && (
              <span className="text-muted tabular-nums">{orMissing(l.from, true)} ⇒ </span>
            )}
            <span className={`tabular-nums ${l.tone}`}>{orMissing(l.to, true)}</span>
          </li>
        ))}
        {lines.length > 6 && <li className="text-muted">另 {lines.length - 6} 項</li>}
      </ul>
    </section>
  );
}

"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { HighlightNumbers } from "@/features/common/highlight-numbers";
import { TimerReset } from "@/features/common/icons";
import type { TextRun } from "@/lib/catalog/item-text";
import { Runs } from "./item-text-view";

export interface SummonerSpellRef {
  name: string;
  icon: string;
  /** Data Dragon summoner.json 的說明。 */
  description?: string;
  /** 冷卻秒數（cooldownBurn）。 */
  cooldown?: string;
  /** 代入實際數值、依遊戲配色分段的說明（治療綠、真實傷害、跑速等）；沒有時用 description。 */
  lines?: TextRun[][];
  /** 重擊升級階段的野怪真實傷害（基礎、第一次、第二次升級）。 */
  tiers?: number[];
}

const CARD_WIDTH = 300;
const TIER_LABELS = ["基礎", "第一次升級", "第二次升級"];
const GAP = 8;

/**
 * 召喚師技能小圖示：懸停或聚焦時浮出資訊卡（名稱、冷卻、說明），樣式與道具卡相同（UI_DESIGN 原則 22）。
 * 資料由頁面一次帶入（Data Dragon summoner.json＋CommunityDragon 數值），不另外載入；
 * 有數值時顯示代入後的上色說明（例如治療 80–318 生命），沒有時退回 Data Dragon 的簡短說明。
 */
export function SummonerSpellIcon({
  spell,
  size,
  className = "",
}: {
  spell: SummonerSpellRef;
  size: number;
  className?: string;
}) {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);

  useEffect(() => {
    if (!anchor) return;
    // 捲動時收起資訊卡，避免停在錯誤位置。
    const close = () => setAnchor(null);
    window.addEventListener("scroll", close, { passive: true });
    return () => window.removeEventListener("scroll", close);
  }, [anchor]);

  const show = (e: React.SyntheticEvent<HTMLElement>) =>
    setAnchor(e.currentTarget.getBoundingClientRect());
  const hide = () => setAnchor(null);

  return (
    <span
      tabIndex={0}
      onMouseEnter={show}
      onFocus={show}
      onMouseLeave={hide}
      onBlur={hide}
      aria-label={spell.name}
      className="inline-flex shrink-0 cursor-default rounded-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-foreground/40"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- Data Dragon 小圖示 */}
      <img
        src={spell.icon}
        alt=""
        width={size}
        height={size}
        className={`rounded-sm ${className}`}
        style={{ width: size, height: size }}
      />
      {anchor && <SpellCard spell={spell} anchor={anchor} />}
    </span>
  );
}

/** 懸停資訊卡：掛在 body（portal），預設在圖示右側，空間不足改到左側，上下夾在視窗內。 */
function SpellCard({ spell, anchor }: { spell: SummonerSpellRef; anchor: DOMRect }) {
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
  }, [anchor]);

  return createPortal(
    <div
      ref={ref}
      role="tooltip"
      className="motion-card pointer-events-none fixed z-50 rounded-xl bg-surface-raised p-3 text-sm shadow-2xl shadow-black/50 ring-1 ring-border"
      style={{
        width: CARD_WIDTH,
        left: pos?.left ?? -9999,
        top: pos?.top ?? 0,
        visibility: pos ? "visible" : "hidden",
      }}
    >
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- Data Dragon 圖示 */}
        <img src={spell.icon} alt="" width={36} height={36} className="size-9 rounded-md" />
        <p className="min-w-0 flex-1 font-semibold">{spell.name}</p>
        {spell.cooldown && (
          <span className="inline-flex items-center gap-1 text-xs text-muted tabular-nums">
            <TimerReset size={12} aria-hidden="true" />
            <HighlightNumbers text={`${spell.cooldown}秒`} />
          </span>
        )}
      </div>
      {spell.lines ? (
        <div className="mt-2 space-y-1 text-xs leading-relaxed text-foreground/80">
          {spell.lines.map((line, i) => (
            <p key={i}>
              <Runs runs={line} />
            </p>
          ))}
        </div>
      ) : (
        spell.description && (
          <p className="mt-2 text-xs leading-relaxed text-foreground/80">
            <HighlightNumbers text={spell.description} />
          </p>
        )
      )}
      {spell.tiers && (
        <div className="mt-2.5 border-t border-border/60 pt-2 text-xs">
          <p className="mb-1 text-muted">升級後野怪傷害</p>
          <p className="flex items-center gap-1.5 tabular-nums">
            {spell.tiers.map((t, i) => (
              <span key={i} className="inline-flex items-center gap-1.5">
                {i > 0 && <span className="text-muted/70">→</span>}
                <span className="flex flex-col items-center leading-tight">
                  <span className="font-semibold text-kw-true">{t}</span>
                  <span className="text-[10px] text-muted">{TIER_LABELS[i]}</span>
                </span>
              </span>
            ))}
          </p>
          {/* 即時來源只有技能 ID，沒有升級進度與夥伴種類，所以不標目前階段。 */}
          <p className="mt-1.5 text-[10px] text-muted/80">
            即時資料沒有升級進度，無法標出目前階段。
          </p>
        </div>
      )}
    </div>,
    document.body,
  );
}

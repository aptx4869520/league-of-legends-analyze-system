"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { GoldStackIcon, SellCoinsIcon } from "@/features/common/currency-icons";
import { ITEM_TIER_LABELS, itemTier, ITEM_TIER_TONE } from "@/lib/catalog/item-groups";
import { itemImageUrl } from "@/lib/catalog/images";
import type { Item, WikiItem } from "@/lib/domain/catalog";
import { GameImage } from "./game-image";
import { ItemTextView } from "./item-text-view";

const CARD_WIDTH = 360;
const GAP = 8;

/** 懸停資訊卡：掛在 body（portal），預設在圖示右側，空間不足改到左側，上下夾在視窗內。 */
export function ItemCard({
  item,
  anchor,
  byId,
  wiki,
  wikiDate,
}: {
  item: Item;
  anchor: DOMRect;
  byId: Map<string, Item>;
  wiki?: WikiItem;
  wikiDate: string | null;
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
  }, [anchor, item]);

  const from = item.from.map((id) => byId.get(id)).filter((i): i is Item => !!i);
  const into = item.into
    .map((id) => byId.get(id))
    .filter((i): i is Item => !!i)
    .slice(0, 6);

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
          src={itemImageUrl(item.version, item.image)}
          alt=""
          label={item.name}
          size={40}
        />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{item.name}</p>
          <p className={`text-xs ${ITEM_TIER_TONE[itemTier(item)]}`}>
            {ITEM_TIER_LABELS[itemTier(item)]}
          </p>
        </div>
        <span className="flex flex-col items-end gap-0.5 tabular-nums">
          <span className="inline-flex items-center gap-1 text-kw-gold">
            <GoldStackIcon size={16} />
            {item.gold.total}
          </span>
          <span className="inline-flex items-center gap-1 text-xs text-loss">
            <SellCoinsIcon size={12} />
            {item.gold.sell}
          </span>
        </span>
      </div>

      <ItemTextView
        description={item.description}
        wiki={wiki}
        wikiDate={wikiDate}
        className="mt-3 border-t border-border pt-3"
      />

      {from.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-border pt-3 text-xs text-muted">
          <span className="mr-1">合成</span>
          {from.map((f, i) => (
            <span key={`${f.id}-${i}`} className="inline-flex items-center gap-1.5">
              {i > 0 && <span aria-hidden="true">+</span>}
              <GameImage
                src={itemImageUrl(f.version, f.image)}
                alt={f.name}
                label={f.name}
                size={22}
              />
            </span>
          ))}
          <span aria-hidden="true">+</span>
          <span className="inline-flex items-center gap-1 text-kw-gold tabular-nums">
            <GoldStackIcon size={12} />
            {item.gold.base}
          </span>
        </div>
      )}

      {into.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-muted">
          <span className="mr-1">可合成</span>
          {into.map((t) => (
            <GameImage
              key={t.id}
              src={itemImageUrl(t.version, t.image)}
              alt={t.name}
              label={t.name}
              size={22}
            />
          ))}
        </div>
      )}
    </div>,
    document.body,
  );
}

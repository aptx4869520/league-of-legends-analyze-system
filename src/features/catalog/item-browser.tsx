"use client";

import { SearchToggle } from "@/features/common/search-toggle";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import {
  TreasureChest,
  ChestArmor,
  ITEM_CATEGORY_ICONS,
  ITEM_TIER_ICONS,
} from "@/features/common/icons";
import { ScrollArea } from "@/features/common/scroll-area";
import { Tip } from "@/features/common/tip";
import {
  ITEM_CATEGORIES,
  ITEM_TIER_LABELS_EN,
  ITEM_TIERS,
  inCategory,
  itemTier,
  type ItemCategoryKey,
  ITEM_TIER_TONE,
} from "@/lib/catalog/item-groups";
import { itemImageUrl } from "@/lib/catalog/images";
import type { Item, WikiItem } from "@/lib/domain/catalog";
import { GameImage } from "./game-image";
import { ItemCard } from "./item-card";

/**
 * 裝備頁（參考 LoL Wiki 裝備頁）：頂部屬性分類圖示＋搜尋，依等級分段的圖示網格；
 * 滑鼠移上或鍵盤聚焦時顯示資訊卡（價格、屬性、效果、合成路徑），點擊進入詳細頁。
 * items 由伺服器以 riftShopItems 篩好（只含峽谷商店裝備，ARAM 等其他模式物品不載入）。
 */
export function ItemBrowser({
  items,
  versionQuery,
  wiki,
  wikiDate,
  version,
}: {
  /** 已篩選的峽谷商店裝備（riftShopItems）。 */
  items: Item[];
  versionQuery: string;
  /** 版本切換（頁面標題隱藏後移到篩選列，放在搜尋左邊，使用者 2026-11-05）。 */
  version?: React.ReactNode;
  /** 已通過一致性檢查的 Wiki 係數（依裝備 ID）。 */
  wiki: Record<string, WikiItem>;
  wikiDate: string | null;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<ItemCategoryKey | null>(null);
  const [hover, setHover] = useState<{ item: Item; rect: DOMRect } | null>(null);

  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);

  const q = query.trim().toLowerCase();
  const shown = items.filter(
    (i) =>
      (!category || inCategory(i, category)) &&
      (!q || i.name.toLowerCase().includes(q) || i.plaintext.toLowerCase().includes(q)),
  );
  const groups = ITEM_TIERS.map((tier) => ({
    tier,
    items: shown
      .filter((i) => itemTier(i) === tier)
      .sort((a, b) => a.gold.total - b.gold.total || a.name.localeCompare(b.name, "zh-Hant")),
  })).filter((g) => g.items.length > 0);

  // 捲動時收起資訊卡，避免停在錯誤位置。
  useEffect(() => {
    if (!hover) return;
    const close = () => setHover(null);
    window.addEventListener("scroll", close, { passive: true });
    return () => window.removeEventListener("scroll", close);
  }, [hover]);

  const show = (item: Item) => (e: React.SyntheticEvent<HTMLElement>) =>
    setHover({ item, rect: e.currentTarget.getBoundingClientRect() });

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        {/* 件數放最前面、固定三位數寬（比照英雄列表頁）；說明「件召喚峽谷裝備」懸停才浮出（使用者 2026-11-05）。 */}
        <span className="mr-3 text-xs text-muted" aria-live="polite">
          <Tip label={`${shown.length} 件召喚峽谷裝備`} mode="float">
            <span className="inline-flex items-center gap-1.5">
              <ChestArmor size={14} aria-hidden="true" />
              <span className="inline-block min-w-[3ch] text-sm font-semibold text-foreground tabular-nums">
                {shown.length}
              </span>
            </span>
          </Tip>
        </span>
        <div role="group" aria-label="屬性分類" className="flex flex-wrap items-center gap-1">
          <CategoryButton
            label="All Items"
            active={category === null}
            onClick={() => setCategory(null)}
            icon={<TreasureChest size={16} />}
          />
          {ITEM_CATEGORIES.map((c) => {
            const Icon = ITEM_CATEGORY_ICONS[c.key];
            return (
              <CategoryButton
                key={c.key}
                label={c.en}
                active={category === c.key}
                onClick={() => setCategory(category === c.key ? null : c.key)}
                icon={<Icon size={16} />}
              />
            );
          })}
        </div>
        {/* 搜尋一律在篩選列最右側（UI_DESIGN 原則 26）；-mr-2 抵掉按鈕內距，圖示右緣對齊下方內容。 */}
        <span className="-mr-2 ml-auto flex items-center gap-1">
          {version}
          <SearchToggle
            value={query}
            onChange={setQuery}
            label="搜尋裝備"
            placeholder="Search items"
          />
        </span>
      </div>

      {/* 與英雄頁同規則：超過第一屏才在區塊內捲動（邊緣淡出、模糊）；內容不夠高時看不出差異。 */}
      <ScrollArea snap={false} className="mt-3 max-h-[calc(100dvh-9.5rem)] space-y-6 pr-1">
        {groups.map((g, gi) => {
          const TierIcon = ITEM_TIER_ICONS[g.tier];
          return (
            <section
              key={g.tier}
              aria-labelledby={`tier-${g.tier}`}
              className="motion-rise"
              style={{ "--i": gi } as React.CSSProperties}
            >
              <h2
                id={`tier-${g.tier}`}
                className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
              >
                <Tip
                  label={ITEM_TIER_LABELS_EN[g.tier]}
                  focusable
                  className={`hover:brightness-125 ${ITEM_TIER_TONE[g.tier]}`}
                >
                  <TierIcon size={14} />
                </Tip>
                <span className="text-xs tabular-nums">{g.items.length}</span>
              </h2>
              <ul className="grid grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-1.5">
                {g.items.map((i) => (
                  <li key={i.id}>
                    <Link
                      href={`/items/${i.id}${versionQuery}`}
                      aria-label={`${i.name}，${i.gold.total} 金`}
                      onMouseEnter={show(i)}
                      onFocus={show(i)}
                      onMouseLeave={() => setHover(null)}
                      onBlur={() => setHover(null)}
                      className="item-tile motion-lift block w-fit rounded opacity-90 hover:opacity-100"
                    >
                      <GameImage
                        src={itemImageUrl(i.version, i.image)}
                        alt=""
                        label={i.name}
                        size={44}
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </ScrollArea>
      {shown.length === 0 && (
        <p className="mt-6 text-center text-sm text-muted">沒有符合條件的裝備。</p>
      )}
      {hover && (
        <ItemCard
          item={hover.item}
          anchor={hover.rect}
          byId={byId}
          wiki={wiki[hover.item.id]}
          wikiDate={wikiDate}
        />
      )}
    </div>
  );
}

function CategoryButton({
  label,
  active,
  onClick,
  icon,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`inline-flex h-8 items-center rounded-full px-2 transition-colors ${
        active ? "glow-on" : "text-muted hover:text-foreground"
      }`}
    >
      <Tip label={label}>{icon}</Tip>
    </button>
  );
}

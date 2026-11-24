"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { itemImageUrl } from "@/lib/catalog/images";
import type { Item, WikiItem } from "@/lib/domain/catalog";
import { ItemCard } from "./item-card";

interface ItemData {
  item: Item;
  related: Item[];
  wiki: WikiItem | null;
  wikiDate: string | null;
}

/** 同一頁面重複懸停同一件道具時不重抓。 */
const cache = new Map<string, Promise<ItemData | null>>();

function load(id: string, version: string) {
  const key = `${version}:${id}`;
  let p = cache.get(key);
  if (!p) {
    p = fetch(`/api/v1/items/${id}?v=${encodeURIComponent(version)}`)
      .then(async (res) => (res.ok ? ((await res.json()).data as ItemData) : null))
      .catch(() => null);
    cache.set(key, p);
  }
  return p;
}

/**
 * 出裝小圖示：滑鼠移上或鍵盤聚焦時顯示道具資訊卡（與裝備頁相同：價格、屬性、效果、合成路徑），點擊進入道具頁（UI_DESIGN 原則 22）。
 * 資料在第一次懸停時才向 /api/v1/items 載入；取不到時只顯示圖示、不顯示卡片。
 */
export function ItemIcon({
  id: rawId,
  version,
  size,
  className = "",
}: {
  id: string | number;
  version: string;
  size: number;
  className?: string;
}) {
  const id = String(rawId);
  const [hover, setHover] = useState<DOMRect | null>(null);
  const [data, setData] = useState<ItemData | null>(null);

  useEffect(() => {
    if (!hover) return;
    let alive = true;
    load(id, version).then((d) => alive && setData(d));
    // 捲動時收起資訊卡，避免停在錯誤位置。
    const close = () => setHover(null);
    window.addEventListener("scroll", close, { passive: true });
    return () => {
      alive = false;
      window.removeEventListener("scroll", close);
    };
  }, [hover, id, version]);

  const show = (e: React.SyntheticEvent<HTMLElement>) =>
    setHover(e.currentTarget.getBoundingClientRect());
  const hide = () => setHover(null);

  return (
    <Link
      href={`/items/${id}`}
      onMouseEnter={show}
      onFocus={show}
      onMouseLeave={hide}
      onBlur={hide}
      className="inline-flex shrink-0 cursor-pointer rounded-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-foreground/40"
      aria-label={data?.item.name ?? `道具 ${id}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- Data Dragon 小圖示 */}
      <img
        src={itemImageUrl(version, `${id}.png`)}
        alt=""
        width={size}
        height={size}
        className={`rounded-sm ${className}`}
        style={{ width: size, height: size }}
      />
      {hover && data && (
        <ItemCard
          item={data.item}
          anchor={hover}
          byId={new Map(data.related.map((i) => [i.id, i]))}
          wiki={data.wiki ?? undefined}
          wikiDate={data.wikiDate}
        />
      )}
    </Link>
  );
}

/**
 * 只加懸停資訊卡、不帶連結的包裝（使用者 2026-11-05：裝備頁所有道具都要有懸停卡片）：
 * 包住已經在連結或列裡的道具圖示，滑鼠移上或鍵盤聚焦時顯示與 ItemIcon 相同的資訊卡；捲動時收起。
 */
export function ItemHover({
  id: rawId,
  version,
  children,
}: {
  id: string | number;
  version: string;
  children: React.ReactNode;
}) {
  const id = String(rawId);
  const [hover, setHover] = useState<DOMRect | null>(null);
  const [data, setData] = useState<ItemData | null>(null);

  useEffect(() => {
    if (!hover) return;
    let alive = true;
    load(id, version).then((d) => alive && setData(d));
    const close = () => setHover(null);
    window.addEventListener("scroll", close, { passive: true });
    return () => {
      alive = false;
      window.removeEventListener("scroll", close);
    };
  }, [hover, id, version]);

  return (
    <span
      className="inline-flex shrink-0"
      onMouseEnter={(e) => setHover(e.currentTarget.getBoundingClientRect())}
      onMouseLeave={() => setHover(null)}
      onPointerDown={() => setHover(null)}
    >
      {children}
      {hover && data && (
        <ItemCard
          item={data.item}
          anchor={hover}
          byId={new Map(data.related.map((i) => [i.id, i]))}
          wiki={data.wiki ?? undefined}
          wikiDate={data.wikiDate}
        />
      )}
    </span>
  );
}

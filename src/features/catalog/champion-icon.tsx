"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { ChampionDiff } from "@/lib/catalog/diff";
import type { Champion } from "@/lib/domain/catalog";
import { ChampionCard } from "./champion-card";

/** 同一頁面重複懸停同一位英雄時不重抓。 */
const cache = new Map<string, Promise<CardData | null>>();

/** /api/v1/champions 的回應：英雄資料與前一版差異（改版資訊）。 */
interface CardData {
  data: Champion;
  changes: { fromVersion: string; diff: ChampionDiff } | null;
}

function load(slug: string, version: string) {
  const key = `${version}:${slug}`;
  let p = cache.get(key);
  if (!p) {
    p = fetch(`/api/v1/champions/${slug}?v=${encodeURIComponent(version)}`)
      .then(async (res) => (res.ok ? ((await res.json()) as CardData) : null))
      .catch(() => null);
    cache.set(key, p);
  }
  return p;
}

/** 從 Data Dragon 英雄圖網址取出代稱與版本（「…/cdn/16.21.1/img/champion/Aatrox.png」）。 */
export function championFromImage(src: string | null | undefined) {
  const m = src?.match(/\/cdn\/(\d+\.\d+\.\d+)\/img\/champion\/([A-Za-z0-9]+)\.png/);
  return m ? { version: m[1], slug: m[2] } : null;
}

/**
 * 英雄頭像：滑鼠移上或鍵盤聚焦時顯示英雄資訊卡（名稱、稱號、定位、技能），點擊進入英雄頁（UI_DESIGN 原則 22）。
 * 資料在第一次懸停時才向 /api/v1/champions 載入；取不到時只顯示頭像。
 */
export function ChampionIcon({
  slug,
  version,
  src,
  name,
  size,
  className = "",
  note,
  details,
  lit = false,
}: {
  slug: string;
  version: string;
  src: string;
  name: string;
  size: number;
  className?: string;
  /** 卡片標題下方的補充，例如選手名稱。 */
  note?: string;
  /** 卡片技能上方的數據列（[標題, 內容]）。 */
  details?: Array<[string, string]>;
  /** 懸停時加 BP 卡片同款的立體光感（ADR-166）。 */
  lit?: boolean;
}) {
  const [hover, setHover] = useState<DOMRect | null>(null);
  const [data, setData] = useState<CardData | null>(null);

  useEffect(() => {
    if (!hover) return;
    let alive = true;
    load(slug, version).then((d) => alive && setData(d));
    // 捲動時收起資訊卡，避免停在錯誤位置。
    const close = () => setHover(null);
    window.addEventListener("scroll", close, { passive: true });
    return () => {
      alive = false;
      window.removeEventListener("scroll", close);
    };
  }, [hover, slug, version]);

  const show = (e: React.SyntheticEvent<HTMLElement>) =>
    setHover(e.currentTarget.getBoundingClientRect());
  const hide = () => setHover(null);

  return (
    <Link
      href={`/champions/${slug}`}
      onMouseEnter={show}
      onFocus={show}
      onMouseLeave={hide}
      onBlur={hide}
      className={`inline-flex shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-foreground/40 ${lit ? "lit-host" : ""}`}
      aria-label={note ? `${name}（${note}）` : name}
    >
      {lit ? (
        <span className={`icon-lit bp-lit ${className}`} style={{ width: size, height: size }}>
          {/* eslint-disable-next-line @next/next/no-img-element -- Data Dragon 英雄頭像 */}
          <img src={src} alt="" width={size} height={size} style={{ width: size, height: size }} />
          {/* eslint-disable-next-line @next/next/no-img-element -- 同一張圖的亮部疊層，純裝飾 */}
          <img src={src} alt="" aria-hidden="true" className="icon-lit-bloom" />
          <span aria-hidden="true" className="icon-lit-shade" />
        </span>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element -- Data Dragon 英雄頭像
        <img
          src={src}
          alt=""
          width={size}
          height={size}
          className={className}
          style={{ width: size, height: size }}
        />
      )}
      {hover && data && (
        <ChampionCard
          champion={data.data}
          changes={data.changes}
          anchor={hover}
          note={note}
          details={details}
        />
      )}
    </Link>
  );
}

/**
 * 只加懸停資訊卡、不帶連結的包裝（使用者 2026-11-05：統計頁出現的英雄都要有懸停卡片）：
 * 包住已經在連結或列裡的英雄頭像（不能再包一層連結），從頭像網址取出代稱與版本；取不到時只顯示原內容。
 */
export function ChampionHover({
  src,
  children,
  delay = 0,
}: {
  src: string;
  children: React.ReactNode;
  /** 停留多久才顯示（毫秒）；頭像密集、滑鼠常掃過的地方用，掃過時卡片才不會蓋住旁邊的頭像。 */
  delay?: number;
}) {
  const ref = championFromImage(src);
  const [hover, setHover] = useState<DOMRect | null>(null);
  const [data, setData] = useState<CardData | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const show = (e: React.MouseEvent<HTMLElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (delay <= 0) setHover(rect);
    else timer.current = window.setTimeout(() => setHover(rect), delay);
  };
  const hide = () => {
    window.clearTimeout(timer.current);
    setHover(null);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);

  useEffect(() => {
    if (!hover || !ref) return;
    let alive = true;
    load(ref.slug, ref.version).then((d) => alive && setData(d));
    const close = () => setHover(null);
    window.addEventListener("scroll", close, { passive: true });
    return () => {
      alive = false;
      window.removeEventListener("scroll", close);
    };
  }, [hover, ref?.slug, ref?.version]); // eslint-disable-line react-hooks/exhaustive-deps -- ref 每次重算，只看內容

  if (!ref) return <>{children}</>;
  return (
    <span
      className="inline-flex shrink-0"
      onMouseEnter={show}
      onMouseLeave={hide}
      onPointerDown={hide}
    >
      {children}
      {hover && data && <ChampionCard champion={data.data} changes={data.changes} anchor={hover} />}
    </span>
  );
}

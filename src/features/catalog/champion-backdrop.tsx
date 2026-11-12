"use client";

import { useEffect, useRef, useState } from "react";

const LOCAL = (slug: string, n: number) => `/ddragon/cdn/img/champion/splash/${slug}_${n}.jpg`;
const CDN = (slug: string, n: number) =>
  `https://ddragon.leagueoflegends.com/cdn/img/champion/splash/${slug}_${n}.jpg`;
/** 每張停留時間；換圖時兩張交叉淡化（globals.css .champion-backdrop img 的 transition）。飽和度漸增動畫 backdrop-saturate 也是 15s，改這裡要一起改。 */
const INTERVAL_MS = 15_000;

/** 先試本機（sync-images 下載的），沒有再試 Data Dragon；都失敗回 null。 */
function load(src: string): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(true);
    img.onerror = () => resolve(false);
    img.src = src;
  });
}
async function resolveSplash(slug: string, n: number): Promise<string | null> {
  if (await load(LOCAL(slug, n))) return LOCAL(slug, n);
  if (await load(CDN(slug, n))) return CDN(slug, n);
  return null;
}

/**
 * 英雄頁背景原畫輪替（使用者 2026-11-12：一段時間輪替不同的造型圖）：
 * 先顯示預設造型，之後以隨機順序每 15 秒換一款；下一張在背景載入完成才交叉淡入，
 * 載入失敗（Data Dragon 還沒有原畫的新造型）就跳過。分頁隱藏時暫停，不在背景下載。
 */
export function ChampionBackdrop({ slug, nums }: { slug: string; nums: number[] }) {
  // 兩層交替顯示：front 是目前可見的那一層。
  const [layers, setLayers] = useState<[string, string | null]>([LOCAL(slug, 0), null]);
  const [front, setFront] = useState(0);
  const frontRef = useRef(0);
  const queue = useRef<number[]>([]);

  useEffect(() => {
    const others = nums.filter((n) => n !== 0);
    if (others.length === 0) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refill = () => {
      // 洗牌一輪，全部輪完再重洗（含預設造型）。
      const pool = [...nums];
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [pool[i], pool[j]] = [pool[j], pool[i]];
      }
      queue.current = pool;
    };
    // 第一輪不含已顯示的預設造型。
    refill();
    queue.current = queue.current.filter((n) => n !== 0);

    const next = async () => {
      if (cancelled) return;
      if (document.hidden) {
        timer = setTimeout(next, INTERVAL_MS);
        return;
      }
      for (let tries = 0; tries < nums.length; tries++) {
        if (queue.current.length === 0) refill();
        const n = queue.current.shift()!;
        const src = await resolveSplash(slug, n);
        if (cancelled) return;
        if (src) {
          // 新圖放到背面那層，再把背面翻到前面（CSS 交叉淡化）。
          const back = 1 - frontRef.current;
          frontRef.current = back;
          setLayers((l) => {
            const copy: [string, string | null] = [l[0], l[1]];
            copy[back] = src;
            return copy;
          });
          setFront(back);
          break;
        }
      }
      timer = setTimeout(next, INTERVAL_MS);
    };
    timer = setTimeout(next, INTERVAL_MS);
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [slug, nums]);

  return (
    <div aria-hidden="true" className="champion-backdrop">
      {layers.map((src, i) =>
        src ? (
          // eslint-disable-next-line @next/next/no-img-element -- 本機或 Data Dragon 原畫，只當背景
          <img key={i} src={src} alt="" data-off={front === i ? undefined : ""} />
        ) : null,
      )}
    </div>
  );
}

"use client";

import { useEffect, useRef, useState } from "react";

/** 往下捲超過這個距離就收合；回到這個距離以內才展開（兩個門檻避免在邊界來回切換）。 */
const COLLAPSE_AT = 24;
const EXPAND_AT = 4;
/**
 * 開啟 edges 時，收合當下把捲動位置定在這裡：第一次往下捲只負責收合，內容滑到精簡列正下方，
 * 不會因為滾輪一格（約 160px）直接滾過頭。要大於 COLLAPSE_AT，才不會馬上又展開。
 */
const SNAP_TO = 28;
/** 捲過這個距離才顯示上方暗角：內容真的進到精簡列底下才需要，否則會蓋暗第一列內容。 */
const TOP_EDGE_AT = SNAP_TO + 12;
/** 精簡標頭（含下方間距）的大約高度。 */
const COMPACT_HEIGHT = 60;

/**
 * 選手頁看板（使用者 2026-11-04，參考 Sheep Esports Player Profile）：
 * 頁面一往下捲，大看板以高度動畫收起，同時在導覽列下方滑出精簡標頭（固定在畫面上方）；捲回頂端才展開。
 * 收合會讓頁面變短；頁面本身不夠長時不收合，避免高度變化把捲動位置推回頂端而來回切換。
 * 系列賽頁也用（使用者 2026-11-06）：頁面裡其他要一起收的區塊標 `.hero-collapsible`（靠 html 上的
 * data-hero-collapsed）；edges 開啟上下的捲動暗角（比照站內捲動區 ScrollArea 的漸隱）。
 */
export function CollapsingHero({
  hero,
  compact,
  edges = false,
}: {
  hero: React.ReactNode;
  compact: React.ReactNode;
  edges?: boolean;
}) {
  const heroRef = useRef<HTMLDivElement>(null);
  const [collapsed, setCollapsed] = useState(false);
  // 下方還有內容：顯示底部暗角；捲到底就收掉，最後一列才不會被蓋暗。
  const [more, setMore] = useState(false);
  const [past, setPast] = useState(false);
  const compactRef = useRef<HTMLDivElement>(null);
  const [compactHeight, setCompactHeight] = useState(0);

  // 滿版暗角固定在視窗上，要知道精簡列目前多高（手機會折行、收合時有高度動畫）。
  useEffect(() => {
    const el = compactRef.current;
    if (!edges || !el) return;
    const resize = new ResizeObserver(() => setCompactHeight(el.offsetHeight));
    resize.observe(el);
    return () => resize.disconnect();
  }, [edges]);

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      setCollapsed((was) => {
        if (was) return y > EXPAND_AT;
        if (y <= COLLAPSE_AT) return false;
        // 收合後頁面少掉「看板 − 精簡標頭」的高度；剩下的可捲動距離仍大於展開門檻才收合，
        // 否則瀏覽器會把捲動位置推回頂端、立刻又展開。
        const heroHeight =
          (heroRef.current?.offsetHeight ?? 0) +
          [...document.querySelectorAll<HTMLElement>(".hero-collapsible")].reduce(
            (sum, el) => sum + el.offsetHeight,
            0,
          );
        const room = document.documentElement.scrollHeight - window.innerHeight;
        return room - (heroHeight - COMPACT_HEIGHT) > EXPAND_AT * 2;
      });
      setMore(document.documentElement.scrollHeight - window.innerHeight - y > 8);
      setPast(y > TOP_EDGE_AT);
    };
    // 重新整理時可能停在頁面中段：下一個畫面先判斷一次。
    const frame = requestAnimationFrame(onScroll);
    window.addEventListener("scroll", onScroll, { passive: true });
    // 內容晚一點才載入（局內資料）時頁面會變長，重新判斷底部暗角。
    const resize = new ResizeObserver(onScroll);
    resize.observe(document.body);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", onScroll);
      resize.disconnect();
    };
  }, []);

  // 關掉瀏覽器的捲動錨定：精簡列長出來時它會自動把捲動位置往下補，內容就跑到精簡列後面。
  useEffect(() => {
    const root = document.documentElement;
    const before = root.style.overflowAnchor;
    root.style.overflowAnchor = "none";
    return () => {
      root.style.overflowAnchor = before;
    };
  }, []);

  // 從頂端往下捲造成的收合才定位；重新整理時停在頁面深處（超過看板高度）不動。
  useEffect(() => {
    if (!edges || !collapsed) return;
    if (window.scrollY >= (heroRef.current?.offsetHeight ?? 0)) return;
    // 滾輪動畫與觸控板慣性還會繼續推一小段：固定一下把餘量吃掉，否則內容又滑到精簡列後面。
    const until = performance.now() + 350;
    let frame = 0;
    const pin = () => {
      if (window.scrollY !== SNAP_TO) window.scrollTo({ top: SNAP_TO, behavior: "instant" });
      if (performance.now() < until) frame = requestAnimationFrame(pin);
    };
    pin();
    return () => cancelAnimationFrame(frame);
  }, [edges, collapsed]);

  useEffect(() => {
    const root = document.documentElement;
    root.toggleAttribute("data-hero-collapsed", collapsed);
    return () => root.removeAttribute("data-hero-collapsed");
  }, [collapsed]);

  // 用 grid-template-rows 0fr↔1fr 做高度動畫（不必量內容高度）。
  const rows = (open: boolean) =>
    `grid transition-[grid-template-rows,opacity] duration-500 ease-[cubic-bezier(0.2,0.8,0.25,1)] ${
      open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
    }`;

  return (
    <>
      <div
        className={`sticky top-14 z-20 ${rows(collapsed)}`}
        aria-hidden={!collapsed}
        inert={!collapsed}
      >
        {/*
          滿版直角（使用者 2026-11-06）：不透明底色與下緣細線用 box-shadow 往左右延伸到視窗外，
          clip-path 只留左右與下緣 1px。box-shadow 不佔捲動範圍，不會產生橫向捲軸；內容仍對齊主欄。
          高度動畫只需要裁上下（overflow-y: clip），左右不裁：英雄頁的篩選列要延伸到右側欄上方（使用者 2026-11-12）。
        */}
        <div
          ref={compactRef}
          className="min-h-0 [overflow-x:visible] [overflow-y:clip] bg-background [box-shadow:0_0_0_100vmax_var(--background),0_1px_0_100vmax_var(--border)] [clip-path:inset(0_-100vmax_-1px)]"
        >
          {compact}
        </div>
        {/* 內容捲到精簡列下方時的暗角，滿版。.scroll-edge-top 會往上 0.75rem，這裡補回來，從細線開始。 */}
        {edges && (
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-x-0 h-0"
            style={{ top: `calc(3.5rem + ${compactHeight}px + 0.75rem)` }}
          >
            <span
              className={`scroll-edge-top block transition-opacity duration-300 ${past ? "opacity-100" : "opacity-0"}`}
            />
          </div>
        )}
      </div>
      <div ref={heroRef} className={rows(!collapsed)} aria-hidden={collapsed} inert={collapsed}>
        <div className="min-h-0 overflow-hidden">{hero}</div>
      </div>
      {edges && (
        <span
          aria-hidden="true"
          className={`scroll-edge-bottom ${more ? "opacity-100" : "opacity-0"}`}
        />
      )}
    </>
  );
}

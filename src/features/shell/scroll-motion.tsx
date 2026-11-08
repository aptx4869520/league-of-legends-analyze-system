"use client";

import { useEffect } from "react";

/** 進場位移（px）與時間；與 popIn 同一條回彈曲線的緩和版。 */
const REVEAL = { y: 14, duration: 650, easing: "cubic-bezier(0.2, 0.8, 0.3, 1)" };

/**
 * 全站切換動態（UI_DESIGN 原則 27，使用者 2026-11-04 要求「慢慢滑過去、慢慢出現，不要突然跳出」），在根版面掛一次：
 * 1. 頁內錨點（`#region-lck` 等）改成平滑捲動，不直接跳。
 * 2. 主要區塊（`main` 裡最外層的 `section`）捲進畫面時由上往下淡入；載入時已在畫面內的不動，避免閃一下。
 *    之後串流或換頁新增的區塊也會套用（MutationObserver）。
 */
export function ScrollMotion() {
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href*='#']");
      if (!(a instanceof HTMLAnchorElement)) return;
      const url = new URL(a.href);
      if (url.pathname !== location.pathname || url.search !== location.search || !url.hash) return;
      const target = document.getElementById(decodeURIComponent(url.hash.slice(1)));
      if (!target) return;
      e.preventDefault();
      target.scrollIntoView({ behavior: "smooth", block: "start" });
      history.pushState(null, "", url.hash);
    };
    document.addEventListener("click", onClick);

    const seen = new WeakSet<Element>();
    // 隱藏用 Web Animations（fill: forwards），不改元素的 style 屬性：串流進來、尚未 hydrate 的區塊
    // 若被改了 style，React 會報 hydration mismatch。
    const holds = new WeakMap<Element, Animation>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const el = entry.target as HTMLElement;
          io.unobserve(el);
          holds.get(el)?.cancel();
          el.animate(
            [
              { opacity: 0, transform: `translateY(-${REVEAL.y}px)` },
              { opacity: 1, transform: "translateY(0)" },
            ],
            { duration: REVEAL.duration, easing: REVEAL.easing },
          );
        }
      },
      { rootMargin: "0px 0px -8% 0px" },
    );
    const watch = () => {
      for (const el of document.querySelectorAll<HTMLElement>("main section")) {
        if (seen.has(el) || el.parentElement?.closest("main section")) continue;
        seen.add(el);
        // 已在畫面內的不加進場，只處理之後才捲到的區塊。
        if (el.getBoundingClientRect().top < window.innerHeight) continue;
        holds.set(
          el,
          el.animate([{ opacity: 0 }, { opacity: 0 }], { duration: 1, fill: "forwards" }),
        );
        io.observe(el);
      }
    };
    watch();
    const mo = new MutationObserver(watch);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      document.removeEventListener("click", onClick);
      io.disconnect();
      mo.disconnect();
    };
  }, []);
  return null;
}

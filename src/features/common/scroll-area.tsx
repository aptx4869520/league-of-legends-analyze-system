"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type HTMLAttributes,
  type ReactNode,
  type Ref,
} from "react";

/** 漸隱帶的高度（px）。 */
const FADE = 28;
/** 邊緣最模糊時的模糊半徑（px）；越靠近邊緣越模糊（漸進模糊，使用者 2026-11-04）。 */
const MAX_BLUR = 3;

/**
 * 站內捲動區（UI_DESIGN 原則 23）：
 * - 一格一格對齊：用 scroll-snap 讓直接子元素對齊頂端（mandatory＝一定停在整列；proximity＝接近才吸附，
 *   適合高度不一的內容）。
 * - 上下漸隱：用 mask 讓邊緣淡出，只在那一側還有內容時才淡出（捲到頂／底時該側不淡出），同時提示可捲動方向。
 * - 漸進模糊：靠近上下邊緣的項目逐漸模糊（越靠邊越糊），與漸隱一起呈現「捲出去」的層次。
 */
export function ScrollArea({
  as: Tag = "div",
  snap = "mandatory",
  className = "",
  style,
  children,
  ref: externalRef,
  ...rest
}: {
  as?: "div" | "ul" | "ol" | "section";
  snap?: "mandatory" | "proximity" | false;
  className?: string;
  children: ReactNode;
  ref?: Ref<HTMLElement>;
} & HTMLAttributes<HTMLElement>) {
  const inner = useRef<HTMLElement | null>(null);
  const [edges, setEdges] = useState({ top: false, bottom: false });

  const measure = useCallback(() => {
    const el = inner.current;
    if (!el) return;
    const top = el.scrollTop > 1;
    const bottom = el.scrollTop + el.clientHeight < el.scrollHeight - 1;
    setEdges((e) => (e.top === top && e.bottom === bottom ? e : { top, bottom }));
    // 漸進模糊：子項目落在上下漸隱帶裡的比例越高越模糊；只在那一側還有內容時才模糊。
    // 只在 hydrate 後的捲動／尺寸變化時改 style，不影響伺服器輸出。
    const box = el.getBoundingClientRect();
    for (const child of el.children) {
      if (!(child instanceof HTMLElement)) continue;
      const r = child.getBoundingClientRect();
      // 很高的區塊（超過捲動區一半高，例如展開的年份群組）整塊模糊會看不清楚，只模糊一般高度的項目。
      // 看不到的項目（完全在捲動區外）不套模糊，避免大量元素同時套 filter 拖慢捲動。
      if (
        r.height > Math.max(FADE * 3, box.height / 2) ||
        r.bottom < box.top ||
        r.top > box.bottom
      ) {
        if (child.style.filter) child.style.filter = "";
        continue;
      }
      const mid = (r.top + r.bottom) / 2;
      const into = Math.max(
        top ? (box.top + FADE - mid) / FADE : 0,
        bottom ? (mid - (box.bottom - FADE)) / FADE : 0,
      );
      const blur = Math.min(1, Math.max(0, into)) * MAX_BLUR;
      const next = blur > 0.1 ? `blur(${blur.toFixed(1)}px)` : "";
      if (child.style.filter !== next) child.style.filter = next;
    }
  }, []);
  const frame = useRef(0);
  // 捲動時每個畫面最多量一次。
  const onScroll = useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(measure);
  }, [measure]);

  useEffect(() => {
    const el = inner.current;
    if (!el) return;
    measure();
    // 內容載入或視窗大小改變時重新判斷（例如回覆載入後才出現捲動）。
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    for (const child of el.children) ro.observe(child);
    return () => ro.disconnect();
  }, [measure, children]);

  const setRef = (el: HTMLElement | null) => {
    inner.current = el;
    if (typeof externalRef === "function") externalRef(el);
    else if (externalRef) (externalRef as { current: HTMLElement | null }).current = el;
  };

  const top = edges.top ? FADE : 0;
  const bottom = edges.bottom ? FADE : 0;
  const mask = `linear-gradient(to bottom, transparent 0, #000 ${top}px, #000 calc(100% - ${bottom}px), transparent 100%)`;
  const snapClass =
    snap === "mandatory"
      ? "snap-y snap-mandatory [&>*]:snap-start"
      : snap === "proximity"
        ? "snap-y snap-proximity [&>*]:snap-start"
        : "";

  return (
    <Tag
      ref={setRef}
      onScroll={onScroll}
      className={`overflow-y-auto overscroll-contain ${snapClass} ${className}`}
      style={{ ...style, maskImage: mask, WebkitMaskImage: mask }}
      {...rest}
    >
      {children}
    </Tag>
  );
}

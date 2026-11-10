"use client";

import { useEffect, useRef, useState } from "react";

/** icon 傳已畫好的元素：伺服器元件不能把圖示函式傳給客戶端元件。 */
export interface JumpSection {
  id: string;
  label: string;
  icon: React.ReactNode;
}

/** 不能捲回這個高度以上，否則標頭會展開，版面整個位移（CollapsingHero 的 SNAP_TO）。 */
const MIN_SCROLL_Y = 28;
/** 標題與精簡列之間留的距離。 */
const GAP = 12;
/** 只剩一個區塊時不用跳轉。 */
const MIN_SECTIONS = 2;

/**
 * 精簡列上的區塊圖示（隊伍頁、選手頁，使用者 2026-11-06）：點了快速捲到該區塊標題，名稱懸停時展開。
 * 沒有資料的區塊不會出現在頁面上，圖示也跟著不顯示；自己算捲動位置：標題要停在精簡列正下方，
 * 而且不能捲到讓標頭展開的高度。
 */
export function SectionJump({
  sections,
  afterFirst,
}: {
  sections: readonly JumpSection[];
  /** 放在第一個圖示後面的連結（隊伍頁的隊伍比對，使用者 2026-11-10，ADR-370）。 */
  afterFirst?: React.ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  const [present, setPresent] = useState<ReadonlySet<string>>(new Set());
  // 換分頁時區塊會變，以 ID 清單當依賴，不受每次重新渲染的新陣列影響。
  const ids = sections.map((s) => s.id).join("|");

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      setPresent(new Set(ids.split("|").filter((id) => document.getElementById(id))));
    });
    return () => cancelAnimationFrame(frame);
  }, [ids]);

  const jump = async (id: string) => {
    const target = document.getElementById(id);
    if (!target) return;
    // 捲完馬上點時標頭還在收合：等高度動畫結束再量，否則算出來的位置會差一個標頭高。
    const collapsing = document
      .getAnimations()
      .filter((a) => a instanceof CSSTransition && a.transitionProperty === "grid-template-rows");
    await Promise.allSettled(collapsing.map((a) => a.finished));
    const bar = ref.current?.closest(".sticky")?.getBoundingClientRect().bottom ?? 0;
    const top = target.getBoundingClientRect().top + window.scrollY - bar - GAP;
    window.scrollTo({ top: Math.max(MIN_SCROLL_Y, top), behavior: "smooth" });
  };

  const shown = sections.filter((s) => present.has(s.id));
  if (shown.length < MIN_SECTIONS) return <nav ref={ref} aria-hidden="true" className="hidden" />;
  return (
    <nav ref={ref} aria-label="跳到區塊" className="flex shrink-0 items-center gap-0.5">
      {shown.flatMap(({ id, label, icon }, i) => [
        <button
          key={id}
          type="button"
          aria-label={label}
          onClick={() => jump(id)}
          className="inline-flex h-7 items-center rounded-full px-1.5 text-muted hover-glow hover:text-foreground"
        >
          {icon}
          <span aria-hidden="true" className="tip-label">
            <span>{label}</span>
          </span>
        </button>,
        ...(i === 0 && afterFirst ? [<span key="after-first">{afterFirst}</span>] : []),
      ])}
    </nav>
  );
}

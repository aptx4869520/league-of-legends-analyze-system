"use client";

import { useEffect } from "react";
import { popIn } from "@/features/common/pop-motion";

/**
 * 全站 `<details>` 展開時套用彈出動畫（UI_DESIGN 原則 24）：在根版面掛一次，之後新增的收合元件自動套用。
 * 監聽 open 屬性，不用 toggle 事件：toggle 是排進佇列的工作，可能晚於畫面更新，子項目會先完整畫出、
 * 才被動畫藏起來，看起來就是閃一下（使用者 2026-11-06）。MutationObserver 在下一次繪製前就會執行。
 */
export function DetailsMotion() {
  useEffect(() => {
    const observer = new MutationObserver((records) => {
      for (const { target: details } of records) {
        if (!(details instanceof HTMLDetailsElement) || !details.open) continue;
        // 自己處理展開動畫的區塊（例如選手頁隊伍列的兩段式展開）以 data-motion="none" 略過。
        if (details.dataset.motion === "none") continue;
        for (const child of details.children) {
          if (child instanceof HTMLElement && child.tagName !== "SUMMARY")
            popIn(child, { container: false });
        }
      }
    });
    observer.observe(document.documentElement, {
      subtree: true,
      attributes: true,
      attributeFilter: ["open"],
    });
    return () => observer.disconnect();
  }, []);
  return null;
}

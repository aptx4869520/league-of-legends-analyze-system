"use client";

import { useState } from "react";
import { SearchToggle } from "@/features/common/search-toggle";

/** 依查詢字串切換顯示，回傳是否完全沒有符合的隊伍。 */
function applyFilter(root: HTMLElement, query: string): boolean {
  const q = query.trim().toLowerCase();
  // 名稱鍵只留英數（"sk telecom" ↔ "sktelecomt1"），標點與空白不同也找得到。
  const key = q.replace(/[^a-z0-9]/g, "");
  for (const li of root.querySelectorAll<HTMLElement>("[data-team-search]")) {
    const text = li.dataset.teamSearch!;
    li.hidden = q !== "" && !text.includes(q) && !(key !== "" && text.includes(key));
  }
  const hasHit = (el: Element) =>
    [...el.querySelectorAll<HTMLElement>("[data-team-search]")].some((li) => !li.hidden);
  for (const details of root.querySelectorAll<HTMLDetailsElement>("details")) {
    const hit = hasHit(details);
    if (q && hit && !details.open) {
      details.dataset.searchOpened = "1";
      details.open = true;
    } else if ((!q || !hit) && details.dataset.searchOpened) {
      delete details.dataset.searchOpened;
      details.open = false;
    }
    details.hidden = q !== "" && !hit;
  }
  let any = false;
  // 賽區可能是 <section> 或可收合的 <details>（2026-11-06），都以 data-region 標示。
  for (const section of root.querySelectorAll<HTMLElement>("[data-region]")) {
    const hit = hasHit(section);
    section.hidden = q !== "" && !hit;
    any ||= hit;
  }
  return q !== "" && !any;
}

/**
 * 隊伍頁與選手頁的搜尋：依 `data-team-search` 的文字（隊名、代號、別名、改名前舊名；選手 ID、本名、隊名）即時篩選（不換頁）。
 * 卡片與 Logo 是伺服器元件，這裡只切換 `[data-team-search]` 列的顯示：
 * 沒有符合的賽區整段隱藏，符合的隊伍在「過往隊伍」裡時自動展開，清空後恢復原本的收合狀態。
 */
export function TeamSearch({
  rootId,
  label = "搜尋隊伍",
  placeholder = "Search teams",
  emptyText = "找不到符合的隊伍",
}: {
  rootId: string;
  placeholder?: string;
  /** 選手頁共用：搜尋框標籤與找不到時的文字。 */
  label?: string;
  emptyText?: string;
}) {
  const [query, setQuery] = useState("");
  const [empty, setEmpty] = useState(false);
  const update = (value: string) => {
    setQuery(value);
    const root = document.getElementById(rootId);
    if (root) setEmpty(applyFilter(root, value));
  };

  return (
    <div className="flex items-center gap-2">
      {empty && <span className="text-sm text-muted">{emptyText}</span>}
      <SearchToggle value={query} onChange={update} label={label} placeholder={placeholder} />
    </div>
  );
}

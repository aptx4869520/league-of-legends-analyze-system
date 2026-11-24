"use client";

import type { Lang } from "@/features/transfers/transfer-i18n";
import { useEffect, useRef, useState } from "react";
import { AdaptiveLogo } from "@/features/common/adaptive-logo";
import { popIn } from "@/features/common/pop-motion";
import { SearchToggle } from "@/features/common/search-toggle";
import { TransferRoleIcon } from "./transfer-role-icon";
import type { TransferView } from "./transfer-views";
import { normName as norm, type TransferSearchEntry } from "./transfer-search-key";

export type { TransferSearchEntry };

/**
 * 捲到符合的列並短暫發光（文字微光 glow-on，原則 34 不畫底色框）；有指定隊伍時只標那支隊伍的列，
 * 避免同時亮起新東家那列造成誤會。找不到回傳 false。
 */
export function highlightPlayer(name: string, team?: string): boolean {
  const key = `|${norm(name)}|`;
  const rows = [...document.querySelectorAll<HTMLElement>("[data-find]")].filter(
    (el) => (el.dataset.find ?? "").includes(key) && (!team || el.dataset.team === norm(team)),
  );
  if (rows.length === 0) return false;
  rows[0].scrollIntoView({ block: "center", behavior: "smooth" });
  for (const el of rows) {
    el.classList.add("glow-on");
    window.setTimeout(() => el.classList.remove("glow-on"), 2600);
  }
  return true;
}

/**
 * 搜尋選手在哪（使用者 2026-11-21）：搜尋圖示放篩選列最右側（UI_DESIGN 原則 26），輸入名字列出
 * 所在賽區、隊伍與上季／新賽季；點選後交給 onPick（同賽區直接捲過去，其他賽區換頁）。
 */
export function TransferSearch({
  index,
  onPick,
  lang = "zh",
}: {
  lang?: Lang;
  index: TransferSearchEntry[];
  onPick: (entry: TransferSearchEntry, view: TransferView) => void;
}) {
  const [q, setQ] = useState("");
  const listRef = useRef<HTMLUListElement>(null);
  const query = norm(q);
  const matches = query
    ? index
        .filter((e) => norm(e.name).includes(query))
        .sort(
          (a, b) =>
            Number(norm(b.name) === query) - Number(norm(a.name) === query) ||
            Number(norm(b.name).startsWith(query)) - Number(norm(a.name).startsWith(query)) ||
            a.name.localeCompare(b.name),
        )
        .slice(0, 12)
    : [];
  const open = matches.length > 0;
  useEffect(() => {
    if (open && listRef.current) popIn(listRef.current);
  }, [open]);
  const choose = (e: TransferSearchEntry) => {
    setQ("");
    onPick(e, e.where === "prev" ? "out" : "in");
  };
  return (
    <div className="relative">
      <SearchToggle
        value={q}
        onChange={setQ}
        label={lang === "en" ? "Find which team a player is on" : "搜尋選手在哪一隊"}
        clearLabel={lang === "en" ? "Clear search" : "清除搜尋"}
        placeholder="Player"
        width="w-32"
        onEnter={() => matches[0] && choose(matches[0])}
      />
      {open && (
        <ul
          ref={listRef}
          className="absolute top-full right-0 z-30 mt-1 max-h-80 w-72 overflow-y-auto rounded-xl bg-surface-raised p-1 shadow-lg"
        >
          {matches.map((e) => (
            <li key={`${e.league}|${e.team}|${e.where}|${e.name}`}>
              <button
                type="button"
                onMouseDown={(ev) => ev.preventDefault()}
                onClick={() => choose(e)}
                className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs hover-glow"
              >
                {/* 位置圖示（與卡片相同，三種教練各自不同，ADR-496）。 */}
                <span className="flex size-4 shrink-0 items-center justify-center">
                  <TransferRoleIcon role={e.role} size={14} />
                </span>
                <span className="min-w-0 flex-1 truncate font-semibold">{e.name}</span>
                <span className="flex shrink-0 items-center gap-1.5 text-muted">
                  {e.teamLogo && <AdaptiveLogo src={e.teamLogo} size={14} />}
                  <span className="max-w-28 truncate">{e.team}</span>
                  <span className="text-muted/70">{e.leagueCode}</span>
                  <span
                    className={`rounded px-1 text-[10px] ${e.where === "next" ? "text-win" : "text-muted/70"}`}
                  >
                    {e.where === "next" ? "Next" : "Last"}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

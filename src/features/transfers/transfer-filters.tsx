"use client";

import { useState } from "react";
import { Tags } from "@/features/common/icons";
import { Tip } from "@/features/common/tip";
import type { TransferCategory } from "@/server/services/esports/transfer-insights";

/**
 * 轉會看板的分類篩選（ADR-512 階段 3，使用者 2026-11-23：選取分類後其他類別變暗）：
 * 每個位置列帶 `data-cat="new rumor"`，選了某類就把不屬於這類的列調暗（不隱藏，卡片位置不動）。
 * 再點一次取消。
 */
export const CATEGORY_META: Record<TransferCategory, { label: string; tip: string; dot: string }> =
  {
    new: { label: "New", tip: "新加入：官方宣布簽下的新人", dot: "bg-win" },
    // 分類配色（使用者 2026-11-24 選 D、May leave 改藍）：Stays 亮白實心、Unannounced 灰色空心（還沒確定），
    // May leave 藍（原本淡橘和 Rumor 分不出來）。
    stay: { label: "Stays", tip: "續約或續留：官方續約，或合約中留隊", dot: "bg-foreground" },
    pending: {
      label: "Unannounced",
      tip: "未宣布：上季選手還沒有任何官方消息（合約到期或去留未定）",
      dot: "bg-transparent shadow-[inset_0_0_0_1.2px_var(--muted)]",
    },
    rumor: {
      label: "Rumor",
      tip: "傳聞：Leaguepedia 收錄的傳言，或 PTT／Sheep Esports／X 的消息提到這位選手",
      dot: "bg-warn",
    },
    maybe: {
      label: "May leave",
      tip: "可能轉會：人還在名單上（續留或合約中），但傳出要去其他隊",
      dot: "bg-kw-mana",
    },
    left: { label: "Left", tip: "離隊：官方宣布離隊、還沒補人（含退役）", dot: "bg-loss" },
  };

const ORDER: TransferCategory[] = ["new", "stay", "pending", "maybe", "rumor", "left"];

export function TransferFilters({
  counts,
  children,
}: {
  counts: Record<TransferCategory, number>;
  children: React.ReactNode;
}) {
  const [on, setOn] = useState<TransferCategory | null>(null);
  return (
    <div data-tfilter={on ?? undefined} className="space-y-3">
      <div role="group" aria-label="分類" className="flex flex-wrap items-center gap-1">
        {/*
          All tags（使用者 2026-11-24）：平常只有標籤圖示，懸停才展開文字（圖示優先，UI 原則）；
          點了取消篩選，沒有選任何分類時亮著，表示目前顯示全部。
        */}
        <Tip label="All tags" className="mr-1">
          <button
            type="button"
            aria-pressed={on === null}
            aria-label="All tags：顯示全部狀態"
            onClick={() => setOn(null)}
            className={`flex size-7 cursor-pointer items-center justify-center rounded-full ${
              on === null ? "glow-on text-foreground" : "hover-glow text-muted"
            }`}
          >
            <Tags size={14} aria-hidden="true" />
          </button>
        </Tip>
        {ORDER.map((c) => {
          const m = CATEGORY_META[c];
          const active = on === c;
          return (
            <Tip key={c} label={`${m.tip}（${counts[c]} 個位置）。再點一次取消`} mode="float">
              <button
                type="button"
                aria-pressed={active}
                onClick={() => setOn(active ? null : c)}
                className={`flex h-7 cursor-pointer items-center gap-1.5 rounded-full px-2.5 text-xs transition-opacity ${
                  active ? "glow-on text-foreground" : "hover-glow text-muted"
                } ${on && !active ? "opacity-50" : ""}`}
              >
                <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${m.dot}`} />
                {m.label}
                <span className="text-[10px] text-muted tabular-nums">{counts[c]}</span>
              </button>
            </Tip>
          );
        })}
      </div>
      {on && (
        <style>{`[data-tfilter="${on}"] [data-cat]:not([data-cat~="${on}"]){opacity:.2;filter:saturate(.2)}`}</style>
      )}
      {children}
    </div>
  );
}

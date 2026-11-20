"use client";

import Link from "next/link";
import { useState } from "react";
import { ArrowLeftRight, ArrowRight } from "@/features/common/icons";
import { Tip } from "@/features/common/tip";

export type TransferView = "in" | "out";

/**
 * 轉會頁的 Incoming／Outgoing 切換（使用者 2026-11-06：點擊後卡一下才翻轉）。
 * 兩種檢視都由伺服器先產生好，切換只在瀏覽器換掉清單，不再等伺服器回應；網址用 replaceState 同步，
 * 重新整理與分享仍保留目前檢視。
 */
export function TransferViews({
  initial,
  league,
  leagues,
  period,
  note,
  views,
  mode = "app",
}: {
  initial: TransferView;
  league: string;
  leagues: Array<{ id: string; code: string; mark: React.ReactNode }>;
  /** 上季標示（例如「2026 Summer」）；沒有資料時不顯示右側說明。 */
  period: string | null;
  note: React.ReactNode;
  views: Record<TransferView, React.ReactNode>;
  /** public＝公開快照（ADR-485）：網址是 `/transfers/<賽區>/<檢視>/` 的靜態路徑，賽區切換用一般連結整頁載入。 */
  mode?: "app" | "public";
}) {
  const pub = mode === "public";
  const pathOf = (l: string, v: TransferView) => `/transfers/${l}/${v}/`;
  const [view, setView] = useState<TransferView>(initial);
  const viewQuery = view === "out" ? "&view=out" : "";

  const toggle = () => {
    const next: TransferView = view === "in" ? "out" : "in";
    setView(next);
    if (pub) {
      window.history.replaceState(window.history.state, "", pathOf(league, next));
      return;
    }
    const url = new URL(window.location.href);
    if (next === "out") url.searchParams.set("view", "out");
    else url.searchParams.delete("view");
    window.history.replaceState(window.history.state, "", url);
  };

  return (
    <div className="mt-4 space-y-5">
      {/* 賽區分頁：只放 Logo，名稱懸停才出現（UI_DESIGN 原則 21）。 */}
      <nav aria-label="賽區" className="flex flex-wrap items-center gap-1">
        {leagues.map(({ id, code, mark }) => {
          const cls = `inline-flex h-9 items-center rounded-full px-2.5 ${id === league ? "glow-on" : "hover-glow"}`;
          // 公開版：一般連結到靜態路徑（靜態主機沒有 Next 的 RSC 回應，不能用用戶端換頁）；
          // 賽區 Logo，名稱懸停展開（與站內版相同，ADR-492）。
          return pub ? (
            <a
              key={id}
              href={pathOf(id, view)}
              aria-current={id === league ? "page" : undefined}
              aria-label={code}
              className={cls}
            >
              {mark}
              <span aria-hidden="true" className="tip-label">
                <span>{code}</span>
              </span>
            </a>
          ) : (
            <Link
              key={id}
              href={`/transfers?league=${id}${viewQuery}`}
              aria-current={id === league ? "page" : undefined}
              aria-label={code}
              className={cls}
            >
              {mark}
              <span aria-hidden="true" className="tip-label">
                <span>{code}</span>
              </span>
            </Link>
          );
        })}
        <span aria-hidden="true" className="mx-1 h-4 v-rule" />
        {/* 單一切換按鈕（使用者 2026-11-06）：顯示目前檢視，點一下換到另一種。 */}
        <Tip
          label={
            view === "in"
              ? "Incoming：看這個位置換誰（點擊切換為 Outgoing：上季選手去哪）"
              : "Outgoing：看上季選手去哪（點擊切換為 Incoming：這個位置換誰）"
          }
          mode="float"
        >
          <button
            type="button"
            onClick={toggle}
            aria-label={view === "in" ? "切換為 Outgoing" : "切換為 Incoming"}
            className="glow-on flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-semibold tracking-wide text-foreground"
          >
            <ArrowLeftRight size={13} aria-hidden="true" className="text-muted" />
            {view === "in" ? "Incoming" : "Outgoing"}
          </button>
        </Tip>
        {period !== null && (
          <span className="ml-auto flex items-center gap-1.5 text-xs text-muted">
            {period}
            <ArrowRight size={12} aria-hidden="true" />
            {view === "out" ? "Destination" : "Next Season"}
            {note}
          </span>
        )}
      </nav>
      {/* key 帶檢視：切換時清單重新掛載，卡片的翻轉動畫（transfer-flip）立即重播。 */}
      <div key={view}>{views[view]}</div>
    </div>
  );
}

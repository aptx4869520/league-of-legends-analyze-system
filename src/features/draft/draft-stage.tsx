"use client";

import { useEffect } from "react";
import { applyFinalDraft } from "@/lib/draft/simulator";
import {
  BpSimulator,
  liveKey,
  type LiveDraft,
  type SimChampion,
  type SimTeam,
} from "./bp-simulator";

/** 開賽後局內資料整理出的最終 BP（雙方隊伍代碼與依位置排好的英雄）。 */
export interface DraftFinal {
  eventId: string;
  gameNumber: number;
  blue: { code: string; picks: string[] };
  red: { code: string; picks: string[] };
}

/** BP 區分區塊退場的總時間（與 CSS bp-out-* 的時間加延遲一致）。 */
export const STAGE_EXIT_MS = 760;

/**
 * LIVE 頁的 BP 區（使用者 2026-11-06）：顯示與退場由 LiveGamePanel 決定（hidden、exiting），
 * 元件一直掛著，開賽後的存檔校正才不會因為 BP 區退場而漏掉。
 * LIVE 頁定時重新整理不會讓它重新掛載，螢幕分享不中斷；移除時分享自動停止。
 */
export function DraftStage({
  draft,
  final,
  champions,
  teams,
  version,
  hidden,
  exiting,
  imminent,
}: {
  draft: LiveDraft | null;
  /** 有局內資料時的最終 BP：寫回該局存檔（換位後的真正位置、藍紅方），下一局的 Series Ban 也用它。 */
  final: DraftFinal | null;
  champions: SimChampion[];
  teams: SimTeam[];
  version: string | null;
  hidden: boolean;
  /** 分區塊退場中（藍方往左、紅方往右、其他往下）。 */
  exiting: boolean;
  /** 一小時內開賽或系列賽進行中。 */
  imminent: boolean;
}) {
  // 開賽後校正存檔（使用者 2026-11-06：BP 結束後選手換位，存下的是選的順序）：選用改成真正的位置並標記已確認；
  // 隊名改成實際藍紅方。這一局沒讀過也寫入選用，讓 Series Ban 能累計。
  const finalKey = final ? JSON.stringify(final) : null;
  useEffect(() => {
    if (!finalKey) return;
    const f = JSON.parse(finalKey) as DraftFinal;
    const key = liveKey(f.eventId, f.gameNumber);
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? "{}") as Record<string, unknown>;
      localStorage.setItem(
        key,
        JSON.stringify({
          mode: "pro",
          first: "blue",
          fearless: [],
          ...saved,
          ...applyFinalDraft(saved, f),
          game: f.gameNumber,
        }),
      );
    } catch {
      // 無法存取瀏覽器儲存時略過（BP 區仍可使用，只是不會校正）。
    }
  }, [finalKey]);

  if (hidden || !draft) return null;
  return (
    // data-bp-stage：快開賽或系列賽進行中時 LIVE 頁收起左欄賽程，英雄卡才放得寬（見 globals.css 的 .live-shell）；
    // 離開賽還久時賽程還用得到，不收（讀轉播時由 BpSimulator 另外標記）。
    <section
      data-bp-stage={imminent ? "" : undefined}
      aria-label="BP"
      className={exiting ? "bp-stage-exit" : "bp-enter"}
    >
      <BpSimulator
        key={`${draft.eventId}-${draft.gameNumber}`}
        champions={champions}
        teams={teams}
        version={version}
        live={draft}
      />
    </section>
  );
}

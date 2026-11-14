"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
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

/** 倒數結束後逐塊進場：每塊間隔與單塊時間（與 CSS .bp-rise 一致）。 */
const RISE_STEP_MS = 100;
const RISE_MS = 560;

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
  slowEnter = false,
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
  /** 倒數結束後才出現：用比較慢的進場。 */
  slowEnter?: boolean;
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

  const shown = !hidden && !!draft;
  if (!shown) return null;
  return (
    // data-bp-stage：快開賽或系列賽進行中時 LIVE 頁收起左欄賽程，英雄卡才放得寬（見 globals.css 的 .live-shell）；
    // 離開賽還久時賽程還用得到，不收（讀轉播時由 BpSimulator 另外標記）。
    <StageSection imminent={imminent} exiting={exiting} slowEnter={slowEnter}>
      <BpSimulator
        key={`${draft.eventId}-${draft.gameNumber}`}
        champions={champions}
        teams={teams}
        version={version}
        live={draft}
      />
    </StageSection>
  );
}

/**
 * BP 區外框。進場方式只在出現的那一刻決定一次（使用者 2026-11-09：比賽變成 LIVE 時 BP 面板消失一下又出現）：
 * 倒數結束後出現的走逐塊進場，之後賽程狀態從未開賽變成進行中、`slowEnter` 變回 false，也不能換回整塊的
 * bp-enter，否則外框動畫會從透明重播一次。
 */
function StageSection({
  imminent,
  exiting,
  slowEnter,
  children,
}: {
  imminent: boolean;
  exiting: boolean;
  slowEnter: boolean;
  children: React.ReactNode;
}) {
  const [rise] = useState(slowEnter);
  const sectionRef = useRef<HTMLElement>(null);
  // 倒數結束後的進場：各區塊（退場用的 data-exit 標記）依畫面位置由上到下、由左到右一個接一個進場，
  // 第一塊立刻開始（使用者 2026-11-09）。動畫結束後拿掉延遲，退場動畫才不會被延後。
  useLayoutEffect(() => {
    const section = sectionRef.current;
    if (!rise || !section) return;
    const blocks = [...section.querySelectorAll<HTMLElement>("[data-exit]")]
      .filter((el) => !el.querySelector("[data-exit]"))
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .filter(({ r }) => r.width > 0 && r.height > 0)
      .sort((a, b) => a.r.top - b.r.top)
      // 上緣差不到 48px 的算同一排（藍方標頭、禁用列、紅方標頭高度差幾像素），同一排由左到右。
      .reduce<Array<Array<{ el: HTMLElement; r: DOMRect }>>>((rows, item) => {
        const row = rows.at(-1);
        if (row && item.r.top - row[0].r.top < 48) row.push(item);
        else rows.push([item]);
        return rows;
      }, [])
      .flatMap((row) => row.sort((a, b) => a.r.left - b.r.left))
      .map(({ el }) => el);
    blocks.forEach((el, k) => {
      el.style.animationDelay = `${k * RISE_STEP_MS}ms`;
      el.classList.add("bp-rise");
    });
    // 一併拿掉 bp-enter（使用者 2026-11-15：倒數結束、BP 面板進場後中間的對戰資訊消失又出現一次）：
    // 中間兩塊本來就帶 bp-enter，逐塊進場時被 bp-rise 蓋過；只拿掉 bp-rise 的話動畫名稱退回 bp-enter，
    // 瀏覽器會從透明重播一次。className 是固定字串，React 重新渲染不會加回來；退場仍由 .bp-stage-exit 接手。
    const finish = () =>
      blocks.forEach((el) => {
        el.classList.remove("bp-rise", "bp-enter");
        el.style.animationDelay = "";
      });
    const clear = window.setTimeout(finish, blocks.length * RISE_STEP_MS + RISE_MS);
    return () => {
      window.clearTimeout(clear);
      finish();
    };
  }, [rise]);
  return (
    // data-bp-stage：快開賽或系列賽進行中時 LIVE 頁收起左欄賽程，英雄卡才放得寬（見 globals.css 的 .live-shell）；
    // 離開賽還久時賽程還用得到，不收（讀轉播時由 BpSimulator 另外標記）。
    <section
      data-bp-stage={imminent ? "" : undefined}
      aria-label="BP"
      ref={sectionRef}
      className={exiting ? "bp-stage-exit" : rise ? "" : "bp-enter"}
    >
      {children}
    </section>
  );
}

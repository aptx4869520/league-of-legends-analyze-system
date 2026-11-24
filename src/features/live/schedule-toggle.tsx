import { PanelLeft } from "@/features/common/icons";
import { Tip } from "@/features/common/tip";

/**
 * LIVE 頁 BP 期間展開左欄賽程的開關（使用者 2026-11-07）。BP 區在畫面上時左欄自動收起，英雄卡才放得寬；
 * 要切換比賽時按這裡展開。收合完全由 CSS 判斷（globals.css 的 .live-shell），BP 結束後開關與收合一起消失。
 */
export function ScheduleToggle() {
  return (
    <label className="schedule-toggle mr-auto cursor-pointer items-center text-muted hover-glow">
      <input type="checkbox" aria-label="展開賽程" className="sr-only" />
      <Tip label="展開或收起賽程" mode="float">
        <PanelLeft size={16} aria-hidden="true" />
      </Tip>
    </label>
  );
}

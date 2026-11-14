import Link from "next/link";
import { History, Swords } from "@/features/common/icons";

/** BP 頁的分頁（ADR-459）：模擬（原本的 BP 介面）與 Records（選定隊伍近期對局的 BP 紀錄）。 */
export const BP_TABS = [
  { key: "simulator", label: "Simulator", icon: Swords },
  { key: "records", label: "Records", icon: History },
] as const;
export type BpTab = (typeof BP_TABS)[number]["key"];

export const bpTabOf = (v: unknown): BpTab => (v === "records" ? "records" : "simulator");

/** 分頁切換列：圖示，名稱懸停時在按鈕內展開（與系列賽頁分類相同，UI_DESIGN 原則 11、30）。 */
export function BpTabs({ active, recordsHref }: { active: BpTab; recordsHref: string }) {
  return (
    <nav aria-label="BP 分頁" className="flex items-center gap-1">
      {BP_TABS.map((t) => {
        const Icon = t.icon;
        const on = t.key === active;
        return (
          <Link
            key={t.key}
            href={t.key === "simulator" ? "/bp" : recordsHref}
            aria-current={on ? "page" : undefined}
            aria-label={t.label}
            scroll={false}
            className={`inline-flex h-8 items-center rounded-full px-2.5 ${on ? "glow-on text-foreground" : "text-muted hover-glow hover:text-foreground"}`}
          >
            <Icon size={16} />
            <span aria-hidden="true" className="tip-label">
              <span>{t.label}</span>
            </span>
          </Link>
        );
      })}
    </nav>
  );
}

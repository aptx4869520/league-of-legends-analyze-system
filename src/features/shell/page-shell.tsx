import type { LucideIcon } from "@/features/common/icons";
import { SubTip } from "@/features/common/tip";

/**
 * 一般頁面三欄式版面（UI_DESIGN.md §4.1，參考 Sheep）。
 * 左欄＝情境、主內容、右欄＝參照；側欄可省略，主內容仍完整。
 * 斷點：≥1280 三欄；1024–1279 右欄移到主內容下方；<1024 單欄。
 */
export function PageShell({
  left,
  right,
  children,
  className = "",
}: {
  left?: React.ReactNode;
  right?: React.ReactNode;
  children: React.ReactNode;
  /** 頁面範圍類別（有背景圖的頁面傳 `backdrop-glass`，卡片加模糊，見 globals.css）。 */
  className?: string;
}) {
  const columns = left
    ? right
      ? "lg:grid-cols-[17.5rem_minmax(0,1fr)] xl:grid-cols-[17.5rem_minmax(0,1fr)_18rem]"
      : "lg:grid-cols-[17.5rem_minmax(0,1fr)]"
    : right
      ? // 右欄內容可能全部沒有資料（例如系列賽頁）：空的右欄不佔欄寬，主內容撐滿。
        "xl:grid-cols-[minmax(0,1fr)_18rem] xl:has-[>[data-shell-side]:empty]:grid-cols-1"
      : "";

  return (
    <div
      className={`mx-auto grid w-full max-w-[1600px] gap-6 px-4 py-6 sm:px-6 ${columns} ${className}`}
    >
      {/* 小螢幕時主內容排在最前面。 */}
      <main
        id="main"
        className={`order-first min-w-0 lg:order-none ${left ? "lg:col-start-2" : ""}`}
      >
        {children}
      </main>
      {left && (
        <aside
          data-shell-left
          data-shell-side
          aria-label="情境資訊"
          className="min-w-0 space-y-6 lg:col-start-1 lg:row-start-1"
        >
          {left}
        </aside>
      )}
      {right && (
        <aside
          data-shell-side
          aria-label="參照資訊"
          className={`min-w-0 space-y-6 empty:hidden ${left ? "lg:col-start-2 xl:col-start-3 xl:row-start-1" : ""}`}
        >
          {right}
        </aside>
      )}
    </div>
  );
}

/** 區塊：上方小灰字標籤（可附圖示）＋細邊框面板。 */
export function Panel({
  label,
  id,
  icon: Icon,
  sub,
  subTip,
  children,
  className = "",
  bare = false,
  iconSize = 14,
}: {
  label: string;
  /** 圖示大小；細節較多的自繪圖示（桂冠）可放大（使用者 2026-11-25）。 */
  iconSize?: number;
  /** 淡色中文副標（英文主標＋中文副標，使用者 2026-11-05 試做）。 */
  sub?: string;
  /** 副標的懸停說明（資料來源、限制等），取代區塊底部的註解圖示（使用者 2026-11-12）。 */
  subTip?: string;
  id: string;
  icon?: LucideIcon;
  children: React.ReactNode;
  className?: string;
  /** 只留標題、不包卡片：內容自己分成幾張卡片時用（例如選手頁近期對局的走勢與列表，使用者 2026-11-23）。 */
  bare?: boolean;
}) {
  return (
    <section aria-labelledby={id} className={`motion-rise ${className}`}>
      <h2
        id={id}
        className="section-label mb-2 min-h-9 flex items-center gap-1.5 text-sm text-muted"
      >
        {Icon && <Icon size={iconSize} aria-hidden="true" className="shrink-0" />}
        {label}
        {sub &&
          (subTip ? (
            <SubTip label={subTip}>{sub}</SubTip>
          ) : (
            <span className="section-sub">{sub}</span>
          ))}
      </h2>
      {bare ? children : <div className="rounded-xl bg-surface p-4">{children}</div>}
    </section>
  );
}

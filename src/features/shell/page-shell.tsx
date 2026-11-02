/**
 * 一般頁面三欄式版面（UI_DESIGN.md §4.1，參考 Sheep）。
 * 左欄＝情境、主內容、右欄＝參照；側欄可省略，主內容仍完整。
 * 斷點：≥1280 三欄；1024–1279 右欄移到主內容下方；<1024 單欄。
 */
export function PageShell({
  left,
  right,
  children,
}: {
  left?: React.ReactNode;
  right?: React.ReactNode;
  children: React.ReactNode;
}) {
  const columns = left
    ? right
      ? "lg:grid-cols-[17.5rem_minmax(0,1fr)] xl:grid-cols-[17.5rem_minmax(0,1fr)_18rem]"
      : "lg:grid-cols-[17.5rem_minmax(0,1fr)]"
    : right
      ? "xl:grid-cols-[minmax(0,1fr)_18rem]"
      : "";

  return (
    <div className={`mx-auto grid w-full max-w-[1600px] gap-6 px-4 py-6 sm:px-6 ${columns}`}>
      {/* 小螢幕時主內容排在最前面。 */}
      <main
        id="main"
        className={`order-first min-w-0 lg:order-none ${left ? "lg:col-start-2" : ""}`}
      >
        {children}
      </main>
      {left && (
        <aside aria-label="情境資訊" className="min-w-0 space-y-6 lg:col-start-1 lg:row-start-1">
          {left}
        </aside>
      )}
      {right && (
        <aside
          aria-label="參照資訊"
          className={`min-w-0 space-y-6 ${left ? "lg:col-start-2 xl:col-start-3 xl:row-start-1" : ""}`}
        >
          {right}
        </aside>
      )}
    </div>
  );
}

/** 區塊：上方小灰字標籤＋細邊框面板。 */
export function Panel({
  label,
  id,
  children,
  className = "",
}: {
  label: string;
  id: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section aria-labelledby={id} className={className}>
      <h2 id={id} className="mb-2 text-sm text-muted">
        {label}
      </h2>
      <div className="rounded-lg border border-border bg-surface p-4">{children}</div>
    </section>
  );
}

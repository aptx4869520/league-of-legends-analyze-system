/**
 * 載入中的骨架畫面（使用者 2026-11-06）：伺服器邊查資料邊產生頁面，瀏覽器在內容送達前無法得知真實進度，
 * 準確的百分比做不到，所以不做假進度條；改用和版面形狀相近的灰色區塊＋緩慢掃光，內容到了直接取代。
 * 延遲 150ms 才淡入，很快就載完的頁面不會先閃一下骨架。
 */
export function PageSkeleton({ className = "mt-6" }: { className?: string }) {
  return (
    <div role="status" aria-label="Loading" className={`skeleton-root space-y-5 ${className}`}>
      <div className="flex items-center gap-2">
        {Array.from({ length: 5 }, (_, i) => (
          <span key={i} className="skeleton h-8 w-8 rounded-full" />
        ))}
        <span className="skeleton ml-auto h-8 w-24 rounded-full" />
      </div>
      <div className="space-y-2">
        <span className="skeleton block h-5 w-40 rounded" />
        {Array.from({ length: 3 }, (_, i) => (
          <span
            key={i}
            className="skeleton block h-12 rounded-lg"
            style={{ width: `${92 - i * 9}%` }}
          />
        ))}
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(11rem,1fr))] gap-3">
        {Array.from({ length: 8 }, (_, i) => (
          <span key={i} className="skeleton block h-28 rounded-xl" />
        ))}
      </div>
      <span className="sr-only">Loading…</span>
    </div>
  );
}

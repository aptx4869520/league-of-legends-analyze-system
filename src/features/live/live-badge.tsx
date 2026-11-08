/** 紅色 LIVE 標章（使用者 2026-11-07 改精緻）：脈衝小圓點＋細字，不用底框，光來自圓點本身。 */
export function LiveBadge({ className = "" }: { className?: string }) {
  return (
    <span className={`live-badge ${className}`}>
      <span aria-hidden="true" className="live-dot" />
      <span className="live-badge-text">LIVE</span>
    </span>
  );
}

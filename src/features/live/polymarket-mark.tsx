/** Polymarket 標誌（線條版，依官方標誌造型繪製；UI_DESIGN 原則 18）。 */
export function PolymarketMark({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M4 6.5 20 2v20L4 17.5Z" />
      <path d="M4 6.5 20 12 4 17.5" />
    </svg>
  );
}

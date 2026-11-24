/** Kalshi 標誌（線條版：字母 K，依官方字標造型簡化；UI_DESIGN 原則 18）。 */
export function KalshiMark({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M7 4v16M17 4l-8 8 8 8" />
    </svg>
  );
}

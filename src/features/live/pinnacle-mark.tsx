/** Pinnacle 標誌（線條版：山峰造型，依官方標誌簡化；UI_DESIGN 原則 18）。 */
export function PinnacleMark({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M3 19 10 6l3.5 6.5L15.5 9 21 19Z" />
    </svg>
  );
}

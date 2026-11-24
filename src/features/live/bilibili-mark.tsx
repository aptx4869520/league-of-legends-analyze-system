/** 嗶哩嗶哩標誌（線條版，依官方小電視造型繪製：兩根天線、圓角螢幕、兩道眼睛；UI_DESIGN 原則 18）。 */
export function BilibiliMark({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d="M7.5 3.5 10 6.5M16.5 3.5 14 6.5" />
      <rect x="3" y="6.5" width="18" height="13" rx="3" />
      <path d="M8 11.5 10 12.5M16 11.5 14 12.5" />
    </svg>
  );
}

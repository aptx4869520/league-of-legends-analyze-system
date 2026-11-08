/**
 * 遊戲貨幣圖示（自繪簡化造型，不使用官方圖檔）：藍色精萃為藍色晶體、RP 為金色六角代幣。
 * 顏色用 --kw-mana／--kw-gold，深淺主題對比已驗證（ADR-022 色票）。
 */
export function BlueEssenceIcon({
  size = 14,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 16 16"
      width={size}
      height={size}
      aria-hidden="true"
      className={`shrink-0 text-kw-mana ${className}`}
    >
      <path
        d="M8 1 13 6 8 15 3 6Z"
        fill="currentColor"
        fillOpacity={0.25}
        stroke="currentColor"
        strokeWidth={1}
      />
      <path d="M3 6h10M8 1 6 6l2 9 2-9Z" fill="none" stroke="currentColor" strokeWidth={0.8} />
    </svg>
  );
}

export function RiotPointsIcon({
  size = 14,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 16 16"
      width={size}
      height={size}
      aria-hidden="true"
      className={`shrink-0 text-kw-gold ${className}`}
    >
      <path
        d="M8 1.5 13.6 4.75v6.5L8 14.5 2.4 11.25v-6.5Z"
        fill="currentColor"
        fillOpacity={0.2}
        stroke="currentColor"
        strokeWidth={1}
      />
      <path
        d="M6 5.5v5M6 5.5h2.2a1.5 1.5 0 0 1 0 3H6M8.2 8.5l1.8 2"
        fill="none"
        stroke="currentColor"
        strokeWidth={1}
        strokeLinecap="round"
      />
    </svg>
  );
}

/** 金幣堆（購買、總價）：三枚疊起的金幣，--kw-gold。 */
export function GoldStackIcon({
  size = 14,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 16 16"
      width={size}
      height={size}
      aria-hidden="true"
      className={`shrink-0 text-kw-gold ${className}`}
    >
      <ellipse
        cx="8"
        cy="12"
        rx="5.5"
        ry="2"
        fill="currentColor"
        fillOpacity={0.35}
        stroke="currentColor"
        strokeWidth={0.9}
      />
      <ellipse
        cx="8"
        cy="9"
        rx="5.5"
        ry="2"
        fill="currentColor"
        fillOpacity={0.45}
        stroke="currentColor"
        strokeWidth={0.9}
      />
      <ellipse
        cx="8"
        cy="6"
        rx="5.5"
        ry="2"
        fill="currentColor"
        fillOpacity={0.6}
        stroke="currentColor"
        strokeWidth={0.9}
      />
      <path d="M2.5 6v6M13.5 6v6" stroke="currentColor" strokeWidth={0.9} />
    </svg>
  );
}

/** 賣出：兩枚錯開的錢幣加向上箭頭（換回金錢），配合紅色數字，--loss。 */
export function SellCoinsIcon({
  size = 14,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 16 16"
      width={size}
      height={size}
      aria-hidden="true"
      className={`shrink-0 text-loss ${className}`}
    >
      <circle
        cx="6"
        cy="10"
        r="4"
        fill="currentColor"
        fillOpacity={0.2}
        stroke="currentColor"
        strokeWidth={0.9}
      />
      <circle
        cx="10"
        cy="8"
        r="4"
        fill="currentColor"
        fillOpacity={0.3}
        stroke="currentColor"
        strokeWidth={0.9}
      />
      <path
        d="M13 1.5v4M11.5 3 13 1.5 14.5 3"
        fill="none"
        stroke="currentColor"
        strokeWidth={1}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** 表頭用的金幣（單色線條，顏色跟著文字）：前面一枚帶內圈與菱形，後面一枚只露出弧線。 */
export function GoldCoinsIcon({
  size = 14,
  className = "",
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 16 16"
      width={size}
      height={size}
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      className={`shrink-0 ${className}`}
    >
      <path d="M8.3 2.6a4.9 4.9 0 0 1 5.1 7.7" strokeWidth={1.1} />
      <circle cx="6.5" cy="9.5" r="4.9" strokeWidth={1.1} />
      <circle cx="6.5" cy="9.5" r="3.3" strokeWidth={0.6} strokeOpacity={0.55} />
      <path d="M6.5 7.6 8.4 9.5 6.5 11.4 4.6 9.5Z" fill="currentColor" stroke="none" />
    </svg>
  );
}

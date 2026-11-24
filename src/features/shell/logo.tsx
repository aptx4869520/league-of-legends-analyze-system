/**
 * LOL A.S 標誌（使用者提供的兩個概念合成）：
 * - 徽章（使用者選定「C 極簡細線＋B 的 L」）：藍色眼皮（中央略粗、眼角收尖）＋眼角細線 < > 箭頭（分析之眼），
 *   內含金色細新月雙弧與實心襯線 L（B 版造型；英雄聯盟意象，簡化自繪，非 Riot 素材）。
 * - 字標：League of Graphs 式排法——大寫 L 跨兩行，右側疊「EAGUE OF」／「LEGENDS」，接金色「A.S」。
 *
 * 立體、整體化（使用者 2026-11-16，ADR-474）：原本各層平塗、彼此留白，看起來像幾個零件。
 * 改成一顆完整的眼睛：杏仁形深色底座把眼皮、虹膜、新月、L 收在同一個外形裡；
 * 眼皮與箭頭用上亮下暗的藍色漸層，新月與 L 用金屬金漸層，虹膜是中心深、外緣泛藍的圓盤；
 * 底座上緣一道細高光、各層加小投影，右上角一點反光，讓它像有厚度的單一圖示。
 * 漸層 id 以 `idPrefix` 開頭（預設 `las`）；同一頁放第二個 Logo 時要給不同前綴，否則瀏覽器會用第一組
 * （例如被隱藏的導覽列裡那組）而讓漸層失效（ADR-485，公開轉會頁頁首用 `lasp`）。
 */
export function Logo({ idPrefix = "las" }: { idPrefix?: string } = {}) {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg width="40" height="26" viewBox="0 0 40 26" aria-hidden="true" className="shrink-0">
        <defs>
          {/* 底座：中央略亮的深色，外緣更暗，像凹進去的眼窩 */}
          <radialGradient id={`${idPrefix}-base`} cx="50%" cy="42%" r="62%">
            <stop offset="0%" stopColor="#252b38" />
            <stop offset="100%" stopColor="#0a0c11" />
          </radialGradient>
          {/* 眼皮與箭頭：上亮下暗的藍 */}
          <linearGradient id={`${idPrefix}-lid`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#a9c8ff" />
            <stop offset="45%" stopColor="var(--blue-side)" />
            <stop offset="100%" stopColor="#1d47a8" />
          </linearGradient>
          {/* 虹膜：中心深藍、外緣泛藍光 */}
          <radialGradient id={`${idPrefix}-iris`} cx="50%" cy="45%" r="55%">
            <stop offset="0%" stopColor="#0b1222" />
            <stop offset="70%" stopColor="#13264d" />
            <stop offset="100%" stopColor="#2c5fc4" />
          </radialGradient>
          {/* 新月與 L：金屬金（亮金→主色→深金） */}
          <linearGradient id={`${idPrefix}-gold`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fff0bd" />
            <stop offset="45%" stopColor="var(--accent)" />
            <stop offset="100%" stopColor="#8a5a12" />
          </linearGradient>
          <filter id={`${idPrefix}-drop`} x="-20%" y="-20%" width="140%" height="160%">
            <feDropShadow
              dx="0"
              dy="0.6"
              stdDeviation="0.5"
              floodColor="#000"
              floodOpacity="0.75"
            />
          </filter>
        </defs>

        {/* 杏仁形底座：把整顆眼睛收成一個外形 */}
        <path
          d="M4 13C8.6 5.4 14 2.6 20 2.6S31.4 5.4 36 13C31.4 20.6 26 23.4 20 23.4S8.6 20.6 4 13Z"
          fill={`url(#${idPrefix}-base)`}
        />
        {/* 底座上緣細高光 */}
        <path
          d="M7.2 11C11 6.2 15.2 4 20 4S29 6.2 32.8 11"
          fill="none"
          stroke="#fff"
          strokeOpacity="0.16"
          strokeWidth="0.6"
          strokeLinecap="round"
        />

        <g filter={`url(#${idPrefix}-drop)`}>
          {/* 虹膜 */}
          <circle cx="20" cy="13" r="7.6" fill={`url(#${idPrefix}-iris)`} />
          {/* 眼皮：中央略粗往眼角收尖 */}
          <path
            d="M3.6 13C8.2 5 14.6 2 20 2S31.8 5 36.4 13C31.6 6.4 25.6 3.3 20 3.3S8.4 6.4 3.6 13Z"
            fill={`url(#${idPrefix}-lid)`}
          />
          <path
            d="M3.6 13C8.2 21 14.6 24 20 24S31.8 21 36.4 13C31.6 19.6 25.6 22.7 20 22.7S8.4 19.6 3.6 13Z"
            fill={`url(#${idPrefix}-lid)`}
          />
          {/* 眼角細線箭頭 < > */}
          <path
            d="M2.6 10 0.6 13l2 3M37.4 10 39.4 13l-2 3"
            fill="none"
            stroke={`url(#${idPrefix}-lid)`}
            strokeWidth="1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* 金色新月雙弧 */}
          <path
            d="M18 8.2A5.4 5.4 0 0 0 18 17.8 6.6 6.6 0 0 1 18 8.2ZM22 8.2A5.4 5.4 0 0 1 22 17.8 6.6 6.6 0 0 0 22 8.2Z"
            fill={`url(#${idPrefix}-gold)`}
          />
          {/* L：實心襯線字、上方襯線、底筆尾端斜切 */}
          <path
            d="M18.9 9.05 21.18 9.05 20.9 9.69 20.4 9.69 19.97 15.68 22.11 15.68 21.54 16.75 18.69 16.75 19.19 9.69 18.69 9.69Z"
            fill={`url(#${idPrefix}-gold)`}
          />
        </g>
        {/* 反光點 */}
        <ellipse cx="24.2" cy="8.6" rx="1.3" ry="0.75" fill="#fff" fillOpacity="0.55" />
      </svg>
      <span
        aria-hidden="true"
        className="hidden items-center font-serif leading-none tracking-[0.16em] text-foreground [text-shadow:0_1px_1px_rgb(0_0_0/0.45)] sm:inline-flex"
      >
        <span className="text-[1.65rem] font-light">L</span>
        <span className="ml-0.5 flex flex-col gap-[3px] text-[0.55rem] font-light">
          <span>EAGUE OF</span>
          <span>
            LEGENDS {/* 字標的 A.S 也用金屬金漸層，與徽章的金色同一套 */}
            <span className="bg-[linear-gradient(180deg,#fff0bd,var(--accent)_55%,#8a5a12)] bg-clip-text font-normal text-transparent [text-shadow:none]">
              A.S
            </span>
          </span>
        </span>
      </span>
      <span className="sr-only">League of Legends A.S</span>
    </span>
  );
}

/**
 * LOL A.S 標誌（使用者提供的兩個概念合成）：
 * - 徽章（使用者選定「C 極簡細線＋B 的 L」）：藍色細眼皮（中央略粗、眼角收尖）＋眼角細線 < > 箭頭（分析之眼），
 *   內含金色細新月雙弧與實心襯線 L（B 版造型、C 版大小，收在新月之內；英雄聯盟意象，簡化自繪，非 Riot 素材）；各層之間刻意留白。
 * - 字標：League of Graphs 式排法——大寫 L 跨兩行，右側疊「EAGUE OF」／「LEGENDS」，接金色「A.S」。
 * 細線語言：線條 1–1.5px；字標用細襯線大寫＋寬字距。
 */
export function Logo() {
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg width="40" height="26" viewBox="0 0 40 26" aria-hidden="true" className="shrink-0">
        {/* 眼皮：細線、中央略粗往眼角收尖 */}
        <path
          d="M7 13C11 6.2 15.4 3.6 20 3.6S29 6.2 33 13C29 7 24.6 4.3 20 4.3S11 7 7 13Z"
          fill="var(--blue-side)"
        />
        <path
          d="M7 13C11 19.8 15.4 22.4 20 22.4S29 19.8 33 13C29 19 24.6 21.7 20 21.7S11 19 7 13Z"
          fill="var(--blue-side)"
        />
        {/* 眼角細線箭頭 < > */}
        <path
          d="M4.6 10 2 13l2.6 3M35.4 10 38 13l-2.6 3"
          fill="none"
          stroke="var(--blue-side)"
          strokeWidth="0.9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* 金色細新月雙弧 */}
        <path
          d="M18 8.2A5.4 5.4 0 0 0 18 17.8 6.6 6.6 0 0 1 18 8.2ZM22 8.2A5.4 5.4 0 0 1 22 17.8 6.6 6.6 0 0 0 22 8.2Z"
          fill="var(--accent)"
        />
        {/* L：B 版造型（實心襯線字、上方襯線、底筆尾端斜切），C 版大小（收在新月之內） */}
        <path
          d="M18.9 9.05 21.18 9.05 20.9 9.69 20.4 9.69 19.97 15.68 22.11 15.68 21.54 16.75 18.69 16.75 19.19 9.69 18.69 9.69Z"
          fill="var(--accent)"
        />
      </svg>
      <span
        aria-hidden="true"
        className="hidden items-center font-serif leading-none tracking-[0.16em] text-foreground sm:inline-flex"
      >
        <span className="text-[1.65rem] font-light">L</span>
        <span className="ml-0.5 flex flex-col gap-[3px] text-[0.55rem] font-light">
          <span>EAGUE OF</span>
          <span>
            LEGENDS <span className="text-accent">A.S</span>
          </span>
        </span>
      </span>
      <span className="sr-only">League of Legends A.S</span>
    </span>
  );
}

/**
 * Wardlight 標誌（使用者 2026-12-02，五種草稿選 B「舉燈的普羅」，取代 ADR-474 的分析之眼）：
 * - 圖示：分頁圖示同一隻 45 度 Poro（魄羅，src/app/icon.svg 的造型縮小、拿掉細節線），右側插一根飾品守衛，
 *   頂端菱形寶石發出黃光；Ward（守衛）＋Light（光）對應 Wardlight。守衛靠在身體旁，手臂藏在毛裡，
 *   只露一隻小手掌握住桿子（同日四種接法選 C，避免手臂和身體的接縫）。自繪簡化，非 Riot 素材。
 * - 字標：League of Graphs 式排法——大寫 L 跨兩行，右側疊「EAGUE OF」／「LEGENDS」，接金色「W.L」（使用者 2026-12-03 加點）。
 * 漸層 id 以 `idPrefix` 開頭（預設 `las`）；同一頁放第二個 Logo 時要給不同前綴，否則瀏覽器會用第一組
 * （例如被隱藏的導覽列裡那組）而讓漸層失效（ADR-485，公開轉會頁頁首用 `lasp`）。
 */
export function Logo({ idPrefix = "las" }: { idPrefix?: string } = {}) {
  const id = (name: string) => `${idPrefix}-${name}`;
  const url = (name: string) => `url(#${id(name)})`;
  return (
    <span className="inline-flex items-center gap-2.5">
      <svg width="34" height="30" viewBox="0 0 34 30" aria-hidden="true" className="shrink-0">
        <defs>
          <radialGradient id={id("fur")} cx="64%" cy="36%" r="72%">
            <stop offset="0%" stopColor="#fffaf0" />
            <stop offset="60%" stopColor="#f0e4cf" />
            <stop offset="100%" stopColor="#cdbb9b" />
          </radialGradient>
          <linearGradient id={id("horn")} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#6b4632" />
            <stop offset="100%" stopColor="#2a1810" />
          </linearGradient>
          {/* 守衛寶石的光：中心近白、往外轉金黃再淡出 */}
          <radialGradient id={id("glow")}>
            <stop offset="0%" stopColor="#fff6c8" />
            <stop offset="35%" stopColor="#ffd25a" stopOpacity="0.9" />
            <stop offset="100%" stopColor="#ffb020" stopOpacity="0" />
          </radialGradient>
          {/* 寶石：亮金→主色→深金，和字標 WL 同一套金色 */}
          <linearGradient id={id("gem")} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fff0bd" />
            <stop offset="50%" stopColor="#ffd25a" />
            <stop offset="100%" stopColor="#c98a1c" />
          </linearGradient>
        </defs>

        {/* 飾品守衛（靠在身體右側）：木桿＋頂端菱形寶石，寶石外一圈黃光；畫在 Poro 之前，桿子下段被毛蓋住 */}
        <circle cx="26.9" cy="7.2" r="6" fill={url("glow")} />
        <path d="M26.9 11.1v14.3" stroke="#5a3a24" strokeWidth="1.4" strokeLinecap="round" />
        <path
          d="M25 4.8 26.9 2.2l1.9 2.6-1.9 4.6Z"
          fill={url("gem")}
          stroke="#fff3c4"
          strokeWidth="0.4"
          strokeLinejoin="round"
        />

        {/* Poro：原圖示 viewBox 2.1 4.46 26.8 26.8，縮放到 26×26 放在 (0, 2) */}
        <g transform="translate(0 2) scale(0.97) translate(-2.1 -4.46)">
          <path
            d="M21.6 8.6c2-1.9 4.9-1.7 6 .4.6 1.1.5 2.3-.1 3.1-.4-1.6-1.6-2.6-3.2-2.6-.9.1-1.7.4-2.3.9Z"
            fill={url("horn")}
          />
          <ellipse cx="9.4" cy="27.4" rx="1.6" ry="1" fill="#3a2418" />
          <ellipse cx="15.6" cy="28.4" rx="1.7" ry="1.05" fill="#3a2418" />
          <ellipse cx="22.4" cy="27.6" rx="1.7" ry="1.05" fill="#3a2418" />
          <path
            d="M27.40 17.60Q29.88 19.15 26.99 20.24Q28.48 22.88 25.79 22.70Q26.99 25.18 23.89 24.81Q24.68 27.11 21.40 26.43Q20.88 29.35 18.51 27.45Q17.95 29.55 15.40 27.80Q14.18 30.22 12.29 27.45Q9.76 28.46 9.40 26.43Q5.54 27.30 6.91 24.81Q3.61 25.00 5.01 22.70Q2.75 22.58 3.81 20.24Q1.52 19.11 3.40 17.60Q1.25 16.47 3.81 14.96Q1.73 13.54 5.01 12.50Q3.49 9.95 6.91 10.39Q6.49 7.68 9.40 8.77Q9.77 6.04 12.29 7.75Q13.47 5.60 15.40 7.40Q18.26 4.99 18.51 7.75Q21.60 6.21 21.40 8.77Q23.79 7.87 23.89 10.39Q26.29 10.12 25.79 12.50Q28.87 13.28 26.99 14.96Q29.73 16.51 27.40 17.60Z"
            fill={url("fur")}
            stroke="#a88d66"
            strokeWidth="0.5"
            strokeLinejoin="round"
          />
          <path
            d="M15.2 9.4C11 7 6.2 8.4 5.4 12.6c-.4 2 .3 3.7 1.6 4.6-.1-2.7 1.4-4.9 4-5.4 1.4-.1 2.6.3 3.6 1Z"
            fill={url("horn")}
          />
          <ellipse cx="15.6" cy="19.8" rx="1.6" ry="0.9" fill="#ff8fa3" fillOpacity="0.45" />
          <ellipse cx="17.4" cy="15.4" rx="2.5" ry="2.9" fill="#16120f" />
          <ellipse cx="24.2" cy="15" rx="1.8" ry="2.5" fill="#16120f" />
          <circle cx="18.3" cy="14.3" r="0.85" fill="#fff" />
          <circle cx="24.8" cy="14" r="0.62" fill="#fff" />
          <path d="M19.2 19.2q2.4 1.6 4.8-.2q-.3 1.4-2.4 1.6q-2.1-.1-2.4-1.4Z" fill="#3a1f1a" />
          <path d="M19.9 19.9l3.3-.3.5 4.4a1.75 1.75 0 0 1-3.5.4Z" fill="#f07890" />
        </g>

        {/* 手掌（使用者 2026-12-02 選 C）：手臂藏在毛裡，只有一隻小手從毛邊探出來握住桿子，沒有肩膀接縫。
            畫在身體之後、守衛桿之後，手掌蓋在桿子前面。 */}
        <path d="M25.3 15.3q.9-.8 1.9-.5" fill="none" stroke="#b39a74" strokeWidth="0.3" />
        <ellipse
          cx="26.9"
          cy="16"
          rx="1.1"
          ry="1"
          fill="#f8efde"
          stroke="#b39a74"
          strokeWidth="0.35"
        />
        <path
          d="M27.2 15.5v1M27.55 15.65v.7"
          stroke="#c9b08a"
          strokeWidth="0.2"
          strokeLinecap="round"
        />
      </svg>
      <span
        aria-hidden="true"
        className="hidden items-center font-serif leading-none tracking-[0.16em] text-foreground [text-shadow:0_1px_1px_rgb(0_0_0/0.45)] sm:inline-flex"
      >
        <span className="text-[1.65rem] font-light">L</span>
        <span className="ml-0.5 flex flex-col gap-[3px] text-[0.55rem] font-light">
          <span>EAGUE OF</span>
          <span>
            LEGENDS {/* 字標的 WL 用金屬金漸層，與守衛寶石的金色同一套 */}
            <span className="bg-[linear-gradient(180deg,#fff0bd,var(--accent)_55%,#8a5a12)] bg-clip-text font-normal text-transparent [text-shadow:none]">
              W.L
            </span>
          </span>
        </span>
      </span>
      <span className="sr-only">League of Legends W.L（Wardlight）</span>
    </span>
  );
}

/**
 * 圖形＋數字的共用元件（UI_DESIGN §9）。
 * 原則：數字永遠以文字呈現（可複製、可被螢幕閱讀器讀出），圖形只是輔助，標記 aria-hidden。
 * 物件圖示用遊戲內圖示（ADR-040，CommunityDragon）；其他圖示為本專案自繪的簡單幾何圖形。
 */
import type { Role } from "@/lib/domain/esports";
import { MIN_SAMPLE } from "@/lib/stats/rates";
import { minimapIcon, scoreboardIcon } from "./game-icons";
import { NoteTip, Tip } from "./tip";
import { Missing } from "@/features/common/missing";

/** 勝率色階（UI_DESIGN 原則 14）：>50% 綠、<50% 紅、=50% 一般文字色；樣本不足灰色。 */
export function rateTone(rate: number | null, games: number, min = MIN_SAMPLE): string {
  if (rate === null || games < min) return "text-muted";
  return probabilityTone(rate);
}

/** 機率／比例的紅綠色（無樣本門檻，例如模型估計勝率、交手勝率）。 */
export function probabilityTone(p: number): string {
  return p > 0.5 ? "text-win" : p < 0.5 ? "text-loss" : "";
}

/** 局數標籤（使用者 2026-11-07：G 改 Games；空間不夠、會跑版的地方才維持 G）。 */
export const gamesLabel = (n: number) => `${n} ${n === 1 ? "Game" : "Games"}`;

export function formatPct(rate: number, digits = 1): string {
  const v = Math.round(rate * 100 * 10 ** digits) / 10 ** digits;
  return `${v}%`;
}

/** 勝率數字（著色）；樣本為 0 顯示「無資料」。 */
export function RateValue({
  rate,
  games,
  min = MIN_SAMPLE,
  className = "",
}: {
  rate: number | null;
  games: number;
  min?: number;
  className?: string;
}) {
  if (rate === null || games === 0) return <NoteTip label="無資料" />;
  return (
    <span
      className={`tabular-nums ${rateTone(rate, games, min)} ${className}`}
      title={games < min ? `樣本不足（${games} 局）` : undefined}
    >
      {formatPct(rate)}
    </span>
  );
}

/**
 * 左右對比條（Sheep 的 Gold／Head to head）。
 * 兩邊皆為 0 或未知時只畫中性底線，不畫成 50:50。
 */
export function SplitBar({
  left,
  right,
  leftClass = "fade-win",
  rightClass = "fade-loss [--fade-dir:to_left]",
  height = "h-1",
}: {
  left: number | null;
  right: number | null;
  leftClass?: string;
  rightClass?: string;
  height?: string;
}) {
  const total = (left ?? 0) + (right ?? 0);
  if (left === null || right === null || total <= 0) {
    return <div aria-hidden="true" className={`${height} rounded-full bg-surface-raised`} />;
  }
  return (
    <div
      aria-hidden="true"
      // 整條都是數據（雙方對拉），所以光直接加在這一層（.mark-glow-layer）。
      className={`mark-track mark-glow-layer flex ${height} gap-0.5 overflow-hidden rounded-full`}
    >
      <span
        className={`motion-grow-x ${leftClass}`}
        style={{ width: `${(left / total) * 100}%` }}
      />
      <span className={`motion-grow-x flex-1 ${rightClass}`} style={{ transformOrigin: "right" }} />
    </div>
  );
}

/**
 * 藍紅方勝率條：左右各一條底軌、中間留空隙當分界，各自由中線往外長到該方勝率（UI_DESIGN 原則：鏡像）。
 * 用陣營色而非紅綠（使用者 2026-11-05：紅綠並排太像聖誕配色，且這裡是陣營不是勝負）；未知時只畫底軌。
 */
export function SideRateBar({ blue, red }: { blue: number | null; red: number | null }) {
  return (
    // 懸停發光（UI 原則 43）：只亮長條本身（.mark-glow-layer 包住長條），底軌不動。
    <span aria-hidden="true" className="mark-track flex h-1 gap-1">
      <span className="flex flex-1 rounded-l-full bg-foreground/10">
        <span
          className="mark-glow-layer flex w-full justify-end"
          style={{ "--mark-color": "var(--blue-side)" } as React.CSSProperties}
        >
          <span
            className="motion-grow-x h-full rounded-l-full bg-blue-side/75"
            style={{ width: `${(blue ?? 0) * 100}%`, transformOrigin: "right" }}
          />
        </span>
      </span>
      <span className="flex flex-1 rounded-r-full bg-foreground/10">
        <span
          className="mark-glow-layer flex w-full"
          style={{ "--mark-color": "var(--red-side)" } as React.CSSProperties}
        >
          <span
            className="motion-grow-x h-full rounded-r-full bg-red-side/75"
            style={{ width: `${(red ?? 0) * 100}%` }}
          />
        </span>
      </span>
    </span>
  );
}

/**
 * 以背景長條表示比例的列（Sheep 英雄池／表現排名）。內容疊在長條上方。
 * 長條由淡到深、末端最深，尾端一道柔和的亮邊當界線（bar-fill，使用者 2026-11-05：不要突兀的一條線）。
 * 滑過該列時長條呼吸發微光（使用者 2026-11-05）：另疊一層同寬的發光層做動畫，
 * 不動長條本身——長條有載入時的長出動畫，換掉 animation 會在滑出時重播。
 */
export function BarRow({
  ratio,
  children,
  className = "",
  // 淺色主題下 surface-raised 在白卡上變成生硬的灰塊（使用者 2026-11-25），改用很淡的前景色。
  barClass = "bg-[light-dark(rgb(0_0_0/0.035),var(--surface-raised))]",
}: {
  ratio: number;
  children: React.ReactNode;
  className?: string;
  barClass?: string;
}) {
  const width = Math.max(0, Math.min(1, ratio)) * 100;
  return (
    <div className={`group/bar relative isolate ${className}`}>
      <span
        aria-hidden="true"
        className={`bar-fill motion-grow-x absolute inset-y-0 left-0 -z-10 ${barClass}`}
        style={{ width: `${width}%` }}
      />
      <span
        aria-hidden="true"
        className="bar-breathe pointer-events-none absolute inset-y-0 left-0 -z-10"
        style={{ width: `${width}%` }}
      />
      {children}
    </div>
  );
}

/** 小型水平比例條（行內使用）。 */
/**
 * 比例條底軌的頭尾刻度（使用者 2026-11-08：比例條要有頭尾細線）：頭端（0）較淡、尾端（滿格）較亮，
 * 滿格時尾端換成長條的顏色。放在 `relative` 的底軌裡；`from` 是長條長出來的那一側。
 * 只用在「單一數值、有底軌」的比例條，雙方對拉、整條填滿的對比條不用。
 */
export function BarTicks({
  from = "left",
  full = false,
  fullClass = "bg-current",
  height = 5,
  head = true,
}: {
  from?: "left" | "right";
  full?: boolean;
  fullClass?: string;
  /** 刻度高度（px）；h-0.5 的條用 5、h-1 的條用 7。 */
  height?: number;
  /** 畫頭端刻度；兩段由中線往外長的條，中線已有間隙，不畫（使用者 2026-11-08：中線疊成兩條）。 */
  head?: boolean;
}) {
  // 圓頭短線，與比例條的圓角一致（使用者 2026-11-08：線條圓弧、刻度直線，要統一）。
  const tick = "absolute top-1/2 w-0.5 -translate-y-1/2 rounded-full";
  return (
    <>
      {head && (
        <span
          aria-hidden="true"
          className={`${tick} ${from === "left" ? "left-0" : "right-0"} bg-foreground/15`}
          style={{ height }}
        />
      )}
      <span
        aria-hidden="true"
        className={`${tick} ${from === "left" ? "right-0" : "left-0"} ${full ? fullClass : "bg-foreground/30"}`}
        style={{ height }}
      />
    </>
  );
}

export function MiniBar({
  ratio,
  className = "bg-foreground/60",
  width = "w-16",
}: {
  ratio: number | null;
  className?: string;
  width?: string;
}) {
  const full = ratio !== null && ratio >= 1;
  // 滿格時尾端刻度改成長條末端的顏色（漸層取末端色：勝綠、敗紅；純色沿用），使用者 2026-11-08。
  const fullTick = className.includes("fade-win")
    ? "bg-win"
    : className.includes("fade-loss")
      ? "bg-loss"
      : className;
  return (
    // 底軌維持原色；頭尾各一條短刻度標出比例條的範圍（尾端＝滿格，頭端較淡），使用者 2026-11-08 選定。
    <span
      aria-hidden="true"
      className={`relative inline-block h-0.5 rounded-full bg-surface-raised ${width}`}
    >
      {ratio !== null && (
        <span
          className={`motion-grow-x block h-0.5 rounded-full ${className}`}
          style={{ width: `${Math.max(0, Math.min(1, ratio)) * 100}%` }}
        />
      )}
      {/* 刻度畫在長條之後（上層）：原本長條的圓頭蓋住頭端刻度中段，只剩上下兩截（使用者 2026-11-12：圖示修好）。 */}
      <BarTicks full={full} fullClass={fullTick} />
    </span>
  );
}

type Result = "W" | "L" | null;

/** 勝負的顏色（CSS 變數）：勝綠、敗紅、未定淡線。 */
export function resultColor(result: Result): string {
  return result === "W" ? "var(--win)" : result === "L" ? "var(--loss)" : "var(--border)";
}

/**
 * 列左側的細色線（全站共用，使用者 2026-11-26：統一成選手頁近期對局的樣式）：1.5px、上下內縮 6px、
 * 兩端漸隱收尖、離邊 3px，相鄰兩列之間留一小段間隙，不會被分隔線切斷。父層要 relative。
 * 用在戰績列（勝負）與進行中的賽程列（紅色）。
 */
export function EdgeLine({ color }: { color: string }) {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute top-1.5 bottom-1.5 left-[3px] w-[1.5px] rounded-full"
      style={{
        background: `linear-gradient(to bottom, transparent, ${color} 30%, ${color} 70%, transparent)`,
      }}
    />
  );
}

/** W／L 字樣（含螢幕閱讀器文字）。 */
export function ResultMark({ result }: { result: Result }) {
  if (result === null) return <Missing className="w-4" />;
  return (
    <span className={`w-4 font-semibold ${result === "W" ? "text-win" : "text-loss"}`}>
      <span aria-hidden="true">{result}</span>
      <span className="sr-only">{result === "W" ? "勝" : "敗"}</span>
    </span>
  );
}

/** W／L 方塊（近期戰績並排用）：中性底、只有字上色（使用者 2026-11-05：減少大面積紅綠）。 */
export function ResultChip({ result }: { result: Result }) {
  const tone =
    result === "W"
      ? "bg-surface-raised text-win"
      : result === "L"
        ? "bg-surface-raised text-loss"
        : "bg-surface-raised text-muted";
  return (
    <span
      className={`inline-flex h-6 w-6 items-center justify-center rounded text-xs font-semibold ${tone}`}
    >
      <span aria-hidden="true">{result ?? <Missing />}</span>
      <span className="sr-only">{result === "W" ? "勝" : result === "L" ? "敗" : "未定"}</span>
    </span>
  );
}

/** 大數字統計格（Sheep Highlights／Team Stats）。 */
export function StatTile({
  label,
  value,
  sub,
  tone = "",
}: {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  tone?: string;
}) {
  return (
    <div className="motion-rise flex flex-col gap-1 p-4">
      <dt className="order-2 text-xs tracking-wide text-muted">{label}</dt>
      <dd className={`order-1 text-2xl font-semibold tabular-nums ${tone}`}>{value}</dd>
      {sub && <dd className="order-3 text-xs text-muted">{sub}</dd>}
    </div>
  );
}

const ROLE_SHORT: Record<Role, string> = {
  top: "TOP",
  jungle: "JGL",
  mid: "MID",
  bot: "BOT",
  support: "SUP",
};

const LANE = "fill-warn";
/** 地圖部分（路線以外）：灰色、半透明，與暗黃色的路線形成明顯明暗對比。 */
const MAP = "fill-muted opacity-50";

/**
 * 位置圖示：遊戲用戶端的官方位置圖示造型（CommunityDragon `rcp-fe-lol-static-assets/svg/position-*.svg`，
 * 16.21，2026-11-04 取得路徑；只引用造型、不重新散布檔案）。
 * 路線本身一律暗黃色、地圖其他部分灰色（UI_DESIGN 原則 20，全站共用）；顏色固定在圖示內，className 只用來調整版面。
 */
const ROLE_SHAPES: Record<string, { map?: string; lane: string; laneIsPolygon?: boolean }> = {
  top: {
    map: "M21,14H14v7h7V14Zm5-3V26L11.014,26l-4,4H30V7.016Z",
    lane: "4 4 4.003 28.045 9 23 9 9 23 9 28.045 4.003 4 4",
    laneIsPolygon: true,
  },
  jungle: {
    lane: "M25,3c-2.128,3.3-5.147,6.851-6.966,11.469A42.373,42.373,0,0,1,20,20a27.7,27.7,0,0,1,1-3C21,12.023,22.856,8.277,25,3ZM13,20c-1.488-4.487-4.76-6.966-9-9,3.868,3.136,4.422,7.52,5,12l3.743,3.312C14.215,27.917,16.527,30.451,17,31c4.555-9.445-3.366-20.8-8-28C11.67,9.573,13.717,13.342,13,20Zm8,5a15.271,15.271,0,0,1,0,2l4-4c0.578-4.48,1.132-8.864,5-12C24.712,13.537,22.134,18.854,21,25Z",
  },
  mid: {
    map: "M30,12.968l-4.008,4L26,26H17l-4,4H30ZM16.979,8L21,4H4V20.977L8,17,8,8h8.981Z",
    lane: "25 4 4 25 4 30 9 30 30 9 30 4 25 4",
    laneIsPolygon: true,
  },
  bot: {
    map: "M13,20h7V13H13v7ZM4,4V26.984l3.955-4L8,8,22.986,8l4-4H4Z",
    lane: "29.997 5.955 25 11 25 25 11 25 5.955 29.997 30 30 29.997 5.955",
    laneIsPolygon: true,
  },
  support: {
    lane: "M26,13c3.535,0,8-4,8-4H23l-3,3,2,7,5-2-3-4h2ZM22,5L20.827,3H13.062L12,5l5,6Zm-5,9-1-1L13,28l4,3,4-3L18,13ZM11,9H0s4.465,4,8,4h2L7,17l5,2,2-7Z",
  },
};

export function RoleIcon({
  role,
  size = 16,
  className = "",
}: {
  role: string;
  size?: number;
  className?: string;
}) {
  // 全部路線（使用者 2026-11-08）：上、中、下三條路線同時亮起，取代星號等通用圖示。
  // 用細線畫（使用者 2026-11-08：實心三條路拼起來太粗，像一個方塊）：上路 L、下路 L、中路斜線。
  if (role === "all") {
    return (
      <svg width={size} height={size} viewBox="0 0 34 34" className={className} aria-hidden="true">
        <path
          d="M6 28V6h22M28 6v22H6M24.5 9.5l-15 15"
          fill="none"
          className="stroke-warn"
          strokeWidth={2.75}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    );
  }
  const shape = ROLE_SHAPES[role];
  return (
    <svg width={size} height={size} viewBox="0 0 34 34" className={className} aria-hidden="true">
      {shape ? (
        <>
          {shape.map && <path d={shape.map} fillRule="evenodd" className={MAP} />}
          {shape.laneIsPolygon ? (
            <polygon points={shape.lane} className={LANE} />
          ) : (
            <path d={shape.lane} fillRule="evenodd" className={LANE} />
          )}
        </>
      ) : (
        <circle cx="17" cy="17" r="10" className={MAP} />
      )}
    </svg>
  );
}

const ROLE_NAMES: Record<string, string> = {
  top: "Top",
  jungle: "Jungle",
  mid: "Mid",
  bot: "Bot",
  support: "Support",
  sub: "替補",
  coach: "教練",
};

/** 路線英文名稱（隊伍、選手頁用，使用者 2026-11-04：Top／Jungle／Mid／Bot／Support）。 */
const ROLE_NAMES_EN: Record<string, string> = {
  top: "Top",
  jungle: "Jungle",
  mid: "Mid",
  bot: "Bot",
  bottom: "Bot",
  support: "Support",
  sub: "Sub",
  coach: "Coach",
};

/** 路線圖示＋滑鼠移上或聚焦時顯示名稱（圖形優先，文字按需出現）。 */
export function RoleBadge({
  role,
  size = 16,
  className = "text-muted",
  mode = "float",
  lang = "zh",
}: {
  role: string;
  size?: number;
  className?: string;
  /** 資料中的圖示用 float；放在按鈕裡用 expand（彈開推開旁邊元素）。 */
  mode?: "expand" | "float";
  /** 名稱語言：隊伍、選手頁用英文。 */
  lang?: "zh" | "en";
}) {
  return (
    <Tip label={roleName(role, lang)} mode={mode}>
      <RoleIcon role={role} size={size} className={className} />
    </Tip>
  );
}

/** 路線名稱（預設中文，例如 mid → 中路；lang="en" 時 Mid）；未知代碼原樣回傳。 */
export function roleName(role: string, lang: "zh" | "en" = "zh"): string {
  return (lang === "en" ? ROLE_NAMES_EN : ROLE_NAMES)[role] ?? role;
}

export function roleShort(role: string): string {
  return role in ROLE_SHORT ? ROLE_SHORT[role as Role] : role.toUpperCase();
}

export type ObjectiveKind =
  "kill" | "tower" | "inhibitor" | "dragon" | "elder" | "herald" | "grubs" | "baron";

/** 物件的遊戲內圖示（擊殺沒有對應圖示，維持自繪）。 */
const OBJECTIVE_IMAGES: Record<Exclude<ObjectiveKind, "kill">, string> = {
  tower: minimapIcon("tower.png"),
  inhibitor: minimapIcon("inhibitor.png"),
  dragon: scoreboardIcon("_dragon.png"),
  elder: scoreboardIcon("_elderdrake.png"),
  herald: scoreboardIcon("_riftherald.png"),
  grubs: minimapIcon("grub.png"),
  baron: scoreboardIcon("_baronnashor.png"),
};

/** 物件圖示：遊戲內圖示；擊殺為自繪雙劍（className 只影響擊殺圖示的顏色）。 */
export function ObjectiveIcon({
  kind,
  size = 18,
  className = "text-muted",
}: {
  kind: ObjectiveKind;
  size?: number;
  className?: string;
}) {
  if (kind === "kill")
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 20 20"
        className={className}
        aria-hidden
        fill="currentColor"
      >
        <path d="M16 2l2 2-9 9-2-2zM5 11l4 4-1.5 1.5-1.5-1-2.5 2.5-1.5-1.5L4.5 14l-1-1.5z" />
      </svg>
    );
  return (
    // eslint-disable-next-line @next/next/no-img-element -- 遊戲小圖示，不經 next/image 最佳化
    <img
      src={OBJECTIVE_IMAGES[kind]}
      alt=""
      aria-hidden
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className="shrink-0"
    />
  );
}

export const OBJECTIVE_LABELS: Record<ObjectiveKind, string> = {
  kill: "擊殺",
  tower: "塔",
  inhibitor: "兵營",
  dragon: "小龍",
  elder: "遠古龍",
  herald: "預示者",
  grubs: "虛空幼蟲",
  baron: "巴龍",
};

/** 圖示＋數字（例如 🗼 9）。 */
export function ObjectiveCount({
  kind,
  value,
  reverse = false,
  dimZero = false,
}: {
  kind: ObjectiveKind;
  value: number | null;
  reverse?: boolean;
  /** 0 調暗，讓有拿到的物件比較顯眼（單局賽後總覽）。 */
  dimZero?: boolean;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 ${reverse ? "flex-row-reverse" : ""} ${dimZero && value === 0 ? "opacity-35" : ""}`}
    >
      <Tip label={OBJECTIVE_LABELS[kind]} mode="float">
        <ObjectiveIcon kind={kind} />
      </Tip>
      <span className="text-base font-semibold tabular-nums">{value ?? <Missing />}</span>
    </span>
  );
}

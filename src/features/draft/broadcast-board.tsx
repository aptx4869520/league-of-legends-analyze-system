"use client";

import { hitRateTone } from "@/lib/stats/metric-tone";
import type { SideHits } from "@/server/services/draft/draft-analysis";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { ChampionHover } from "@/features/catalog/champion-icon";
import { AdaptiveLogo } from "@/features/common/adaptive-logo";
import { CircleCheck, Pencil } from "@/features/common/icons";
import { Tip } from "@/features/common/tip";
import { RoleIcon, BarTicks } from "@/features/common/viz";
import { matchPatchLabel } from "@/lib/catalog/labels";
import { seriesLights } from "@/lib/draft/series-lights";
import type { TimerBarStore } from "@/lib/draft/timer-bar";
import type { Role } from "@/lib/domain/esports";
import {
  seriesBanByRole,
  slotKey,
  SLOT_COUNT,
  type SlotKey,
  type Slots,
} from "@/lib/draft/simulator";
import type { SimChampion } from "./bp-simulator";
import { Missing, orMissing } from "@/features/common/missing";

type Side = "blue" | "red";

/**
 * 轉播的計時條（使用者 2026-11-07）：長度直接讀自畫面，所以暫停時也跟著停，不是自己倒數。
 * 兩端往中線縮、顏色是輪到的那方。取樣間隔之間用等速過渡補滿；回填時一次順順地拉滿；只有第一次出現直接顯示。
 */
export function BroadcastTimerBar({ store }: { store: TimerBarStore }) {
  const bar = useSyncExternalStore(store.subscribe, store.get, () => null);
  return (
    <div aria-hidden="true" data-exit="center" className="h-full">
      {bar && (
        <div
          className={`bp-timer-bar ${bar.instant ? "bp-timer-bar-instant" : ""} ${bar.urgent ? "bp-timer-bar-urgent" : ""} ${bar.refilling ? "bp-timer-bar-refill" : ""} ${bar.ending ? "bp-timer-bar-ending" : ""}`}
          style={
            {
              // 換位階段（選完後換位置、換符文）的條：亮青，和藍方色分得開（ADR-289）。
              "--tone-color":
                bar.side === "swap"
                  ? "var(--swap-bar)"
                  : bar.side === "blue"
                    ? "var(--blue-side)"
                    : "var(--red-side)",
              transform: `scaleX(${bar.ratio})`,
              opacity: bar.visible ? 1 : 0,
            } as React.CSSProperties
          }
        />
      )}
    </div>
  );
}

/**
 * 轉播樣式的 BP 格子（使用者 2026-11-06）：讀取轉播畫面時取代手動排列的介面，版面比照 LCK 轉播——
 * 隊名在上；禁用一排小圖示（3＋2，對應第一、二輪禁用）；選用為五張直式原畫卡片；藍左紅右、選用卡片雙方都由左到右（比照轉播，不鏡像）。
 * 只顯示、不編輯（辨識錯誤時關閉讀取回到手動模式修正）。隊名仍可輸入（預測要用隊伍代碼查名單）。
 */
export function BroadcastBoard({
  slots,
  byId,
  names,
  onRename,
  active,
  timer,
  roles,
  confirmed,
  top,
  center,
  readOnly = false,
}: {
  slots: Slots;
  byId: ReadonlyMap<string, SimChampion>;
  names: { blue: string; red: string };
  onRename?: (side: Side, name: string) => void;
  /** 目前輪到的格子（呼吸光）。 */
  active: SlotKey | null;
  /** 讀轉播時的計時條，放在禁用列與選用卡片之間。 */
  timer?: React.ReactNode;
  /** 每個選用格的位置（換位確認前依英雄推測）。 */
  roles: Record<Side, readonly Role[]>;
  /** 位置是否已由換位確認；未確認時位置圖示淡一點，表示推測。 */
  confirmed: Record<Side, boolean>;
  /** 中間面板上段（與隊名＋禁用列同一列）：Series Ban，多排時整列自動長高。 */
  top?: React.ReactNode;
  /** 中間面板下段（與選用卡片同一列）：比賽資訊。 */
  center: React.ReactNode;
  /** 系列賽頁的 BP 紀錄：隊名只顯示、不能改。 */
  readOnly?: boolean;
}) {
  const champ = (key: SlotKey) => {
    const id = slots[key];
    return id ? byId.get(id) : undefined;
  };
  const all = Array.from({ length: SLOT_COUNT }, (_, i) => i);
  const anyPick = (["blue", "red"] as const).some((side) =>
    all.some((i) => slots[slotKey(side, "pick", i)]),
  );
  useEffect(() => {
    if (!anyPick) shownPicks.clear();
  }, [anyPick]);
  // 上層：隊名＋禁用列。
  const header = (side: Side) => {
    const red = side === "red";
    return (
      // 靠下對齊：中間 Series Ban 變多讓這一列長高時，禁用列仍緊貼選用卡片，多出的空間留在隊名上方。
      <div
        data-exit={red ? "right" : "left"}
        className={`min-w-0 space-y-3 self-end lg:row-start-1 ${red ? "text-right lg:col-start-3" : "lg:col-start-1"}`}
      >
        {/* 整個區塊只標一次 Ban · Pick（使用者 2026-11-07）：小方格與大卡片的形狀已經分得出來。 */}
        <div className={`bp-heading ${red ? "bp-heading-end" : ""}`}>
          {readOnly ? (
            <p className={`bp-enter bp-team ${red ? "text-red-side" : "text-blue-side"}`}>
              {names[side]}
            </p>
          ) : (
            <TeamNameInput
              side={side}
              value={names[side]}
              onChange={(name) => onRename?.(side, name)}
            />
          )}
          <span className="bp-label shrink-0 opacity-70">Ban · Pick</span>
        </div>
        <div className={`flex items-center gap-3 ${red ? "flex-row-reverse" : ""}`}>
          {/* 3＋2：第一輪與第二輪禁用之間留空隙，和轉播畫面一樣。 */}
          {[
            [0, 1, 2],
            [3, 4],
          ].map((group, g) => (
            <ul key={g} className={`flex gap-1 ${red ? "flex-row-reverse" : ""}`}>
              {group.map((i) => {
                const key = slotKey(side, "ban", i);
                return (
                  <BanCell
                    key={i}
                    champion={champ(key)}
                    active={key === active}
                    index={i}
                    side={side}
                    label={`${red ? "紅方" : "藍方"}禁用 ${i + 1}`}
                  />
                );
              })}
            </ul>
          ))}
        </div>
      </div>
    );
  };
  // 下層：五張選用卡片，雙方都由左到右（使用者 2026-11-07：轉播沒有鏡像，第一格在最左）。
  const picks = (side: Side) => {
    const red = side === "red";
    return (
      <ul
        data-exit={red ? "right" : "left"}
        aria-label={red ? "紅方選用" : "藍方選用"}
        className={`grid min-w-0 grid-cols-5 grid-rows-[1fr] gap-1.5 lg:row-start-2 ${red ? "lg:col-start-3" : "lg:col-start-1"}`}
      >
        {all.map((i) => {
          const key = slotKey(side, "pick", i);
          return (
            <PickCard
              key={i}
              champion={champ(key)}
              active={key === active}
              role={roles[side][i]}
              guessed={!confirmed[side]}
              side={side}
              index={i}
              label={`${red ? "紅方" : "藍方"}選用 ${i + 1}`}
            />
          );
        })}
      </ul>
    );
  };
  // 兩層格線：上層＝雙方隊名＋禁用、下層＝雙方選用卡片。中間面板跨兩層並用 subgrid 沿用外層列高：
  // 上段 Series Ban 和禁用列同一列（變多時整列往下長，不縮小圖示），下段比賽資訊和卡片同高
  //（使用者 2026-11-06：Series Ban 放上方對齊禁用、自適應往下長、局數放底部）。
  return (
    <div
      className={`@container grid gap-x-6 lg:grid-cols-[minmax(0,1fr)_17rem_minmax(0,1fr)] ${timer ? "gap-y-6" : "gap-y-3"}`}
    >
      {/* 讀取條比照轉播：在禁用列與選用卡片之間，橫跨整個看板（使用者 2026-11-07）。
          間隙加大到 24px，和卡片上緣的線分開（做法 C）；疊在第二列上緣再往上移到間隙正中間（(24 + 3) ÷ 2 = 13.5px），不佔位。 */}
      {timer && (
        <div className="pointer-events-none relative z-10 order-first h-[3px] lg:order-none lg:col-span-3 lg:col-start-1 lg:row-start-2 lg:-translate-y-[13.5px] lg:self-start">
          {timer}
        </div>
      )}
      {header("blue")}
      {header("red")}
      {picks("blue")}
      {/* 中間拆成上下兩塊（使用者 2026-11-07）：Series Ban 是整個系列賽的紀錄、下面是這一局，讀取條從兩塊之間穿過。
          第一局沒有 Series Ban 時上面那塊不佔位（empty:hidden），讀取條的位置仍然一樣。
          看板夠寬時橫跨整列，放在兩隊 Ban 位中間（比照轉播，每路固定兩列，高度不隨局數變）；疊在隊名那一列上，所以滑鼠事件只留給內容。
          看板寬度而不是視窗寬度：系列賽頁有側欄，視窗 1280 時看板只有約 950px，放不下就留在中間欄換行。 */}
      <div
        data-exit="center"
        className="bp-enter pointer-events-none flex min-w-0 items-end justify-center empty:hidden lg:col-start-2 lg:row-start-1 @min-[72rem]:col-span-3 @min-[72rem]:col-start-1"
        style={{ "--i": 3 } as React.CSSProperties}
      >
        {top}
      </div>
      <div
        data-exit="center"
        className="bp-enter flex min-w-0 rounded-xl bg-surface/60 p-3 lg:col-start-2 lg:row-start-2"
        style={{ "--i": 3 } as React.CSSProperties}
      >
        {center}
      </div>
      {picks("red")}
    </div>
  );
}

/** 立體光感的疊層（比照英雄個人頁頭像 LitImage，使用者 2026-11-06）：放在 .icon-lit 裡、底圖之後；.bp-lit 讓它懸停才出現。 */
function LitLayers({
  src,
  position,
  zoom,
}: {
  src: string;
  position?: string;
  zoom?: { transform: string; transformOrigin: string };
}) {
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- 同一張圖的亮部疊層，純裝飾 */}
      <img
        src={src}
        alt=""
        aria-hidden="true"
        className="icon-lit-bloom"
        style={{ ...(position ? { objectPosition: position } : {}), ...zoom }}
        onError={(e) => (e.currentTarget.style.display = "none")}
      />
      <span aria-hidden="true" className="icon-lit-shade" />
    </>
  );
}

/**
 * 懸停的英雄名稱卡（使用者 2026-11-06，取代瀏覽器原生 title）：頭像＋名稱＋陣營與動作。
 * 透明一層鋪滿格子來觸發；用 Tip 掛在 body，不會被卡片的圓角裁切。
 */
function ChampionNameTip({
  champion,
  side,
  action,
}: {
  champion: SimChampion;
  side: Side;
  action: "Pick" | "Ban";
}) {
  return (
    <Tip
      mode="float"
      label={champion.name}
      side={action === "Pick" ? "bottom" : "top"}
      className="!absolute inset-0 z-[3]"
      card={
        <span className="flex items-center gap-2.5 py-0.5">
          {/* eslint-disable-next-line @next/next/no-img-element -- Data Dragon 小圖示 */}
          <img src={champion.image} alt="" width={36} height={36} className="size-9 rounded-md" />
          <span className="flex flex-col pr-1">
            <span className="text-sm font-semibold whitespace-nowrap">{champion.name}</span>
            <span className="text-[11px] whitespace-nowrap text-muted">
              <span className={side === "blue" ? "text-blue-side" : "text-red-side"}>
                {side === "blue" ? "Blue" : "Red"}
              </span>
              {" · "}
              {action}
            </span>
          </span>
        </span>
      }
    >
      <span />
    </Tip>
  );
}

function BanCell({
  champion,
  active,
  index,
  side,
  label,
}: {
  champion: SimChampion | undefined;
  active: boolean;
  index: number;
  side: Side;
  label: string;
}) {
  return (
    <li
      aria-label={`${label}${champion ? `：${champion.name}` : ""}`}
      className="bp-enter relative size-13 overflow-hidden rounded-md bg-surface ring-1 ring-white/6 ring-inset"
      style={{ "--i": index } as React.CSSProperties}
    >
      {champion && (
        <>
          {/* 壓暗與顯現放在外層，光感疊層才會一起變暗、一起出現。 */}
          <span key={champion.id} className="icon-lit bp-lit bp-reveal bp-banned size-13">
            {/* eslint-disable-next-line @next/next/no-img-element -- Data Dragon 小圖示 */}
            <img src={champion.image} alt="" width={52} height={52} className="size-13" />
            <LitLayers src={champion.image} />
          </span>
          <span aria-hidden="true" className="bp-ban-slash" />
          <ChampionNameTip champion={champion} side={side} action="Ban" />
        </>
      )}
      {/* 輪到的格子：這層一直都在，換格時淡入淡出，呼吸也不會從頭開始（ADR-150）。 */}
      <span
        aria-hidden="true"
        className={`bp-slot-glow ${active ? "is-on" : ""} ${side === "red" ? "[--glow-color:var(--red-side)]" : "[--glow-color:var(--blue-side)]"}`}
      />
    </li>
  );
}

/**
 * 這一局已經顯示過的選用英雄（記在元件外，讀轉播時看板會整個重建）。換位時卡片以英雄為 key 重建，
 * 原本每次都從透明淡入，兩張卡會一起閃掉（使用者 2026-11-09：換位時其他角色消失一下）；
 * 只有第一次出現的英雄才淡入，換過去的直接顯示。看板沒有任何選用（新的一局）時清空。
 */
const shownPicks = new Set<string>();

function PickArt({ champion }: { champion: SimChampion }) {
  // 只在掛載時判斷一次：之後重繪也不會中途拿掉動畫。
  const [fresh] = useState(() => !shownPicks.has(champion.id));
  useEffect(() => {
    shownPicks.add(champion.id);
  }, [champion.id]);
  return (
    // .icon-lit 預設 relative，這裡要鋪滿卡片，所以用 inline style 蓋過。
    <span
      className={`icon-lit bp-lit ${fresh ? "bp-reveal" : ""}`}
      style={{ position: "absolute", inset: 0, borderRadius: "inherit" }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- Data Dragon 直式原畫（本機快取） */}
      <img
        src={champion.loading}
        alt=""
        className="absolute inset-0 h-full w-full object-cover"
        style={{ objectPosition: champion.loadingPosition, ...champion.loadingZoom }}
      />
      <LitLayers
        src={champion.loading}
        position={champion.loadingPosition}
        zoom={champion.loadingZoom}
      />
    </span>
  );
}

function PickCard({
  champion,
  active,
  role,
  guessed,
  side,
  index,
  label,
}: {
  champion: SimChampion | undefined;
  active: boolean;
  role: string;
  /** 位置是推測的（換位前）：圖示淡一點。 */
  guessed: boolean;
  side: Side;
  index: number;
  label: string;
}) {
  return (
    <li
      aria-label={`${label}${champion ? `：${champion.name}` : ""}`}
      className="bp-enter relative overflow-hidden rounded-lg bg-gradient-to-b from-surface-raised/50 to-surface"
      style={{ "--i": index + 5 } as React.CSSProperties}
    >
      {/* 撐出基本比例；中間面板比較高時（LIVE 頁較窄）卡片跟著撐高，底部切齊，原畫自動裁切。 */}
      <span aria-hidden="true" className="block aspect-[308/560]" />
      {champion ? (
        <>
          <PickArt key={champion.id} champion={champion} />
          {/* 外側邊緣收暗（使用者 2026-11-09：輕微、過渡範圍拉長）：藍方在卡片左緣、紅方在右緣，和中間的資訊板鏡像。 */}
          <span
            aria-hidden="true"
            className={`pointer-events-none absolute inset-y-0 z-[1] w-1/4 from-black/55 via-black/15 via-50% to-transparent ${
              side === "red" ? "right-0 bg-linear-to-l" : "left-0 bg-linear-to-r"
            }`}
          />
          <ChampionNameTip champion={champion} side={side} action="Pick" />
          {/* 不放英雄名，名稱在懸停；位置圖示白色、不加底，下緣的收暗由陣營色暈染負責（使用者 2026-11-06）。 */}
          <span className="absolute bottom-1.5 left-1/2 z-[2] flex -translate-x-1/2 items-center justify-center">
            <span className={`bp-role-white ${guessed ? "opacity-70" : ""}`}>
              <RoleIcon role={role} size={14} />
            </span>
          </span>
        </>
      ) : (
        <span className="absolute inset-0 z-[2] flex items-center justify-center">
          <span className={`bp-role-white ${guessed ? "opacity-35" : "opacity-60"}`}>
            <RoleIcon role={role} size={18} />
          </span>
        </span>
      )}
      {/* 陣營標示：上緣細線＋底部暈染，一眼分出藍紅（使用者 2026-11-06）。 */}
      <span
        aria-hidden="true"
        className={`bp-card-tone ${champion ? "" : "bp-card-tone-empty"}`}
        style={
          {
            "--tone-color": side === "blue" ? "var(--blue-side)" : "var(--red-side)",
          } as React.CSSProperties
        }
      />
      {/* 輪到的格子：這層一直都在，換格時淡入淡出，呼吸也不會從頭開始（ADR-150）。 */}
      <span
        aria-hidden="true"
        className={`bp-slot-glow ${active ? "is-on" : ""} ${side === "red" ? "[--glow-color:var(--red-side)]" : "[--glow-color:var(--blue-side)]"}`}
      />
    </li>
  );
}

/** Logo 當按鈕：懸停放大變亮、按下回彈；不畫邊框與底色（UI_DESIGN 原則）。 */
const LOGO_LINK =
  "flex items-center justify-center rounded-sm transition-[scale,filter] duration-200 hover:scale-110 hover:brightness-125 focus-visible:scale-110 focus-visible:brightness-125 focus-visible:outline-none active:scale-95";

/**
 * 轉播模式下層中間的比賽資訊板（使用者 2026-11-06，比照轉播畫面中間那塊）：系列賽比分、第幾局、
 * 藍紅方與先手、雙方 Logo 與隊名、版本。與選用卡片同高。
 */
export function MatchInfo({
  game,
  bestOf,
  wins,
  first,
  names,
  logos,
  patch,
  competitionLogo = null,
  acting = null,
  teamIds = { blue: null, red: null },
  competitionId = null,
  newTab = false,
  lineupConfirmed = false,
}: {
  game: number;
  /** 直播資料的 BO 幾；不是直播時為 null（只顯示局數，沒有比分）。 */
  bestOf: number | null;
  wins: { blue: number; red: number } | null;
  /** 先手方；不確定時為 null（不顯示 1st Pick）。 */
  first: Side | null;
  names: { blue: string; red: string };
  logos: { blue: string | null; red: string | null };
  patch: string | null;
  /** 目前賽事的 Logo；沒有時中間只留箭頭。 */
  competitionLogo?: string | null;
  /** 輪到哪一方，箭頭朝向那一邊；紀錄或 BP 已結束時為 null（不顯示箭頭）。 */
  acting?: Side | null;
  /** 兩隊的隊伍 ID；有才把 Logo 變成隊伍頁連結（隊名沒對到資料庫時就只是圖）。 */
  teamIds?: { blue: string | null; red: string | null };
  /** 賽事 ID；有才把賽事 Logo 變成賽事頁連結。 */
  competitionId?: string | null;
  /** 讀取轉播時開新分頁：在原分頁換頁會中斷畫面分享，辨識就停了。 */
  newTab?: boolean;
  /** 選用與路線已用開賽資料校正（ADR-126）。 */
  lineupConfirmed?: boolean;
}) {
  const external = newTab ? { target: "_blank", rel: "noopener noreferrer" } : {};
  const need = bestOf ? Math.ceil(bestOf / 2) : 0;
  const lights = need > 0 && wins ? seriesLights(wins, need) : null;
  // 比分格一律留這一行的高度（沒有直播資料時空著），資料進來時版面不跳動。
  const score = (side: Side) =>
    lights && wins ? (
      <span
        role="img"
        aria-label={`${names[side]} ${wins[side]} 勝${lights.matchPoint[side] ? "，賽點" : ""}`}
        style={{ "--pips": need } as React.CSSProperties}
        className={`flex gap-1.5 ${side === "red" ? "bp-pips-red flex-row-reverse text-red-side" : "text-blue-side"} ${lights.finished ? "" : "bp-pips-live"} ${wins[side] >= need ? "bp-pips-won" : ""}`}
      >
        {Array.from({ length: need }, (_, i) => (
          <span
            key={i}
            style={{ "--pip": i } as React.CSSProperties}
            className={`bp-pip ${side === "red" ? "bp-pip-red" : ""} ${i < wins[side] ? "bp-pip-on" : ""} ${lights.matchPoint[side] && i === wins[side] ? "bp-pip-next" : ""}`}
          />
        ))}
      </span>
    ) : (
      <span className="h-2.5" />
    );
  const logo = (side: Side) => {
    const mark = logos[side] ? (
      <AdaptiveLogo src={logos[side]!} size={44} lit />
    ) : (
      <span
        className={`text-2xl font-black ${side === "blue" ? "text-blue-side" : "text-red-side"}`}
      >
        {names[side].slice(0, 1)}
      </span>
    );
    const id = teamIds[side];
    return id ? (
      <Link
        href={`/teams/${id}`}
        aria-label={`${names[side]}：隊伍頁`}
        {...external}
        className={`${LOGO_LINK} size-12`}
      >
        {mark}
      </Link>
    ) : (
      <span className="flex size-12 items-center justify-center">{mark}</span>
    );
  };
  const label = (side: Side) => (
    <span className="flex min-w-0 max-w-full flex-col items-center gap-1.5">
      <span className="max-w-full truncate text-base font-bold tracking-[0.12em] uppercase">
        {names[side]}
      </span>
      <span className="bp-label flex flex-col items-center">
        <span className={side === "blue" ? "text-blue-side" : "text-red-side"}>
          {side === "blue" ? "Blue Side" : "Red Side"}
        </span>
        {first === side && <span className="text-accent">1st Pick</span>}
      </span>
    </span>
  );
  return (
    <section
      aria-label="比賽資訊"
      className="flex w-full flex-col justify-between gap-3 text-center"
    >
      {/* 三欄同一組欄線：比分格與 Logo 置中在同一條中線上（使用者 2026-11-06），箭頭和隊伍 Logo 同一列。 */}
      <div className="grid grid-cols-[minmax(0,1fr)_2.5rem_minmax(0,1fr)] items-center justify-items-center gap-x-1 gap-y-2.5">
        <span className="flex h-2.5 items-center">{score("blue")}</span>
        <span />
        <span className="flex h-2.5 items-center">{score("red")}</span>
        {logo("blue")}
        {/* 只有一個箭頭、用旋轉換方向：換邊時轉過去，看得出輪到另一方。 */}
        <span className="flex size-10 items-center justify-center">
          {acting && (
            <svg
              width={14}
              height={14}
              viewBox="0 0 14 14"
              role="img"
              aria-label={`輪到${names[acting]}`}
              className={`transition-[rotate,color] duration-300 ${acting === "blue" ? "rotate-180 text-blue-side" : "text-red-side"}`}
            >
              <path d="M3 1.5 12 7 3 12.5Z" fill="currentColor" />
            </svg>
          )}
        </span>
        {logo("red")}
        <span className="self-start">{label("blue")}</span>
        {/* 賽事 Logo 放中間欄、靠近下方的局數（使用者 2026-11-06）：這格本來就空著，不會撐高面板和兩側卡片。 */}
        <span className="flex self-end">
          {competitionLogo &&
            (competitionId ? (
              <Link
                href={`/competitions/${competitionId}`}
                aria-label="賽事頁"
                {...external}
                className={LOGO_LINK}
              >
                <AdaptiveLogo src={competitionLogo} size={32} lit />
              </Link>
            ) : (
              <AdaptiveLogo src={competitionLogo} size={32} lit />
            ))}
        </span>
        <span className="self-start">{label("red")}</span>
      </div>
      {/* 這一局的基本資料放底部（使用者 2026-11-06）。 */}
      {/* 比賽進度一行、版本（次要資訊）較淡放下一行（使用者 2026-11-06）。 */}
      <div className="space-y-0.5 tabular-nums">
        <p className="bp-label">
          G{game}
          {bestOf ? ` · Bo${bestOf}` : ""}
        </p>
        {/* 直播版本號很長（16.20.826.3891），只顯示前兩段。 */}
        {/* 陣容確認改成版本後面的勾勾（使用者 2026-11-09：多一行「Lineup confirmed」會把面板撐高，
            選完後兩側卡片跟著跳一下變大）。圖示不佔新的一行，說明在懸停。 */}
        {(patch || lineupConfirmed) && (
          <p className="flex items-center justify-center gap-1.5">
            {patch && <span className="bp-label opacity-60">Patch {matchPatchLabel(patch)}</span>}
            {lineupConfirmed && (
              <Tip
                label="Lineup confirmed：英雄與路線已用官方開賽資料校正；禁用仍來自畫面辨識"
                mode="float"
                focusable
              >
                <CircleCheck size={11} aria-hidden="true" className="text-win/80" />
                <span className="sr-only">陣容已確認</span>
              </Tip>
            )}
          </p>
        )}
      </div>
    </section>
  );
}

/**
 * 可修改的隊名（使用者 2026-11-07：看不出來能改）：鉛筆一直淡淡顯示，懸停變亮；點鉛筆或隊名都能改，
 * 聚焦時全選，直接輸入就換掉。鉛筆放在靠中線那側，紅方鏡像。
 */
export function TeamNameInput({
  side,
  value,
  onChange,
}: {
  side: Side;
  value: string;
  onChange: (name: string) => void;
}) {
  const red = side === "red";
  return (
    <Tip
      label="點擊修改隊名。輸入隊伍代碼（例如 GEN、BLG）才會用到名單、英雄池與隊伍習慣。"
      mode="float"
      align={red ? "right" : "left"}
      className="min-w-0"
    >
      <label
        className={`group/name flex min-w-0 cursor-text items-center gap-1.5 ${red ? "flex-row-reverse" : ""}`}
      >
        <input
          value={value}
          maxLength={20}
          onChange={(e) => onChange(e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
          aria-label={`${red ? "紅方" : "藍方"}隊名`}
          list="bp-teams"
          className={`bp-enter bp-team max-w-full min-w-8 cursor-text bg-transparent transition-[filter] duration-200 [field-sizing:content] group-hover/name:brightness-125 focus:outline-none ${red ? "text-right text-red-side" : "text-blue-side"}`}
        />
        <Pencil
          size={12}
          aria-hidden="true"
          className="shrink-0 text-muted opacity-50 transition-opacity duration-200 group-focus-within/name:opacity-0 group-hover/name:opacity-100"
        />
      </label>
    </Tip>
  );
}

/** 驚喜手的門檻（ADR-238）：實際英雄不在預測前 10 名，或系統給的機率低於 3%。 */
const SURPRISE_RANK = 10;
const SURPRISE_P = 0.03;

/**
 * 這場 BP 的可預測度（ADR-238，取代 ADR-138 的系統自評）：每隊實際禁選落在當下預測前 5 名的比例，
 * 回答「哪隊比較好猜」；下面列出驚喜手（系統沒料到的禁選），通常就是這場 BP 的看點。
 * 單局手數少，看不出系統有沒有進步，那件事在 Analysis 頁的 Skill vs Meta。勝率與陣容評分在下方的 Draft Score、Draft Win。
 */
export function PredictionHits({
  hits,
  names,
  byId,
}: {
  hits: Record<Side, SideHits>;
  names: { blue: string; red: string };
  byId?: ReadonlyMap<string, SimChampion>;
}) {
  const surprises = (side: Side) =>
    (hits[side].steps ?? [])
      .filter((s) => s.rank === null || s.rank > SURPRISE_RANK || (s.probability ?? 0) < SURPRISE_P)
      .sort((a, b) => (a.probability ?? 0) - (b.probability ?? 0))
      .slice(0, 4);
  const surprise = { blue: surprises("blue"), red: surprises("red") };
  const hasSteps = !!(hits.blue.steps || hits.red.steps);
  const rate = (c: { hit: number; total: number }) => (c.total > 0 ? c.hit / c.total : null);
  const overall = (side: Side) => {
    const { pick, ban } = hits[side];
    return rate({ hit: pick.hit + ban.hit, total: pick.total + ban.total });
  };
  const text = (v: number | null) => (v === null ? "–" : `${Math.round(v * 100)}%`);
  const all = (type: "pick" | "ban") => ({
    hit: hits.blue[type].hit + hits.red[type].hit,
    total: hits.blue[type].total + hits.red[type].total,
  });
  const detail = (side: Side) =>
    `${names[side]} 禁用 ${hits[side].ban.hit}／${hits[side].ban.total}、選用 ${hits[side].pick.hit}／${hits[side].pick.total}`;
  const [blue, red] = [overall("blue"), overall("red")];
  const bar = (side: Side, v: number | null) => (
    <span
      className={`relative flex h-0.5 flex-1 rounded-full bg-surface-raised ${side === "blue" ? "justify-end" : ""}`}
    >
      {/* 命中率 0–100%，由中線往外長；頭尾刻度標出範圍（使用者 2026-11-08）。 */}
      {/* 只畫外側尾端：兩段在中線相接，頭端刻度會疊成兩條（同對位條）。 */}
      <BarTicks
        from={side === "blue" ? "right" : "left"}
        head={false}
        full={(v ?? 0) >= 1}
        fullClass={side === "blue" ? "bg-blue-side" : "bg-red-side"}
      />
      <span
        className={`rounded-full ${side === "blue" ? "bg-blue-side" : "bg-red-side"}`}
        style={{ width: `${(v ?? 0) * 100}%` }}
      />
    </span>
  );
  const row = (label: string, type: "ban" | "pick") => (
    <>
      <span className="text-xs leading-tight text-muted tabular-nums">
        {orMissing(text(rate(hits.blue[type])))}
      </span>
      <span className="bp-label whitespace-nowrap opacity-70">{label}</span>
      <span className="text-xs leading-tight text-muted tabular-nums">
        {orMissing(text(rate(hits.red[type])))}
      </span>
    </>
  );
  return (
    <Tip
      label={`可預測度：實際禁選落在系統當下預測前 5 名的比例，越高代表這隊越照版本與習慣出手。${detail("blue")}。${detail("red")}。雙方合計禁用 ${text(rate(all("ban")))}、選用 ${text(rate(all("pick")))}。下面是驚喜手：不在預測前 ${SURPRISE_RANK} 名、或系統給的機率低於 ${Math.round(SURPRISE_P * 100)}%，數字是當時的機率。可預測度低可能是隊伍出奇招，也可能是系統沒學好；看系統有沒有進步請看 Analysis 頁的 Skill vs Meta。`}
      mode="float"
      className="w-full justify-center"
    >
      <span
        style={{ "--side-from": "0" } as React.CSSProperties}
        className="bp-side-in grid w-[15.5rem] max-w-full grid-cols-[3rem_minmax(0,1fr)_3rem] items-center justify-items-center gap-x-2 gap-y-1"
      >
        <span
          className={`text-base leading-tight tabular-nums ${hitRateTone(blue)} ${(blue ?? 0) >= (red ?? 0) ? "font-bold" : ""}`}
        >
          {orMissing(text(blue))}
        </span>
        <span className="flex w-full min-w-0 flex-col items-center gap-1">
          <span className="bp-label whitespace-nowrap opacity-70">Predictability</span>
          <span aria-hidden="true" className="flex w-full gap-0.5">
            {bar("blue", blue)}
            {bar("red", red)}
          </span>
        </span>
        <span
          className={`text-base leading-tight tabular-nums ${hitRateTone(red)} ${(red ?? 0) >= (blue ?? 0) ? "font-bold" : ""}`}
        >
          {orMissing(text(red))}
        </span>
        {row("Ban", "ban")}
        {row("Pick", "pick")}
        {hasSteps && (
          // 驚喜手獨立一列、橫跨三欄：兩側欄只有 3rem，放不下 4 個頭像。
          // 頭像＋機率整組對齊標籤中線（使用者 2026-11-09：英雄和機率要置中）。
          <span className="col-span-3 mt-1 grid w-full grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-x-2">
            <span className="flex justify-end">
              <SurpriseList side="blue" steps={surprise.blue} byId={byId} />
            </span>
            <span className="bp-label whitespace-nowrap opacity-70">Surprise</span>
            <span className="flex justify-start">
              <SurpriseList side="red" steps={surprise.red} byId={byId} />
            </span>
          </span>
        )}
      </span>
    </Tip>
  );
}

/**
 * 驚喜手（ADR-238）：系統沒料到的禁選，頭像下方是當時的機率；藍方由右往左、紅方由左往右排（往中線靠，左右鏡像）。
 * 沒有時顯示淡色「–」。
 */
function SurpriseList({
  side,
  steps,
  byId,
}: {
  side: Side;
  steps: NonNullable<SideHits["steps"]>;
  byId?: ReadonlyMap<string, SimChampion>;
}) {
  if (steps.length === 0) return <Missing className="text-xs opacity-50" />;
  return (
    <span className={`flex gap-1 ${side === "blue" ? "flex-row-reverse" : ""}`}>
      {steps.map((s) => {
        const c = byId?.get(s.championId);
        const p =
          s.probability === null
            ? "–"
            : s.probability < 0.01
              ? "<1%"
              : `${Math.round(s.probability * 100)}%`;
        return (
          <span key={`${s.type}-${s.championId}`} className="flex flex-col items-center gap-0.5">
            {c ? (
              // eslint-disable-next-line @next/next/no-img-element -- Data Dragon 英雄頭像
              <img
                src={c.image}
                alt={`${c.name}（${s.type === "ban" ? "禁用" : "選用"}）`}
                width={18}
                height={18}
                className={`size-4.5 rounded ${s.type === "ban" ? "opacity-60 grayscale" : ""}`}
              />
            ) : (
              <span className="size-4.5 rounded bg-surface-raised" />
            )}
            <span className="text-[0.5625rem] leading-none text-muted tabular-nums">
              {orMissing(p)}
            </span>
          </span>
        );
      })}
    </span>
  );
}

/**
 * 中間面板上段：Series Ban（Fearless 前幾局用過的英雄），與禁用列同一列。圖示固定 20px，變多時往下長
 * （不縮小，認得出來才有用）；第 1 局沒有時顯示淡色「–」，看得出是「目前沒有」。
 * 依路線分五欄（使用者 2026-11-06）：路線圖示只在欄頂放一次，不在每隻英雄上重複、也不遮臉；
 * 每欄兩格，同一列是同一局的雙方。位置未確認時為推算。
 * 面板內寬 248px：5 欄 42px 加 4 個 8px 間距共 242px，頭像或間距再加大會超框。
 */
export function SeriesBan({
  teams,
  byId,
}: {
  /** 前幾局各隊的選用；第 1 局或不是 Fearless 時為空陣列。 */
  teams: Parameters<typeof seriesBanByRole>[0];
  byId: ReadonlyMap<string, SimChampion>;
}) {
  const groups = seriesBanByRole(teams, (id) => byId.get(id)?.positions ?? []);
  // 第一局或不是 Fearless：沒有內容就不顯示，不留只有標題的空區塊。
  if (groups.every((g) => g.ids.length === 0)) return null;
  const icons = (list: readonly string[]) => (
    <ul className="grid grid-flow-col grid-rows-2 justify-start gap-0.5">
      {list.map((id) => {
        const c = byId.get(id);
        return (
          <li key={id} aria-label={c?.name ?? id} className="flex">
            {/*
              使用者 2026-11-06：平常略帶原色、不透明、裁掉外圍放大臉部，認得出是誰但仍比兩側暗；
              懸停變全彩並顯示資訊卡。尺寸 24px：約是卡片寬度的 0.2，比照轉播。
            */}
            {c && (
              <ChampionHover src={c.image}>
                <span className="block size-6 overflow-hidden rounded-sm">
                  {/* eslint-disable-next-line @next/next/no-img-element -- Data Dragon 小圖示 */}
                  <img
                    src={c.image}
                    alt=""
                    width={24}
                    height={24}
                    className="size-6 max-w-none scale-[1.12] contrast-110 grayscale-60 transition-[filter] duration-200 hover:grayscale-0"
                  />
                </span>
              </ChampionHover>
            )}
          </li>
        );
      })}
    </ul>
  );
  return (
    <section aria-label="Series Ban" className="pointer-events-auto w-full space-y-2.5 text-center">
      {/* 標題兩側細線（使用者 2026-11-10），中間欄窄時細線跟著縮短（bp-heading-fit）。 */}
      <p className="bp-heading bp-heading-center bp-heading-fit">
        <span className="bp-label">Series Ban</span>
      </p>
      <div className="flex flex-wrap items-start justify-center gap-x-3 gap-y-2">
        {groups.map((g) => (
          <div key={g.role} className="flex flex-col items-center gap-1">
            <span
              aria-hidden="true"
              className={`bp-role-white ${g.ids.length ? "opacity-85" : "opacity-20"}`}
            >
              <RoleIcon role={g.role} size={12} />
            </span>
            {icons(g.ids)}
          </div>
        ))}
      </div>
    </section>
  );
}

"use client";

/**
 * 圖示的懸停名稱（UI_DESIGN 原則 11）。平常只顯示圖示，滑鼠移上或鍵盤聚焦時顯示名稱，兩種模式：
 * - float（預設）：在元素上方、左側對齊浮出純文字說明（最寬 18rem 可換行，靠頁面左緣也不被切掉），
 *   不改變版面、不複製內容
 *   （舊版在原位浮出「圖示＋名稱」膠囊，會與原內容疊影，2026-11-03 使用者回報後改為上方說明）。
 *   未懸停時 display:none（不用 opacity 隱藏），否則靠右的說明仍會撐出整頁橫向捲軸。
 *   只在滑鼠懸停或「鍵盤」聚焦（:focus-visible）時出現：用 focus-within 的話，滑鼠點擊後元素保有焦點，
 *   移開滑鼠說明仍殘留（使用者 2026-11-05 回報）。
 *   點擊（pointerdown）後立刻隱藏，直到滑鼠離開再進入才會再出現：點了之後版面常會變動，
 *   滑鼠沒移動時 :hover 不會更新，說明會一直掛著（使用者 2026-11-05 再次回報）。
 *   說明掛在 body 並固定定位，不會被捲動區或 overflow-hidden 的容器切掉。
 *   滑鼠停留 OPEN_DELAY 才出現；出現過一次後 COOL_DOWN 內滑到別顆立即切換（暖機），
 *   整列路過不會一路閃（使用者 2026-12-12）。鍵盤聚焦不等。
 *   所在的連結或按鈕被選中（aria-current／aria-pressed／aria-selected）時，名稱改為常駐顯示在圖示右側，
 *   切換時以彈開動畫展開與收合（使用者 2026-12-12 選 B），選中項目不再浮出說明。
 * - expand（要明確指定）：名稱在圖示右側「彈開」，按鈕變寬並推開旁邊的元素（globals.css 的 .tip-label）。
 *   只給單獨一顆、在一列最尾端往空白處展開的按鈕用；並排的圖示一律用 float（UI_DESIGN 原則 11，2026-12-12）。
 * 名稱同時以 sr-only 提供給螢幕閱讀器；預設不加入 Tab 順序，需要單獨聚焦時傳 focusable。
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { HighlightNumbers, tipNumberTone } from "@/features/common/highlight-numbers";
import { Info, TriangleAlert } from "@/features/common/icons";
import { EventLogoText } from "@/features/common/event-logo-text";

/**
 * 浮出說明分段（使用者 2026-11-05：所有浮出說明美化、分段）：在句號、「 · 」、分號與換行處斷行；
 * 括號（全形、半形）裡的不斷行，免得括號被拆成兩行；句尾的全形括號說明另起一行（使用者 2026-11-06）。
 * 「標籤：內容」的行，標籤灰色、內容照常（數字依語境加亮）。
 */
/** 從 start 的「（」到對應的「）」之後，是否就是句尾（字串結束、句號、分號、換行或「 · 」）。 */
function endsClause(label: string, start: number): boolean {
  let depth = 0;
  for (let i = start; i < label.length; i++) {
    if (label[i] === "（") depth++;
    else if (label[i] === "）" && --depth === 0)
      return /^(?:$|[。；\n]|\s+·\s+)/.test(label.slice(i + 1));
  }
  return false;
}

export function tipLines(label: string): string[] {
  const lines: string[] = [];
  let depth = 0;
  let cur = "";
  const flush = () => {
    if (cur.trim()) lines.push(cur.trim());
    cur = "";
  };
  for (let i = 0; i < label.length; i++) {
    const ch = label[i];
    // 句尾的全形括號說明自成一行（使用者 2026-11-06：比較好讀）；句中的括號不動，免得後半句被切開。
    if (ch === "（" && depth === 0 && endsClause(label, i)) flush();
    if (ch === "（" || ch === "(") depth++;
    else if ((ch === "）" || ch === ")") && depth > 0) depth--;
    if (depth === 0) {
      if (ch === "\n" || ch === "；") {
        flush();
        continue;
      }
      if (ch === "。") {
        cur += ch;
        flush();
        continue;
      }
      // 「 · 」：前後有空白的間隔點（例如「職業賽 · LCK」）。
      const dot = label.slice(i).match(/^\s+·\s+/);
      if (dot) {
        flush();
        i += dot[0].length - 1;
        continue;
      }
    }
    cur += ch;
  }
  flush();
  return lines;
}

const eventText = (s: string) => <EventLogoText text={s} />;

function TipLine({ text }: { text: string }) {
  const m = text.match(/^([^：，。\d]{1,10})：(.+)$/);
  if (!m) return <HighlightNumbers text={text} tone={tipNumberTone} renderText={eventText} />;
  return (
    <>
      <span className="text-muted">
        <EventLogoText text={m[1]!} />：
      </span>
      <HighlightNumbers text={m[2]!} tone={tipNumberTone} renderText={eventText} />
    </>
  );
}

/** 第一次停留多久才出現（毫秒）。 */
const OPEN_DELAY = 300;
/** 說明收起後多久內滑到別顆仍立即出現（毫秒）。 */
const COOL_DOWN = 400;
/** 全站共用的暖機狀態：有說明開著時為 Infinity，收起後為收起時間＋COOL_DOWN。 */
let warmUntil = 0;

/** 選中狀態的標記；元素本身或上一層是選中項目時，名稱已常駐顯示，不再浮出。 */
const CURRENT = '[aria-current="page"], [aria-pressed="true"], [aria-selected="true"]';
function isCurrent(el: Element): boolean {
  // Tip 包在按鈕外面時（Tip > 按鈕），看 Tip 裡的那顆按鈕。
  return (
    el.matches(CURRENT) ||
    !!el.parentElement?.matches(CURRENT) ||
    !!el.querySelector(`:scope > * > :is(${CURRENT})`)
  );
}

/** 收起的名稱：所在項目被選中時由 globals.css 的 .tip-current 展開。 */
function CurrentName({ label }: { label: string }) {
  return (
    <span aria-hidden="true" className="tip-current">
      <span>{label}</span>
    </span>
  );
}

/**
 * 懸停意圖：停留 OPEN_DELAY 才顯示，暖機中立即顯示；鍵盤聚焦立即顯示；離開或按下就收起並取消等待。
 * 回傳目前要顯示的位置（null 表示收起）與事件處理。
 */
function useHoverIntent() {
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const show = useCallback((el: Element) => {
    if (isCurrent(el)) return;
    warmUntil = Infinity;
    setAnchor(el.getBoundingClientRect());
  }, []);
  const enter = useCallback(
    (el: Element) => {
      window.clearTimeout(timer.current);
      if (Date.now() < warmUntil) show(el);
      else timer.current = window.setTimeout(() => show(el), OPEN_DELAY);
    },
    [show],
  );
  const hide = useCallback(() => {
    window.clearTimeout(timer.current);
    setAnchor((open) => {
      if (open) warmUntil = Date.now() + COOL_DOWN;
      return null;
    });
  }, []);
  return { anchor, enter, show, hide };
}

export function Tip({
  label,
  children,
  mode = "float",
  focusable = false,
  nowrap = false,
  align = "left",
  side = "top",
  className = "",
  card,
  wide = false,
}: {
  label: string;
  children: React.ReactNode;
  mode?: "expand" | "float";
  focusable?: boolean;
  /** float 說明不換行（附註等單句說明用）。 */
  nowrap?: boolean;
  /** float 說明對齊圖示的左緣或右緣；靠頁面右側的圖示用 right，避免超出畫面。 */
  align?: "left" | "right";
  /** float 說明在元素上方或下方；放在會裁切溢出的容器頂端（例如可橫向捲動的表格表頭）時用 bottom；
   * auto：元素在視窗上半部就放下方（高的自訂卡片用，避免往上放不下被推回來蓋住元素）；
   * above：一律放上方，即使靠近畫面頂端（篩選列的單行說明，往下會蓋住表頭，使用者 2026-11-28）。 */
  side?: "top" | "bottom" | "auto" | "above";
  className?: string;
  /** float 時改顯示自訂內容（例如表格）；label 仍是螢幕閱讀器讀到的文字。 */
  card?: React.ReactNode;
  /** 自訂內容較寬時（例如轉會頁的陣容對照）把寬度上限從 30rem 放到 46rem。 */
  wide?: boolean;
}) {
  // float 說明掛在 body（portal）、固定定位：放在會裁切的捲動區（overflow-auto）裡也不會被切掉（使用者 2026-11-05）。
  // 懸停或鍵盤聚焦（:focus-visible）時記下元素位置並顯示；移開、失焦或按下（pointerdown）就關閉，點擊後不殘留。
  const { anchor, enter, show, hide } = useHoverIntent();
  const float = mode === "float";
  return (
    <span
      onPointerEnter={(e) => float && enter(e.currentTarget)}
      onPointerLeave={hide}
      onPointerDown={hide}
      onFocus={(e) => float && e.target.matches(":focus-visible") && show(e.currentTarget)}
      onBlur={hide}
      // 懸停展開的內容不出現文字游標（I 形）；內部連結仍是手指游標。
      // 放在連結、按鈕、label 裡時維持手指游標（否則 cursor-default 會蓋掉外層的手指，例如導覽列）。
      className={`tip-root group/tip relative inline-flex cursor-default items-center [a_&]:cursor-pointer [button_&]:cursor-pointer [label_&]:cursor-pointer [&:has(>*>[data-missing-block])]:flex ${className}`}
      tabIndex={focusable ? 0 : undefined}
    >
      {/* max-w-full＋min-w-0：外層限寬時內容可以截斷或縮小（轉會頁傳言隊名衝出卡片，使用者 2026-11-12）；不限寬時沒有影響。 */}
      <span
        aria-hidden="true"
        className="inline-flex max-w-full min-w-0 [&:has(>[data-missing-block])]:w-full [&:has(>[data-missing-block])]:justify-center"
      >
        {children}
      </span>
      <span className="sr-only">{label}</span>
      {mode === "expand" ? (
        // 展開的名稱也能點（使用者 2026-11-06：整塊都要可以按）：轉成點擊同一個 Tip 裡的連結或按鈕。
        <span aria-hidden="true" className="tip-label" onClick={forwardClick}>
          <span>{label}</span>
        </span>
      ) : (
        <>
          {!card && <CurrentName label={label} />}
          {anchor && (
            <FloatTip
              label={label}
              anchor={anchor}
              nowrap={nowrap}
              align={align}
              side={side}
              card={card}
              wide={wide}
            />
          )}
        </>
      )}
    </span>
  );
}

/**
 * 連結或按鈕裡的懸停名稱：放在 <a>／<button> 裡、圖示後面，名稱以浮出說明顯示在整個連結下方或上方，
 * 不改變按鈕寬度（取代原本手寫的 .tip-label 展開，使用者 2026-12-12）。
 * 父元素要有 aria-label；這裡只負責畫面上的說明。
 * 所在的連結或按鈕被選中時，名稱常駐顯示在圖示右側（globals.css .tip-current），不再浮出。
 */
export function HoverName({
  label,
  card,
  side = "top",
  align = "left",
}: {
  label: string;
  card?: React.ReactNode;
  side?: "top" | "bottom" | "auto" | "above";
  align?: "left" | "right";
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const { anchor, enter, show, hide } = useHoverIntent();
  useEffect(() => {
    const host = ref.current?.parentElement;
    if (!host) return;
    const onEnter = () => enter(host);
    const onLeave = () => hide();
    const onFocus = () => host.matches(":focus-visible") && show(host);
    host.addEventListener("pointerenter", onEnter);
    host.addEventListener("pointerleave", onLeave);
    host.addEventListener("pointerdown", onLeave);
    host.addEventListener("focus", onFocus);
    host.addEventListener("blur", onLeave);
    return () => {
      host.removeEventListener("pointerenter", onEnter);
      host.removeEventListener("pointerleave", onLeave);
      host.removeEventListener("pointerdown", onLeave);
      host.removeEventListener("focus", onFocus);
      host.removeEventListener("blur", onLeave);
    };
  }, [enter, show, hide]);
  return (
    <span ref={ref} aria-hidden="true" className="tip-current">
      <span>{label}</span>
      {anchor && (
        <FloatTip label={label} anchor={anchor} nowrap align={align} side={side} card={card} />
      )}
    </span>
  );
}

/** 展開名稱被點擊時，轉給同一個 Tip 裡的第一個連結或按鈕（停用的按鈕不觸發）。 */
function forwardClick(e: React.MouseEvent<HTMLSpanElement>) {
  const target = e.currentTarget.parentElement?.querySelector<HTMLElement>("a, button");
  if (!target || (target instanceof HTMLButtonElement && target.disabled)) return;
  target.click();
}

/** 浮出內容與視窗邊緣至少留這麼多（使用者 2026-11-06：不要貼邊或被裁掉）。 */
export const FLOAT_MARGIN = 16;

/**
 * 要把浮出內容位移多少才會完整留在視窗內、且不貼邊。放不下時（內容比可用空間大）優先對齊左上。
 * 純函式：傳入內容目前的位置與尺寸（不含動畫變形）。
 */
export function fitInView(
  box: { left: number; top: number; width: number; height: number },
  view: { width: number; height: number },
  margin = FLOAT_MARGIN,
): { x: number; y: number } {
  const axis = (start: number, size: number, max: number) => {
    if (start + size > max - margin) start = max - margin - size;
    return Math.max(start, margin);
  };
  return {
    x: axis(box.left, box.width, view.width) - box.left,
    y: axis(box.top, box.height, view.height) - box.top,
  };
}

/**
 * 美化版浮出說明（分段、數字加亮、半透明模糊底）。左側色條只在符文頁的 HoverLabel 使用，
 * 一般浮出說明不加（使用者 2026-11-05：色條干擾閱讀）。
 * 預設在元素上方；靠近畫面頂端（頂部導覽列下方）或指定 side="bottom" 時改到下方。
 * 畫面後量實際尺寸再推回視窗內（靠右側欄的說明會往中間移），不靠猜寬度。
 */
function FloatTip({
  label,
  anchor,
  nowrap,
  align,
  side,
  card,
  wide = false,
}: {
  wide?: boolean;
  label: string;
  anchor: DOMRect;
  nowrap: boolean;
  align: "left" | "right";
  side: "top" | "bottom" | "auto" | "above";
  card?: React.ReactNode;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const textRef = useRef<HTMLSpanElement>(null);
  // 用 offset 系列量，不受進場動畫的變形影響；用 translate 位移，不和動畫的 transform 互相覆蓋。
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // 平均斷行後文字比框窄，框不會自己縮：量文字實際寬度再收回來（使用者 2026-11-06：不要只剩兩個字換行）。
    // 進場動畫有縮放，所以用外框的縮放比例還原。
    const text = textRef.current;
    if (text) {
      const box = el.getBoundingClientRect();
      const scale = box.width / el.offsetWidth || 1;
      const padding = el.offsetWidth - text.offsetWidth;
      // 逐行量區塊裡的文字：直接量外層會把區塊本身算進去，量出來永遠是滿寬。
      const range = document.createRange();
      let widest = 0;
      for (const line of text.children) {
        range.selectNodeContents(line);
        widest = Math.max(widest, range.getBoundingClientRect().width);
      }
      el.style.width = `${Math.ceil(widest / scale) + padding + 1}px`;
    }
    const { x, y } = fitInView(
      {
        left: el.offsetLeft,
        top: el.offsetTop,
        width: el.offsetWidth,
        height: el.offsetHeight,
      },
      { width: document.documentElement.clientWidth, height: window.innerHeight },
    );
    el.style.translate = `${x}px ${y}px`;
  }, [anchor]);
  const below =
    side === "bottom" ||
    (side !== "above" && anchor.top < 160) ||
    (side === "auto" && anchor.top < window.innerHeight / 2);
  const gap = 8;
  const vw = window.innerWidth;
  const style: React.CSSProperties = below
    ? { top: anchor.bottom + gap }
    : { bottom: window.innerHeight - anchor.top + gap };
  if (align === "right") style.right = vw - anchor.right;
  else style.left = anchor.left;
  return createPortal(
    <span
      ref={ref}
      aria-hidden="true"
      style={style}
      className={`motion-card pointer-events-none fixed z-[60] flex w-max rounded-lg bg-surface-raised/95 px-3 py-1.5 text-left text-xs leading-relaxed font-normal tracking-normal text-foreground/90 shadow-xl shadow-black/50 ring-1 ring-border backdrop-blur-sm ${wide ? "max-w-[min(46rem,calc(100vw-2rem))]" : nowrap || card ? "max-w-[min(30rem,calc(100vw-2rem))]" : "max-w-[min(26rem,calc(100vw-2rem))]"} whitespace-normal`}
    >
      {card ?? (
        <span ref={textRef} className="min-w-0 space-y-0.5">
          {tipLines(label).map((line, i) => (
            <span key={i} className="block text-balance">
              <TipLine text={line} />
            </span>
          ))}
        </span>
      )}
    </span>,
    document.body,
  );
}

/**
 * 三種懸停提示（使用者 2026-11-07）：圖示要讓人一眼分得出「要注意」還是「想了解再看」。
 * - NoteTip（三角形）：可能有誤或資料不足，例如無資料、樣本不足、連不上、來源可能過時。
 * - InfoTip（i）：單純說明，例如計算方式、來源、怎麼讀。
 * - SubTip：有副標時，說明直接收進副標的懸停卡，不多放圖示。
 */
export function NoteTip({
  label,
  align,
  side,
  card,
  className = "",
}: {
  label: string;
  align?: "left" | "right";
  /** float 說明在元素上方或下方；放在會裁切溢出的容器頂端（例如可橫向捲動的表格表頭）時用 bottom。 */
  side?: "top" | "bottom";
  /** 自訂懸停卡內容（分數上色、賽事 Logo 等）；label 仍給螢幕閱讀器。 */
  card?: React.ReactNode;
  className?: string;
}) {
  return (
    <Tip
      label={label}
      mode="float"
      nowrap
      align={align}
      side={side}
      card={card}
      focusable
      className={`align-middle text-warn/70 ${className}`}
    >
      <TriangleAlert size={13} />
    </Tip>
  );
}

export function InfoTip({
  label,
  align,
  side,
  card,
  className = "",
}: {
  label: string;
  align?: "left" | "right";
  side?: "top" | "bottom";
  /** 自訂懸停卡內容（分數上色、賽事 Logo 等）；label 仍給螢幕閱讀器。 */
  card?: React.ReactNode;
  className?: string;
}) {
  return (
    <Tip
      label={label}
      mode="float"
      nowrap
      align={align}
      side={side}
      card={card}
      focusable
      className={`align-middle text-muted/60 ${className}`}
    >
      <Info size={13} />
    </Tip>
  );
}

export function SubTip({
  label,
  align,
  side,
  card,
  className = "",
  children,
}: {
  label: string;
  align?: "left" | "right";
  side?: "top" | "bottom";
  /** 自訂懸停卡內容（分數上色、賽事 Logo 等）；label 仍給螢幕閱讀器。 */
  card?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Tip
      label={label}
      mode="float"
      nowrap
      align={align}
      side={side}
      card={card}
      focusable
      className={`section-sub cursor-help ${className}`}
    >
      {children}
    </Tip>
  );
}

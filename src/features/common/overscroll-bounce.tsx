"use client";

import { useEffect } from "react";

/** 位移上限（px）：越拉越吃力，最多到這裡（使用者 2026-11-23：容許值多一點，96 → 120）。 */
const MAX = 120;
/** 阻力：累積滾動量到這個值時約位移 63%（使用者 2026-11-22：反應太慢，220 → 110，一滾就到位）。 */
const RESIST = 110;
/** 停止滾動多久後彈回（ms）：120 → 50 → 140（使用者 2026-11-23：回彈太快有點怪）。 */
const IDLE = 140;
/** 彈回時間（ms）與曲線：y 超過 1 的貝茲曲線會先衝過原位再回來，看起來比較有力（700 → 380，比較瞬間）。 */
// 320 → 520（使用者 2026-11-23：底部回彈太快）。
const BACK_MS = 520;
const BACK_EASE = "cubic-bezier(0.3, 1.9, 0.45, 1)";
/**
 * 觸控板放開手指後，瀏覽器還會送 1～2 秒越來越小的慣性滾輪事件；每一筆都重設 IDLE，內容就一直撐著不彈
 * （使用者 2026-11-22：拉到底停了 1～2 秒才彈）。所以：連續 DECAY 筆變小就視為慣性，立刻彈回；
 * 拉住超過 HOLD_MAX 也彈回；彈回後同一波滾輪（間隔小於 QUIET）不再拉動。
 */
// 2 → 3、180 → 420（使用者 2026-11-23：容許值多一點；仍遠短於之前撐住 1～2 秒的問題）。
const DECAY = 3;
const HOLD_MAX = 420;
const QUIET = 160;
/**
 * 大範圍滑動時頁面是「帶著慣性撞到底」：撞到之前的滾輪還在正常捲動（FREE_GAP 內），之後的事件全是慣性。
 * 這時不再一筆一筆累積（會先頂到 MAX 撐住，使用者 2026-11-22：滑很大才到底會停一下），
 * 而是依撞上時的速度一次彈出再彈回（IMPULSE：滾動量換算成拉動量的倍數；OUT_MS：彈出時間）。
 */
const FREE_GAP = 120;
const IMPULSE = 4;
const OUT_MS = 140;

interface State {
  /** 累積的滾動量（往外拉為正：頂部往下、底部往上都換算成位移方向）。 */
  pull: number;
  dir: 1 | -1;
  timer: number;
  anim: Animation | null;
  /** 滾輪：上一筆的量、連續變小的筆數、這次開始拉的時間。 */
  lastAbs: number;
  decays: number;
  startedAt: number;
  /** 滾輪：剛彈回，同一波慣性事件不再拉動（停 QUIET 後解除）。 */
  muted: boolean;
  muteTimer: number;
}

const states = new WeakMap<HTMLElement, State>();

const offsetOf = (pull: number) => MAX * (1 - Math.exp(-pull / RESIST));

/** 目前實際的位移（彈回途中被打斷時，從畫面上的位置接著拉）。 */
function currentOffset(el: HTMLElement): number {
  const v = getComputedStyle(el).translate;
  if (!v || v === "none") return 0;
  const parts = v.split(" ");
  return parseFloat(parts[1] ?? "0") || 0;
}

/**
 * 找出這次滾動該由誰回彈：從事件目標往外找可垂直捲動的區塊。
 * - 該區塊還能往這個方向捲 → 交給瀏覽器正常捲動（回傳 null）。
 * - 已到頭／底，而且不會把捲動傳給外層（overscroll-behavior 不是 auto，例如 ScrollArea）→ 這個區塊回彈。
 * - 會把捲動傳給外層的就繼續往外找；最後是整頁，頁面內容（data-bounce-root）回彈。
 * 本身不能捲動的頁面或區塊不回彈（例如 BP 即時頁，否則每次滾輪都會彈）。
 */
function bounceTarget(start: EventTarget | null, dy: number): HTMLElement | null {
  let el = start instanceof Element ? start : null;
  const atEdge = (e: Element) =>
    dy < 0 ? e.scrollTop <= 0.5 : e.scrollTop + e.clientHeight >= e.scrollHeight - 0.5;
  while (el && el !== document.body && el !== document.documentElement) {
    if (el.scrollHeight > el.clientHeight + 1) {
      const cs = getComputedStyle(el);
      if (cs.overflowY === "auto" || cs.overflowY === "scroll") {
        if (!atEdge(el)) return null;
        if (cs.overscrollBehaviorY !== "auto") return el as HTMLElement;
      }
    }
    el = el.parentElement;
  }
  const root = document.scrollingElement;
  if (!root || root.scrollHeight <= root.clientHeight + 1 || !atEdge(root)) return null;
  return document.querySelector<HTMLElement>("[data-bounce-root]");
}

function stateOf(el: HTMLElement, dir: 1 | -1): State {
  let s = states.get(el);
  if (!s) {
    s = {
      pull: 0,
      dir,
      timer: 0,
      anim: null,
      lastAbs: 0,
      decays: 0,
      startedAt: 0,
      muted: false,
      muteTimer: 0,
    };
    states.set(el, s);
  }
  return s;
}

function pull(el: HTMLElement, dy: number) {
  const dir: 1 | -1 = dy < 0 ? 1 : -1;
  const s = stateOf(el, dir);
  if (s.anim) {
    // 彈回途中又往外拉：從目前位置接著拉。
    const now = currentOffset(el);
    s.anim.cancel();
    s.anim = null;
    s.dir = now >= 0 ? 1 : -1;
    const ratio = Math.min(0.99, Math.abs(now) / MAX);
    s.pull = -RESIST * Math.log(1 - ratio);
  }
  if (s.dir !== dir) {
    // 換方向（例如頂部拉一半改往下滾）：先把累積量用掉，歸零後才往另一邊。
    s.pull -= Math.abs(dy);
    if (s.pull <= 0) {
      s.pull = 0;
      s.dir = dir;
    }
  } else s.pull += Math.abs(dy);
  el.style.translate = `0 ${(s.dir * offsetOf(s.pull)).toFixed(1)}px`;
  window.clearTimeout(s.timer);
  s.timer = window.setTimeout(() => release(el), IDLE);
}

function mute(s: State) {
  s.muted = true;
  window.clearTimeout(s.muteTimer);
  s.muteTimer = window.setTimeout(() => (s.muted = false), QUIET);
}

/** 帶著慣性撞到頭尾：依撞上時的滾動量一次彈出（OUT_MS）再用過衝曲線彈回，中間不停留。 */
function impulse(el: HTMLElement, dy: number) {
  const dir: 1 | -1 = dy < 0 ? 1 : -1;
  const s = stateOf(el, dir);
  window.clearTimeout(s.timer);
  s.anim?.cancel();
  s.pull = 0;
  s.dir = dir;
  el.style.translate = "";
  const out = `0 ${(dir * offsetOf(Math.abs(dy) * IMPULSE)).toFixed(1)}px`;
  s.anim = el.animate(
    [
      { translate: "0 0", easing: "cubic-bezier(0.2, 0.8, 0.3, 1)" },
      { translate: out, offset: OUT_MS / (OUT_MS + BACK_MS), easing: BACK_EASE },
      { translate: "0 0" },
    ],
    { duration: OUT_MS + BACK_MS },
  );
  s.anim.onfinish = () => {
    s.anim = null;
  };
  mute(s);
}

/**
 * 滾輪的拉動：多了慣性判斷，觸控拖曳由手指放開決定，不用。
 * - 剛才還在正常捲動（lastFree 在 FREE_GAP 內）→ 帶著慣性撞上，直接 impulse。
 * - 停在頭尾再滑：照手指拉；連續 DECAY 筆不再變大（手指已放開、進入慣性）或拉住超過 HOLD_MAX 就彈回。
 */
function wheelPull(el: HTMLElement, dy: number, lastFree: number) {
  const s = stateOf(el, dy < 0 ? 1 : -1);
  if (s.muted) {
    // 同一波慣性還在送：延長靜音，等停下來才接受新的拉動。
    mute(s);
    return;
  }
  const now = performance.now();
  if (s.pull === 0 && now - lastFree < FREE_GAP) {
    impulse(el, dy);
    return;
  }
  const abs = Math.abs(dy);
  if (s.pull === 0) {
    s.startedAt = now;
    s.decays = 0;
  } else s.decays = abs <= s.lastAbs ? s.decays + 1 : 0;
  s.lastAbs = abs;
  pull(el, dy);
  if (s.decays >= DECAY || now - s.startedAt > HOLD_MAX) {
    release(el);
    mute(s);
  }
}

function release(el: HTMLElement) {
  const s = states.get(el);
  if (!s) return;
  window.clearTimeout(s.timer);
  const from = el.style.translate || "0 0";
  s.pull = 0;
  el.style.translate = "";
  if (from === "0 0") return;
  s.anim = el.animate([{ translate: from }, { translate: "0 0" }], {
    duration: BACK_MS,
    easing: BACK_EASE,
  });
  s.anim.onfinish = () => {
    s.anim = null;
  };
}

/**
 * 捲到頂或底時的回彈（使用者 2026-11-22：滾到底或到頂要有比較大力的回彈動畫，ADR-501）。
 * 全站掛一次：滾輪（含觸控板慣性）與觸控拖曳在頭尾繼續往外時，整塊內容跟著位移（越拉越吃力），
 * 停下來後用會過衝的彈簧曲線彈回。整頁與 ScrollArea 的原生回彈都已關掉（overscroll-behavior: none），不會疊兩層。
 * 位移用 CSS `translate`，不覆蓋元素原本的 transform。
 */
export function OverscrollBounce() {
  useEffect(() => {
    /** 上一次「還能正常捲動」的滾輪時間：用來判斷撞到頭尾的是不是慣性。 */
    let lastFree = -Infinity;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || Math.abs(e.deltaX) > Math.abs(e.deltaY) || e.deltaY === 0) return;
      // 行／頁為單位的滾輪（部分滑鼠）換算成像素。
      const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
      const el = bounceTarget(e.target, dy);
      if (el) wheelPull(el, dy, lastFree);
      else lastFree = performance.now();
    };
    let touch: { y: number; el: HTMLElement | null } | null = null;
    const onTouchStart = (e: TouchEvent) => {
      touch = e.touches.length === 1 ? { y: e.touches[0].clientY, el: null } : null;
    };
    const onTouchMove = (e: TouchEvent) => {
      if (!touch || e.touches.length !== 1) return;
      const y = e.touches[0].clientY;
      const dy = touch.y - y;
      touch.y = y;
      if (dy === 0) return;
      const el = touch.el ?? bounceTarget(e.target, dy);
      if (!el) return;
      touch.el = el;
      pull(el, dy);
    };
    const onTouchEnd = () => {
      if (touch?.el) release(touch.el);
      touch = null;
    };
    window.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("touchcancel", onTouchEnd, { passive: true });
    return () => {
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchEnd);
    };
  }, []);
  return null;
}

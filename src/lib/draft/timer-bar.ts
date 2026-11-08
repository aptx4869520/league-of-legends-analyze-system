import type { TimerBarReading } from "./screen-recognition";

/**
 * 轉播計時條的顯示狀態（使用者 2026-11-07）。每張畫面都會更新，所以放在小 store，
 * 只讓讀取條自己重繪，不牽動整個 BP 頁。
 */
export interface TimerBarState {
  /** `swap`：選完後換位置、換符文階段的青色條（使用者 2026-11-09：那條也要呈現）。 */
  side: TimerBarReading["side"];
  ratio: number;
  /** 第一次出現或收起後再出現：直接顯示，不要從舊長度縮放過去。 */
  instant: boolean;
  visible: boolean;
  /** 回填中：顯示拉滿，等畫面上的條真的填回來或開始縮短才回到讀值。 */
  refilling: boolean;
  /** 上一張讀到的長度：判斷回填結束用。 */
  lastReading: number;
  /** 倒數快結束：閃爍提醒。 */
  urgent: boolean;
  /** 連續讀不到的張數。 */
  misses: number;
  /** 結束：往中線收到 0 並淡出（使用者 2026-11-09：結束時會剩一小段停在中間）。 */
  ending: boolean;
}

/** 連續這麼多張讀不到才收起來（約 3 秒）：轉場、字卡蓋過時不閃。 */
export const TIMER_HOLD_TICKS = 6;
/** 長度低於這個比例算快結束：實測一輪約 28 秒，大約是最後 5 秒。 */
export const TIMER_URGENT_RATIO = 0.18;
/** 長度比上一張多這麼多就算重新裝滿；小於它是判讀的誤差，不算倒退。 */
const REFILL_RATIO = 0.02;
/** 讀到這麼長就算回填完成。 */
const REFILLED_RATIO = 0.9;

export function nextTimerBar(
  prev: TimerBarState | null,
  reading: TimerBarReading | null,
): TimerBarState | null {
  if (!reading) {
    if (!prev) return null;
    const misses = prev.misses + 1;
    // 快見底時讀不到＝這一輪結束了：直接往中線收掉。其他時候可能是轉場、字卡蓋住，先保留長度（不閃），
    // 連續讀不到夠久才收掉；收掉一律縮到 0 並淡出，不留一小段停在原地。
    const ending = prev.ending || prev.ratio <= TIMER_URGENT_RATIO || misses >= TIMER_HOLD_TICKS;
    return {
      ...prev,
      misses,
      instant: false,
      urgent: false,
      refilling: false,
      ending,
      ratio: ending ? 0 : prev.ratio,
      visible: !ending,
    };
  }
  const base = {
    side: reading.side,
    visible: true,
    misses: 0,
    lastReading: reading.ratio,
    ending: false,
  };
  const show = (ratio: number, instant = false) => ({
    ...base,
    ratio,
    instant,
    refilling: false,
    urgent: ratio <= TIMER_URGENT_RATIO,
  });
  if (!prev || !prev.visible) return show(reading.ratio, true);
  // 回填中：轉播是慢慢填回去的，跟著每 0.5 秒的取樣走會一頓一頓（使用者 2026-11-07），
  // 所以一偵測到就一次拉滿，畫面上的條填回來（或沒填滿就開始縮）才回到讀值。
  if (prev.refilling && prev.side === reading.side) {
    const done = reading.ratio >= REFILLED_RATIO || reading.ratio < prev.lastReading;
    return done
      ? show(reading.ratio)
      : { ...base, ratio: 1, instant: false, refilling: true, urgent: false };
  }
  if (prev.side !== reading.side || reading.ratio > prev.ratio + REFILL_RATIO) {
    return { ...base, ratio: 1, instant: false, refilling: true, urgent: false };
  }
  // 同一輪只會變短：判讀的小誤差不讓條往回長。
  return show(Math.min(prev.ratio, reading.ratio));
}

export interface TimerBarStore {
  get: () => TimerBarState | null;
  subscribe: (listener: () => void) => () => void;
  push: (reading: TimerBarReading | null) => void;
  clear: () => void;
}

export function createTimerBarStore(): TimerBarStore {
  let state: TimerBarState | null = null;
  const listeners = new Set<() => void>();
  const set = (next: TimerBarState | null) => {
    if (next === state) return;
    state = next;
    listeners.forEach((l) => l());
  };
  return {
    get: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    push: (reading) => set(nextTimerBar(state, reading)),
    clear: () => set(null),
  };
}

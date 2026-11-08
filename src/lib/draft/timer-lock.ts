import type { TimerBarReading } from "./screen-recognition";

/**
 * 用轉播計時條判斷「這一手鎖定了」（使用者 2026-11-08：時間條最準，選角和它連動就不用靠猜）。
 * 條在跑＝還在選；條重新裝滿或換邊＝上一手定案。選手換英雄時畫面會跟著變，所以條在跑的那段不寫入格子。
 */
export interface TimerLockState {
  side: "blue" | "red" | null;
  ratio: number;
  /** 正在確認的變化：要連續兩張才算，一張的判讀誤差不會把還在選的英雄定案。 */
  pending: boolean;
  misses: number;
}

/** 連續這麼多張讀不到才算條不見了（約 3 秒），和讀取條顯示一致。 */
export const TIMER_LOCK_MISSES = 6;
/** 比上一張長這麼多才算重新裝滿。 */
const REFILL_JUMP = 0.08;
/** 條剩這麼短就消失＝時間跑完、系統自動鎖定（使用者 2026-11-08：時間要到時選角卡了一下）。 */
const EXPIRED_RATIO = 0.06;

export const createTimerLock = (): TimerLockState => ({
  side: null,
  ratio: 0,
  pending: false,
  misses: 0,
});

export function nextTimerLock(
  state: TimerLockState,
  reading: TimerBarReading | null,
): {
  state: TimerLockState;
  /** 這張確認了哪一方的這一手已鎖定。 */
  locked: "blue" | "red" | null;
  /** 條正在哪一方跑（短暫讀不到仍算在跑）。 */
  running: "blue" | "red" | null;
} {
  // 換位階段的青色條（選完後換位置、換符文）：已經沒有人在選，最後一手不再擋著（使用者 2026-11-09：
  // 最後一手停在希維爾、凱莎上猶豫就被當成已選）。不回報鎖定：換位條出現那一刻卡片才換成真正選的英雄，
  // 用鎖定前的紀錄會拿到猶豫時停留的那隻，交給一般規則（連續幾張認到同一隻）採用。
  if (reading?.side === "swap")
    return {
      state: { side: null, ratio: 0, pending: false, misses: 0 },
      locked: null,
      running: null,
    };
  if (!reading) {
    // 見底後消失：不用等下一條出現在另一方，這一手直接定案。
    if (state.side && state.misses === 0 && state.ratio <= EXPIRED_RATIO)
      return {
        state: { side: null, ratio: 0, pending: false, misses: 1 },
        locked: state.side,
        running: null,
      };
    const misses = state.misses + 1;
    const gone = misses >= TIMER_LOCK_MISSES;
    return {
      state: { ...state, misses, pending: false },
      locked: null,
      running: gone ? null : state.side,
    };
  }
  if (state.side === null)
    return {
      state: { side: reading.side, ratio: reading.ratio, pending: false, misses: 0 },
      locked: null,
      running: reading.side,
    };
  const changed = reading.side !== state.side || reading.ratio > state.ratio + REFILL_JUMP;
  if (!changed)
    return {
      state: { side: state.side, ratio: reading.ratio, pending: false, misses: 0 },
      locked: null,
      running: state.side,
    };
  if (!state.pending)
    return {
      state: { ...state, pending: true, misses: 0 },
      locked: null,
      running: state.side,
    };
  return {
    state: { side: reading.side, ratio: reading.ratio, pending: false, misses: 0 },
    locked: state.side,
    running: reading.side,
  };
}

/**
 * 輪到這一方時，前幾格一定已經鎖定：職業賽選用順序是 先 後後 先先 後｜後 先先 後，
 * 不論先後手，輪到的那一組都從第「對手已選數 − 1」格開始。中途才開始讀時，前面的格子不用等計時條。
 */
export const lockedPickCount = (opponentPicks: number) => Math.max(0, opponentPicks - 1);

/**
 * 禁用格數決定選用格最多到第幾格（0 起算，-1＝都不行）：第一輪 6 禁之前不會有選用，第二輪 10 禁之前每隊最多 3 隻
 *（使用者 2026-11-08：禁用期間選用格短暫跳出墨菲特）。
 */
export const maxPickIndex = (visibleBans: number) =>
  visibleBans < 6 ? -1 : visibleBans < 10 ? 2 : 4;

/**
 * 定案時採用哪一隻：鎖定那一刻卡片會展開數據，容易認錯，所以用確認前那幾張最後認到的英雄。
 * 至少要認到兩次：認不出來的英雄（趙信）偶爾會一閃成別隻（特朗德，使用者 2026-11-08），只出現一次的不採用。
 * `history` 是這張之前的紀錄，最後一張是偵測到變化的那張；都不夠回 null，交給一般規則。
 */
export function valueAtLock(history: ReadonlyArray<string | null>): string | null {
  const before = history.slice(0, -1);
  for (let i = before.length - 1; i >= 0; i--) {
    const v = before[i];
    if (v && before.filter((x) => x === v).length >= 2) return v;
  }
  return null;
}

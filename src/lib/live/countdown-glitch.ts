/**
 * 開賽倒數最後 10 秒的故障特效（ADR-097）：只算「這個時間點要畫什麼」，不碰畫布。
 * 同一個時間點永遠得到同一格，所以分頁切回來時可以直接算出當下畫面，也能逐格測試。
 *
 * 每秒的順序：穩定 → 完整數字抖 1～2 次 → 切割（新舊數字混在一起）→ 下一個數字穩定。
 * 紅青線獨立於以上狀態不間斷變動：固定在數字上會讓人看了不舒服（使用者 2026-11-06）。
 */

export const GLITCH_W = 320; // 畫布寬（CSS px）
export const GLITCH_H = 148; // 畫布高，放得進倒數區塊，不會撐高版面
export const GLITCH_CAP_HEIGHT = 56; // 數字高度
const GLITCH_TOP = (GLITCH_H - GLITCH_CAP_HEIGHT) / 2; // 數字上下置中，不撐滿區塊
export const GLITCH_BASE_Y = GLITCH_TOP + GLITCH_CAP_HEIGHT; // 數字底線
export const GLITCH_GLYPH_H = GLITCH_BASE_Y + 10; // 數字層的高度

const FRINGE_SIZE = 2; // 紅青線最粗多少（px）
const FRINGE_MIN = 0.28; // 最細時保留多少（相對最粗），不會停在 0
const FRINGE_SHAKE_GAIN = 1.1; // 抖動時粗細的倍率
const FRINGE_CUT_GAIN = 1.25; // 切割時粗細的倍率
const FRINGE_WANDER_MS = 260; // 粗細變化的快慢
const FRINGE_ORBIT_MS = 900; // 環繞的快慢
const FRINGE_JUMP_MS = 420; // 每隔多久可能跳一次方向
const FRINGE_JUMP_CHANCE = 0.35; // 每次跳方向的機率
const FRINGE_FRAME_MS = 33; // 紅青線更新間隔，帶一點影片的跳格感
const STEP_MS = 40; // 切割每一格的時間，刻意跳格不補間
const BEFORE_MS = 200; // 換數字前開始切割
const AFTER_MS = 260; // 換數字後持續切割
const CUT_AMP = 1.2; // 切片左右錯位的幅度
const SHAKE = 5; // 整個數字晃動的幅度（px）
const SHAKE_Y = 1.5; // 抖動時上下的幅度（px）
const SHAKE_MS = 60; // 抖動節奏：偏移 60ms、回正 60ms，切割前後都一樣
const PRE_SHAKES_MIN = 1; // 切割前，完整數字先抖幾次（最少）
const PRE_SHAKES_MAX = 2; // 切割前，完整數字先抖幾次（最多）
const CUTS_MIN = 2; // 大切片的刀數（最少）
const CUTS_MAX = 3; // 大切片的刀數（最多）
const MIN_BAND = 14; // 大切片的最小高度（px），太薄會認不出數字
const HAIRS_MAX = 2; // 細線數量上限
const DROPOUT = 0.3; // 薄片整條消失的機率（最強時）
const SHARDS = 6; // 往外飛散的碎片數量（最強時）
const SHARD_FLY = 22; // 碎片飛散的距離（px）
const LATE_AMP = 1.35; // 最後 3 秒的強度倍率

const STEPS = Math.round((BEFORE_MS + AFTER_MS) / STEP_MS);

/** 從 10 開始到 1 切割消失為止的總長度（ms）。 */
export const GLITCH_DURATION_MS = 10_000 + AFTER_MS;

export type GlitchFringe = { rx: number; ry: number; cx: number; cy: number };
export type GlitchBand = { y: number; h: number; dx: number; text: number | null };
export type GlitchShard = {
  x: number;
  y: number;
  w: number;
  h: number;
  dx: number;
  dy: number;
  alpha: number;
  text: number | null;
};
export type GlitchFrame = {
  bands: GlitchBand[];
  shards: GlitchShard[];
  shakeX: number;
  shakeY: number;
  fringe: GlitchFringe;
};

/** 同一個種子一定得到同一串亂數。 */
export function glitchRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(a: number, b: number): number {
  const r = glitchRng(Math.imul(a + 1, 2654435761) ^ Math.imul(b + 1, 2246822519));
  r(); // 種子相近時第一個值分布不均，先丟掉
  return r();
}

/** 平滑亂數：在整數點之間平滑內插，得到不停起伏的 0～1。 */
function wander(x: number, channel: number): number {
  const i = Math.floor(x);
  const t = x - i;
  const ease = t * t * (3 - 2 * t);
  return hash(i, channel) * (1 - ease) + hash(i + 1, channel) * ease;
}

/** 紅、青沿同一條線往相反方向偏；粗細起伏、方向緩緩環繞，偶爾突然跳開。 */
function fringeAt(ms: number, gain: number): GlitchFringe {
  const t = Math.floor(ms / FRINGE_FRAME_MS) * FRINGE_FRAME_MS;
  const raw = FRINGE_MIN + wander(t / FRINGE_WANDER_MS, 1) * (1 - FRINGE_MIN);
  const size = FRINGE_SIZE * gain * Math.min(1, raw);
  let jump = Math.floor(t / FRINGE_JUMP_MS);
  while (jump > 0 && hash(jump, 2) >= FRINGE_JUMP_CHANCE) jump--;
  const angle = (wander(t / FRINGE_ORBIT_MS, 3) * 3 + hash(jump, 4)) * Math.PI * 2;
  const rx = Math.cos(angle) * size;
  const ry = Math.sin(angle) * size;
  return { rx, ry, cx: -rx, cy: -ry };
}

/** 整體抖動：rel 是相對「開始切割」的時間；偶數拍偏移、奇數拍回正，切割前後同一組節奏。 */
function shakeAt(rel: number, seed: number, amp: number) {
  const beat = Math.floor(rel / SHAKE_MS);
  if (((beat % 2) + 2) % 2 !== 0) return { shakeX: 0, shakeY: 0, out: false };
  const r = glitchRng(seed * 433 + (beat + 100) * 17);
  const direction = ((((beat / 2) % 2) + 2) % 2 === 0 ? 1 : -1) * (seed % 2 === 0 ? 1 : -1);
  return {
    shakeX: Math.round(direction * SHAKE * amp * (0.75 + r() * 0.25)),
    shakeY: Math.round((r() - 0.5) * 2 * SHAKE_Y * amp),
    out: true,
  };
}

/** 切割：粗細不一的橫帶加上往外甩的碎片，前段多半是舊數字、後段多半是新數字。 */
function cutPieces(
  from: number | null,
  to: number | null,
  step: number,
  seed: number,
  amp: number,
) {
  const r = glitchRng(seed * 97 + step * 13);
  const edges = new Set([0, GLITCH_GLYPH_H]);
  const cuts: number[] = [];
  const wanted = CUTS_MIN + Math.floor(r() * (CUTS_MAX - CUTS_MIN + 1));
  for (let tries = 0; tries < 24 && cuts.length < wanted; tries++) {
    const y = GLITCH_TOP + MIN_BAND + Math.floor(r() * (GLITCH_CAP_HEIGHT - MIN_BAND * 2));
    if (cuts.every((c) => Math.abs(c - y) >= MIN_BAND)) cuts.push(y);
  }
  for (const y of cuts) edges.add(y);
  const hairs = 1 + Math.floor(r() * HAIRS_MAX);
  for (let i = 0; i < hairs; i++) {
    const y = GLITCH_TOP + Math.floor(r() * (GLITCH_CAP_HEIGHT - 6));
    edges.add(y);
    edges.add(y + 1 + Math.floor(r() * 2));
  }
  const sorted = [...edges].sort((a, b) => a - b);
  const progress = (step + 0.5) / STEPS;
  const envelope = Math.sin(Math.PI * progress);
  const newShare = Math.min(1, Math.max(0, (progress - 0.36) / 0.26));

  const bands: GlitchBand[] = sorted.slice(0, -1).map((y, i) => {
    const h = sorted[i + 1] - y;
    const hair = h <= 3;
    const sign = r() < 0.5 ? -1 : 1;
    const size = hair ? 7 + r() * 15 : r() < 0.3 ? 0 : 2 + r() * 9;
    const text = r() < newShare ? to : from;
    // 只有薄片會消失：大塊一消失，數字就少一截，反而認不出來。
    const dropped = !hair && h < MIN_BAND && r() < DROPOUT * envelope;
    return {
      y,
      h,
      dx: Math.round(sign * size * amp * CUT_AMP * envelope),
      text: dropped ? null : text,
    };
  });

  const shards: GlitchShard[] = [];
  const count = Math.round(SHARDS * envelope * amp);
  for (let i = 0; i < count; i++) {
    const sign = r() < 0.5 ? -1 : 1;
    shards.push({
      x: GLITCH_W / 2 - 32 + r() * 64,
      y: GLITCH_TOP + r() * GLITCH_CAP_HEIGHT,
      w: 4 + r() * 20,
      h: 1 + r() * 5,
      dx: Math.round(sign * (5 + r() * SHARD_FLY) * envelope * amp),
      dy: Math.round((r() - 0.5) * 10 * envelope),
      alpha: 0.75 + r() * 0.25,
      text: r() < newShare ? to : from,
    });
  }
  return { bands, shards };
}

const ampFor = (from: number | null, to: number | null) => {
  const low = from ?? to;
  return low !== null && low <= 3 ? LATE_AMP : 1;
};

function transition(
  from: number | null,
  to: number | null,
  step: number,
  seed: number,
  rel: number,
  t: number,
): GlitchFrame {
  const amp = ampFor(from, to);
  const pieces = cutPieces(from, to, Math.min(step, STEPS - 1), seed, amp);
  const { shakeX, shakeY } = shakeAt(rel, seed, amp);
  return { ...pieces, shakeX, shakeY, fringe: fringeAt(t, FRINGE_CUT_GAIN) };
}

/** 穩定時位置靜止，偶爾有一條細線閃一下；切割前完整的數字先抖 1～2 次。 */
function rest(value: number, index: number, local: number, t: number): GlitchFrame {
  const r = glitchRng(index * 211 + 7);
  const whole: GlitchBand[] = [{ y: 0, h: GLITCH_GLYPH_H, dx: 0, text: value }];
  const shakes = PRE_SHAKES_MIN + Math.floor(r() * (PRE_SHAKES_MAX - PRE_SHAKES_MIN + 1));
  const cutAt = 1000 - BEFORE_MS;
  if (local >= cutAt - shakes * SHAKE_MS * 2) {
    const { shakeX, shakeY, out } = shakeAt(local - cutAt, index + 2, ampFor(value, null));
    return {
      bands: whole,
      shards: [],
      shakeX,
      shakeY,
      fringe: fringeAt(t, out ? FRINGE_SHAKE_GAIN : 1),
    };
  }
  const at = AFTER_MS + 40 + r() * 120;
  const still = { shards: [], shakeX: 0, shakeY: 0, fringe: fringeAt(t, 1) };
  if (local >= at && local < at + 66) {
    const y = GLITCH_TOP + 4 + Math.floor(r() * (GLITCH_CAP_HEIGHT - 10));
    const h = 1 + Math.floor(r() * 2);
    return {
      ...still,
      bands: [
        { y: 0, h: y, dx: 0, text: value },
        { y, h, dx: r() < 0.5 ? -5 : 5, text: value },
        { y: y + h, h: GLITCH_GLYPH_H - y - h, dx: 0, text: value },
      ],
    };
  }
  return { ...still, bands: whole };
}

/** t 是進入最後 10 秒後經過的時間（ms）；範圍外回傳 null，畫面交回一般倒數。 */
export function glitchFrameAt(t: number): GlitchFrame | null {
  if (t < 0 || t >= GLITCH_DURATION_MS) return null;
  const index = Math.floor(t / 1000);
  const value = index < 10 ? 10 - index : null;
  const local = t - index * 1000;
  if (local < AFTER_MS) {
    const prev = index === 0 ? null : 11 - index;
    const step = Math.floor((local + BEFORE_MS) / STEP_MS);
    return transition(prev, value, step, index + 1, local + BEFORE_MS, t);
  }
  if (value === null) return null;
  if (local >= 1000 - BEFORE_MS) {
    const next = value > 1 ? value - 1 : null;
    const rel = local - (1000 - BEFORE_MS);
    return transition(value, next, Math.floor(rel / STEP_MS), index + 2, rel, t);
  }
  return rest(value, index, local, t);
}

/** 一般倒數顯示 00:00:10 的那一刻（距離開賽還有 11 秒內）就換成特效，兩邊的數字才接得上。 */
export const GLITCH_LEAD_MS = 11_000;
/** 剩這麼久時，Starts in 與日期淡出，只留數字（使用者 2026-11-08）。 */
export const QUIET_LEAD_MS = 5 * 60_000;
/** 電視關機：壓成一條線、縮成一點、消失。 */
export const TV_OFF_MS = 700;
/** 關機後面板高度收起，下方內容補上來。 */
export const COLLAPSE_MS = 300;

export type CountdownPhase = "count" | "quiet" | "glitch" | "off" | "gone";

/**
 * 倒數區塊在這個時間點的階段：一般 → 剩 5 分鐘只留數字 → 最後 10 秒故障特效 → 電視關機 → 消失。
 * 回傳下一次要切換的時間，元件只要在那時重算一次。
 */
export function countdownPhase(
  now: number,
  target: number,
): { phase: CountdownPhase; next: number | null } {
  const glitchAt = target - GLITCH_LEAD_MS;
  const offAt = glitchAt + GLITCH_DURATION_MS;
  const goneAt = offAt + TV_OFF_MS + COLLAPSE_MS;
  if (now >= goneAt) return { phase: "gone", next: null };
  if (now >= offAt) return { phase: "off", next: goneAt };
  if (now >= glitchAt) return { phase: "glitch", next: offAt };
  if (now >= target - QUIET_LEAD_MS) return { phase: "quiet", next: glitchAt };
  return { phase: "count", next: target - QUIET_LEAD_MS };
}

/** 系列賽標頭的光暈在開賽前多久自動亮起（使用者 2026-11-09：平常懸停才亮，倒數時要亮；ADR-264）。 */
export const HERO_LIT_LEAD_MS = 60_000;

/**
 * 標頭光暈是否自動亮起：開賽前 HERO_LIT_LEAD_MS 起亮，到倒數整塊收起（countdownPhase 的 gone）時恢復成懸停才亮。
 * next 是下一次要重新判斷的時間（null 代表之後都不會再變）。
 */
export function heroLit(now: number, target: number): { lit: boolean; next: number | null } {
  const litAt = target - HERO_LIT_LEAD_MS;
  const goneAt = target - GLITCH_LEAD_MS + GLITCH_DURATION_MS + TV_OFF_MS + COLLAPSE_MS;
  if (now >= goneAt) return { lit: false, next: null };
  if (now >= litAt) return { lit: true, next: goneAt };
  return { lit: false, next: litAt };
}

/** 開發環境 ?cdtest=1：3 秒後開始最後 11 秒的倒數，倒數特效與 BP 第一格的呼吸一起用這個時間。 */
export const COUNTDOWN_TEST_DELAY_MS = 14_000;

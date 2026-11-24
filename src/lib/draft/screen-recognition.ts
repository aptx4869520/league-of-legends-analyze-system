/**
 * 轉播畫面 BP 辨識（使用者 2026-11-05）：瀏覽器擷取直播分頁，從框好的禁用／選用列切出 20 格，
 * 每格縮成小網格後和英雄圖比對。純函式（只吃 RGBA 像素），不碰 DOM，方便測試。
 * - 禁用格是 Data Dragon 方形頭像加一條斜線：參考圖用方形頭像，比對時遮掉斜線附近的格子；
 * - 選用格是英雄預設原畫（splash）的放大裁切，BP 階段不顯示其他造型（ADR-115）：參考圖用 Data Dragon 預設造型原畫，
 *   在原畫上用多種縮放、位置搜尋最吻合的區域；只取格子右上部（左側有暗色漸層、下方有選手名與路線圖示）。
 *   換了造型的選用格認不出來（2026-11-05 Worlds 截圖：10 格中預設造型的 2 格認出、其餘留空，沒有誤判）；
 * - 每格各色版先標準化（減平均、除標準差），轉播調暗、調色不影響比對。
 * 辨識只是建議：同一格連續幾次結果相同才採用，信心不足的格子留空，由使用者手動補。
 */
import { proSteps } from "./next-pick";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Pixels {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}

export type SlotKind = "ban" | "pick";

/** 每種格子的取樣方式：網格大小、取樣範圍（相對格子的比例）、遮罩。 */
export interface SampleSpec {
  cols: number;
  rows: number;
  /** 取樣範圍：格子內 [x0, y0, x1, y1]（0–1）。 */
  area: readonly [number, number, number, number];
  /** 回傳 true 的網格不列入比對（例如禁用斜線）。 */
  mask?: (cx: number, cy: number) => boolean;
}

export const SAMPLE_SPECS: Record<SlotKind, SampleSpec> = {
  ban: {
    cols: 10,
    rows: 10,
    area: [0.08, 0.08, 0.92, 0.92],
    // 斜線由左上往右下：遮掉對角線附近。
    mask: (cx, cy) => Math.abs(cx - cy) < 0.14,
  },
  pick: { cols: 7, rows: 9, area: [0.25, 0.08, 0.95, 0.55] },
};

/**
 * 實際取樣的格子範圍。SAMPLE_SPECS.pick 橫向取 25%–95%，避開藍方卡片左側的選手名；紅方卡片的選手名在右側，
 * 要鏡像成 5%–75%，等於把格子往左移 20%（2026-11-06 實測：紅方全錯，鏡像後全對且距離降到 0.19–0.30）。
 */
export function pickSampleRect(slot: Rect, side: "blue" | "red"): Rect {
  return side === "red" ? { ...slot, x: slot.x - slot.w * 0.2 } : slot;
}

/**
 * 選用格比對用的取樣方式（ADR-263）：轉播把卡片上選手名那一側壓暗（藍方在左、紅方在右），取樣範圍最靠名字的
 * 那一欄會吃到這層暗漸層（瑟菈紛那格實測 (140,133,130) 對參考 (232,218,217)），白底的原畫差最多、整格對不上。
 * 只在取樣這邊遮掉那一欄、其餘照舊標準化，參考圖不必重做；離線實測瑟菈紛 0.757→0.244、其他格也都變近。
 */
export function pickSampleSpec(side: "blue" | "red"): SampleSpec {
  const edge = 1 / SAMPLE_SPECS.pick.cols;
  return {
    ...SAMPLE_SPECS.pick,
    mask: side === "red" ? (cx) => cx > 1 - edge : (cx) => cx < edge,
  };
}

/** 禁用參考圖（方形頭像）的取樣範圍：去掉外框。 */
const BAN_REFERENCE_SPEC: SampleSpec = { ...SAMPLE_SPECS.ban, area: [0.08, 0.08, 0.92, 0.92] };

/** 一列 5 格：把框起來的一列均分。 */
export function stripSlots(strip: Rect, count = 5): Rect[] {
  const w = strip.w / count;
  return Array.from({ length: count }, (_, i) => ({
    x: strip.x + i * w,
    y: strip.y,
    w,
    h: strip.h,
  }));
}

/** 區域內每個網格的平均 RGB（雙線性太貴，直接平均網格內的像素，每格最多取 6×6 點）。 */
function gridColors(px: Pixels, rect: Rect, spec: SampleSpec): Float32Array {
  const [ax0, ay0, ax1, ay1] = spec.area;
  const x0 = rect.x + rect.w * ax0;
  const y0 = rect.y + rect.h * ay0;
  const cw = (rect.w * (ax1 - ax0)) / spec.cols;
  const ch = (rect.h * (ay1 - ay0)) / spec.rows;
  const out = new Float32Array(spec.cols * spec.rows * 3);
  const steps = 6;
  for (let r = 0; r < spec.rows; r++)
    for (let c = 0; c < spec.cols; c++) {
      let R = 0;
      let G = 0;
      let B = 0;
      let n = 0;
      for (let sy = 0; sy < steps; sy++)
        for (let sx = 0; sx < steps; sx++) {
          const x = Math.floor(x0 + (c + (sx + 0.5) / steps) * cw);
          const y = Math.floor(y0 + (r + (sy + 0.5) / steps) * ch);
          if (x < 0 || y < 0 || x >= px.width || y >= px.height) continue;
          const i = (y * px.width + x) * 4;
          R += px.data[i];
          G += px.data[i + 1];
          B += px.data[i + 2];
          n++;
        }
      const o = (r * spec.cols + c) * 3;
      out[o] = n ? R / n : 0;
      out[o + 1] = n ? G / n : 0;
      out[o + 2] = n ? B / n : 0;
    }
  return out;
}

export interface Signature {
  /** 標準化後的特徵；被遮罩的網格為 NaN。 */
  values: Float32Array;
  /** 標準化前的亮度標準差：太低代表是單色（空格）。 */
  contrast: number;
}

/** 取一格的特徵：網格平均色 → 遮罩 → 每個色版各自標準化。 */
export function signature(px: Pixels, rect: Rect, spec: SampleSpec): Signature {
  const raw = gridColors(px, rect, spec);
  const cells = spec.cols * spec.rows;
  const keep = new Array<boolean>(cells);
  for (let r = 0; r < spec.rows; r++)
    for (let c = 0; c < spec.cols; c++)
      keep[r * spec.cols + c] = !spec.mask?.((c + 0.5) / spec.cols, (r + 0.5) / spec.rows);
  const values = new Float32Array(raw.length).fill(NaN);
  const lum: number[] = [];
  for (let k = 0; k < cells; k++)
    if (keep[k]) lum.push(0.299 * raw[k * 3] + 0.587 * raw[k * 3 + 1] + 0.114 * raw[k * 3 + 2]);
  for (let ch = 0; ch < 3; ch++) {
    let sum = 0;
    let sq = 0;
    let n = 0;
    for (let k = 0; k < cells; k++) {
      if (!keep[k]) continue;
      const v = raw[k * 3 + ch];
      sum += v;
      sq += v * v;
      n++;
    }
    const mean = n ? sum / n : 0;
    const sd = Math.sqrt(Math.max(sq / Math.max(n, 1) - mean * mean, 0)) || 1;
    for (let k = 0; k < cells; k++) if (keep[k]) values[k * 3 + ch] = (raw[k * 3 + ch] - mean) / sd;
  }
  const lm = lum.reduce((a, b) => a + b, 0) / Math.max(lum.length, 1);
  const contrast = Math.sqrt(lum.reduce((a, b) => a + (b - lm) ** 2, 0) / Math.max(lum.length, 1));
  return { values, contrast };
}

/** 兩個特徵的平均平方差（略過 NaN）。 */
export function distance(a: Float32Array, b: Float32Array): number {
  let s = 0;
  let n = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    if (Number.isNaN(x) || Number.isNaN(y)) continue;
    s += (x - y) ** 2;
    n++;
  }
  return n ? s / n : Infinity;
}

export interface Reference {
  championId: string;
  values: Float32Array;
}

/**
 * 轉播空格的參考 ID（ADR-123）：空的選用卡片也有固定樣子，比對時會很像深色英雄（紅方空格最接近 Trundle，距離 0.31），
 * 只靠對比門檻擋，影片一有雜訊就會漏。學到空格後，最像空格就當成空格。
 */
export const EMPTY_CARD_ID = "0";

export interface Match {
  championId: string | null;
  /** 最佳距離與第二名距離。 */
  best: number;
  second: number;
  /** 中信心：要連續更多次相同才採用（見 STABLE_FRAMES）。省略視為高信心。 */
  tentative?: boolean;
  /** 最像空格（EMPTY_CARD_ID）。 */
  empty?: boolean;
}

/** 連續幾次相同才採用：中信心要更久，動態的攝影機畫面不可能連續 3 秒都像同一隻（每 0.5 秒一張）。 */
export const STABLE_FRAMES = {
  sure: 3,
  tentative: 6,
  /** 防呆的安全出口（ADR-123）：連續 5 秒都是同一隻就採用，先手判斷錯時不會整排卡住。 */
  override: 10,
};

/** 判定門檻：亮度變化太小視為空格；最佳距離太大或和第二名太接近視為不確定。 */
export const THRESHOLDS = {
  minContrast: 14,
  maxDistance: { ban: 0.4, pick: 0.35 } as Record<SlotKind, number>,
  /** 最佳距離 ÷ 第二名距離必須低於此值（選用格搜尋的視窗多，容易碰巧接近，要求更嚴）。 */
  maxRatio: { ban: 0.55, pick: 0.6 } as Record<SlotKind, number>,
};

/**
 * 比對一格：轉播格子常有幾個像素的偏移，所以格子位置上下左右各挪一點取最好的結果。
 * 回傳的 championId 為 null 代表空格或信心不足。
 */
export function matchSlot(
  px: Pixels,
  rect: Rect,
  kind: SlotKind,
  refs: readonly Reference[],
  exclude: ReadonlySet<string> = new Set(),
): Match {
  const spec = SAMPLE_SPECS[kind];
  // 選用格的參考圖已涵蓋各種位置，不需要再挪格子。
  // 禁用格：框選常有幾到十幾個像素的誤差（2026-11-05 實測偏 11px 就全部失準），
  // 所以在框選位置附近搜尋位移（±18%）與縮放（±10%），取最吻合的位置。選用格的參考圖已涵蓋各種位置。
  const shifts = kind === "ban" ? [-0.18, -0.12, -0.06, 0, 0.06, 0.12, 0.18] : [0];
  const scales = kind === "ban" ? [0.9, 1, 1.1] : [1];
  let bestId: string | null = null;
  let best = Infinity;
  let second = Infinity;
  let contrast = 0;
  // 每個英雄取各偏移中的最小距離，再排名。
  const perChampion = new Map<string, number>();
  for (const sc of scales)
    for (const dx of shifts)
      for (const dy of shifts) {
        const w = rect.w * sc;
        const h = rect.h * sc;
        const sig = signature(
          px,
          {
            x: rect.x + (rect.w - w) / 2 + rect.w * dx,
            y: rect.y + (rect.h - h) / 2 + rect.h * dy,
            w,
            h,
          },
          spec,
        );
        contrast = Math.max(contrast, sig.contrast);
        for (const ref of refs) {
          if (exclude.has(ref.championId)) continue;
          const d = distance(sig.values, ref.values);
          const prev = perChampion.get(ref.championId);
          if (prev === undefined || d < prev) perChampion.set(ref.championId, d);
        }
      }
  for (const [id, d] of perChampion) {
    if (d < best) {
      second = best;
      best = d;
      bestId = id;
    } else if (d < second) second = d;
  }
  const confident =
    contrast >= THRESHOLDS.minContrast &&
    best <= THRESHOLDS.maxDistance[kind] &&
    best / second <= THRESHOLDS.maxRatio[kind];
  return { championId: confident ? bestId : null, best, second };
}

/** 禁用參考圖（方形頭像）的特徵。 */
export function banReference(px: Pixels): Float32Array {
  return signature(px, { x: 0, y: 0, w: px.width, h: px.height }, BAN_REFERENCE_SPEC).values;
}

/**
 * 穩定判定：同一格連續 `need` 次辨識結果相同才更新（選用階段滑鼠停在英雄上也會顯示，避免一閃而過的結果）。
 * 空格（null）同樣要連續出現才清除，避免轉場時誤清。
 */
export function stabilize(
  history: ReadonlyArray<string | null>,
  current: string | null,
  need = 3,
): string | null {
  const recent = history.slice(-need);
  if (recent.length < need) return current;
  return recent.every((v) => v === recent[0]) ? recent[0] : current;
}

/**
 * 中信心的穩定判定（ADR-129）：影片雜訊會讓中信心的格子偶爾掉成「認不出來」，要求連續完全相同的話，
 * 一次雜訊就要從頭數，可能永遠等不到。所以最近幾次裡同一隻出現夠多次、中間沒有出現別隻就採用；出現別隻（滑過）仍然不採用。
 */
export function stabilizeTentative(
  history: ReadonlyArray<string | null>,
  current: string | null,
  need = STABLE_FRAMES.tentative,
  window = need + 2,
): string | null {
  const recent = history.slice(-window);
  const seen = recent.filter((v): v is string => v !== null);
  if (seen.length >= need && seen.every((v) => v === seen[0])) return seen[0];
  return stabilize(history, current, need);
}

/**
 * 已鎖定格子的保護（ADR-141，用 35 張真實畫面查出來）：英雄選定時轉播會把那張卡加寬顯示數據，同一側其他卡片被擠窄、位置偏移，
 * 框選是固定的，所以取樣會對不上幾十秒。短暫認不出不能清掉已鎖定的英雄，不確定的結果也不能蓋掉它。
 * - 認不出：連續 `clearTicks` 次才清（一直是空的才算誤判，要能自己恢復）。
 * - 換成別隻：只接受高信心（選完後換位是真的會換），或連續很久都是同一隻。
 * - 新格子：已經鎖在別格的英雄不採用（同一隻不會出現兩次，多半是位置偏移認到隔壁）。
 * - `reset`：確定是新的一局，照辨識結果走。
 */
export const GUARD_CLEAR_TICKS = 60;

/**
 * 換位整方一次更新（使用者 2026-11-09：最後一手選完馬上換位，那格卡住、其他英雄消失一下）。
 * 一格一格判斷時，換過去的英雄被「已在別格」擋住、原本的格子又要連續 5 秒才改，中間會有英雄暫時不在任何一格。
 * 換位是同一方的英雄互換位置，所以整方一起看：每格連續幾張都認成同一隻（`seen`，認不出的格子維持原值），
 * 組出來的新排列若是乾淨的換位——至少一隻已記錄的英雄移到別格、沒有重複、不撞到其他格（`others`）、
 * 新出現的英雄最多 `allowNew` 隻（還沒採用的最後一手）——就整方採用；否則回傳 null，照原本的規則走。
 */
export function swapAssign(
  current: ReadonlyArray<string | null>,
  seen: ReadonlyArray<string | null>,
  others: ReadonlySet<string>,
  allowNew: number,
): Array<string | null> | null {
  const moved = seen.some((v, i) => v !== null && v !== current[i] && current.includes(v));
  if (!moved) return null;
  const result = current.map((v, i) => seen[i] ?? v);
  const filled = result.filter((v): v is string => v !== null);
  if (new Set(filled).size !== filled.length) return null;
  if (filled.some((v) => others.has(v))) return null;
  const known = new Set(current.filter(Boolean));
  if (filled.filter((v) => !known.has(v)).length > allowNew) return null;
  // 已記錄的英雄不能因為換位就不見（例如只認到一半的換位）。
  if ([...known].some((v) => !filled.includes(v as string))) return null;
  return result;
}

export function guardSlot(options: {
  current: string | null;
  /** 穩定判定算出來的新值。 */
  value: string | null;
  tentative: boolean;
  /** 最近幾次都認成這一隻（安全出口，同 STABLE_FRAMES.override）。 */
  persistent: boolean;
  /** 連續幾次認不出。 */
  blankRun: number;
  /** 這隻已經鎖在別的格子。 */
  takenElsewhere: boolean;
  reset: boolean;
  clearTicks?: number;
  /**
   * BP 還沒選完。鎖定時那張卡會展開顯示數據，旁邊的卡被擠窄後容易認錯（使用者 2026-11-08 回報亂跳）：
   * 選完前已填的格子要連續認成同一隻夠久才改。選完後的換位不受影響。
   */
  midDraft?: boolean;
}): string | null {
  const { current, value, tentative, persistent, blankRun, takenElsewhere, reset, midDraft } =
    options;
  if (reset || value === current) return value;
  if (value === null) return blankRun >= (options.clearTicks ?? GUARD_CLEAR_TICKS) ? null : current;
  if (current === null) return takenElsewhere ? null : value;
  if (midDraft && !persistent) return current;
  return !tentative || persistent ? value : current;
}

/**
 * 畫面沒變就沿用上次的比對結果（ADR-129）。特徵有標準化，卡片由暗變亮時幾乎不變，只看特徵的話，
 * 淡入初期算出的「認不出來」會一直被沿用（秒選時卡片直接淡入，整格就卡住）；所以對比明顯改變也要重新比對。
 */
export function canReuseMatch(
  prev: { values: Float32Array; contrast: number },
  values: Float32Array,
  contrast: number,
): boolean {
  if (distance(values, prev.values) >= 0.01) return false;
  return Math.abs(contrast - prev.contrast) <= Math.max(prev.contrast, 1) * 0.15;
}

export type SideSlots = Record<"blue" | "red", Record<SlotKind, Array<string | null>>>;

/**
 * 空的選用卡片是半透明的，後面的影片會透出來，對比可能不低；但整張都被壓暗（ADR-125、126）。
 * 看 RGB 最亮通道的 95 百分位，不看亮度：亮度公式裡紅色權重低，暗紅的 Ornn 會被當成空格。
 * 實測空格最多 72，有英雄的格子最少 157；173 隻預設原畫最差的裁切只有 7 隻低於 80。
 * 禁用格也用它判斷畫面是否全黑（轉場）。
 */
const DARK_CARD_VALUE = 80;

export function isDarkCard(px: Pixels, rect: Rect): boolean {
  const values: number[] = [];
  const x0 = Math.max(0, Math.floor(rect.x + rect.w * 0.25));
  const x1 = Math.min(px.width, Math.floor(rect.x + rect.w * 0.95));
  const y0 = Math.max(0, Math.floor(rect.y + rect.h * 0.08));
  const y1 = Math.min(px.height, Math.floor(rect.y + rect.h * 0.55));
  const step = Math.max(1, Math.floor((x1 - x0) / 24));
  for (let y = y0; y < y1; y += step)
    for (let x = x0; x < x1; x += step) {
      const i = (y * px.width + x) * 4;
      values.push(Math.max(px.data[i], px.data[i + 1], px.data[i + 2]));
    }
  if (values.length === 0) return false;
  values.sort((a, b) => a - b);
  return values[Math.floor(values.length * 0.95)] < DARK_CARD_VALUE;
}

/**
 * 看不到 BP 畫面（ADR-124）：框選跑掉（全螢幕切換、視窗縮放）或轉播切到別的畫面時，已鎖定的格子幾乎全部對不上。
 * 這時整張畫面都不可信：不寫入、不清除，等畫面回來或重新框選。至少鎖定 3 格才判斷，換位時禁用格還對得上。
 */
export function overlayLost(
  slots: ReadonlyArray<{ current: string | null; seen: string | null }>,
): boolean {
  const locked = slots.filter((s) => s.current);
  if (locked.length < 3) return false;
  return locked.filter((s) => s.seen === s.current).length / locked.length < 1 / 3;
}

/**
 * 依選用順序的防呆（ADR-123，使用者 2026-11-07）：這一手之前有格子「確定是空的」，這格就還不可能選好，不採用新結果。
 * 只有確定空才擋；格子有畫面但認不出來（例如變暗的 Ryze）不算空，後面照常，一格認不出才不會整排卡住。
 * `first` 未知時只看同一方的前面幾格；已經採用的結果不在這裡清除（換位階段與修正要能動）。
 * 呼叫端另有安全出口（STABLE_FRAMES.override）。
 */
export function blockedPicks(
  isEmpty: (side: "blue" | "red", slot: number) => boolean,
  first: "blue" | "red" | null,
): Set<string> {
  const blocked = new Set<string>();
  const order = first
    ? pickOrder(first)
    : (["blue", "red"] as const).flatMap((side) => [0, 1, 2, 3, 4].map((slot) => ({ side, slot })));
  const seenEmpty = { blue: false, red: false };
  for (const { side, slot } of order) {
    const before = first ? seenEmpty.blue || seenEmpty.red : seenEmpty[side];
    if (before) blocked.add(`${side}-pick-${slot}`);
    if (isEmpty(side, slot)) seenEmpty[side] = true;
  }
  return blocked;
}

/** 職業賽 10 手選用的先後，依規則檔的 20 步順序。 */
function pickOrder(first: "blue" | "red") {
  const next = { blue: 0, red: 0 };
  return proSteps(first)
    .filter((s) => s.type === "pick")
    .map((s) => ({ side: s.side, slot: next[s.side]++ }));
}

/**
 * 轉播格的位置不等於禁選順序（紅方禁用由右往左填、選用最後會換位），
 * 所以每方每種只保留「有英雄的格子」並依格子順序壓緊；`reverse` 為 true 的列由右往左。
 */
export function compactSlots(
  slots: SideSlots,
  reverse: Partial<Record<`${"blue" | "red"}-${SlotKind}`, boolean>> = {},
): SideSlots {
  const out = { blue: { ban: [], pick: [] }, red: { ban: [], pick: [] } } as SideSlots;
  for (const side of ["blue", "red"] as const)
    for (const kind of ["ban", "pick"] as const) {
      const list = slots[side][kind].filter((v): v is string => v !== null);
      out[side][kind] = reverse[`${side}-${kind}`] ? list.reverse() : list;
    }
  return out;
}

/** 原畫視窗的縮放（視窗高 ÷ 原畫高）與移動步距（相對原畫寬高）。 */
const SPLASH_SCALES = [0.55, 0.47, 0.4];
const SPLASH_STEP = { x: 0.03, y: 0.05 };

/**
 * 選用格參考：在原畫上切出和格子取樣範圍同比例的各種視窗，每個視窗一組特徵。
 * `slotAspect` 是轉播選用格的寬 ÷ 高（框選後才知道）。原畫建議先縮到約 240×142 再傳入。
 */
export function splashReferences(px: Pixels, championId: string, slotAspect: number): Reference[] {
  const spec = SAMPLE_SPECS.pick;
  const [ax0, ay0, ax1, ay1] = spec.area;
  const aspect = (slotAspect * (ax1 - ax0)) / (ay1 - ay0);
  const whole: SampleSpec = { ...spec, area: [0, 0, 1, 1] };
  const out: Reference[] = [];
  for (const scale of SPLASH_SCALES) {
    const h = px.height * scale;
    const w = h * aspect;
    for (let x = 0; x + w <= px.width + 0.01; x += px.width * SPLASH_STEP.x)
      for (let y = 0; y + h <= px.height + 0.01; y += px.height * SPLASH_STEP.y)
        out.push({ championId, values: signature(px, { x, y, w, h }, whole).values });
  }
  return out;
}

/**
 * 造型頭像參考（ADR-068）：每款造型的頭像（方形、以臉為中心）切出和選用格取樣區同比例的視窗，
 * 特徵量化成 int8 打包，2,178 款 × 約 77 個視窗約 32MB（Float32 會是 4 倍）。
 */
export interface PackedReferences {
  /** 每一列的英雄 ID。 */
  championIds: string[];
  dims: number;
  data: Int8Array;
}

const SKIN_SCALES = [1, 0.85, 0.7, 0.55];
const SKIN_STEP = 0.08;
/** 標準化後的特徵乘上這個值再取整數（±127 約等於 ±4 個標準差）。 */
const QUANT = 32;

/** 一張造型頭像的所有視窗特徵（`slotAspect`＝轉播選用格的寬 ÷ 高）。 */
export function skinTileWindows(
  px: Pixels,
  slotAspect: number,
  scales: readonly number[] = SKIN_SCALES,
): Float32Array[] {
  const spec = SAMPLE_SPECS.pick;
  const [ax0, ay0, ax1, ay1] = spec.area;
  const aspect = (slotAspect * (ax1 - ax0)) / (ay1 - ay0);
  const whole: SampleSpec = { ...spec, area: [0, 0, 1, 1] };
  const out: Float32Array[] = [];
  for (const scale of scales) {
    const h = px.height * scale;
    const w = Math.min(px.width, h * aspect);
    for (let x = 0; x + w <= px.width + 0.01; x += px.width * SKIN_STEP)
      for (let y = 0; y + h <= px.height + 0.01; y += px.height * SKIN_STEP)
        out.push(signature(px, { x, y, w, h }, whole).values);
  }
  return out;
}

/**
 * 置中版原畫（Data Dragon centered）的選用格參考（ADR-260）：2026 Worlds 轉播的選用卡片就是置中版原畫取完整高度、
 * 水平置中裁成直式，比對只取卡片上半部，所以瑟菈紛、維克特這類臉部特寫的卡片，造型頭像（48×48、構圖不同）對不上。
 * 照卡片的裁法切：卡片高＝原畫高×scale、寬＝卡片高×選用格寬高比，水平以 cx 為中心、上緣在 top；
 * 取樣區比照 pickSampleRect＋SAMPLE_SPECS.pick：藍方卡片寬 25–95%、紅方往左移 20%（5–75%），高 8–55%。
 * 用四局存下的畫面驗證：認對多 27 格、認錯沒有增加（3 局各少 1、1 局不變）。
 */
const CENTERED_SCALES = [1, 0.92, 0.85, 0.75, 0.65];
const CENTERED_CENTERS = [0.5, 0.45, 0.55, 0.4, 0.6];
const CENTERED_TOPS = [0, 0.04, 0.1];
const CENTERED_SHIFTS = [0, -0.2];
export function centeredSplashWindows(px: Pixels, slotAspect: number): Float32Array[] {
  const [ax0, ay0, ax1, ay1] = SAMPLE_SPECS.pick.area;
  const whole: SampleSpec = { ...SAMPLE_SPECS.pick, area: [0, 0, 1, 1] };
  const out: Float32Array[] = [];
  for (const scale of CENTERED_SCALES)
    for (const cx of CENTERED_CENTERS)
      for (const top of CENTERED_TOPS)
        for (const shift of CENTERED_SHIFTS) {
          const ch = px.height * scale;
          const cw = ch * slotAspect;
          const x = px.width * cx - cw / 2 + cw * shift;
          const rect = {
            x: x + cw * ax0,
            y: px.height * top + ch * ay0,
            w: cw * (ax1 - ax0),
            h: ch * (ay1 - ay0),
          };
          if (rect.x < 0 || rect.x + rect.w > px.width || rect.y + rect.h > px.height) continue;
          out.push(signature(px, rect, whole).values);
        }
  return out;
}

/** 把多組（英雄 ID, 特徵）打包成 int8。 */
export function packReferences(
  rows: ReadonlyArray<{ championId: string; values: Float32Array }>,
): PackedReferences {
  const dims = rows[0]?.values.length ?? 0;
  const data = new Int8Array(rows.length * dims);
  rows.forEach((r, i) => {
    for (let d = 0; d < dims; d++) {
      const v = r.values[d];
      data[i * dims + d] = Number.isNaN(v)
        ? 0
        : Math.max(-127, Math.min(127, Math.round(v * QUANT)));
    }
  });
  return { championIds: rows.map((r) => r.championId), dims, data };
}

/** 合併多個分批建立的打包參考。 */
export function concatPacked(parts: readonly PackedReferences[]): PackedReferences {
  const dims = parts.find((p) => p.dims > 0)?.dims ?? 0;
  const data = new Int8Array(parts.reduce((n, p) => n + p.data.length, 0));
  let o = 0;
  for (const p of parts) {
    data.set(p.data, o);
    o += p.data.length;
  }
  return { championIds: parts.flatMap((p) => p.championIds), dims, data };
}

/**
 * 選用格比對的門檻（ADR-115）。BP 選用格只顯示預設原畫（使用者 2026-11-07 確認），只比預設造型。
 * BLG vs DK 三張畫面：正確的比值多在 0.75 以內，錯的在 0.82 以上。
 */
export const SKIN_THRESHOLDS = {
  sure: { maxDistance: 0.4, maxRatio: 0.65 },
  tentative: { maxDistance: 0.8, maxRatio: 0.8 },
};

export const EXACT_MATCH = { maxDistance: 0.05, maxRatio: 0.5 };

/** 選用格比對的信心等級；null＝分不出來或空格。 */
export function packedConfidence(
  best: number,
  second: number,
  contrast: number,
): "sure" | "tentative" | null {
  // 幾乎完全吻合學過的參考時，不看對比度（ADR-141）：奧恩的原畫很暗，對比度低於門檻，距離只有 0.007 也被當空格。
  if (best <= EXACT_MATCH.maxDistance && best / second <= EXACT_MATCH.maxRatio) return "sure";
  if (contrast < THRESHOLDS.minContrast) return null;
  const passes = (t: { maxDistance: number; maxRatio: number }) =>
    best <= t.maxDistance && best / second <= t.maxRatio;
  if (passes(SKIN_THRESHOLDS.sure)) return "sure";
  return passes(SKIN_THRESHOLDS.tentative) ? "tentative" : null;
}

/**
 * 選用格對造型頭像比對：每個英雄取所有造型、視窗中的最小距離。
 * 給了 side 就遮掉選手名那一欄（pickSampleSpec，ADR-263），只比其餘的維度、距離以實際比的維度數平均。
 */
export function matchPacked(
  px: Pixels,
  rect: Rect,
  refs: PackedReferences,
  exclude: ReadonlySet<string> = new Set(),
  side?: "blue" | "red",
): Match {
  const sig = signature(px, rect, side ? pickSampleSpec(side) : SAMPLE_SPECS.pick);
  const { data, dims } = refs;
  const used: number[] = [];
  const q = new Float32Array(dims);
  for (let d = 0; d < dims; d++) {
    if (Number.isNaN(sig.values[d])) continue;
    q[d] = sig.values[d] * QUANT;
    used.push(d);
  }
  const perChampion = new Map<string, number>();
  for (let i = 0; i < refs.championIds.length; i++) {
    const id = refs.championIds[i];
    if (exclude.has(id)) continue;
    let s = 0;
    const o = i * dims;
    for (const d of used) {
      const diff = q[d] - data[o + d];
      s += diff * diff;
    }
    const prev = perChampion.get(id);
    if (prev === undefined || s < prev) perChampion.set(id, s);
  }
  let bestId: string | null = null;
  let best = Infinity;
  let second = Infinity;
  for (const [id, s] of perChampion) {
    const d = s / (Math.max(used.length, 1) * QUANT * QUANT);
    if (d < best) {
      second = best;
      best = d;
      bestId = id;
    } else if (d < second) second = d;
  }
  if (bestId === EMPTY_CARD_ID) return { championId: null, best, second, empty: true };
  const confidence = packedConfidence(best, second, sig.contrast);
  return {
    championId: confidence ? bestId : null,
    best,
    second,
    tentative: confidence === "tentative",
  };
}

/** 取一塊區域的亮度網格（每格取樣數點平均）。 */
function lumaGrid(px: Pixels, rect: Rect, cols: number, rows: number): Float32Array {
  const out = new Float32Array(cols * rows);
  const steps = 3;
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++) {
      let sum = 0;
      let n = 0;
      for (let sy = 0; sy < steps; sy++)
        for (let sx = 0; sx < steps; sx++) {
          const x = Math.floor(rect.x + (rect.w * (c + (sx + 0.5) / steps)) / cols);
          const y = Math.floor(rect.y + (rect.h * (r + (sy + 0.5) / steps)) / rows);
          if (x < 0 || y < 0 || x >= px.width || y >= px.height) continue;
          const i = (y * px.width + x) * 4;
          sum += 0.299 * px.data[i] + 0.587 * px.data[i + 1] + 0.114 * px.data[i + 2];
          n++;
        }
      out[r * cols + c] = n ? sum / n : 0;
    }
  return out;
}

/** Logo 的形狀：透明度網格（0–1）。轉播上的 Logo 多為白色單色，只比形狀、不比顏色。 */
export function logoShape(
  px: Pixels,
  size = 48,
): { size: number; aspect: number; alpha: Float32Array } {
  let x0 = px.width;
  let y0 = px.height;
  let x1 = 0;
  let y1 = 0;
  for (let y = 0; y < px.height; y++)
    for (let x = 0; x < px.width; x++)
      if (px.data[(y * px.width + x) * 4 + 3] > 64) {
        x0 = Math.min(x0, x);
        x1 = Math.max(x1, x);
        y0 = Math.min(y0, y);
        y1 = Math.max(y1, y);
      }
  const w = Math.max(1, x1 - x0 + 1);
  const h = Math.max(1, y1 - y0 + 1);
  const alpha = new Float32Array(size * size);
  for (let r = 0; r < size; r++)
    for (let c = 0; c < size; c++) {
      const x = Math.min(px.width - 1, Math.floor(x0 + ((c + 0.5) / size) * w));
      const y = Math.min(px.height - 1, Math.floor(y0 + ((r + 0.5) / size) * h));
      alpha[r * size + c] = px.data[(y * px.width + x) * 4 + 3] / 255;
    }
  return { size, aspect: w / h, alpha };
}

export type LogoShape = ReturnType<typeof logoShape>;

/** Logo 形狀在區域內的最佳相關係數（滑動位置與大小，-1～1）。 */
export function logoScore(px: Pixels, region: Rect, logo: LogoShape): number {
  const cols = 48;
  const rows = Math.max(8, Math.round((cols * region.h) / region.w));
  const grid = lumaGrid(px, region, cols, rows);
  let best = -1;
  for (const scale of [0.45, 0.55, 0.65, 0.75, 0.85, 0.95]) {
    const tw = Math.round(cols * scale);
    const th = Math.round((tw / logo.aspect / (region.w / cols)) * (region.h / rows));
    if (tw < 6 || th < 4 || th > rows) continue;
    const t = new Float32Array(tw * th);
    let tm = 0;
    for (let r = 0; r < th; r++)
      for (let c = 0; c < tw; c++) {
        const v =
          logo.alpha[
            Math.floor(((r + 0.5) / th) * logo.size) * logo.size +
              Math.floor(((c + 0.5) / tw) * logo.size)
          ];
        t[r * tw + c] = v;
        tm += v;
      }
    tm /= t.length;
    let tv = 0;
    for (const v of t) tv += (v - tm) ** 2;
    if (tv < 1e-6) continue;
    for (let oy = 0; oy + th <= rows; oy += 2)
      for (let ox = 0; ox + tw <= cols; ox += 2) {
        let gm = 0;
        for (let r = 0; r < th; r++)
          for (let c = 0; c < tw; c++) gm += grid[(oy + r) * cols + ox + c];
        gm /= t.length;
        let gv = 0;
        let cov = 0;
        for (let r = 0; r < th; r++)
          for (let c = 0; c < tw; c++) {
            const d = grid[(oy + r) * cols + ox + c] - gm;
            gv += d * d;
            cov += d * (t[r * tw + c] - tm);
          }
        if (gv < 1e-3) continue;
        const ncc = cov / Math.sqrt(gv * tv);
        if (ncc > best) best = ncc;
      }
  }
  return best;
}

/** 中央面板比對雙方 Logo 的區域：藍方選用列右緣到紅方選用列左緣，取放 Logo 的高度，分左右兩半。 */
export function centerLogoRegions(
  bluePick: Rect,
  redPick: Rect,
): { left: Rect; right: Rect } | null {
  const x0 = bluePick.x + bluePick.w;
  const x1 = redPick.x;
  if (x1 - x0 < 4) return null;
  const y = bluePick.y + bluePick.h * 0.25;
  const h = bluePick.h * 0.55;
  const w = (x1 - x0) / 2;
  return { left: { x: x0, y, w, h }, right: { x: x0 + w, y, w, h } };
}

/** 轉播現在輪到誰（ADR-118）：`pick` 是亮起的選用格；禁用階段或看不出是哪一格時為 null。 */
export interface BroadcastTurn {
  side: "blue" | "red";
  pick: number | null;
}

const regionMean = (px: Pixels, r: Rect) => {
  let R = 0;
  let G = 0;
  let B = 0;
  let n = 0;
  const stepX = Math.max(1, Math.floor(r.w / 12));
  const stepY = Math.max(1, Math.floor(r.h / 24));
  for (let y = Math.floor(r.y); y < r.y + r.h; y += stepY)
    for (let x = Math.floor(r.x); x < r.x + r.w; x += stepX) {
      if (x < 0 || y < 0 || x >= px.width || y >= px.height) continue;
      const i = (y * px.width + x) * 4;
      R += px.data[i];
      G += px.data[i + 1];
      B += px.data[i + 2];
      n++;
    }
  return n ? { r: R / n, g: G / n, b: B / n } : { r: 0, g: 0, b: 0 };
};

/**
 * 亮起的卡片是純的陣營色，另一個色版幾乎是 0。不能只看偏紅或偏藍：Qiyana、Rumble 的原畫本身就偏暖。
 * 實測（BLG vs DK）：亮起的藍方 紅÷藍 0.10、0.28；原畫 Galio 0.85；紅方原畫 綠÷紅 0.57 以上。
 */
export function isSideTint(c: { r: number; g: number; b: number }, side: "blue" | "red"): boolean {
  return side === "blue"
    ? c.b >= 60 && c.r / c.b <= 0.4
    : c.r >= 70 && Math.max(c.g, c.b) / c.r <= 0.42;
}

/**
 * 換位階段（選完後換位置、換符文）的計時條是青色（實測 0,233,250），藍方的條是 0,125,224：
 * 綠色很高就是換位條，不算藍方（使用者 2026-11-09：最後一手沒鎖定卻被當成已選）。
 * 2026 Worlds 決賽改成淡米色（實測 248–252,212–214,167–182，使用者 2026-11-15，ADR-473），原本會被當成紅方的條。
 * 紅方的條綠色都很低（存檔畫面全部 ≤120），所以「紅、綠都高、紅明顯多於藍」就是米色換位條；
 * 紅多於藍才算，轉場的白色字卡不會被當成換位條。
 */
const isSwapBar = (r: number, g: number, b: number) =>
  (g > 190 && b > 200 && r < 90) || (r > 200 && g > 180 && b > 120 && r - b > 40 && r - g < 60);

/** 計時條這一點的顏色：陣營色或換位階段的青色；都不是時為 null。 */
function barSideAt(px: Pixels, x: number, y: number): TimerBarReading["side"] | null {
  if (x < 0 || x >= px.width) return null;
  const i = (y * px.width + Math.floor(x)) * 4;
  const r = px.data[i];
  const g = px.data[i + 1];
  const b = px.data[i + 2];
  if (isSwapBar(r, g, b)) return "swap";
  if (b - r > 60 && b > 100) return "blue";
  if (r - b > 60 && r > 110) return "red";
  return null;
}

export interface TimerBarReading {
  /** 哪一方的條；`swap`：選完後換位置、換符文階段的青色條，不屬於任何一方。 */
  side: "blue" | "red" | "swap";
  /** 剩餘長度占雙方選用區總寬的比例（0–1）。 */
  ratio: number;
}

/** 太短無法和中線的小圖案區分；左右差太多就不是計時條。實測真實轉播左右差 ≤ 0.002。 */
const TIMER_BAR = { minRatio: 0.01, maxSkew: 0.005 };

/**
 * 讀轉播計時條的剩餘長度（使用者 2026-11-07）：條從兩端往中線縮，所以從中線往兩邊找連續的陣營色。
 * 左右不對稱就當成不是計時條（轉場、字卡）。T1 vs KC 的 35 張實際畫面裡，有效的計時條都通過。
 */
export function readTimerBar(px: Pixels, bluePick: Rect, redPick: Rect): TimerBarReading | null {
  const left = bluePick.x;
  const right = redPick.x + redPick.w;
  const full = right - left;
  const y = Math.round(bluePick.y - bluePick.h * 0.03);
  if (y < 0 || y >= px.height || full <= 0) return null;
  const cx = Math.round((left + right) / 2);
  const side = barSideAt(px, cx, y);
  if (!side) return null;
  const step = Math.max(1, Math.floor(full / 800));
  let l = cx;
  let r = cx;
  while (l - step >= left && barSideAt(px, l - step, y) === side) l -= step;
  while (r + step <= right && barSideAt(px, r + step, y) === side) r += step;
  const ratio = (r - l) / full;
  if (ratio < TIMER_BAR.minRatio) return null;
  if (Math.abs(cx - l - (r - cx)) / full > TIMER_BAR.maxSkew) return null;
  return { side, ratio: Math.min(1, ratio) };
}

/**
 * 看轉播現在輪到誰：選用格上方的計時條顏色就是輪到的那方；再看那方哪一張卡片亮著。
 * 看不到計時條（版面不同、轉場）回傳 null，由呼叫端決定是否退回依數量推算。
 * `isFilled`：這張畫面上該格有沒有內容。選用由左往右填，亮著的格子右邊不可能已經有英雄；
 * 只看顏色時，Anivia 這種冰藍色原畫會被當成亮著，永遠不採用，也永遠判定不了選完（ADR-129）。
 */
export function detectBroadcastTurn(
  px: Pixels,
  bluePick: Rect,
  redPick: Rect,
  isFilled?: (side: "blue" | "red", slot: number) => boolean,
): BroadcastTurn | null {
  const x0 = bluePick.x + bluePick.w * 0.2;
  const x1 = redPick.x + redPick.w * 0.8;
  const y = Math.round(bluePick.y - bluePick.h * 0.03);
  if (y < 0 || x1 <= x0) return null;
  let blue = 0;
  let red = 0;
  let total = 0;
  const step = Math.max(1, Math.floor((x1 - x0) / 120));
  for (let x = Math.floor(x0); x < x1; x += step) {
    if (x < 0 || x >= px.width) continue;
    const i = (y * px.width + x) * 4;
    const [r, g, b] = [px.data[i], px.data[i + 1], px.data[i + 2]];
    if (isSwapBar(r, g, b)) continue;
    if (b - r > 60 && b > 100) blue++;
    else if (r - b > 60 && r > 110) red++;
    total++;
  }
  const clear =
    total > 0 && Math.max(blue, red) >= total * 0.08 && (blue >= red * 3 || red >= blue * 3);
  // 最後幾秒條很短，取樣數不夠：改看中線往外的條，黃光才不會在倒數尾端消失。
  const bar = readTimerBar(px, bluePick, redPick)?.side;
  const side = clear ? (blue > red ? "blue" : "red") : bar === "swap" ? undefined : bar;
  if (!side) return null;
  const strip = side === "blue" ? bluePick : redPick;
  const slots = stripSlots(strip);
  const tinted = slots.map((slot) =>
    // 卡片靠中線的邊：選手名在外側，這一側比較乾淨。
    isSideTint(
      regionMean(px, {
        x: side === "blue" ? slot.x + slot.w * 0.9 : slot.x,
        y: slot.y + slot.h * 0.1,
        w: slot.w * 0.1,
        h: slot.h * 0.8,
      }),
      side,
    ),
  );
  // 同時輪到兩手時兩格都亮：右邊那格也亮著，不算「已經有英雄」，第一格仍要擋住。
  const lockedAfter = (i: number) =>
    slots.some((_, j) => j > i && !tinted[j] && isFilled?.(side, j) === true);
  const lit = tinted.findIndex((t, i) => t && !lockedAfter(i));
  return { side, pick: lit >= 0 ? lit : null };
}

/**
 * 中央面板比分框下方的文字區（ADR-114）：左右各一段，例如「BLUE SIDE」和「1ST PICK」。
 * 2026 年起選邊與先後選分開，轉播直接把先手方標在這裡，比推算可靠。避開比分框與中間的三角形。
 */
export function firstPickLabelRegions(
  bluePick: Rect,
  redPick: Rect,
): { left: Rect; right: Rect } | null {
  const x0 = bluePick.x + bluePick.w;
  const gap = redPick.x - x0;
  if (gap < 4) return null;
  const y = bluePick.y + bluePick.h * 0.25;
  const h = bluePick.h * 0.11;
  return {
    left: { x: x0 + gap * 0.03, y, w: gap * 0.42, h },
    right: { x: x0 + gap * 0.55, y, w: gap * 0.42, h },
  };
}

const LABEL_COLS = 40;
const LABEL_ROWS = 8;

/** 把一塊區域的文字二值化、裁到文字範圍，再縮成固定網格；太暗或沒有文字回傳 null。 */
export function labelGrid(px: Pixels, rect: Rect): Uint8Array | null {
  const x0 = Math.max(0, Math.floor(rect.x));
  const y0 = Math.max(0, Math.floor(rect.y));
  const x1 = Math.min(px.width, Math.ceil(rect.x + rect.w));
  const y1 = Math.min(px.height, Math.ceil(rect.y + rect.h));
  if (x1 - x0 < LABEL_COLS / 2 || y1 - y0 < LABEL_ROWS / 2) return null;
  const luma = (x: number, y: number) => {
    const i = (y * px.width + x) * 4;
    return 0.299 * px.data[i] + 0.587 * px.data[i + 1] + 0.114 * px.data[i + 2];
  };
  let lo = 255;
  let hi = 0;
  for (let y = y0; y < y1; y++)
    for (let x = x0; x < x1; x++) {
      const v = luma(x, y);
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  if (hi < 90 || hi - lo < 60) return null;
  const cut = (lo + hi) / 2;
  // 只取最明顯的一行：框選偏一點時，比分框或卡片的亮邊也會進到區域裡，但它們和文字之間有空白隔開。
  const span = (counts: readonly number[], minOn: number, maxGap: number) => {
    let best = { from: -1, to: -1, sum: 0 };
    let cur = { from: -1, to: -1, sum: 0 };
    let gap = 0;
    counts.forEach((v, i) => {
      if (v >= minOn) {
        if (cur.from < 0) cur = { from: i, to: i, sum: v };
        else cur = { from: cur.from, to: i, sum: cur.sum + v };
        gap = 0;
      } else if (cur.from >= 0 && ++gap > maxGap) {
        if (cur.sum > best.sum) best = cur;
        cur = { from: -1, to: -1, sum: 0 };
      }
    });
    return cur.sum > best.sum ? cur : best;
  };
  const rows = Array.from({ length: y1 - y0 }, (_, r) => {
    let on = 0;
    for (let x = x0; x < x1; x++) if (luma(x, y0 + r) >= cut) on++;
    return on;
  });
  const band = span(rows, Math.max(2, (x1 - x0) * 0.05), 0);
  if (band.from < 0) return null;
  const by0 = y0 + band.from;
  const by1 = y0 + band.to;
  const bandH = by1 - by0 + 1;
  const columns = Array.from({ length: x1 - x0 }, (_, c) => {
    let on = 0;
    for (let y = by0; y <= by1; y++) if (luma(x0 + c, y) >= cut) on++;
    return on;
  });
  // 字距與空格都小於一個行高；再寬的空白就不是同一行文字。
  const line = span(columns, 1, Math.ceil(bandH * 1.2));
  if (line.from < 0) return null;
  const bx0 = x0 + line.from;
  const bx1 = x0 + line.to;
  const w = bx1 - bx0 + 1;
  const h = bandH;
  // 文字一定是扁長的一行；不是的話多半是畫面其他東西。
  if (w < h * 2 || h < 3) return null;
  const out = new Uint8Array(LABEL_COLS * LABEL_ROWS);
  for (let r = 0; r < LABEL_ROWS; r++)
    for (let c = 0; c < LABEL_COLS; c++) {
      let on = 0;
      let n = 0;
      for (let sy = 0; sy < 3; sy++)
        for (let sx = 0; sx < 3; sx++) {
          const x = Math.floor(bx0 + (w * (c + (sx + 0.5) / 3)) / LABEL_COLS);
          const y = Math.floor(by0 + (h * (r + (sy + 0.5) / 3)) / LABEL_ROWS);
          if (luma(x, y) >= cut) on++;
          n++;
        }
      out[r * LABEL_COLS + c] = on * 2 >= n ? 1 : 0;
    }
  return out;
}

/** 「1ST PICK」的樣板，取自 2026 Worlds 轉播畫面（換版面時重新取樣；認不出來就退回數量推算）。 */
export const FIRST_PICK_TEMPLATE = [
  ".###..####.#####....########.#####.#####",
  "####.######.###....###############.#####",
  ".###.######.###....###############.####.",
  ".###..####..###....############....####.",
  ".###..#####.###....###############.####.",
  ".###.######.###....####..#########.#####",
  ".###.######.###....###...#########.#####",
  ".###..####..###....###...###.#####.#####",
];

/**
 * 另一邊寫的是「2ND PICK」（使用者 2026-11-07 的轉播畫面）：後半段和 1ST PICK 一樣，只比 1ST 也有 0.82，
 * 超過門檻，先手會整個顛倒。所以兩個樣板都比，看哪個更像；看到 2ND 就是另一邊先手。
 */
export const SECOND_PICK_TEMPLATE = [
  "#####.#####.#####....#######.#####.#####",
  "###########.#####....#######.##########.",
  "###########.#####....#######.##########.",
  "..#########.#####....#######.###...####.",
  ".##########.#####....#######.##########.",
  ".###.######.#####....##...##.###########",
  "###########.#####....##...##.###########",
  "###########.####.....##...##.#####.#####",
];

/** 網格和樣板相同的比例（0–1）；`cols` 只比前幾欄（第一個字）。 */
export function labelScore(
  grid: Uint8Array | null,
  template = FIRST_PICK_TEMPLATE,
  cols = LABEL_COLS,
): number {
  if (!grid) return 0;
  let same = 0;
  for (let r = 0; r < LABEL_ROWS; r++)
    for (let c = 0; c < cols; c++)
      if ((template[r][c] === "#" ? 1 : 0) === grid[r * LABEL_COLS + c]) same++;
  return same / (LABEL_ROWS * cols);
}

/**
 * 第一個字（1 或 2）佔的欄數。1ST 與 2ND 後半段「PICK」一樣、只差開頭，整段比對分數幾乎相同
 *（2026-11-09 BLG vs T1 G3：2ND PICK 比 1ST 樣板 0.825、比 2ND 樣板 0.819，先手整個判反）；
 * 「1」是細的一豎、「2」是上下都有橫的一塊，只看第一個字差別最明顯。
 */
const LABEL_DIGIT_COLS = 6;

export const FIRST_PICK_MIN_SCORE = 0.8;
export const FIRST_PICK_MARGIN = 0.08;

/**
 * 讀中央面板的「1ST PICK」在哪一邊（左邊是藍方）。兩邊都不夠像或差距太小回傳 null，
 * 由 `inferFirstSide` 依數量推算（其他賽區版面不同時就是這樣）。
 */
export function detectFirstPickLabel(
  px: Pixels,
  bluePick: Rect,
  redPick: Rect,
): { side: "blue" | "red" | null; left: number; right: number } {
  const regions = firstPickLabelRegions(bluePick, redPick);
  if (!regions) return { side: null, left: 0, right: 0 };
  const leftGrid = labelGrid(px, regions.left);
  const rightGrid = labelGrid(px, regions.right);
  const left = labelScore(leftGrid);
  const right = labelScore(rightGrid);
  const left2 = labelScore(leftGrid, SECOND_PICK_TEMPLATE);
  const right2 = labelScore(rightGrid, SECOND_PICK_TEMPLATE);
  const clear = (a: number, b: number) => a >= FIRST_PICK_MIN_SCORE && a - b >= FIRST_PICK_MARGIN;
  // 先用整段分數找哪一邊有標籤，再只看第一個字分辨是 1ST 還是 2ND：寫 2ND 的那邊是後手。
  const labelled = clear(Math.max(left, left2), Math.max(right, right2))
    ? "left"
    : clear(Math.max(right, right2), Math.max(left, left2))
      ? "right"
      : null;
  let side: "blue" | "red" | null = null;
  if (labelled) {
    const grid = labelled === "left" ? leftGrid : rightGrid;
    const isFirst =
      labelScore(grid, FIRST_PICK_TEMPLATE, LABEL_DIGIT_COLS) >=
      labelScore(grid, SECOND_PICK_TEMPLATE, LABEL_DIGIT_COLS);
    const labelSide = labelled === "left" ? "blue" : "red";
    side = isFirst ? labelSide : labelSide === "blue" ? "red" : "blue";
  }
  return { side, left, right };
}

/**
 * 判斷中央面板左邊是哪一隊（左邊就是藍方）：比較「A 左 B 右」與「B 左 A 右」哪種排法比較吻合。
 * 差距小於 SIDE_MARGIN 回傳 null（認不出來就不動隊名）。
 */
export const SIDE_MARGIN = 0.08;
export function detectLeftTeam(
  px: Pixels,
  regions: { left: Rect; right: Rect },
  a: LogoShape,
  b: LogoShape,
): { left: "a" | "b" | null; margin: number } {
  const ab = logoScore(px, regions.left, a) + logoScore(px, regions.right, b);
  const ba = logoScore(px, regions.left, b) + logoScore(px, regions.right, a);
  const margin = ab - ba;
  return { left: Math.abs(margin) < SIDE_MARGIN ? null : margin > 0 ? "a" : "b", margin };
}

/**
 * 比對前把一格周圍裁下來（背景執行緒用，使用者 2026-11-09：轉播辨識卡畫面）：禁用格比對時最多往外挪約 23%
 *（位移 ±18%＋放大 10% 的一半），四邊各多留 `margin`（預設 30%）就涵蓋所有取樣點；畫面邊緣照原本裁掉，
 * 超出畫面的點本來就略過，所以結果與用整張畫面比對完全相同。回傳裁下的像素與換算後的格子位置。
 */
export function cropForMatch(px: Pixels, rect: Rect, margin = 0.3): { px: Pixels; rect: Rect } {
  const x0 = Math.max(0, Math.floor(rect.x - rect.w * margin));
  const y0 = Math.max(0, Math.floor(rect.y - rect.h * margin));
  const x1 = Math.min(px.width, Math.ceil(rect.x + rect.w * (1 + margin)));
  const y1 = Math.min(px.height, Math.ceil(rect.y + rect.h * (1 + margin)));
  const width = Math.max(0, x1 - x0);
  const height = Math.max(0, y1 - y0);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const from = ((y0 + y) * px.width + x0) * 4;
    data.set(px.data.subarray(from, from + width * 4), y * width * 4);
  }
  // 原畫面的邊界外在裁切後仍是邊界外：裁到畫面邊緣時，該側不留空白，取樣點的越界判斷一致。
  return {
    px: { data, width, height },
    rect: { x: rect.x - x0, y: rect.y - y0, w: rect.w, h: rect.h },
  };
}

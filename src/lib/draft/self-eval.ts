/**
 * 選角自評的走勢（ADR-139）：實際禁選落在當下預測前 5 名的比例，一局手數少，要跨局才看得出東西。純函式，方便測試。
 */
export interface HitCount {
  hit: number;
  total: number;
}

/**
 * 模型與基準對實際結果的 log loss 合計（ADR-238）：只算兩邊都有機率的手。
 * Skill vs Meta ＝ 1 − model ÷ meta，正值表示比只看版本熱門準多少。
 */
export interface LogLossSum {
  model: number;
  meta: number;
  n: number;
}

export interface SelfEvalPoint {
  /** ISO 時間；走勢依這個排序。 */
  at: string;
  ban: HitCount;
  pick: HitCount;
  /** 舊紀錄沒有。 */
  ll?: LogLossSum;
}

export interface SelfEvalRates {
  ban: number | null;
  pick: number | null;
  all: number | null;
  games: number;
  /** Skill vs Meta（0.18 ＝ 比只看版本熱門準 18%）；沒有機率紀錄時為 null。 */
  skill: number | null;
}

/** 機率下限：避免 0 或極小的機率讓單一手的 log loss 爆掉。 */
const P_FLOOR = 1e-4;
const nll = (p: number) => -Math.log(Math.max(p, P_FLOOR));

/** 一串每手紀錄的 log loss 合計。 */
export function logLossOf(
  steps: ReadonlyArray<{ probability: number | null; meta: number | null }>,
): LogLossSum {
  let model = 0;
  let meta = 0;
  let n = 0;
  for (const s of steps) {
    if (s.probability === null || s.meta === null) continue;
    model += nll(s.probability);
    meta += nll(s.meta);
    n++;
  }
  return { model, meta, n };
}

const sumLl = (rows: ReadonlyArray<LogLossSum | undefined>): LogLossSum =>
  rows.reduce<LogLossSum>(
    (a, c) => (c ? { model: a.model + c.model, meta: a.meta + c.meta, n: a.n + c.n } : a),
    { model: 0, meta: 0, n: 0 },
  );

export const skillOf = (ll: LogLossSum): number | null =>
  ll.n > 0 && ll.meta > 0 ? 1 - ll.model / ll.meta : null;

const sum = (rows: readonly HitCount[]): HitCount =>
  rows.reduce((a, c) => ({ hit: a.hit + c.hit, total: a.total + c.total }), { hit: 0, total: 0 });

const rate = (c: HitCount) => (c.total > 0 ? c.hit / c.total : null);

type SideCounts = {
  ban: HitCount;
  pick: HitCount;
  steps?: ReadonlyArray<{ probability: number | null; meta: number | null }>;
};

/** 合併雙方的命中數；有每手紀錄時一併算 log loss。 */
export function mergeSides(
  blue: SideCounts,
  red: SideCounts,
): { ban: HitCount; pick: HitCount; ll?: LogLossSum } {
  const out = { ban: sum([blue.ban, red.ban]), pick: sum([blue.pick, red.pick]) };
  if (!blue.steps && !red.steps) return out;
  return { ...out, ll: logLossOf([...(blue.steps ?? []), ...(red.steps ?? [])]) };
}

/** 一段比賽的整體比例：用手數加總，不是每局比例的平均（手數少的局不該佔一樣的份量）。 */
export function selfEvalRates(points: readonly SelfEvalPoint[]): SelfEvalRates {
  const ban = sum(points.map((p) => p.ban));
  const pick = sum(points.map((p) => p.pick));
  return {
    ban: rate(ban),
    pick: rate(pick),
    all: rate(sum([ban, pick])),
    games: points.length,
    skill: skillOf(sumLl(points.map((p) => p.ll))),
  };
}

/** 依時間排序後，每局往前取 window 局算比例；局數不足 window 的開頭不列，免得前面幾局波動很大。 */
export function rollingSelfEval(
  points: readonly SelfEvalPoint[],
  window: number,
): Array<SelfEvalRates & { at: string }> {
  const sorted = [...points].sort((a, b) => a.at.localeCompare(b.at));
  const out: Array<SelfEvalRates & { at: string }> = [];
  for (let i = window - 1; i < sorted.length; i++)
    out.push({ at: sorted[i].at, ...selfEvalRates(sorted.slice(i - window + 1, i + 1)) });
  return out;
}

/** 模型檔每次重新擬合的紀錄：同一批測試局比較新舊權重，這才是模型有沒有進步。 */
export interface ModelFitRecord {
  version: string;
  fittedAt: string;
  testFrom: string;
  testGames: number;
  /** 這筆數字要注意的地方（例如評估方式後來改過）。 */
  note?: string;
  phases: Record<
    "ban1" | "ban2" | "pick",
    {
      before: { logLoss: number; top5: number } | null;
      after: { logLoss: number; top5: number };
      /** 新權重沒有比較好，保留舊權重。 */
      kept: boolean;
    }
  >;
}

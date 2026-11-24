/**
 * 陣容預測：BP 進行中，依選手英雄池、隊伍習慣、版本與搭配，排出一隊最可能的幾組完整陣容。
 * 只用預測當天之前的資料（和 `DraftPredictor` 同一份統計），新比賽匯入後統計就會跟著變。
 */
import { choiceProbabilities, type PhaseParams } from "@/lib/draft/choice-model";
import {
  COMP_FEATURES,
  compKey,
  diversifyComps,
  enumerateComps,
  reconcileComps,
  type CompCandidate,
  type CompRoles,
  type SlotCandidate,
} from "@/lib/draft/comp-forecast";
import modelFile from "@/lib/draft/comp-model.json";
import type { Role } from "@/lib/domain/esports";
import { ROLES } from "@/lib/draft/next-pick";
import type { DraftPredictor } from "./draft-predictor";

export type CompStage = "1" | "2" | "3" | "4";

export interface CompEvaluation {
  /** 測試的單隊局面數（每局兩隊、每隊 4 個階段）。 */
  n: number;
  testFrom: string;
  /** 下一手落在三組內的比例（主要指標）。 */
  nextInShown: number;
  /** 同一批局面顯示五組時（LIVE 側欄）。 */
  nextInFive?: number;
  /** 每手平均抽掉幾組。 */
  removedPerPick: number;
  stages: Record<CompStage, { exactInShown: number; remainingHit: number }>;
}

export interface CompModel {
  version: string;
  fittedAt: string | null;
  stages: Record<CompStage, PhaseParams>;
  evaluation: CompEvaluation | null;
  history: Array<{
    version: string;
    fittedAt: string;
    testFrom: string;
    /** 同一批測試局，舊權重與新權重的主要指標。 */
    before: number | null;
    after: number;
    kept: boolean;
  }>;
}

export const compModel = modelFile as unknown as CompModel;

export interface CompScored extends CompCandidate {
  x: number[];
  probability: number;
}

export interface CompInput {
  teamId: string | null;
  lineup: ReadonlyArray<{ playerId: string; role?: Role }>;
  locked: readonly string[];
  opposingPicks: readonly string[];
  /** 禁用、對手已選、Fearless 已用；已選的英雄不用排除。 */
  unavailable: ReadonlySet<string>;
  before: number;
}

const stageOf = (count: number): CompStage => String(Math.min(4, Math.max(1, count))) as CompStage;

/** 每條路線的候選與四個路線因素。 */
function slotCandidates(predictor: DraftPredictor, input: CompInput) {
  const { meta } = predictor.day(input.before);
  const habit = input.teamId
    ? predictor.teamHabit(input.teamId, "pick", input.before)
    : new Map<string, number>();
  const habitMax = Math.max(1e-9, ...habit.values());
  const lockedSet = new Set(input.locked);
  return Object.fromEntries(
    ROLES.map((role) => {
      const player = input.lineup.find((p) => p.role === role);
      const usage = player ? predictor.usage(player.playerId, input.before, role) : null;
      let poolSum = 0;
      if (usage)
        for (const [id, w] of usage.champions)
          if (!input.unavailable.has(id) || lockedSet.has(id)) poolSum += w;
      const ids = new Set<string>(input.locked);
      for (const [id, m] of meta) if ((m.roles[role] ?? 0) > 0) ids.add(id);
      if (usage) for (const id of usage.champions.keys()) ids.add(id);
      const map = new Map<string, SlotCandidate>();
      for (const id of ids) {
        if (input.unavailable.has(id) && !lockedSet.has(id)) continue;
        const m = meta.get(id);
        const x = [
          Math.log((poolSum > 0 ? (usage?.champions.get(id) ?? 0) / poolSum : 0) + 0.01),
          Math.log1p(((habit.get(id) ?? 0) / habitMax) * 10),
          // 陣容預測的是選用：用 Fearless 可選局比例（被鎖定的局不算分母）。
          Math.log((m?.fearlessPresence ?? m?.presence ?? 0) + 0.01),
          Math.log((m?.roles[role] ?? 0) + 0.02),
        ];
        map.set(id, { championId: id, x });
      }
      return [role, map];
    }),
  ) as Record<Role, Map<string, SlotCandidate>>;
}

/** 五隻之間的因素：平均搭配 lift、隊伍固定組合、對對手已選的回應 lift。 */
function comboFeatures(predictor: DraftPredictor, input: CompInput, champions: readonly string[]) {
  const { pairs } = predictor.day(input.before);
  const lift = (a: string, b: string, table: ReadonlyMap<string, number>) => {
    if (pairs.total === 0) return 0;
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    const expected = ((pairs.seen.get(a) ?? 0) * (pairs.seen.get(b) ?? 0)) / pairs.total;
    return Math.log(((table.get(key) ?? 0) + 1) / (expected + 1));
  };
  const combos = input.teamId ? predictor.teamCombos(input.teamId, input.before) : null;
  let synergy = 0;
  let combo = 0;
  let n = 0;
  for (let i = 0; i < champions.length; i++)
    for (let j = i + 1; j < champions.length; j++) {
      const [a, b] = [champions[i], champions[j]];
      synergy += lift(a, b, pairs.ally);
      if (combos) {
        const ab = (combos.together.get(`${a}|${b}`) ?? 0) / ((combos.games.get(a) ?? 0) + 3);
        const ba = (combos.together.get(`${b}|${a}`) ?? 0) / ((combos.games.get(b) ?? 0) + 3);
        combo += Math.log(Math.max(ab, ba) + 0.02);
      } else combo += Math.log(0.02);
      n++;
    }
  let response = 0;
  for (const a of champions)
    for (const b of input.opposingPicks) response += lift(a, b, pairs.enemy);
  const responses = champions.length * input.opposingPicks.length;
  return [synergy / Math.max(n, 1), combo / Math.max(n, 1), responses ? response / responses : 0];
}

/** 候選陣容與完整因素（未算機率）；擬合時用較小的 beam，並可補上真正的答案。 */
export function compCandidates(
  predictor: DraftPredictor,
  input: CompInput,
  params: PhaseParams,
  options: { beam?: number; include?: readonly CompRoles[] } = {},
): Array<CompCandidate & { x: number[] }> {
  const slots = slotCandidates(predictor, input);
  const list = enumerateComps(slots, input.locked, params, { beam: options.beam ?? 400 });
  for (const roles of options.include ?? []) {
    const key = compKey(Object.values(roles));
    const found = list.some((c) => c.key === key);
    if (found || !ROLES.every((r) => slots[r].has(roles[r]))) continue;
    const slotSum = [0, 0, 0, 0];
    for (const role of ROLES) {
      const x = slots[role].get(roles[role])!.x;
      for (let k = 0; k < 4; k++) slotSum[k] += x[k];
    }
    list.push({ roles, key, utility: -Infinity, slotSum });
  }
  return list.map((c) => ({
    ...c,
    x: [...c.slotSum, ...comboFeatures(predictor, input, Object.values(c.roles))],
  }));
}

/**
 * 擬合用：真正的陣容加上隨機抽的對照陣容。不能拿分數最高的幾組當對照：答案常在那幾組之外，
 * 補進去後模型會學成「分數低的才是答案」。隨機抽樣的條件邏輯斯迴歸估計才不會偏。
 */
export function compTrainingSet(
  predictor: DraftPredictor,
  input: CompInput,
  truth: CompRoles,
  random: () => number,
  size = 150,
): { x: number[][]; chosen: number } | null {
  const slots = slotCandidates(predictor, input);
  if (!ROLES.every((r) => slots[r].has(truth[r]))) return null;
  const pools = Object.fromEntries(ROLES.map((r) => [r, [...slots[r].keys()]])) as Record<
    Role,
    string[]
  >;
  const lockedSet = new Set(input.locked);
  const toRow = (roles: CompRoles) => {
    const sum = [0, 0, 0, 0];
    for (const role of ROLES) {
      const x = slots[role].get(roles[role])!.x;
      for (let k = 0; k < 4; k++) sum[k] += x[k];
    }
    return [...sum, ...comboFeatures(predictor, input, Object.values(roles))];
  };
  const truthKey = compKey(Object.values(truth));
  const seen = new Set([truthKey]);
  const rows = [toRow(truth)];
  for (let tries = 0; rows.length <= size && tries < size * 5; tries++) {
    const roles: Partial<CompRoles> = {};
    const open = [...ROLES];
    for (const id of input.locked) {
      const fits = open.filter((r) => slots[r].has(id));
      if (fits.length === 0) break;
      const role = fits[Math.floor(random() * fits.length)];
      roles[role] = id;
      open.splice(open.indexOf(role), 1);
    }
    if (Object.keys(roles).length !== input.locked.length) continue;
    const used = new Set(input.locked);
    for (const role of open) {
      const list = pools[role].filter((id) => !used.has(id) && !lockedSet.has(id));
      if (list.length === 0) break;
      const id = list[Math.floor(random() * list.length)];
      roles[role] = id;
      used.add(id);
    }
    if (Object.keys(roles).length !== 5) continue;
    const key = compKey(Object.values(roles) as string[]);
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push(toRow(roles as CompRoles));
  }
  return { x: rows, chosen: 0 };
}

/** 機率由高到低的候選陣容（機率是在候選範圍內的佔比）。 */
export function rankComps(
  predictor: DraftPredictor,
  input: CompInput,
  params: PhaseParams,
  options: { beam?: number; include?: readonly CompRoles[] } = {},
): CompScored[] {
  const list = compCandidates(predictor, input, params, options);
  if (list.length === 0) return [];
  const probs = choiceProbabilities(
    list.map((c) => c.x),
    params,
  );
  return list
    .map((c, i) => ({ ...c, probability: probs[i].p }))
    .sort((a, b) => b.probability - a.probability || a.key.localeCompare(b.key));
}

export interface TeamCompForecast {
  locked: string[];
  comps: Array<{ key: string; roles: CompRoles; probability: number }>;
}

/**
 * 一隊的幾組陣容（預設三組，LIVE 側欄五組）。`keep` 是畫面上正在顯示的陣容：還有可能的留著並重新算機率，不可能的抽掉，
 * 空位補下一名。五隻都選完就只剩實際陣容。
 */
export function forecastTeam(
  predictor: DraftPredictor,
  input: CompInput,
  keep: readonly CompRoles[] = [],
  model: CompModel = compModel,
  limit = 3,
): TeamCompForecast {
  const params = model.stages[stageOf(input.locked.length)];
  const possible = keep.filter((roles) => {
    const champions = Object.values(roles);
    return (
      input.locked.every((id) => champions.includes(id)) &&
      !champions.some((id) => input.unavailable.has(id))
    );
  });
  const ranked = rankComps(predictor, input, params, { include: possible });
  const keys = new Set(possible.map((roles) => compKey(Object.values(roles))));
  const kept = possible.flatMap((roles) => {
    const key = compKey(Object.values(roles));
    return ranked.filter((c) => c.key === key).slice(0, 1);
  });
  const rest = ranked.filter((c) => !keys.has(c.key));
  const shown =
    input.locked.length >= 5
      ? ranked.slice(0, 1)
      : kept.length > 0
        ? reconcileComps(kept, rest, input.locked.length, limit)
        : diversifyComps(rest, input.locked.length, limit);
  return {
    locked: [...input.locked],
    comps: shown.map((c) => ({ key: c.key, roles: c.roles, probability: c.probability })),
  };
}

export { COMP_FEATURES };

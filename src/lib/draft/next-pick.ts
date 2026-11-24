/**
 * BP 狀態的共用純函式（ADR-064、065）：下一手是誰、已選英雄分到哪個位置、選手英雄池的資料形狀。
 * 機率模型本身在 `choice-model.ts`，因素計算在服務層的 `DraftPredictor`。
 */
import type { Role } from "@/lib/domain/esports";
import { getRuleset, type DraftSide, type DraftType } from "./rules";

export const ROLES: readonly Role[] = ["top", "jungle", "mid", "bot", "support"];

export interface PlayerUsage {
  /** 本機選手 ID（查單排練習用，ADR-285）。 */
  playerId?: string;
  handle: string;
  role: Role;
  /** 英雄 → 近期加權場數（越近權重越高）。 */
  champions: ReadonlyMap<string, number>;
}

export interface MetaStat {
  /** 近期職業賽禁選率（0–1）：被選或被禁的局數 ÷ 局數。 */
  presence: number;
  /**
   * Fearless 可選局禁選率（0–1）：被同系列前面的局鎖定的局不能選，從分母扣掉。
   * 選用階段與陣容預測用這個（使用者 2026-11-08 重訓實測：選用變準，禁用維持 presence 較準）。
   */
  fearlessPresence?: number;
  /** 被選用時各位置的比例（0–1）。 */
  roles: Partial<Record<Role, number>>;
}

/** 已選英雄依版本位置比例貪婪分配到位置（英雄 → 位置）；沒有位置資料的英雄佔掉一個剩下的位置。 */
export function assignRoles(
  picks: readonly string[],
  meta: ReadonlyMap<string, MetaStat>,
): Map<string, Role> {
  const open = new Set<Role>(ROLES);
  const out = new Map<string, Role>();
  const pairs = picks
    .flatMap((id) => ROLES.map((role) => ({ id, role, share: meta.get(id)?.roles[role] ?? 0 })))
    .filter((p) => p.share > 0)
    .sort((a, b) => b.share - a.share);
  for (const p of pairs) {
    if (out.has(p.id) || !open.has(p.role)) continue;
    open.delete(p.role);
    out.set(p.id, p.role);
  }
  for (const id of picks) {
    if (out.has(id)) continue;
    const first = [...open][0];
    if (!first) break;
    open.delete(first);
    out.set(id, first);
  }
  return out;
}

/** 還沒選英雄的位置。 */
export function openRoles(picks: readonly string[], meta: ReadonlyMap<string, MetaStat>): Role[] {
  const taken = new Set(assignRoles(picks, meta).values());
  return ROLES.filter((r) => !taken.has(r));
}

export interface DraftState {
  blue: { bans: readonly string[]; picks: readonly string[] };
  red: { bans: readonly string[]; picks: readonly string[] };
  /**
   * 先手方（先禁、先選的一方），預設藍方。2026 年起部分賽事的先手與選邊分開決定
   * （2026-11-05 Worlds GEN vs LYON：GEN 藍方、LYON 先手），20 步順序要整個換邊。
   */
  first?: DraftSide;
}

export interface NextAction {
  side: DraftSide;
  type: DraftType;
  /** 第幾手（1–20）。 */
  seq: number;
}

/** 職業賽 20 步順序；紅方先手時每一步換邊。 */
export function proSteps(first: DraftSide = "blue") {
  const steps = getRuleset("standard-v1")!.steps;
  return first === "blue"
    ? steps
    : steps.map((s) => ({ ...s, side: s.side === "blue" ? ("red" as const) : ("blue" as const) }));
}

/** 依職業賽 20 步順序，找出雙方目前數量之後的下一步；20 步都滿了回傳 null。 */
export function nextAction(state: DraftState): NextAction | null {
  const have = {
    "blue-ban": state.blue.bans.length,
    "blue-pick": state.blue.picks.length,
    "red-ban": state.red.bans.length,
    "red-pick": state.red.picks.length,
  };
  const used = { "blue-ban": 0, "blue-pick": 0, "red-ban": 0, "red-pick": 0 };
  const steps = proSteps(state.first);
  for (let i = 0; i < steps.length; i++) {
    const k = `${steps[i].side}-${steps[i].type}` as keyof typeof have;
    if (used[k] < have[k]) {
      used[k]++;
      continue;
    }
    return { side: steps[i].side, type: steps[i].type, seq: i + 1 };
  }
  return null;
}

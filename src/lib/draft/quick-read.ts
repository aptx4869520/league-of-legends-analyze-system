/**
 * 即時對位的快速解讀（ADR-119）：把對位數字轉成一眼看懂的判斷，門檻集中在這裡。
 * 優勢依 Score 差（選手＋英雄的百分位差），不是勝率；細節仍在下方的對位表。
 */
export type LaneLeader = "blue" | "red" | "even";

export interface LaneRead {
  leader: LaneLeader;
  /** Score 差的絕對值。 */
  gap: number;
  label: "Even" | "Edge" | "Strong";
}

const EVEN = 10;
const BIG = 30;

/** 兩邊都選了才判斷；少一邊回傳 null。 */
export function readLane(blue: number | null, red: number | null): LaneRead | null {
  if (blue === null || red === null) return null;
  const diff = blue - red;
  const gap = Math.abs(diff);
  if (gap < EVEN) return { leader: "even", gap, label: "Even" };
  return { leader: diff > 0 ? "blue" : "red", gap, label: gap >= BIG ? "Strong" : "Edge" };
}

export type MasteryTag = "Signature" | "Main" | "Rare";

/**
 * 選手用這隻英雄的等級（ADR-122，都看近一年職業賽）：
 * - Signature：最高級，每位選手最多一隻，是他用最多局的英雄，且 8 局以上、勝率 60% 以上。
 * - Main：可以有很多隻，8 局以上，勝率不低於 50%，也不低於他自己的平均勝率（使用者 2026-11-07：英雄池依場數排序，
 *   只看場數的話前面幾乎都算常用）。
 * - Rare：最多用過 1 局。
 * 門檻依實際分布定（近 180 天 13,800 筆選用）：Signature 4.8%、Main 以上 27.3%、Rare 19.6%。
 */
export function masteryTag(
  games: number,
  wins: number,
  mostPlayed: boolean,
  /** 這位選手近一年的整體勝率；沒有資料時只看 50%。 */
  playerWinRate: number | null = null,
): MasteryTag | null {
  if (games <= 1) return "Rare";
  if (games < 8) return null;
  const wr = wins / games;
  if (mostPlayed && wr >= 0.6) return "Signature";
  return wr >= Math.max(0.5, playerWinRate ?? 0) ? "Main" : null;
}

export const MASTERY_NOTES: Record<MasteryTag, string> = {
  Signature: "招牌：這位選手近一年用最多局的英雄，8 局以上、勝率 60% 以上。每位選手最多一隻",
  Main: "常用且穩定：近一年 8 局以上，勝率不低於 50%，也不低於他自己的平均勝率",
  Rare: "幾乎沒用過：近一年最多 1 局",
};

/** 整體一句話：幾路領先、最大優勢在哪一路。 */
export function summarizeLanes(lanes: ReadonlyArray<{ role: string; read: LaneRead | null }>): {
  blue: number;
  red: number;
  even: number;
  biggest: { role: string; read: LaneRead } | null;
} {
  const decided = lanes.flatMap((l) => (l.read ? [{ role: l.role, read: l.read }] : []));
  const count = (who: LaneLeader) => decided.filter((l) => l.read.leader === who).length;
  const biggest = decided
    .filter((l) => l.read.leader !== "even")
    .sort((a, b) => b.read.gap - a.read.gap)[0];
  return { blue: count("blue"), red: count("red"), even: count("even"), biggest: biggest ?? null };
}

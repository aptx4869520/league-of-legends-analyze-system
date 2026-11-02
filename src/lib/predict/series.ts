/**
 * 系列賽機率（H-06）。假設各局獨立、單局勝率固定 p：以二項式精確計算，
 * 結果與 Monte Carlo 一致且可重現；若日後加入選邊或 Fearless 等非獨立因素，再改用模擬。
 */
export interface ScoreOutcome {
  /** 例如 "3:1"（team1:team2）。 */
  score: string;
  team1Wins: number;
  team2Wins: number;
  probability: number;
}

function choose(n: number, k: number): number {
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return r;
}

export function seriesDistribution(p: number, bestOf: 1 | 3 | 5): ScoreOutcome[] {
  if (p < 0 || p > 1) throw new Error("p must be within [0, 1]");
  const need = Math.ceil(bestOf / 2);
  const out: ScoreOutcome[] = [];
  // team1 以 need:k 獲勝：前 need-1+k 局中 team1 贏 need-1 局，最後一局 team1 贏。
  for (let k = 0; k < need; k++) {
    out.push({
      score: `${need}:${k}`,
      team1Wins: need,
      team2Wins: k,
      probability: choose(need - 1 + k, k) * p ** need * (1 - p) ** k,
    });
  }
  for (let k = need - 1; k >= 0; k--) {
    out.push({
      score: `${k}:${need}`,
      team1Wins: k,
      team2Wins: need,
      probability: choose(need - 1 + k, k) * (1 - p) ** need * p ** k,
    });
  }
  return out;
}

export function seriesWinProbability(p: number, bestOf: 1 | 3 | 5): number {
  return seriesDistribution(p, bestOf)
    .filter((o) => o.team1Wins > o.team2Wins)
    .reduce((s, o) => s + o.probability, 0);
}

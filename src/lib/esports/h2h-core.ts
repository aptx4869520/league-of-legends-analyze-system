/**
 * 交手紀錄依目前陣容計算（使用者 2026-11-10，ADR-328，取代 ADR-325 的近 12 個月）：
 * 只算「雙方各至少 CORE_MIN 人是本場先發」的交手局，依局計算（每局上場的人可能不同）。
 * 歷年紀錄仍放副行，作為兩隊之間的歷史背景。
 */

/** 至少幾人是本場先發，才算同一批核心（過半）。 */
export const CORE_MIN = 3;

/** 本場先發在過去某一局的出場紀錄。 */
export interface CoreHit {
  gameId: string;
  seriesId: string;
  side: "team1" | "team2";
  /** 這位選手那局有沒有贏；勝負不明時為 null。 */
  won: boolean | null;
}

export interface CoreTally {
  games: { team1: number; team2: number };
  /** 符合條件的局分布在幾個系列賽。 */
  series: number;
}

/**
 * hits：本場兩隊先發在兩隊交手系列賽裡的出場紀錄。
 * 某局兩邊各有 CORE_MIN 人以上上場才計入；勝方取 team1 先發的勝負（不明時改看 team2）。
 */
export function coreTally(hits: readonly CoreHit[], min = CORE_MIN): CoreTally {
  const byGame = new Map<
    string,
    { seriesId: string; n1: number; n2: number; won1: boolean | null; won2: boolean | null }
  >();
  for (const h of hits) {
    const g = byGame.get(h.gameId) ?? {
      seriesId: h.seriesId,
      n1: 0,
      n2: 0,
      won1: null,
      won2: null,
    };
    if (h.side === "team1") {
      g.n1++;
      g.won1 ??= h.won;
    } else {
      g.n2++;
      g.won2 ??= h.won;
    }
    byGame.set(h.gameId, g);
  }
  let w1 = 0;
  let w2 = 0;
  const series = new Set<string>();
  for (const g of byGame.values()) {
    if (g.n1 < min || g.n2 < min) continue;
    const team1Won = g.won1 ?? (g.won2 === null ? null : !g.won2);
    if (team1Won === null) continue;
    if (team1Won) w1++;
    else w2++;
    series.add(g.seriesId);
  }
  return { games: { team1: w1, team2: w2 }, series: series.size };
}

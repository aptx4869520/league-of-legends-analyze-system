/**
 * Oracle's Elixir `league` 代碼 → 本機賽事（ADR-031：聯盟沿革接成同一條歷史）。
 * from／to 為適用年份（含）；未填表示不限。不在表內的代碼（二軍、次級聯賽、IEM、MSC、Rift Rivals）不匯入。
 */
export interface OeLeagueRule {
  code: string;
  competitionId: string;
  from?: number;
  to?: number;
}

export const OE_LEAGUE_HISTORY: readonly OeLeagueRule[] = [
  { code: "LCK", competitionId: "lck" },
  { code: "LPL", competitionId: "lpl" },
  { code: "EU LCS", competitionId: "lec" },
  { code: "LEC", competitionId: "lec" },
  { code: "NA LCS", competitionId: "lcs" },
  { code: "LCS", competitionId: "lcs" },
  { code: "LTA N", competitionId: "lcs" },
  // 2025 年 LTA 南北合併的季後賽（40 局）暫歸 LCS，待使用者確認。
  { code: "LTA", competitionId: "lcs" },
  { code: "LTA S", competitionId: "cblol" },
  { code: "CBLOL", competitionId: "cblol" },
  { code: "LMS", competitionId: "lcp" },
  // 2025 年起 PCS 是 LCP 底下的次級聯賽，不併入。
  { code: "PCS", competitionId: "lcp", to: 2024 },
  { code: "LCP", competitionId: "lcp" },
  { code: "WLDs", competitionId: "worlds" },
  { code: "Worlds", competitionId: "worlds" },
  { code: "MSI", competitionId: "msi" },
  { code: "FST", competitionId: "first-stand" },
  { code: "EWC", competitionId: "ewc" },
];

/** 某年份適用的代碼對照。 */
export function oeLeaguesForYear(year: number): Record<string, string> {
  return Object.fromEntries(
    OE_LEAGUE_HISTORY.filter(
      (r) => (r.from === undefined || year >= r.from) && (r.to === undefined || year <= r.to),
    ).map((r) => [r.code, r.competitionId]),
  );
}

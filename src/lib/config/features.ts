/**
 * 功能開關（Feature Registry）。新功能完成驗收前維持 false。
 * live 依 ADR-009 維持關閉；未取得合法來源前不得開啟。
 */
export const FEATURES = {
  catalog: true,
  tierList: true,
  draftBoard: true,
  liveAnalysis: true,
  bpSimulator: true,
  predictions: true,
  esports: true,
  teamPages: true,
  competitionPages: true,
  matchCenter: true,
  live: false,
  analytics: false,
  aiAnalyst: false,
} as const;

export type FeatureKey = keyof typeof FEATURES;

export const FEATURE_LABELS: Record<FeatureKey, string> = {
  catalog: "英雄／裝備",
  tierList: "Tier 表",
  draftBoard: "BP 看板",
  liveAnalysis: "即時分析（延遲資料）",
  bpSimulator: "BP",
  predictions: "勝率估計",
  esports: "賽程／系列賽",
  teamPages: "隊伍／選手頁",
  competitionPages: "賽事頁",
  matchCenter: "單局控制台",
  live: "即時資料",
  analytics: "勝率／BP 分析",
  aiAnalyst: "AI 分析師",
};

export function isFeatureEnabled(key: FeatureKey): boolean {
  return FEATURES[key];
}

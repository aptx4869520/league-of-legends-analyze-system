/**
 * 賽後比對 BP 預測（ADR-109）：把賽前存下的預測對到打完的對局，填入勝負，再印出線上準確率。
 * 只比對兩隊相同、開賽時間差 24 小時內、雙方選用完全相同的對局；陣容不同（辨識錯誤）不結算。
 *   npm run settle:draft
 */
import { getDatabase } from "@/server/db/client";
import { settleDraftPredictions } from "@/server/services/draft/draft-prediction-settle";

const r = settleDraftPredictions(getDatabase());
console.log(`結算 ${r.settled} 筆，尚未結算 ${r.pending} 筆。`);
if (r.summary.n > 0)
  console.log(
    `線上累積 ${r.summary.n} 局：模型 命中 ${(r.summary.accuracy * 100).toFixed(1)}%、log loss ${r.summary.logLoss.toFixed(4)}；Elo 命中 ${(r.summary.eloAccuracy * 100).toFixed(1)}%、log loss ${r.summary.eloLogLoss.toFixed(4)}`,
  );

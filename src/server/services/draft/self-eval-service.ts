import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import history from "@/lib/draft/draft-model-history.json";
import {
  mergeSides,
  rollingSelfEval,
  selfEvalRates,
  type ModelFitRecord,
  type SelfEvalPoint,
} from "@/lib/draft/self-eval";
import { CaptureStore } from "./capture-store";

/** 走勢每個點往前看幾局：單局手數少，太短只看得到雜訊。 */
export const SELF_EVAL_WINDOW = 30;

interface BacktestFile {
  generatedAt: string;
  modelVersion: string;
  testFrom: string;
  points: SelfEvalPoint[];
}

/** 每個模型版本的 Skill vs Meta（ADR-238，回測腳本寫入）。 */
export interface SkillRecord {
  modelVersion: string;
  generatedAt: string;
  testFrom: string;
  games: number;
  skill: number | null;
  top5: number | null;
}

function readSkillHistory(file: string): SkillRecord[] {
  if (!existsSync(file)) return [];
  try {
    return JSON.parse(readFileSync(file, "utf8")) as SkillRecord[];
  } catch {
    return [];
  }
}

/** 回測檔由 `npm run backtest:draft-hits` 產生；沒有或壞掉時回傳 null，頁面照常顯示其他部分。 */
function readBacktest(file: string): BacktestFile | null {
  if (!existsSync(file)) return null;
  try {
    return JSON.parse(readFileSync(file, "utf8")) as BacktestFile;
  } catch {
    return null;
  }
}

/** Analysis 頁的選角自評（ADR-139）：回測走勢、比賽中的實際表現、每次重新擬合前後的比較。 */
export function selfEvalReport(
  options: {
    captures?: CaptureStore;
    backtestFile?: string;
    skillFile?: string;
    fits?: ModelFitRecord[];
  } = {},
) {
  const backtest = readBacktest(
    options.backtestFile ?? path.join(process.cwd(), "data", "cache", "draft-self-eval.json"),
  );
  const live: Array<SelfEvalPoint & { session: string; label: string | null }> = (
    options.captures ?? new CaptureStore()
  )
    .summaries()
    .map((s) => ({
      at: s.at,
      session: s.session,
      label: s.label,
      ...mergeSides(s.hits.blue, s.hits.red),
    }))
    .sort((a, b) => a.at.localeCompare(b.at));
  const points = backtest?.points ?? [];
  return {
    window: SELF_EVAL_WINDOW,
    backtest: backtest && {
      generatedAt: backtest.generatedAt,
      modelVersion: backtest.modelVersion,
      testFrom: backtest.testFrom,
      overall: selfEvalRates(points),
      recent: selfEvalRates(
        [...points].sort((a, b) => a.at.localeCompare(b.at)).slice(-SELF_EVAL_WINDOW),
      ),
      series: rollingSelfEval(points, SELF_EVAL_WINDOW),
    },
    live: { overall: selfEvalRates(live), games: live },
    fits: [...(options.fits ?? (history as ModelFitRecord[]))].reverse(),
    /** 新到舊。 */
    progress: readSkillHistory(
      options.skillFile ?? path.join(process.cwd(), "data", "cache", "draft-skill-history.json"),
    ).sort((a, b) => b.generatedAt.localeCompare(a.generatedAt)),
  };
}

export type SelfEvalReport = ReturnType<typeof selfEvalReport>;

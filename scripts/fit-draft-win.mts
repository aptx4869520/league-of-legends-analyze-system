/**
 * 擬合 BP 勝率模型（ADR-109）：依真實 20 手順序重播，每個階段（已選 0–10 手）各一組權重。
 * 評估用時間前推回測（每季只用之前三年訓練），只有贏過 Elo 基準的階段才在畫面顯示勝率。
 * 最近 12 個月的第 10 階段沒有贏過 Elo 時不更新模型檔（新資料讓模型變差就留著舊權重）。
 *
 *   npm run fit:draft-win                        # 回測並寫入 src/lib/draft/win-model.json
 *   npm run fit:draft-win -- --dry-run           # 只印結果
 *   npm run fit:draft-win -- --if-older-than 7   # 模型檔不到 7 天就不做（每日排程用）
 *   npm run fit:draft-win -- --apply-weights     # 回測較好時，套用 data/draft-win-weights.json 的手動倍率
 *
 * 手動倍率檔：{ "lane": 1.5, "synergy": 0.5 }，鍵見 WIN_FEATURES。沒有 --apply-weights 時只比較、不套用。
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import type { Role } from "../src/lib/domain/esports";
import {
  baselineMask,
  bootstrapLift,
  DIMENSIONS,
  dimensionRaw,
  fitStage,
  logit,
  quantileTable,
  SIDE_FEATURES,
  stageContributions,
  stageProbability,
  totalRaw,
  WIN_FEATURES,
  type ScoreDimension,
  type SideValues,
  type StageEvaluation,
  type StageParams,
  type WinFeature,
  type WinModel,
} from "../src/lib/draft/win-model";
import { eloRunner } from "../src/lib/predict/elo";
import { getDatabase } from "../src/server/db/client";
import { DraftStatStore, modelInput } from "../src/server/services/draft/draft-win";
import { PredictionService } from "../src/server/services/predict/prediction-service";

const { values: args } = parseArgs({
  options: {
    "dry-run": { type: "boolean", default: false },
    "if-older-than": { type: "string" },
    "apply-weights": { type: "boolean", default: false },
  },
});
const FILE = path.join(process.cwd(), "src/lib/draft/win-model.json");
const STAGES = 11;
const TEST_FROM = "2024-01-01";
const TRAIN_YEARS = 3;
const FULL_DAYS = 3 * 365;

const previous = existsSync(FILE) ? (JSON.parse(readFileSync(FILE, "utf8")) as WinModel) : null;
if (args["if-older-than"] && previous) {
  const age = (Date.now() - Date.parse(previous.fittedAt)) / 86_400_000;
  if (age < Number(args["if-older-than"])) {
    console.log(`模型檔只有 ${age.toFixed(1)} 天，不重新擬合。`);
    process.exit(0);
  }
}

const db = getDatabase();
const t0 = Date.now();
const store = DraftStatStore.load(db);
console.log(`統計載入 ${((Date.now() - t0) / 1000).toFixed(1)} 秒`);

const eloP = new Map<string, number>();
const elo = eloRunner();
for (const g of new PredictionService(db)
  .eloGames()
  .sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id)))
  eloP.set(g.id, elo.play(g).p);

interface Action {
  seq: number;
  side: "blue" | "red";
  type: "ban" | "pick";
  c: string | null;
}
const actions = new Map<string, Action[]>();
for (const r of db
  .prepare(
    `SELECT game_id AS g, seq, side, type, champion_id AS c FROM draft_action ORDER BY game_id, seq`,
  )
  .all() as Array<Action & { g: string }>)
  (actions.get(r.g) ?? actions.set(r.g, []).get(r.g)!).push(r);

const participants = new Map<
  string,
  Array<{ playerId: string; teamId: string; role: Role; c: string }>
>();
for (const r of db
  .prepare(
    `SELECT game_id AS g, player_id AS playerId, team_id AS teamId, role, champion_id AS c
     FROM game_participant WHERE champion_id IS NOT NULL`,
  )
  .all() as Array<{ g: string; playerId: string; teamId: string; role: Role; c: string }>)
  (participants.get(r.g) ?? participants.set(r.g, []).get(r.g)!).push(r);

const games = db
  .prepare(
    `SELECT g.id, g.blue_team_id AS blue, g.red_team_id AS red, g.winner_team_id AS winner,
       COALESCE(g.started_at, s.scheduled_at) AS at
     FROM game g JOIN series s ON s.id = g.series_id
     WHERE g.status = 'completed' AND g.winner_team_id IS NOT NULL
       AND g.id IN (SELECT game_id FROM draft_action)
     ORDER BY at`,
  )
  .all() as Array<{ id: string; blue: string; red: string; winner: string; at: string }>;

interface Row {
  at: string;
  y: number;
  x: number[];
  blue: SideValues;
  red: SideValues;
  bluePicks: number;
  redPicks: number;
  blueBans: number;
  redBans: number;
}
const byStage: Row[][] = Array.from({ length: STAGES }, () => []);
/** 第 10 階段用推測位置（換位前的畫面）另外評估。 */
const inferredFinal: Row[] = [];
/** 評分的單一選手樣本（用第 10 階段權重算百分位）。 */
const slotSamples: Array<Record<"champWR" | "champGD" | "prof" | "profGames", number>> = [];

const start = Date.now();
for (const g of games) {
  const list = actions.get(g.id);
  const parts = participants.get(g.id);
  const p = eloP.get(g.id);
  if (!list || list.length !== 20 || !parts || parts.length !== 10 || p === undefined) continue;
  const lineupOf = (team: string) => parts.filter((x) => x.teamId === team);
  const lineups = { blue: lineupOf(g.blue), red: lineupOf(g.red) };
  if (lineups.blue.length !== 5 || lineups.red.length !== 5) continue;
  const eloLogit = logit(p);
  const blueFirst = list[0].side === "blue";
  const y = g.winner === g.blue ? 1 : 0;
  const before = Date.parse(g.at);
  const picks = list.filter((a) => a.type === "pick");
  const row = (stage: number, trueRoles: boolean): Row => {
    // 第 stage+1 手選用之前的所有動作；選完時就是全部 20 手。
    const until = stage < 10 ? picks[stage].seq : 21;
    const seen = list.filter((a) => a.seq < until);
    const side = (s: "blue" | "red") => {
      const ids = seen.filter((a) => a.side === s && a.type === "pick").map((a) => a.c!);
      return {
        picks: ids,
        bans: seen.filter((a) => a.side === s && a.type === "ban").map((a) => a.c),
        roles: trueRoles
          ? ids.map((id) => lineups[s].find((x) => x.c === id)?.role ?? ("top" as Role))
          : null,
        lineup: lineups[s],
      };
    };
    const b = side("blue");
    const r = side("red");
    const f = store.features(b, r, before);
    if (stage === 10 && trueRoles && g.at >= "2023-01-01")
      for (const s of [...f.blue.slots, ...f.red.slots])
        slotSamples.push({
          champWR: s.champWR,
          champGD: s.champGD,
          prof: s.prof,
          profGames: s.profGames,
        });
    return {
      at: g.at,
      y,
      x: modelInput(eloLogit, blueFirst, f.blue.values, f.red.values),
      blue: f.blue.values,
      red: f.red.values,
      bluePicks: b.picks.length,
      redPicks: r.picks.length,
      blueBans: b.bans.filter(Boolean).length,
      redBans: r.bans.filter(Boolean).length,
    };
  };
  for (let k = 0; k < 10; k++) byStage[k].push(row(k, false));
  byStage[10].push(row(10, true));
  inferredFinal.push(row(10, false));
}
console.log(
  `重播 ${byStage[10].length} 局、每局 ${STAGES} 個階段，${((Date.now() - start) / 1000).toFixed(1)} 秒`,
);

const quarters: string[] = [];
const nowYear = new Date().getUTCFullYear();
for (let y = Number(TEST_FROM.slice(0, 4)); y <= nowYear; y++)
  for (const q of ["01", "04", "07", "10"]) quarters.push(`${y}-${q}-01`);

const manual: Partial<Record<WinFeature, number>> | null = existsSync("data/draft-win-weights.json")
  ? (JSON.parse(readFileSync("data/draft-win-weights.json", "utf8")) as Partial<
      Record<WinFeature, number>
    >)
  : null;
/** 禁用打到英雄池的程度回測沒有預測力（權重 −0.02，ADR-109），不進勝率，只留在評分當描述。 */
const FULL_MASK = WIN_FEATURES.map((f) => f !== "bans");
const applyManual = (p: StageParams, m: typeof manual): StageParams =>
  m ? { ...p, weights: p.weights.map((w, k) => w * (m[WIN_FEATURES[k]] ?? 1)) } : p;

/** 時間前推：每季用之前三年訓練，回傳每一局的預測。 */
function walkForward(rows: Row[], params: { mask?: boolean[]; manual?: typeof manual } = {}) {
  const out: Array<{ row: Row; p: number }> = [];
  for (let q = 0; q < quarters.length; q++) {
    const from = quarters[q];
    const to = quarters[q + 1] ?? "9999";
    const test = rows.filter((r) => r.at >= from && r.at < to);
    if (test.length === 0) continue;
    const trainFrom = `${Number(from.slice(0, 4)) - TRAIN_YEARS}${from.slice(4)}`;
    const train = rows.filter((r) => r.at < from && r.at >= trainFrom);
    if (train.length < 500) continue;
    const fitted = fitStage(
      train.map((r) => r.x),
      train.map((r) => r.y),
      { active: params.mask ?? FULL_MASK },
    );
    const model = applyManual(fitted, params.manual ?? null);
    for (const r of test) out.push({ row: r, p: stageProbability(r.x, model) });
  }
  return out;
}

const loss = (p: number, y: number) => -(y ? Math.log(p) : Math.log(1 - p));
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / Math.max(v.length, 1);
const hit = (p: number, y: number) => (p > 0.5 === (y === 1) ? 1 : 0);

function evaluate(stage: number, rows: Row[], m: typeof manual = null): StageEvaluation {
  const a = walkForward(rows, { manual: m });
  const b = walkForward(rows, { mask: baselineMask() });
  const diffs = a.map((r, i) => loss(b[i].p, r.row.y) - loss(r.p, r.row.y));
  const [liftLow, liftHigh] = bootstrapLift(diffs);
  const logLoss = mean(a.map((r) => loss(r.p, r.row.y)));
  const baselineLogLoss = mean(b.map((r) => loss(r.p, r.row.y)));
  return {
    stage,
    n: a.length,
    logLoss,
    baselineLogLoss,
    accuracy: mean(a.map((r) => hit(r.p, r.row.y))),
    baselineAccuracy: mean(b.map((r) => hit(r.p, r.row.y))),
    liftLow,
    liftHigh,
    // 區間完全大於 0 才算贏過 Elo；跨過 0 的階段分不出是訊號還是雜訊。
    enabled: liftLow > 0,
  };
}

const f4 = (v: number) => v.toFixed(4);
const report = (e: StageEvaluation) =>
  `stage ${String(e.stage).padStart(2)}  n=${e.n}  acc ${(e.accuracy * 100).toFixed(2)}% (Elo ${(e.baselineAccuracy * 100).toFixed(2)}%)  ll ${f4(e.logLoss)} (Elo ${f4(e.baselineLogLoss)})  lift [${f4(e.liftLow)}, ${f4(e.liftHigh)}] ${e.enabled ? "上線" : "只顯示 Elo"}`;

console.log(`\n時間前推回測（${TEST_FROM} 起，每季用之前 ${TRAIN_YEARS} 年訓練）`);
const stages = byStage.map((rows, k) => evaluate(k, rows));
stages.forEach((e) => console.log(report(e)));
console.log(
  report({ ...evaluate(10, inferredFinal), stage: 10 }),
  "← 第 10 階段，位置用推測（換位前）",
);

const final = stages[10];
const yearAgo = new Date(Date.now() - 365 * 86_400_000).toISOString();
const recent = walkForward(byStage[10]).filter((r) => r.row.at >= yearAgo);
const recentBase = walkForward(byStage[10], { mask: baselineMask() }).filter(
  (r) => r.row.at >= yearAgo,
);
const recentLl = mean(recent.map((r) => loss(r.p, r.row.y)));
const recentBaseLl = mean(recentBase.map((r) => loss(r.p, r.row.y)));
console.log(
  `\n最近 12 個月第 10 階段：模型 ${f4(recentLl)}，Elo ${f4(recentBaseLl)}（${recent.length} 局）`,
);

// 校準（第 10 階段）。
const bins = [0, 0.2, 0.35, 0.45, 0.55, 0.65, 0.8, 1];
const finalPreds = walkForward(byStage[10]);
const calibration = bins.slice(0, -1).map((from, i) => {
  const list = finalPreds.filter((r) => r.p >= from && r.p < bins[i + 1]);
  return {
    from,
    to: bins[i + 1],
    predicted: mean(list.map((r) => r.p)),
    observed: mean(list.map((r) => r.row.y)),
    n: list.length,
  };
});
for (const c of calibration)
  console.log(
    `  預測 ${(c.from * 100).toFixed(0)}–${(c.to * 100).toFixed(0)}%：平均 ${(c.predicted * 100).toFixed(1)}%，實際 ${(c.observed * 100).toFixed(1)}%（${c.n}）`,
  );

let useManual: typeof manual = null;
if (manual) {
  const withManual = evaluate(10, byStage[10], manual);
  console.log(`\n手動倍率 ${JSON.stringify(manual)}：`);
  console.log(`  訓練權重 ${report(final)}`);
  console.log(`  手動倍率 ${report(withManual)}`);
  if (args["apply-weights"] && withManual.logLoss < final.logLoss) {
    useManual = manual;
    console.log("  回測較好，已套用。");
  } else console.log(args["apply-weights"] ? "  回測沒有比較好，不套用。" : "  只比較，未套用。");
}

// 最終模型：近三年全部資料。
const fullFrom = new Date(Date.now() - FULL_DAYS * 86_400_000).toISOString();
const round = (v: number, n = 1e5) => Math.round(v * n) / n;
const stageParams = byStage.map((rows) => {
  const train = rows.filter((r) => r.at >= fullFrom);
  const p = applyManual(
    fitStage(
      train.map((r) => r.x),
      train.map((r) => r.y),
      { active: FULL_MASK },
    ),
    useManual,
  );
  return {
    mean: p.mean.map((v) => round(v)),
    sd: p.sd.map((v) => round(v)),
    weights: p.weights.map((v) => round(v)),
  };
});
const last = stageParams[10];
console.log(
  `\n最終權重（第 10 階段，標準化）：${WIN_FEATURES.map((f, k) => `${f} ${last.weights[k].toFixed(3)}`).join("、")}`,
);

// 評分：第 10 階段權重 ÷ 標準差；下限很小的正數，評分方向不會因權重雜訊反過來。
const scoreWeights = Object.fromEntries(
  SIDE_FEATURES.map((f) => {
    const k = WIN_FEATURES.indexOf(f);
    return [f, round(Math.max(last.weights[k], 0.01) / (last.sd[k] || 1), 1e6)];
  }),
) as SideValues;
const quantiles = Object.fromEntries(
  [...DIMENSIONS, "total"].map((d) => [d, {} as Record<string, number[]>]),
) as WinModel["score"]["quantiles"];
const scoreRows = byStage.flatMap((rows) => rows.filter((r) => r.at >= fullFrom));
const collect = new Map<string, number[]>();
const push = (d: string, n: number, v: number) => {
  const k = `${d}|${n}`;
  const list = collect.get(k);
  if (list) list.push(v);
  else collect.set(k, [v]);
};
for (const r of scoreRows)
  for (const [v, picks, bans] of [
    [r.blue, r.bluePicks, r.blueBans],
    [r.red, r.redPicks, r.redBans],
  ] as const) {
    for (const d of DIMENSIONS)
      push(d, d === "bans" ? bans : picks, dimensionRaw(v, scoreWeights, d));
    push("total", picks, totalRaw(v, scoreWeights));
  }
for (const [k, list] of collect) {
  const [d, n] = k.split("|");
  quantiles[d as ScoreDimension | "total"][n] = quantileTable(list).map((v) => round(v));
}
const slot = quantileTable(
  slotSamples.map(
    (s) =>
      s.champWR * scoreWeights.champWR +
      s.champGD * scoreWeights.champGD +
      s.prof * scoreWeights.prof +
      s.profGames * scoreWeights.profGames,
  ),
).map((v) => round(v));

// 確認第 10 階段的貢獻可以拆開、加總與機率一致。
const sample = byStage[10].at(-1);
if (sample) {
  const c = stageContributions(sample.x, last);
  console.log(
    `最新一局各因素貢獻：${WIN_FEATURES.map((f, k) => `${f} ${c[k].toFixed(2)}`).join("、")}；藍方 ${(stageProbability(sample.x, last) * 100).toFixed(1)}%`,
  );
}

const model: WinModel = {
  version: `draft-win-v1-${new Date().toISOString().slice(0, 10)}`,
  fittedAt: new Date().toISOString(),
  train: {
    from: fullFrom.slice(0, 10),
    to: byStage[10].at(-1)?.at.slice(0, 10) ?? "",
    games: byStage[10].filter((r) => r.at >= fullFrom).length,
  },
  stages: stageParams,
  evaluation: {
    from: TEST_FROM,
    to: byStage[10].at(-1)?.at.slice(0, 10) ?? "",
    stages: stages.map((e) => ({
      ...e,
      logLoss: round(e.logLoss),
      baselineLogLoss: round(e.baselineLogLoss),
      accuracy: round(e.accuracy),
      baselineAccuracy: round(e.baselineAccuracy),
      liftLow: round(e.liftLow),
      liftHigh: round(e.liftHigh),
    })),
    calibration: calibration.map((c) => ({
      ...c,
      predicted: round(c.predicted),
      observed: round(c.observed),
    })),
  },
  score: { weights: scoreWeights, quantiles, slot },
  manual: useManual,
};

if (args["dry-run"]) {
  console.log("\n--dry-run：未寫入。");
  process.exit(0);
}
if (previous && recentLl >= recentBaseLl) {
  console.log("\n最近 12 個月沒有贏過 Elo，保留現有模型檔。");
  process.exit(0);
}
writeFileSync(FILE, `${JSON.stringify(model)}\n`);
spawnSync("npx", ["prettier", "--write", FILE], { stdio: "ignore" });
console.log(`\n已寫入 ${FILE}（總共 ${((Date.now() - t0) / 1000).toFixed(0)} 秒）`);

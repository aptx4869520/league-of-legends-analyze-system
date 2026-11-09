/**
 * 擬合禁選機率模型（ADR-065）：重播已匯入對局的 20 手禁選，每一手是一筆「從可選英雄中挑一隻」的觀察，
 * 用條件邏輯斯迴歸估計各因素權重，再用之後的對局評估（log loss、top-1／top-5、校準），寫入
 * `src/lib/draft/draft-model.json`。
 * 有 20 手紀錄的對局用真實順序（ADR-109）；沒有的才以固定亂數排列本隊 5 個選用來重播（近似）。
 * 每個階段用同一批測試局比較新舊權重，只有新的比較好才替換。
 * 視窗跟著今天移動（ADR-131）：最近 67 天當測試、再往前 427 天訓練，排程重新擬合才學得到新比賽。
 *
 *   npm run fit:draft                            # 擬合並寫入模型檔
 *   npm run fit:draft -- --dry-run               # 只印結果，不寫入
 *   npm run fit:draft -- --if-older-than 7       # 模型檔不到 7 天就不做（每日排程用）
 *   npm run fit:draft -- [訓練起日] [測試起日] [訓練最多局數=900]   # 指定固定視窗
 *   npm run fit:draft -- --only soloq 2026-09-15 2026-10-20         # 其他權重沿用現有模型，只加估一個因素
 *                                                                   （資料只有近期的新因素用，ADR-285）
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import {
  evaluateChoiceModel,
  FEATURES,
  fitChoiceModel,
  type ChoiceModel,
  type Evaluation,
  type Observation,
  type Phase,
} from "../src/lib/draft/choice-model";
import { proSteps } from "../src/lib/draft/next-pick";
import type { ModelFitRecord } from "../src/lib/draft/self-eval";
import type { Role } from "../src/lib/domain/esports";
import { getDatabase } from "../src/server/db/client";
import { DraftPredictor } from "../src/server/services/draft/draft-predictor";

const { values: args, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    "if-older-than": { type: "string" },
    "dry-run": { type: "boolean", default: false },
    only: { type: "string" },
  },
});
const previousFile = path.join(process.cwd(), "src/lib/draft/draft-model.json");
const previous = existsSync(previousFile)
  ? (JSON.parse(readFileSync(previousFile, "utf8")) as ChoiceModel)
  : null;
if (args["if-older-than"] && previous) {
  const age = (Date.now() - Date.parse(previous.fittedAt)) / 86_400_000;
  if (age < Number(args["if-older-than"])) {
    console.log(`下一手模型檔只有 ${age.toFixed(1)} 天，不重新擬合。`);
    process.exit(0);
  }
}

const daysAgo = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
const TEST_DAYS = 67;
const TRAIN_DAYS = 427;
const [
  trainFrom = daysAgo(TEST_DAYS + TRAIN_DAYS),
  testFrom = daysAgo(TEST_DAYS),
  maxTrain = "900",
] = positionals;
const db = getDatabase();
const predictor = DraftPredictor.load(db);

/** 固定種子的亂數（每次擬合結果相同）。 */
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

interface GameRow {
  id: string;
  seriesId: string;
  ordinal: number;
  blue: string;
  red: string;
  at: string;
  blueBans: string[];
  redBans: string[];
}

const games = (
  db
    .prepare(
      `SELECT g.id, g.series_id AS seriesId, g.ordinal, g.blue_team_id AS blue, g.red_team_id AS red, s.scheduled_at AS at,
         (SELECT bans_json FROM game_team_stat WHERE game_id = g.id AND team_id = g.blue_team_id) AS bb,
         (SELECT bans_json FROM game_team_stat WHERE game_id = g.id AND team_id = g.red_team_id) AS rb
       FROM game g JOIN series s ON s.id = g.series_id
       WHERE s.scheduled_at >= ? AND g.blue_team_id IS NOT NULL AND g.red_team_id IS NOT NULL
       ORDER BY s.scheduled_at`,
    )
    .all(trainFrom) as Array<Record<string, string | null>>
)
  .map((r) => ({
    id: r.id!,
    seriesId: r.seriesId!,
    ordinal: Number(r.ordinal),
    blue: r.blue!,
    red: r.red!,
    at: r.at!,
    blueBans: JSON.parse(r.bb ?? "[]") as string[],
    redBans: JSON.parse(r.rb ?? "[]") as string[],
  }))
  .filter((g) => g.blueBans.length === 5 && g.redBans.length === 5);

// 使用者提供或其他來源的真實 BP 順序（ADR-073）；有 20 手時取代亂數排列與「藍方先手」假設。
const draftRows = db.prepare(
  `SELECT seq, side, type, champion_id AS championId, ruleset_id AS ruleset FROM draft_action WHERE game_id = ? ORDER BY seq`,
);
const lineup = db.prepare(
  `SELECT player_id AS playerId, role, champion_id AS championId FROM game_participant
   WHERE game_id = ? AND team_id = ? AND champion_id IS NOT NULL`,
);

const earlierPicks = db.prepare(
  `SELECT DISTINCT gp.champion_id AS c FROM game_participant gp JOIN game g ON g.id = gp.game_id
   WHERE g.series_id = ? AND g.ordinal < ? AND gp.champion_id IS NOT NULL`,
);

function replay(g: GameRow, random: () => number): Array<{ phase: Phase; obs: Observation }> {
  const sides = { blue: g.blue, red: g.red } as const;
  const rows = {
    blue: lineup.all(g.id, g.blue) as Array<{ playerId: string; role: Role; championId: string }>,
    red: lineup.all(g.id, g.red) as Array<{ playerId: string; role: Role; championId: string }>,
  };
  if (rows.blue.length !== 5 || rows.red.length !== 5) return [];
  const order = (list: string[]) =>
    list
      .map((v) => ({ v, k: random() }))
      .sort((a, b) => a.k - b.k)
      .map((x) => x.v);
  const recorded = draftRows.all(g.id) as Array<{
    side: "blue" | "red";
    type: "ban" | "pick";
    championId: string | null;
    ruleset: string;
  }>;
  const exact = recorded.length === 20;
  const pick = (side: "blue" | "red", type: "ban" | "pick") =>
    recorded.filter((r) => r.side === side && r.type === type).map((r) => r.championId ?? "");
  const actual = exact
    ? {
        blue: { ban: pick("blue", "ban"), pick: pick("blue", "pick") },
        red: { ban: pick("red", "ban"), pick: pick("red", "pick") },
      }
    : {
        blue: { ban: g.blueBans, pick: order(rows.blue.map((r) => r.championId)) },
        red: { ban: g.redBans, pick: order(rows.red.map((r) => r.championId)) },
      };
  const first = exact ? recorded[0].side : "blue";
  // Fearless 前幾局用過的英雄這局不能選（ADR-139）：線上預測有排除，擬合也要一樣，
  // 否則模型在學「從不可能的英雄裡挑」。只有真實紀錄才知道賽制。
  const unavailable =
    exact && recorded[0].ruleset === "fearless-v1"
      ? (earlierPicks.all(g.seriesId, g.ordinal) as Array<{ c: string }>).map((r) => r.c)
      : [];
  const state = {
    blue: { bans: [] as string[], picks: [] as string[] },
    red: { bans: [] as string[], picks: [] as string[] },
    first,
  };
  const players = {
    blue: rows.blue.map((r) => ({ playerId: r.playerId, role: r.role })),
    red: rows.red.map((r) => ({ playerId: r.playerId, role: r.role })),
  };
  const out: Array<{ phase: Phase; obs: Observation }> = [];
  const before = Date.parse(g.at);
  for (const step of proSteps(first)) {
    const list = state[step.side][step.type === "ban" ? "bans" : "picks"];
    const chosen = actual[step.side][step.type][list.length];
    const c = predictor.context({ state, players, teams: sides, before, unavailable });
    if (!c) break;
    const obs = chosen ? predictor.observation(c.ctx, chosen) : null;
    if (obs) out.push({ phase: c.ctx.phase, obs });
    list.push(chosen);
  }
  return out;
}

const testAt = Date.parse(testFrom);
const trainGames = games.filter((g) => Date.parse(g.at) < testAt);
const testGames = games.filter((g) => Date.parse(g.at) >= testAt);
// 訓練局數太多時平均抽樣（記憶體與時間），測試局全部使用。
const stride = Math.max(1, Math.ceil(trainGames.length / Number(maxTrain)));
const sampled = trainGames.filter((_, i) => i % stride === 0);

const collect = (list: GameRow[], seed: number) => {
  const random = rng(seed);
  const by: Record<Phase, Observation[]> = { ban1: [], ban2: [], pick: [] };
  list.forEach((g, i) => {
    for (const r of replay(g, random)) by[r.phase].push(r.obs);
    if ((i + 1) % 200 === 0) console.log(`  ${i + 1}／${list.length} 局`);
  });
  return by;
};

console.log(
  `訓練 ${sampled.length} 局（${trainFrom} 起，共 ${trainGames.length} 局抽樣），測試 ${testGames.length} 局（${testFrom} 起）`,
);
const train = collect(sampled, 1);
const test = collect(testGames, 2);

// 第一輪禁用時雙方都還沒選英雄，對線克制恆為 0，不估計；位置需求在禁用時代表對手還缺的位置。
const masks: Record<Phase, boolean[]> = {
  ban1: FEATURES.map(
    (f) =>
      f !== "counter" &&
      f !== "synergy" &&
      f !== "response" &&
      f !== "teamCombo" &&
      f !== "comboBest",
  ),
  ban2: FEATURES.map(() => true),
  pick: FEATURES.map(() => true),
};
const metaOnly = FEATURES.map((f) => f === "meta");
const only = args.only as (typeof FEATURES)[number] | undefined;
if (only && !FEATURES.includes(only)) throw new Error(`沒有這個因素：${only}`);
if (only && !previous) throw new Error("--only 需要現有模型檔當基礎");

// 舊模型檔的因素可能比較少：補上權重 0 的因素，才能在同一批局面比較。
if (previous)
  for (const p of Object.values(previous.phases)) {
    while (p.weights.length < FEATURES.length) {
      p.mean.push(0);
      p.sd.push(1);
      p.weights.push(0);
    }
  }
const phases = {} as ChoiceModel["phases"];
const evaluation = {} as Record<Phase, Evaluation>;
const before = {} as Record<Phase, { logLoss: number; top5: number } | null>;
const kept = {} as Record<Phase, boolean>;
for (const phase of ["ban1", "ban2", "pick"] as const) {
  const t0 = Date.now();
  phases[phase] = only
    ? fitChoiceModel(train[phase], {
        mask: FEATURES.map((f) => f === only),
        base: previous!.phases[phase],
      })
    : fitChoiceModel(train[phase], { mask: masks[phase] });
  const baseline = fitChoiceModel(train[phase], { mask: metaOnly });
  evaluation[phase] = evaluateChoiceModel(test[phase], phases[phase], baseline);
  before[phase] = null;
  kept[phase] = false;
  if (previous) {
    const old = evaluateChoiceModel(test[phase], previous.phases[phase], baseline);
    before[phase] = { logLoss: old.logLoss, top5: old.top5 };
    console.log(
      `${phase} 舊權重：log loss ${old.logLoss.toFixed(4)}、top-5 ${(old.top5 * 100).toFixed(1)}%；新權重 ${evaluation[phase].logLoss.toFixed(4)}、top-5 ${(evaluation[phase].top5 * 100).toFixed(1)}%`,
    );
    if (old.logLoss <= evaluation[phase].logLoss) {
      console.log(`  新權重沒有比較好，${phase} 保留舊權重。`);
      phases[phase] = previous.phases[phase];
      kept[phase] = true;
      evaluation[phase] = old;
    }
  }
  // 職業英雄池外的選角（奇招）另外看：整體指標會被常規選角淹沒（ADR-285）。
  if (phase === "pick") {
    const k = FEATURES.indexOf("ownPool");
    const offPool = test.pick.filter((o) => o.x[o.chosen][k] <= Math.log(0.01) + 1e-9);
    if (offPool.length > 0) {
      const sub = (pp: (typeof phases)[Phase]) =>
        evaluateChoiceModel(offPool, pp, fitChoiceModel(train.pick, { mask: metaOnly }));
      const now = sub(phases.pick);
      const old = previous ? sub(previous.phases.pick) : null;
      console.log(
        `  職業英雄池外的選角 ${offPool.length} 手：${old ? `舊 log loss ${old.logLoss.toFixed(3)}、top-5 ${(old.top5 * 100).toFixed(1)}% → ` : ""}新 log loss ${now.logLoss.toFixed(3)}、top-5 ${(now.top5 * 100).toFixed(1)}%`,
      );
    }
  }
  const e = evaluation[phase];
  console.log(
    `${phase}：訓練 ${train[phase].length} 手、測試 ${e.n} 手，${((Date.now() - t0) / 1000).toFixed(1)} 秒`,
  );
  console.log(
    `  權重 ${FEATURES.map((f, k) => `${f} ${phases[phase].weights[k].toFixed(2)}`).join("、")}`,
  );
  console.log(
    `  log loss ${e.logLoss.toFixed(3)}（只看版本 ${e.baselineLogLoss.toFixed(3)}），top-1 ${(e.top1 * 100).toFixed(1)}%、top-5 ${(e.top5 * 100).toFixed(1)}%`,
  );
  for (const c of e.calibration)
    console.log(
      `  預測 ${(c.from * 100).toFixed(0)}–${(c.to * 100).toFixed(0)}%：平均 ${(c.predicted * 100).toFixed(1)}%，實際 ${(c.observed * 100).toFixed(1)}%（${c.n}）`,
    );
}

const round = (v: number) => Math.round(v * 1e5) / 1e5;
const model: ChoiceModel = {
  version: `draft-logit-v1-${new Date().toISOString().slice(0, 10)}`,
  fittedAt: new Date().toISOString(),
  train: {
    from: trainFrom,
    to: testFrom,
    observations: { ban1: train.ban1.length, ban2: train.ban2.length, pick: train.pick.length },
  },
  phases: Object.fromEntries(
    Object.entries(phases).map(([k, p]) => [
      k,
      { mean: p.mean.map(round), sd: p.sd.map(round), weights: p.weights.map(round) },
    ]),
  ) as ChoiceModel["phases"],
  evaluation: Object.fromEntries(
    Object.entries(evaluation).map(([k, e]) => [
      k,
      {
        ...e,
        logLoss: round(e.logLoss),
        baselineLogLoss: round(e.baselineLogLoss),
        top1: round(e.top1),
        top5: round(e.top5),
        calibration: e.calibration.map((c) => ({
          ...c,
          predicted: round(c.predicted),
          observed: round(c.observed),
        })),
      },
    ]),
  ) as ChoiceModel["evaluation"],
};
if (args["dry-run"]) {
  console.log("--dry-run：不寫入模型檔。");
} else {
  writeFileSync(previousFile, `${JSON.stringify(model, null, 2)}\n`);
  spawnSync("npx", ["prettier", "--write", previousFile], { stdio: "ignore" });
  console.log(`已寫入 ${previousFile}`);
  // 擬合紀錄（ADR-139）：同一批測試局的新舊比較，Analysis 頁用來看模型有沒有進步。
  const historyFile = path.join(process.cwd(), "src/lib/draft/draft-model-history.json");
  const history = existsSync(historyFile)
    ? (JSON.parse(readFileSync(historyFile, "utf8")) as ModelFitRecord[])
    : [];
  const roundPair = (p: { logLoss: number; top5: number }) => ({
    logLoss: round(p.logLoss),
    top5: round(p.top5),
  });
  const record: ModelFitRecord = {
    version: model.version,
    fittedAt: model.fittedAt,
    testFrom,
    testGames: testGames.length,
    phases: Object.fromEntries(
      (["ban1", "ban2", "pick"] as const).map((k) => [
        k,
        {
          before: before[k] && roundPair(before[k]),
          after: roundPair(evaluation[k]),
          kept: kept[k],
        },
      ]),
    ) as ModelFitRecord["phases"],
  };
  writeFileSync(historyFile, `${JSON.stringify([...history, record], null, 2)}\n`);
  spawnSync("npx", ["prettier", "--write", historyFile], { stdio: "ignore" });
}

/**
 * 擬合陣容預測的權重：重播已匯入對局，每隊在「選完第 k 隻」時，真正的五隻陣容＝從候選陣容中挑中的那一組，
 * 用條件邏輯斯迴歸估計權重（已選 1～4 隻各一組），再用之後的對局模擬畫面上的抽掉與遞補來評估。
 * 同一批測試局比較新舊權重，「下一手落在三組內」沒有變好就保留舊權重。
 * 視窗跟著今天移動：最近 67 天當測試、再往前 427 天訓練，排程重新擬合才學得到新比賽。
 *
 *   npm run fit:comp                            # 擬合並寫入模型檔
 *   npm run fit:comp -- --dry-run               # 只印結果，不寫入
 *   npm run fit:comp -- --if-older-than 7       # 模型檔不到 7 天就不做（每日排程用）
 *   npm run fit:comp -- [訓練起日] [測試起日] [訓練最多局數=700]   # 指定固定視窗
 */
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { fitChoiceModel, type Observation, type PhaseParams } from "../src/lib/draft/choice-model";
import { COMP_FEATURES, compKey, type CompRoles } from "../src/lib/draft/comp-forecast";
import type { Role } from "../src/lib/domain/esports";
import { getDatabase } from "../src/server/db/client";
import {
  compTrainingSet,
  forecastTeam,
  type CompEvaluation,
  type CompInput,
  type CompModel,
  type CompStage,
} from "../src/server/services/draft/comp-forecast";
import { DraftPredictor } from "../src/server/services/draft/draft-predictor";

const { values: args, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    "if-older-than": { type: "string" },
    "dry-run": { type: "boolean", default: false },
  },
});
const modelPath = path.join(process.cwd(), "src/lib/draft/comp-model.json");
const previous = JSON.parse(readFileSync(modelPath, "utf8")) as CompModel;
if (args["if-older-than"] && previous.fittedAt) {
  const age = (Date.now() - Date.parse(previous.fittedAt)) / 86_400_000;
  if (age < Number(args["if-older-than"])) {
    console.log(`陣容模型檔只有 ${age.toFixed(1)} 天，不重新擬合。`);
    process.exit(0);
  }
}

const daysAgo = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
const [trainFrom = daysAgo(67 + 427), testFrom = daysAgo(67), maxTrain = "700"] = positionals;
const STAGES: CompStage[] = ["1", "2", "3", "4"];

const db = getDatabase();
const predictor = DraftPredictor.load(db);

interface Team {
  teamId: string;
  roles: CompRoles;
  lineup: Array<{ playerId: string; role: Role }>;
}
interface Action {
  seq: number;
  side: "blue" | "red";
  type: "ban" | "pick";
  championId: string;
}
interface Game {
  at: string;
  before: number;
  earlier: string[];
  actions: Action[];
  teams: Record<"blue" | "red", Team>;
}

const rows = db
  .prepare(
    `SELECT g.id, g.series_id AS seriesId, g.ordinal, s.scheduled_at AS at
     FROM game g JOIN series s ON s.id = g.series_id
     WHERE s.scheduled_at >= ? AND (SELECT count(*) FROM draft_action d WHERE d.game_id = g.id) = 20
     ORDER BY s.scheduled_at, g.ordinal`,
  )
  .all(trainFrom) as Array<{ id: string; seriesId: string; ordinal: number; at: string }>;
const actionsOf = db.prepare(
  `SELECT seq, side, type, champion_id AS championId, ruleset_id AS ruleset FROM draft_action WHERE game_id = ? ORDER BY seq`,
);
const partsOf = db.prepare(
  `SELECT player_id AS playerId, team_id AS teamId, role, champion_id AS championId FROM game_participant WHERE game_id = ?`,
);
const earlierOf = db.prepare(
  `SELECT DISTINCT gp.champion_id AS c FROM game_participant gp JOIN game g ON g.id = gp.game_id
   WHERE g.series_id = ? AND g.ordinal < ? AND gp.champion_id IS NOT NULL`,
);

const games: Game[] = [];
for (const r of rows) {
  const actions = actionsOf.all(r.id) as Array<Action & { ruleset: string }>;
  const parts = partsOf.all(r.id) as Array<{
    playerId: string;
    teamId: string;
    role: Role;
    championId: string | null;
  }>;
  if (parts.length !== 10 || parts.some((p) => !p.championId)) continue;
  if (actions.some((a) => !a.championId)) continue;
  const byChampion = new Map(parts.map((p) => [p.championId!, p]));
  const pickOf = (side: "blue" | "red") =>
    actions.filter((a) => a.side === side && a.type === "pick");
  const build = (side: "blue" | "red"): Team | null => {
    const picks = pickOf(side).map((a) => byChampion.get(a.championId));
    if (picks.length !== 5 || picks.some((p) => !p)) return null;
    const teamId = picks[0]!.teamId;
    if (picks.some((p) => p!.teamId !== teamId)) return null;
    const roles = Object.fromEntries(picks.map((p) => [p!.role, p!.championId!])) as CompRoles;
    if (Object.keys(roles).length !== 5) return null;
    return {
      teamId,
      roles,
      lineup: picks.map((p) => ({ playerId: p!.playerId, role: p!.role })),
    };
  };
  const blue = build("blue");
  const red = build("red");
  if (!blue || !red || blue.teamId === red.teamId) continue;
  games.push({
    at: r.at,
    before: Date.parse(r.at),
    earlier:
      actions[0].ruleset === "fearless-v1"
        ? (earlierOf.all(r.seriesId, r.ordinal) as Array<{ c: string }>).map((x) => x.c)
        : [],
    actions,
    teams: { blue, red },
  });
}

/** 這隊選完第 k 隻（且雙方都選過一隻）時畫面看得到的局面。 */
function checkpoints(g: Game, side: "blue" | "red") {
  const seqs = g.actions.filter((a) => a.side === side && a.type === "pick").map((a) => a.seq);
  return [0, 1, 2, 3].map((i) => {
    const at = Math.max(seqs[i], 8);
    const seen = g.actions.filter((a) => a.seq <= at);
    const own = seen.filter((a) => a.side === side && a.type === "pick").map((a) => a.championId);
    const other = seen.filter((a) => a.side !== side && a.type === "pick").map((a) => a.championId);
    const taken = [...seen.map((a) => a.championId), ...g.earlier];
    const team = g.teams[side];
    const input: CompInput = {
      teamId: team.teamId,
      lineup: team.lineup,
      locked: own,
      opposingPicks: other,
      unavailable: new Set(taken.filter((id) => !own.includes(id))),
      before: g.before,
    };
    return { stage: String(own.length) as CompStage, input, next: seqs[i + 1] };
  });
}

/** 固定種子的亂數（每次擬合結果相同）。 */
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

function collect(list: readonly Game[]) {
  const random = rng(1);
  const by = Object.fromEntries(STAGES.map((s) => [s, [] as Observation[]])) as Record<
    CompStage,
    Observation[]
  >;
  list.forEach((g, n) => {
    for (const side of ["blue", "red"] as const) {
      const truth = g.teams[side].roles;
      for (const { stage, input } of checkpoints(g, side)) {
        if (!STAGES.includes(stage)) continue;
        const set = compTrainingSet(predictor, input, truth, random);
        if (set) by[stage].push(set);
      }
    }
    if ((n + 1) % 200 === 0) console.log(`  ${n + 1}／${list.length} 局`);
  });
  return by;
}

/** 模擬畫面：每隊從選完第一隻開始，抽掉不可能的、留下的不動、補到三組。 */
function evaluate(list: readonly Game[], stages: CompModel["stages"], limit = 3): CompEvaluation {
  const model: CompModel = { ...previous, stages };
  const sum = Object.fromEntries(
    STAGES.map((s) => [s, { n: 0, exact: 0, hit: 0, remaining: 0 }]),
  ) as Record<CompStage, { n: number; exact: number; hit: number; remaining: number }>;
  let nextIn = 0;
  let nextN = 0;
  let removed = 0;
  let positions = 0;
  for (const g of list)
    for (const side of ["blue", "red"] as const) {
      const truth = new Set(Object.values(g.teams[side].roles));
      const truthKey = compKey([...truth]);
      let shown: Array<{ key: string; roles: CompRoles }> = [];
      const points = checkpoints(g, side);
      for (let i = 0; i < points.length; i++) {
        const { stage, input } = points[i];
        if (!STAGES.includes(stage)) continue;
        if (i > 0 && shown.length > 0) {
          const pick = input.locked[input.locked.length - 1];
          const left = shown.filter((c) => Object.values(c.roles).includes(pick)).length;
          nextN++;
          if (left > 0) nextIn++;
          removed += shown.length - left;
        }
        positions++;
        shown = forecastTeam(
          predictor,
          input,
          shown.map((c) => c.roles),
          model,
          limit,
        ).comps;
        const s = sum[stage];
        s.n++;
        if (shown.some((c) => c.key === truthKey)) s.exact++;
        const remaining = 5 - input.locked.length;
        s.remaining += remaining;
        s.hit += Math.max(
          0,
          ...shown.map(
            (c) =>
              Object.values(c.roles).filter((id) => truth.has(id) && !input.locked.includes(id))
                .length,
          ),
        );
      }
    }
  const round = (v: number) => Math.round(v * 1e4) / 1e4;
  return {
    n: positions,
    testFrom,
    nextInShown: round(nextIn / Math.max(nextN, 1)),
    removedPerPick: round(removed / Math.max(nextN, 1)),
    stages: Object.fromEntries(
      STAGES.map((s) => [
        s,
        {
          exactInShown: round(sum[s].exact / Math.max(sum[s].n, 1)),
          remainingHit: round(sum[s].hit / Math.max(sum[s].remaining, 1)),
        },
      ]),
    ) as CompEvaluation["stages"],
  };
}

const show = (name: string, e: CompEvaluation) => {
  console.log(
    `${name}：下一手在三組內 ${(e.nextInShown * 100).toFixed(1)}%，每手抽掉 ${e.removedPerPick.toFixed(2)} 組`,
  );
  for (const s of STAGES)
    console.log(
      `  已選 ${s} 隻：含完整正解 ${(e.stages[s].exactInShown * 100).toFixed(1)}%，剩下的英雄猜中 ${(e.stages[s].remainingHit * 100).toFixed(1)}%`,
    );
};

const testAt = Date.parse(testFrom);
const trainGames = games.filter((g) => g.before < testAt);
const testGames = games.filter((g) => g.before >= testAt);
const stride = Math.max(1, Math.ceil(trainGames.length / Number(maxTrain)));
const sampled = trainGames.filter((_, i) => i % stride === 0);
console.log(
  `訓練 ${sampled.length} 局（${trainFrom} 起，共 ${trainGames.length} 局抽樣），測試 ${testGames.length} 局（${testFrom} 起）`,
);

const fitAll = (obs: Record<CompStage, Observation[]>) =>
  Object.fromEntries(STAGES.map((s) => [s, fitChoiceModel(obs[s])])) as CompModel["stages"];

let t0 = Date.now();
const obs = collect(sampled);
const fitted = fitAll(obs);
console.log(`擬合 ${((Date.now() - t0) / 1000).toFixed(0)} 秒`);
for (const s of STAGES)
  console.log(
    `已選 ${s} 隻（${obs[s].length} 筆）：${COMP_FEATURES.map((f, k) => `${f} ${fitted[s].weights[k].toFixed(2)}`).join("、")}`,
  );

t0 = Date.now();
const before = evaluate(testGames, previous.stages);
const after = evaluate(testGames, fitted);
console.log(`評估 ${((Date.now() - t0) / 1000).toFixed(0)} 秒`);
show(`舊權重（${previous.version}）`, before);
show("新權重", after);

const better = after.nextInShown > before.nextInShown;
if (!better) console.log("新權重沒有比較好，保留舊權重。");
const round = (v: number) => Math.round(v * 1e5) / 1e5;
const params = (p: PhaseParams): PhaseParams => ({
  mean: p.mean.map(round),
  sd: p.sd.map(round),
  weights: p.weights.map(round),
});
const fittedAt = new Date().toISOString();
const version = better ? `comp-logit-v1-${fittedAt.slice(0, 10)}` : previous.version;
const next: CompModel = {
  version,
  // 保留舊權重時也記下時間（下次排程才不會每天重算），但沒訓練過的初始權重維持未訓練。
  fittedAt: better || previous.fittedAt ? fittedAt : null,
  stages: better
    ? (Object.fromEntries(STAGES.map((s) => [s, params(fitted[s])])) as CompModel["stages"])
    : previous.stages,
  evaluation: {
    ...(better ? after : before),
    nextInFive: evaluate(testGames, better ? fitted : previous.stages, 5).nextInShown,
  },
  history: [
    ...previous.history,
    {
      version,
      fittedAt,
      testFrom,
      before: before.nextInShown,
      after: after.nextInShown,
      kept: !better,
    },
  ],
};
if (args["dry-run"]) {
  console.log("--dry-run：不寫入模型檔。");
} else {
  writeFileSync(modelPath, `${JSON.stringify(next, null, 2)}\n`);
  spawnSync("npx", ["prettier", "--write", modelPath], { stdio: "ignore" });
  console.log(`已寫入 ${modelPath}`);
}

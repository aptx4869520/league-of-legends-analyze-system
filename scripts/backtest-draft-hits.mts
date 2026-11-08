/**
 * 選角自評的歷史回測（ADR-139）：用目前的模型重播測試區間內有真實 BP 順序的對局，存每局命中數，
 * Analysis 頁的走勢讀這份。權重沒有用這段比賽訓練，因素也只看當天之前的資料。
 * 全部是同一版權重，所以看得出不同時期準不準，看不出模型有沒有進步；進步看擬合紀錄。
 *
 *   npm run backtest:draft-hits
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import modelFile from "../src/lib/draft/draft-model.json";
import { mergeSides, selfEvalRates, type SelfEvalPoint } from "../src/lib/draft/self-eval";
import type { Role } from "../src/lib/domain/esports";
import { getDatabase } from "../src/server/db/client";
import { replayHits } from "../src/server/services/draft/draft-analysis";
import { DraftPredictor } from "../src/server/services/draft/draft-predictor";

const OUT = path.join(process.cwd(), "data", "cache", "draft-self-eval.json");
/** 每個模型版本一筆 Skill vs Meta（ADR-238）：模型換版就多一個點，用來看系統有沒有進步。 */
const HISTORY = path.join(process.cwd(), "data", "cache", "draft-skill-history.json");
const testFrom = modelFile.train.to;
const db = getDatabase();
const predictor = DraftPredictor.load(db);
const started = Date.now();

const games = db
  .prepare(
    `SELECT g.id, g.series_id AS seriesId, g.ordinal, g.blue_team_id AS blue, g.red_team_id AS red,
       COALESCE(g.started_at, s.scheduled_at) AS at
     FROM game g JOIN series s ON s.id = g.series_id
     WHERE s.scheduled_at >= ? AND g.blue_team_id IS NOT NULL AND g.red_team_id IS NOT NULL
     ORDER BY s.scheduled_at, g.ordinal`,
  )
  .all(testFrom) as Array<{
  id: string;
  seriesId: string;
  ordinal: number;
  blue: string;
  red: string;
  at: string;
}>;
const actions = db.prepare(
  "SELECT side, type, champion_id AS c, ruleset_id AS ruleset FROM draft_action WHERE game_id = ? ORDER BY seq",
);
const lineup = db.prepare(
  `SELECT player_id AS playerId, role FROM game_participant
   WHERE game_id = ? AND team_id = ? AND champion_id IS NOT NULL`,
);
const earlier = db.prepare(
  `SELECT DISTINCT gp.champion_id AS c FROM game_participant gp JOIN game g ON g.id = gp.game_id
   WHERE g.series_id = ? AND g.ordinal < ? AND gp.champion_id IS NOT NULL`,
);

const points: Array<SelfEvalPoint & { gameId: string }> = [];
for (const g of games) {
  const rows = actions.all(g.id) as Array<{
    side: "blue" | "red";
    type: "ban" | "pick";
    c: string | null;
    ruleset: string;
  }>;
  if (rows.length !== 20) continue;
  const list = (side: "blue" | "red", type: "ban" | "pick") =>
    rows.filter((r) => r.side === side && r.type === type).map((r) => r.c ?? "");
  const hits = replayHits(
    predictor,
    {
      blue: { bans: list("blue", "ban"), picks: list("blue", "pick") },
      red: { bans: list("red", "ban"), picks: list("red", "pick") },
    },
    {
      first: rows[0].side,
      teams: { blue: g.blue, red: g.red },
      players: {
        blue: lineup.all(g.id, g.blue) as Array<{ playerId: string; role: Role }>,
        red: lineup.all(g.id, g.red) as Array<{ playerId: string; role: Role }>,
      },
      before: Date.parse(g.at),
      unavailable:
        rows[0].ruleset === "fearless-v1"
          ? (earlier.all(g.seriesId, g.ordinal) as Array<{ c: string }>).map((r) => r.c)
          : [],
    },
  );
  if (hits) points.push({ at: g.at, gameId: g.id, ...mergeSides(hits.blue, hits.red) });
}

mkdirSync(path.dirname(OUT), { recursive: true });
writeFileSync(
  OUT,
  `${JSON.stringify({
    generatedAt: new Date().toISOString(),
    modelVersion: modelFile.version,
    testFrom,
    points,
  })}\n`,
);
const r = selfEvalRates(points);
const pct = (v: number | null) => (v === null ? "—" : `${(v * 100).toFixed(1)}%`);
console.log(
  `回測 ${points.length} 局（${testFrom} 起，${((Date.now() - started) / 1000).toFixed(1)} 秒）：禁用 ${pct(r.ban)}、選用 ${pct(r.pick)}、合計 ${pct(r.all)}、Skill vs Meta ${pct(r.skill)}`,
);

type SkillRecord = {
  modelVersion: string;
  generatedAt: string;
  testFrom: string;
  games: number;
  skill: number | null;
  top5: number | null;
};
let history: SkillRecord[] = [];
if (existsSync(HISTORY)) {
  try {
    history = JSON.parse(readFileSync(HISTORY, "utf8")) as SkillRecord[];
  } catch {
    history = [];
  }
}
// 同一版權重只留最新一筆（每天回測的測試區間會往後移）。
history = history.filter((h) => h.modelVersion !== modelFile.version);
history.push({
  modelVersion: modelFile.version,
  generatedAt: new Date().toISOString(),
  testFrom,
  games: points.length,
  skill: r.skill,
  top5: r.all,
});
writeFileSync(HISTORY, `${JSON.stringify(history, null, 1)}\n`);

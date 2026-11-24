/**
 * BP 分析（ADR-109）：目前的 BP 狀態 → 系統勝率、雙方評分、五路對位表、這局猜中幾手。
 * 勝率以 Elo 為基準；只有回測贏過 Elo 的階段（第 6 手以後）才顯示模型勝率，其餘只顯示 Elo。
 * 評分是歷史百分位，用來比較陣容，不是勝率。
 */
import type Database from "better-sqlite3";
import type { Role } from "@/lib/domain/esports";
import { proSteps, ROLES } from "@/lib/draft/next-pick";
import type { DraftSide } from "@/lib/draft/rules";
import {
  DIMENSIONS,
  dimensionRaw,
  percentileOf,
  stageContributions,
  stageProbability,
  totalRaw,
  WIN_FEATURES,
  logit,
  type ScoreDimension,
  type SideValues,
  type WinFeature,
  type WinModel,
} from "@/lib/draft/win-model";
import modelFile from "@/lib/draft/win-model.json";
import { eloRunner, expectedScore } from "@/lib/predict/elo";
import { getDatabase } from "@/server/db/client";
import { DraftPredictionRepository } from "@/server/repositories/draft-prediction-repository";
import { PredictionService } from "@/server/services/predict/prediction-service";
import { summarizeDraftPredictions } from "./draft-prediction-settle";
import {
  currentLineupWithHandles,
  getDraftPredictor,
  type DraftPredictor,
} from "./draft-predictor";
import {
  DraftStatStore,
  modelInput,
  YEAR_DAYS,
  type LineupPlayer,
  type SideInput,
  type SlotValue,
} from "./draft-win";

const DAY = 86_400_000;
const CACHE_MS = 10 * 60_000;
/** 線上預測只載入這段期間（因素最長看一年），快很多；回看舊比賽才載入全部。 */
const RECENT_DAYS = YEAR_DAYS + 35;
export const HIT_TOP = 5;

export interface SideHits {
  pick: { hit: number; total: number };
  ban: { hit: number; total: number };
  /** 每一手的細節（ADR-238）：實際英雄的名次、機率與「只看版本熱門」基準的機率；舊紀錄沒有。 */
  steps?: StepEval[];
}

export interface StepEval {
  type: "ban" | "pick";
  championId: string;
  /** 在全部可選英雄中的名次（1 起算）；不在可選名單時為 null。 */
  rank: number | null;
  probability: number | null;
  /** 同一模型不給隊伍與選手資訊（Meta only）時的機率，Skill vs Meta 的基準。 */
  meta: number | null;
}

export interface AnalysisSlot {
  role: Role;
  championId: string;
  playerId: string | null;
  handle: string | null;
  games: number;
  wins: number;
  laneWins: number;
  laneGames: number;
  /** 這隻是不是這位選手近一年用最多局的英雄。 */
  mostPlayed: boolean;
  /** 這位選手近一年的整體勝率（判斷 Main）。 */
  playerWinRate: number | null;
  /** 0–100 百分位。 */
  score: number | null;
}

export interface AnalysisRow {
  role: Role;
  blue: AnalysisSlot | null;
  red: AnalysisSlot | null;
  matchup: { games: number; blueWins: number; goldDiff15: number | null } | null;
}

/** 一隊最近選的那一手（對應使用者參考的「最近一手」）。 */
export interface LatestPick extends AnalysisSlot {
  /** 這隊的比賽中，對手禁這隻的次數（近一年）；隊伍沒對到時為 null。 */
  bannedAgainst: number | null;
}

export type SideScores = Record<ScoreDimension | "total", number | null>;

export interface DraftAnalysis {
  /** 已選幾手（0–10）。 */
  stage: number;
  linked: boolean;
  /** 藍方勝率。source＝elo 時這個階段的選角還沒有贏過 Elo，畫面只顯示 Elo。 */
  win: {
    blue: number;
    elo: number;
    source: "model" | "elo";
    factors: Array<{ name: WinFeature; value: number }>;
  } | null;
  scores: Record<DraftSide, SideScores>;
  rows: AnalysisRow[];
  /** 雙方最近選的一手；換位後順序未知（直播）時為 null，由畫面沿用換位前的結果。 */
  latest: Record<DraftSide, LatestPick | null> | null;
  /** 這局每隊實際選用落在預測前 5 名的手數；順序未知（換位後）為 null。 */
  /** 系統自評：實際禁選落在當下預測前 5 名的手數（ADR-138）；不是勝率。 */
  hits: Record<DraftSide, SideHits> | null;
  model: {
    version: string;
    stageAccuracy: number | null;
    baselineAccuracy: number | null;
    from: string;
    to: string;
  };
}

export interface AnalysisInput {
  blue: { bans: readonly string[]; picks: readonly string[] };
  red: { bans: readonly string[]; picks: readonly string[] };
  first?: DraftSide;
  blueTeamId: string | null;
  redTeamId: string | null;
  /** 選用格的順序就是上、野、中、下、輔（換位已確認或賽後資料）。 */
  rolesKnown: Record<DraftSide, boolean>;
  unavailable?: readonly string[];
  /** 每方最後新出現的英雄（前端記的）：換位後也知道最近一手是誰。 */
  lastPicks?: Record<DraftSide, string | null> | null;
  /** 回看已打完的對局：用當時的時間與出場名單。 */
  gameId?: string | null;
  /** 直播中的賽事：10 手選完時存下預測，賽後比對。 */
  log?: { eventId: string; game: number } | null;
  /**
   * 雙方選用的選角先後（ADR-472）：選滿後前端依畫面位置把 picks 排成上野中下輔並標 rolesKnown（ADR-447），
   * 原本的選角順序就不見了，猜中數另外用這份算。真正換位確認後順序未知，前端不送。
   */
  pickOrder?: Record<DraftSide, readonly string[]> | null;
}

const model = modelFile as unknown as WinModel;

let recent: { at: number; store: DraftStatStore } | null = null;
let full: { at: number; store: DraftStatStore } | null = null;
let elo: { at: number; p: Map<string, number>; runner: ReturnType<typeof eloRunner> } | null = null;

function storeFor(db: Database.Database, before: number, now: number) {
  if (before >= now - 35 * DAY) {
    if (!recent || now - recent.at > CACHE_MS)
      recent = { at: now, store: DraftStatStore.load(db, now - RECENT_DAYS * DAY) };
    return recent.store;
  }
  if (!full || now - full.at > CACHE_MS) full = { at: now, store: DraftStatStore.load(db) };
  return full.store;
}

function eloState(db: Database.Database, now: number) {
  if (!elo || now - elo.at > CACHE_MS) {
    const runner = eloRunner();
    const p = new Map<string, number>();
    for (const g of new PredictionService(db)
      .eloGames()
      .sort((a, b) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id)))
      p.set(g.id, runner.play(g).p);
    elo = { at: now, p, runner };
  }
  return elo;
}

const pct = (table: Record<string, number[]>, n: number, raw: number) =>
  n === 0 ? null : percentileOf(table[String(n)], raw);

function sideScores(values: SideValues, picks: number, bans: number): SideScores {
  const { weights, quantiles } = model.score;
  const out = {
    total: pct(quantiles.total, picks, totalRaw(values, weights)),
  } as SideScores;
  for (const d of DIMENSIONS)
    out[d] = pct(quantiles[d], d === "bans" ? bans : picks, dimensionRaw(values, weights, d));
  return out;
}

function slotScore(s: SlotValue) {
  const w = model.score.weights;
  return percentileOf(
    model.score.slot,
    s.champWR * w.champWR + s.champGD * w.champGD + s.prof * w.prof + s.profGames * w.profGames,
  );
}

/** 依實際順序重播：每一手禁選是否落在當下預測的前 5 名（系統自評，ADR-138）。 */
export function replayHits(
  predictor: Pick<DraftPredictor, "predict">,
  order: Record<DraftSide, { bans: readonly string[]; picks: readonly string[] }>,
  options: {
    first: DraftSide;
    teams: Record<DraftSide, string | null>;
    players: Record<DraftSide, ReadonlyArray<{ playerId: string; role?: Role }>>;
    before: number;
    unavailable?: readonly string[];
  },
): Record<DraftSide, SideHits> | null {
  const state = {
    blue: { bans: [] as string[], picks: [] as string[] },
    red: { bans: [] as string[], picks: [] as string[] },
    first: options.first,
  };
  const blank = (): SideHits => ({
    pick: { hit: 0, total: 0 },
    ban: { hit: 0, total: 0 },
    steps: [],
  });
  const noTeams = { blue: null, red: null };
  const noPlayers = { blue: [], red: [] };
  const hits = { blue: blank(), red: blank() };
  for (const step of proSteps(options.first)) {
    const key = step.type === "ban" ? "bans" : "picks";
    const next = order[step.side][key][state[step.side][key].length];
    // 沒讀到的禁用（畫面漏一格）跳過，後面的選用照算；沒有選用資料才停。
    if (next === undefined) {
      if (step.type === "ban") continue;
      break;
    }
    // 沒有禁用（空字串）不算一手。
    if (next) {
      const r = predictor.predict({ ...options, state, limit: HIT_TOP, actual: next });
      if (r) {
        const count = hits[step.side][step.type];
        count.total++;
        if (r.candidates.some((c) => c.championId === next)) count.hit++;
        const meta = predictor.predict({
          ...options,
          teams: noTeams,
          players: noPlayers,
          state,
          limit: 1,
          actual: next,
        });
        hits[step.side].steps!.push({
          type: step.type,
          championId: next,
          rank: r.actual?.rank ?? null,
          probability: r.actual?.probability ?? null,
          meta: meta?.actual?.probability ?? null,
        });
      }
    }
    state[step.side][key].push(next);
  }
  return hits.blue.pick.total + hits.red.pick.total > 0 ? hits : null;
}

export function analyzeDraft(
  input: AnalysisInput,
  db: Database.Database = getDatabase(),
  now = Date.now(),
): DraftAnalysis {
  const stage = input.blue.picks.length + input.red.picks.length;
  const past = input.gameId
    ? (db
        .prepare(
          `SELECT g.id, g.series_id AS seriesId, g.ordinal, g.blue_team_id AS blue, g.red_team_id AS red,
             COALESCE(g.started_at, s.scheduled_at) AS at
           FROM game g JOIN series s ON s.id = g.series_id WHERE g.id = ?`,
        )
        .get(input.gameId) as
        | { id: string; seriesId: string; ordinal: number; blue: string; red: string; at: string }
        | undefined)
    : undefined;
  const before = past ? Date.parse(past.at) : now;
  // 回看舊局用實際先手（2026 年約三成的局是紅方先手）；沒有紀錄才用呼叫端給的。
  const recordedFirst = past
    ? (
        db.prepare("SELECT side FROM draft_action WHERE game_id = ? AND seq = 1").get(past.id) as
          { side: DraftSide } | undefined
      )?.side
    : undefined;
  const first: DraftSide = recordedFirst ?? input.first ?? "blue";
  const teams = {
    blue: past?.blue ?? input.blueTeamId,
    red: past?.red ?? input.redTeamId,
  };

  const lineupOf = (team: string | null): LineupPlayer[] => {
    if (!team) return [];
    if (past) {
      const rows = db
        .prepare(
          `SELECT gp.player_id AS playerId, p.handle, gp.role
           FROM game_participant gp JOIN player p ON p.id = gp.player_id
           WHERE gp.game_id = ? AND gp.team_id = ?`,
        )
        .all(past.id, team) as LineupPlayer[];
      if (rows.length > 0) return rows;
    }
    return currentLineupWithHandles(team);
  };
  const lineups = { blue: lineupOf(teams.blue), red: lineupOf(teams.red) };

  const sideInput = (side: DraftSide): SideInput => ({
    picks: input[side].picks,
    bans: input[side].bans,
    roles: input.rolesKnown[side] && input[side].picks.length === 5 ? ROLES : null,
    lineup: lineups[side],
  });
  const store = storeFor(db, before, now);
  const f = store.features(sideInput("blue"), sideInput("red"), before);

  // 勝率：兩隊都對到資料庫才算。
  let win: DraftAnalysis["win"] = null;
  if (teams.blue && teams.red) {
    const state = eloState(db, now);
    const iso = new Date(before).toISOString();
    const eloP =
      (past && state.p.get(past.id)) ??
      expectedScore(state.runner.rating(teams.blue, iso), state.runner.rating(teams.red, iso));
    const eloLogit = logit(eloP);
    const blueFirst = first === "blue";
    const x = modelInput(eloLogit, blueFirst, f.blue.values, f.red.values);
    const params = model.stages[stage];
    const zero = Object.fromEntries(Object.keys(f.blue.values).map((k) => [k, 0])) as SideValues;
    const baseline = stageProbability(modelInput(eloLogit, blueFirst, zero, zero), model.stages[0]);
    const enabled = model.evaluation.stages[stage]?.enabled ?? false;
    const contributions = stageContributions(x, params);
    win = {
      blue: enabled ? stageProbability(x, params) : baseline,
      elo: baseline,
      source: enabled ? "model" : "elo",
      factors: enabled
        ? WIN_FEATURES.map((name, k) => ({ name, value: contributions[k] })).filter(
            (c) => Math.abs(c.value) >= 0.005,
          )
        : [],
    };
  }

  const slotView = (s: SlotValue | undefined, lineup: LineupPlayer[]): AnalysisSlot | null =>
    s
      ? {
          role: s.role,
          championId: s.championId,
          playerId: s.playerId,
          handle: lineup.find((p) => p.playerId === s.playerId)?.handle ?? null,
          games: s.games,
          wins: s.wins,
          laneWins: s.laneWins,
          laneGames: s.laneGames,
          mostPlayed: !!s.playerId && store.mostPlayed(s.playerId, before) === s.championId,
          playerWinRate: s.playerId ? store.playerWinRate(s.playerId, before) : null,
          score: slotScore(s),
        }
      : null;

  const rows: AnalysisRow[] = ROLES.map((role) => {
    const m = f.matchups.find((v) => v.role === role);
    return {
      role,
      blue: slotView(
        f.blue.slots.find((s) => s.role === role),
        lineups.blue,
      ),
      red: slotView(
        f.red.slots.find((s) => s.role === role),
        lineups.red,
      ),
      matchup: m ? { games: m.games, blueWins: m.blueWins, goldDiff15: m.goldDiff15 } : null,
    };
  });

  // 最近一手：賽後資料看真實順序；直播中選用格在換位前就是選用順序。
  const pickOrder = past
    ? (db
        .prepare(
          "SELECT side, champion_id AS c FROM draft_action WHERE game_id = ? AND type = 'pick' ORDER BY seq",
        )
        .all(past.id) as Array<{ side: DraftSide; c: string | null }>)
    : [];
  const orderKnown = past
    ? pickOrder.length === 10
    : !input.rolesKnown.blue && !input.rolesKnown.red;
  const lastPickOf = (side: DraftSide) =>
    past
      ? (pickOrder.filter((p) => p.side === side).at(-1)?.c ?? null)
      : (input.lastPicks?.[side] ?? input[side].picks.at(-1) ?? null);
  const latestOf = (side: DraftSide): LatestPick | null => {
    const id = lastPickOf(side);
    const slot = id ? rows.flatMap((r) => r[side] ?? []).find((s) => s.championId === id) : null;
    if (!slot) return null;
    const team = teams[side];
    return {
      ...slot,
      bannedAgainst: team
        ? getDraftPredictor(now).bannedAgainst(team, slot.championId, before)
        : null,
    };
  };
  const latest =
    (orderKnown || (!past && input.lastPicks)) && stage > 0
      ? { blue: latestOf("blue"), red: latestOf("red") }
      : null;

  // 猜中幾手：賽後資料用真實順序；直播中選用格在換位前就是選用順序，換位後順序未知。
  let hits: DraftAnalysis["hits"] = null;
  if (stage > 0 && teams.blue && teams.red) {
    const predictor = getDraftPredictor(now);
    const players = lineups;
    if (past) {
      const rows = db
        .prepare(
          "SELECT side, type, champion_id AS c, ruleset_id AS ruleset FROM draft_action WHERE game_id = ? ORDER BY seq",
        )
        .all(past.id) as Array<{
        side: DraftSide;
        type: "ban" | "pick";
        c: string | null;
        ruleset: string;
      }>;
      if (rows.length === 20) {
        const list = (side: DraftSide, type: "ban" | "pick") =>
          rows.filter((r) => r.side === side && r.type === type).map((r) => r.c ?? "");
        const earlier =
          rows[0].ruleset === "fearless-v1"
            ? (
                db
                  .prepare(
                    `SELECT DISTINCT gp.champion_id AS c FROM game_participant gp JOIN game g ON g.id = gp.game_id
                     WHERE g.series_id = ? AND g.ordinal < ? AND gp.champion_id IS NOT NULL`,
                  )
                  .all(past.seriesId, past.ordinal) as Array<{ c: string }>
              ).map((r) => r.c)
            : [];
        hits = replayHits(
          predictor,
          {
            blue: { bans: list("blue", "ban"), picks: list("blue", "pick") },
            red: { bans: list("red", "ban"), picks: list("red", "pick") },
          },
          {
            first: rows[0].side,
            teams,
            players,
            before,
            unavailable: earlier,
          },
        );
      }
    } else if (input.pickOrder || (!input.rolesKnown.blue && !input.rolesKnown.red)) {
      const order = input.pickOrder;
      hits = replayHits(
        predictor,
        order
          ? {
              blue: { bans: input.blue.bans, picks: order.blue },
              red: { bans: input.red.bans, picks: order.red },
            }
          : { blue: input.blue, red: input.red },
        { first, teams, players, before, unavailable: input.unavailable },
      );
    }
  }

  if (input.log && !past && stage === 10 && win && teams.blue && teams.red)
    new DraftPredictionRepository(db).save(
      {
        eventId: input.log.eventId,
        gameNumber: input.log.game,
        blueTeamId: teams.blue,
        redTeamId: teams.red,
        bluePicks: [...input.blue.picks],
        redPicks: [...input.red.picks],
        blueWinProbability: win.blue,
        eloProbability: win.elo,
        modelVersion: model.version,
      },
      new Date(now).toISOString(),
    );

  const ev = model.evaluation.stages[stage];
  return {
    stage,
    linked: !!(teams.blue && teams.red),
    win,
    scores: {
      blue: sideScores(f.blue.values, input.blue.picks.length, input.blue.bans.length),
      red: sideScores(f.red.values, input.red.picks.length, input.red.bans.length),
    },
    rows,
    latest,
    hits,
    model: {
      version: model.version,
      stageAccuracy: ev?.accuracy ?? null,
      baselineAccuracy: ev?.baselineAccuracy ?? null,
      from: model.evaluation.from,
      to: model.evaluation.to,
    },
  };
}

/** Analysis 頁：各階段回測與線上實際表現。 */
export function draftModelReport(db: Database.Database = getDatabase()) {
  const repo = new DraftPredictionRepository(db);
  return {
    version: model.version,
    fittedAt: model.fittedAt,
    train: model.train,
    evaluation: model.evaluation,
    live: summarizeDraftPredictions(repo.settled()),
    pending: repo.pendingCount(),
  };
}

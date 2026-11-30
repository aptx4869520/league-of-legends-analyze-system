/**
 * 選手評分與成就（ADR-514，取代 ADR-512 照參考站的算法）。
 *
 * 選手評分（rating，0～100，50＝主要賽區的平均先發）只看當年打得怎樣：
 * 1. 賽段表現：當年各賽段（聯賽 S1／S2／S3、FST、MSI、世界賽）各自取樣，同位置選手互比，
 *    各項數據的百分位轉成標準分數後平均，再在同位置裡標準化（z）。
 * 2. 賽段水準：聯賽的 z 加上 1.0×賽區強度（近三年國際賽跨賽區交手的 Bradley-Terry，LCK 最高）；
 *    國際賽的對手本來就是各賽區前段，z 加 0.5。所以分數是跨賽區可比的，換賽區不用再換算。
 * 3. 加權：S1 15%、S2 25%、S3 40%、FST 8%、MSI 15%、世界賽 25%，只計有上場的賽段再重新分配
 *    （沒打不算 0 分，年中才上場的新秀不會被低估）。
 * 4. 與隊伍戰績 7：3（戰績＝S3 勝率×60＋成績分，進世界賽 40、否則季後賽名次，同樣加賽區強度）。
 * 5. 場數少往平均拉：z×局數/(局數＋12)。
 * 6. 換成分數：線性（50＋18×z）與百分位（100×Φ(z)）各半（使用者 2026-11-24：Zeus 是上路第 2 名卻只有 76，
 *    頂尖選手應該在八九十分）。只用線性時第 2 名看起來偏低；只用百分位時前幾名又擠在一起分不出高下。
 *
 * 成就（achievement）另外算、不混進選手評分（使用者 2026-11-24：過去輝煌不代表現在實力）：
 * - 以「屆」折舊：每項國際賽最新一屆×1、上一屆×0.4、再上一屆×0.15，更早不計；新的一屆打完，舊的自動降級。
 * - 分數：世界賽 冠 10／亞 7／四強 5／八強 3／參賽 1；MSI 6／4／3／1；FST 4／2／1。
 * - 連續：同一項賽事最新兩屆都進前四，該項加分×1.3。
 */
import type Database from "better-sqlite3";
import { SUPPORTED_COMPETITIONS } from "@/lib/config/competitions";
import type { Role, Team } from "@/lib/domain/esports";
import { teamNameKey } from "@/lib/esports/placements";
import { splitOf } from "@/lib/esports/tournament";
import { radarProfile } from "@/lib/stats/radar";
import { getDatabase } from "@/server/db/client";
import { memoByStamp } from "@/server/db/change-stamp";
import { EsportsRepository } from "@/server/repositories/esports-repository";
import {
  CompetitionService,
  mergePlayerRows,
  PERFORMANCE_AXES,
  type PlayerStatRow,
} from "./competition-service";
import { expandTeamNames, readResults } from "./tournament-results";

export type Segment = "S1" | "F" | "S2" | "M" | "S3" | "W";
export const SEGMENT_WEIGHTS: Record<Segment, number> = {
  S1: 0.15,
  F: 0.08,
  S2: 0.25,
  M: 0.15,
  S3: 0.4,
  W: 0.25,
};
const INTL_SEGMENT: Record<string, Segment> = { "first-stand": "F", msi: "M", worlds: "W" };
/** 成就：名次 → 分數（未列的名次＝參賽分）。 */
export const INTL_POINTS: Record<string, { top: number[]; join: number }> = {
  worlds: { top: [10, 7, 5, 5, 3, 3, 3, 3], join: 1 },
  msi: { top: [6, 4, 3, 3], join: 1 },
  "first-stand": { top: [4, 2], join: 1 },
};
/** 成就以「屆」折舊：最新一屆、上一屆、再上一屆的權重；更早不計。 */
export const EDITION_WEIGHTS = [1, 0.4, 0.15];
/** 同一項賽事最新兩屆都進前四的連續加成。 */
export const STREAK_BONUS = 1.3;
/** 選手評分線性部分的刻度：50＋RATING_SCALE×z。 */
const RATING_SCALE = 18;
/** 標準常態分布的累積機率 Φ(z)（Abramowitz–Stegun 7.1.26，誤差約 1e-7）。 */
export function normalCdf(z: number): number {
  const t = 1 / (1 + 0.3275911 * (Math.abs(z) / Math.SQRT2));
  const y =
    1 -
    ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp(-(z * z) / 2);
  return z >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}
/** 標準分數 → 選手評分（0～100）：線性與百分位各半。 */
export const ratingOf = (z: number) => clamp((50 + RATING_SCALE * z + 100 * normalCdf(z)) / 2);
/** 賽區強度換成 z 的係數、國際賽賽段的水準加成。 */
const STRENGTH_Z = 1;
const INTL_Z = 0.5;
/** 場數少往平均拉的虛擬局數。 */
const PRIOR_GAMES = 12;
const TEAM_WEIGHT = 0.3;
export const RANK_MIN_GAMES = 20;
/** 附屬分段（季後賽、Road to MSI…）併進前一個常規分段。 */
const ATTACHED = /playoff|road to|final|regional|qualif|promotion|play-?in|tiebreak/i;
const ROLES: Role[] = ["top", "jungle", "mid", "bot", "support"];
const LEAGUES = SUPPORTED_COMPETITIONS.filter((c) => c.kind === "league").map((c) => c.id);

export interface PlayerTransferScore {
  playerId: string;
  handle: string;
  role: Role;
  /** 最後一個賽段的聯賽與隊伍（換算賽區強度與隊伍戰績用）。 */
  league: string | null;
  team: Team | null;
  games: number;
  /** 這一年（評分涵蓋的各賽段）贏的場數。 */
  wins: number;
  /** 各賽段的表現分（同 rating 的刻度，沒打的賽段沒有）。 */
  segments: Partial<Record<Segment, number>>;
  /** 選手評分 rating（0～100，跨賽區可比）。 */
  base: number;
  /** 同位置名次（全部支援賽區、出賽 20 局以上的人裡）；場數不足為 null。 */
  roleRank: { rank: number; of: number } | null;
  /** 成就加分（折舊後）與明細；points 是折舊前的分數，weight 是屆次權重（含連續加成）。 */
  intl: number;
  intlEvents: Array<{
    competitionId: string;
    year: number;
    place: string | null;
    points: number;
    weight: number;
  }>;
  /** base＋intl：戰隊評分與轉會評分加總用。 */
  score: number;
}

export interface TransferScoreBoard {
  year: number;
  players: Map<string, PlayerTransferScore>;
  /** 賽區強度（log-odds，LCK 通常最高）。 */
  leagueStrength: Record<string, number>;
}

export function transferScores(
  year: number,
  db: Database.Database = getDatabase(),
): TransferScoreBoard {
  // 鍵帶算法版本：改算法後開發伺服器記憶體裡的舊結果不會被沿用。
  return memoByStamp(db, `transferScores:v5:${year}`, () => compute(year, db));
}

function compute(year: number, db: Database.Database): TransferScoreBoard {
  const esports = new EsportsRepository(db);
  const competitions = new CompetitionService(db);
  // 同一賽事的系列賽只查一次（每次約 70ms）。
  const seriesCache = new Map<string, ReturnType<EsportsRepository["listSeries"]>>();
  const seriesOf = (id: string) => {
    if (!seriesCache.has(id)) seriesCache.set(id, esports.listSeries({ competitionIds: [id] }));
    return seriesCache.get(id)!;
  };
  const y = String(year);

  // 1. 各賽段的取樣區間（聯賽依分段名稱與時間排出 S1／S2／S3）。
  const ranges = segmentRanges(year, seriesOf);

  // 2. 各賽段同位置互比的分數。
  const segScores = new Map<string, Partial<Record<Segment, number>>>();
  const info = new Map<
    string,
    { row: PlayerStatRow; league: string | null; games: number; wins: number; at: string }
  >();
  const s3Teams = new Map<string, { games: number; rate: number | null }>();
  for (const seg of Object.keys(SEGMENT_WEIGHTS) as Segment[]) {
    const byPlayer = new Map<string, PlayerStatRow[]>();
    for (const r of ranges.filter((x) => x.seg === seg)) {
      const { players, teams } = competitions.rowsBetween(r.competitionId, r.from, r.to);
      for (const p of players) {
        byPlayer.set(p.playerId, [...(byPlayer.get(p.playerId) ?? []), p]);
        const prev = info.get(p.playerId);
        const league = LEAGUES.includes(r.competitionId) ? r.competitionId : (prev?.league ?? null);
        // 所屬聯賽與隊伍取最後一個聯賽賽段的（國際賽不改所屬聯賽）。
        if (!prev || (LEAGUES.includes(r.competitionId) && r.from >= prev.at))
          info.set(p.playerId, {
            row: p,
            league,
            games: (prev?.games ?? 0) + p.games,
            wins: (prev?.wins ?? 0) + p.wins,
            at: r.from,
          });
        else {
          prev.games += p.games;
          prev.wins += p.wins;
        }
      }
      if (seg === "S3")
        for (const t of teams) s3Teams.set(t.team.id, { games: t.games, rate: t.rate });
    }
    const merged = [...byPlayer.values()].map((rows) => mergePlayerRows(rows));
    for (const role of ROLES) {
      const pool = merged.filter((r) => r.role === role);
      const peers = pool.filter((r) => r.games >= 3);
      const raw: Array<{ id: string; v: number }> = [];
      for (const target of pool) {
        const axes = radarProfile(
          target,
          peers.includes(target) ? peers : [...peers, target],
          PERFORMANCE_AXES,
        );
        const ps = axes.map((a) => a.percentile).filter((v): v is number => v !== null);
        if (ps.length === 0) continue;
        raw.push({ id: target.playerId, v: ps.reduce((a, b) => a + probit(b), 0) / ps.length });
      }
      // 同位置標準化（以出賽 3 局以上的人為母體）。
      const peerIds = new Set(peers.map((r) => r.playerId));
      const base = raw.filter((x) => peerIds.has(x.id)).map((x) => x.v);
      if (base.length < 2) continue;
      const mean = base.reduce((a, b) => a + b, 0) / base.length;
      const sd = Math.sqrt(base.reduce((a, b) => a + (b - mean) ** 2, 0) / base.length) || 1;
      for (const x of raw) {
        const cur = segScores.get(x.id) ?? {};
        cur[seg] = (x.v - mean) / sd;
        segScores.set(x.id, cur);
      }
    }
  }

  // 3. 隊伍戰績分（勝率×50＋成績分）。
  const results = readResults();
  const teamScore = (team: Team | null, league: string | null): number | null => {
    if (!team) return null;
    const s3 = s3Teams.get(team.id);
    if (!s3 || s3.rate === null || s3.games < 5) return null;
    const keys = new Set(expandTeamNames([team.name, ...team.aliases], results.renames));
    const match = (r: (typeof results.rows)[number]) =>
      [r.team, r.team.replace(/\s*\(.*\)\s*$/, ""), r.teamPage ?? ""].some((n) =>
        keys.has(teamNameKey(n)),
      );
    const worlds = results.rows.some(
      (r) => r.competitionId === "worlds" && r.dateStart.startsWith(y) && match(r),
    );
    let ach = 0;
    if (worlds) ach = 40;
    else if (league) {
      const po = results.rows
        .filter(
          (r) =>
            r.competitionId === league && r.isPlayoffs && r.decisive && r.dateStart.startsWith(y),
        )
        .sort((a, b) => b.dateStart.localeCompare(a.dateStart));
      const last = po[0]?.page;
      const row = po.find((r) => r.page === last && match(r));
      if (row?.placeNumber) ach = Math.max(36 - 4 * row.placeNumber, 12);
    }
    return s3.rate * 60 + ach;
  };

  // 4. 加權（只計有上場的賽段）、加賽區強度、與隊伍戰績 7：3、場數少往平均拉。
  const strength = leagueStrength(esports, year);
  const zOf = new Map<string, { z: number; segs: Partial<Record<Segment, number>> }>();
  for (const [id, segs] of segScores) {
    const i = info.get(id)!;
    const lz = STRENGTH_Z * (i.league ? (strength[i.league] ?? 0) : 0);
    const level = (s: Segment) => (s === "F" || s === "M" || s === "W" ? INTL_Z : lz);
    const played = Object.keys(segs) as Segment[];
    const wsum = played.reduce((a, s) => a + SEGMENT_WEIGHTS[s], 0);
    const perf =
      played.reduce((a, s) => a + SEGMENT_WEIGHTS[s] * ((segs[s] ?? 0) + level(s)), 0) / wsum;
    const ts = teamScore(i.row.team, i.league);
    const teamZ = ts === null ? null : (ts - 50) / 20 + lz;
    const z = teamZ === null ? perf : (1 - TEAM_WEIGHT) * perf + TEAM_WEIGHT * teamZ;
    zOf.set(id, {
      z: (z * i.games) / (i.games + PRIOR_GAMES),
      segs: Object.fromEntries(played.map((s) => [s, ratingOf((segs[s] ?? 0) + level(s))])),
    });
  }

  // 5. 國際賽資歷（生涯）。
  const eventPlace = new Map<
    string,
    Map<string, { placement: number | null; placeLabel: string | null }>
  >();
  const placeOf = (competitionId: string, yr: number, teamId: string) => {
    const k = `${competitionId}|${yr}`;
    if (!eventPlace.has(k)) {
      const r = new Map<string, { placement: number | null; placeLabel: string | null }>();
      for (const [tid, v] of teamEventResults(seriesOf(competitionId), results, competitionId, yr))
        r.set(tid, v);
      eventPlace.set(k, r);
    }
    return eventPlace.get(k)!.get(teamId) ?? { placement: null, placeLabel: null };
  };

  // 所有選手的國際賽參賽紀錄一次查完（每人每屆取出場最多的隊）。
  const participations = new Map<
    string,
    Array<{ competitionId: string; year: number; teamId: string }>
  >();
  const editions = new Map<string, number[]>();
  for (const e of esports.eventParticipations(Object.keys(INTL_POINTS))) {
    if (e.year > year) continue;
    participations.set(e.playerId, [...(participations.get(e.playerId) ?? []), e]);
    const ys = editions.get(e.competitionId) ?? [];
    if (!ys.includes(e.year)) editions.set(e.competitionId, [...ys, e.year]);
  }
  // 每項賽事的屆次（新到舊）：第 0 屆權重 1、第 1 屆 0.4、第 2 屆 0.15。
  for (const [k, ys] of editions)
    editions.set(
      k,
      ys.sort((a, b) => b - a),
    );

  const players = new Map<string, PlayerTransferScore>();
  for (const [id, { z, segs }] of zOf) {
    const i = info.get(id)!;
    const base = ratingOf(z);
    const events = (participations.get(id) ?? []).map((e) => {
      const pl = placeOf(e.competitionId, e.year, e.teamId);
      const rule = INTL_POINTS[e.competitionId];
      const points =
        pl.placement !== null && pl.placement <= rule.top.length
          ? rule.top[pl.placement - 1]
          : rule.join;
      return { ...e, place: pl.placeLabel, placement: pl.placement, points };
    });
    const { total: intl, events: intlEvents } = achievement(events, editions);
    players.set(id, {
      playerId: id,
      handle: i.row.handle,
      role: i.row.role,
      league: i.league,
      team: i.row.team,
      games: i.games,
      wins: i.wins,
      segments: segs,
      base,
      roleRank: null,
      intl,
      intlEvents,
      score: base + intl,
    });
  }

  // 同位置名次：出賽 20 局以上才排（場數太少的評分已往平均拉，排進去會擠掉別人）。
  for (const role of ROLES) {
    const ranked = [...players.values()]
      .filter((p) => p.role === role && p.games >= RANK_MIN_GAMES)
      .sort((a, b) => b.base - a.base);
    ranked.forEach((p, i) => (p.roleRank = { rank: i + 1, of: ranked.length }));
  }
  return { year, players, leagueStrength: strength };
}

/** 某屆國際賽各隊名次（隊伍 ID → 名次）；沿用 TeamService.eventResults 的隊名比對。 */
function teamEventResults(
  series: ReturnType<EsportsRepository["listSeries"]>,
  results: ReturnType<typeof readResults>,
  competitionId: string,
  year: number,
): Map<string, { placement: number | null; placeLabel: string | null }> {
  const out = new Map<string, { placement: number | null; placeLabel: string | null }>();
  const teams = new Map<string, Team>();
  for (const s of series)
    if (s.scheduledAt.startsWith(String(year)))
      for (const t of [s.team1, s.team2]) if (t) teams.set(t.id, t);
  for (const team of teams.values()) {
    const keys = new Set(expandTeamNames([team.name, ...team.aliases], results.renames));
    const row = results.rows.find(
      (r) =>
        r.competitionId === competitionId &&
        r.decisive &&
        r.dateStart.startsWith(String(year)) &&
        [r.team, r.team.replace(/\s*\(.*\)\s*$/, ""), r.teamPage ?? ""].some((n) =>
          keys.has(teamNameKey(n)),
        ),
    );
    out.set(team.id, { placement: row?.placeNumber ?? null, placeLabel: row?.place ?? null });
  }
  return out;
}

/** 賽區強度：近三年國際賽不同賽區隊伍交手的 Bradley-Terry（ridge 0.05），LCK 等主要賽區。 */
function leagueStrength(esports: EsportsRepository, year: number): Record<string, number> {
  const region = new Map<string, string>();
  const count = new Map<string, Map<string, number>>();
  const intlIds = ["worlds", "msi", "first-stand", "ewc"];
  const recent = (s: { scheduledAt: string }) => {
    const yr = Number(s.scheduledAt.slice(0, 4));
    return yr >= year - 2 && yr <= year;
  };
  for (const s of esports.listSeries({ competitionIds: LEAGUES }))
    if (recent(s))
      for (const t of [s.team1, s.team2]) {
        if (!t) continue;
        const c = count.get(t.id) ?? new Map<string, number>();
        c.set(s.competition.id, (c.get(s.competition.id) ?? 0) + 1);
        count.set(t.id, c);
      }
  for (const [team, c] of count)
    region.set(team, [...c.entries()].sort((a, b) => b[1] - a[1])[0][0]);
  const pairs = new Map<string, [number, number]>();
  for (const s of esports.listSeries({ competitionIds: intlIds })) {
    if (!recent(s) || s.status !== "completed" || !s.team1 || !s.team2) continue;
    const a = region.get(s.team1.id);
    const b = region.get(s.team2.id);
    if (!a || !b || a === b || s.team1Score === null || s.team2Score === null) continue;
    const key = [a, b].sort().join("|");
    const pair = pairs.get(key) ?? [0, 0];
    const [wa, wb] = a < b ? [s.team1Score, s.team2Score] : [s.team2Score, s.team1Score];
    pair[0] += wa;
    pair[1] += wb;
    pairs.set(key, pair);
  }
  const R: Record<string, number> = Object.fromEntries(LEAGUES.map((l) => [l, 0]));
  const list = [...pairs.entries()].map(
    ([k, v]) => [...k.split("|"), ...v] as [string, string, number, number],
  );
  for (let it = 0; it < 3000; it++) {
    const g: Record<string, number> = Object.fromEntries(LEAGUES.map((l) => [l, -0.05 * R[l]]));
    for (const [a, b, wa, wb] of list) {
      if (!(a in R) || !(b in R)) continue;
      const p = 1 / (1 + Math.exp(R[b] - R[a]));
      const d = wa - (wa + wb) * p;
      g[a] += d;
      g[b] -= d;
    }
    for (const l of LEAGUES) R[l] += 0.004 * g[l];
  }
  return R;
}

const next = (iso: string) => {
  const d = new Date(iso);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString();
};

const clamp = (v: number) => Math.max(0, Math.min(100, v));

/** 百分位（0～1）→ 標準分數；夾在 2%～98%，避免單項極端值主導。 */
export function probit(p: number): number {
  const q = Math.min(0.98, Math.max(0.02, p));
  // Acklam 的近似式（中段有理函數，誤差約 1e-9）。
  const a = [
    -39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716,
    2.506628277459239,
  ];
  const b = [
    -54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972,
    -13.28068155288572,
  ];
  const x = q - 0.5;
  const r = x * x;
  return (
    ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * x) /
    (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1)
  );
}

/**
 * 成就加分：以屆折舊（EDITION_WEIGHTS），同一項賽事最新兩屆都進前四再乘 STREAK_BONUS。
 * editions：每項賽事有資料的年份（新到舊）。回傳折舊後的總分（小數 1 位）與有計分的明細。
 */
export function achievement(
  events: ReadonlyArray<{
    competitionId: string;
    year: number;
    place: string | null;
    placement: number | null;
    points: number;
  }>,
  editions: ReadonlyMap<string, readonly number[]>,
): { total: number; events: PlayerTransferScore["intlEvents"] } {
  const out: PlayerTransferScore["intlEvents"] = [];
  let total = 0;
  for (const [competitionId, years] of editions) {
    const mine = events.filter((e) => e.competitionId === competitionId);
    const at = (idx: number) => mine.find((e) => e.year === years[idx]);
    const top4 = (e: (typeof mine)[number] | undefined) =>
      !!e && e.placement !== null && e.placement <= 4;
    const streak = top4(at(0)) && top4(at(1)) ? STREAK_BONUS : 1;
    EDITION_WEIGHTS.forEach((w, idx) => {
      const e = at(idx);
      if (!e) return;
      const weight = w * streak;
      total += e.points * weight;
      out.push({ competitionId, year: e.year, place: e.place, points: e.points, weight });
    });
  }
  out.sort((a, b) => b.points * b.weight - a.points * a.weight);
  return { total: Math.round(total * 10) / 10, events: out };
}

/**
 * 某年各賽段的取樣區間（聯賽依分段名稱與時間排出 S1／S2／S3，國際賽整年）。
 * 選手評分與教練評分（coach-score）共用，兩邊的賽段切法才會一致。
 */
export function segmentRanges(
  year: number,
  seriesOf: (competitionId: string) => ReturnType<EsportsRepository["listSeries"]>,
): Array<{ seg: Segment; competitionId: string; from: string; to: string }> {
  const y = String(year);
  const ranges: Array<{ seg: Segment; competitionId: string; from: string; to: string }> = [];
  for (const id of LEAGUES) {
    const series = seriesOf(id).filter(
      (s) => s.status === "completed" && s.scheduledAt.startsWith(y),
    );
    const splits = new Map<string, { first: string; last: string }>();
    for (const s of series) {
      const name = splitOf(s.stage, "league") ?? "";
      const g = splits.get(name) ?? { first: s.scheduledAt, last: s.scheduledAt };
      if (s.scheduledAt < g.first) g.first = s.scheduledAt;
      if (s.scheduledAt > g.last) g.last = s.scheduledAt;
      splits.set(name, g);
    }
    const ordered = [...splits.entries()].sort((a, b) => a[1].first.localeCompare(b[1].first));
    const groups: Array<{ first: string; last: string }> = [];
    for (const [name, g] of ordered) {
      const prev = groups.at(-1);
      if (prev && ATTACHED.test(name)) prev.last = g.last > prev.last ? g.last : prev.last;
      else groups.push({ ...g });
    }
    const segs: Segment[] = ["S3", "S2", "S1"];
    groups
      .slice(-3)
      .reverse()
      .forEach((g, i) =>
        ranges.push({ seg: segs[i], competitionId: id, from: g.first, to: next(g.last) }),
      );
  }
  for (const [id, seg] of Object.entries(INTL_SEGMENT))
    ranges.push({ seg, competitionId: id, from: `${y}-01-01`, to: `${year + 1}-01-01` });

  return ranges;
}

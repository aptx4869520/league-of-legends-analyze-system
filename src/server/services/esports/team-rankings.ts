/**
 * 戰隊評分排行（使用者 2026-11-28：排行頁 Team Rating 分頁，A 表格＋B／C／D 切換＋去年→今年升降）。
 * 戰隊評分沿用轉會看板（transfer-insights 的 rosterPrev）：五位先發的選手評分＋成就加分合計，
 * 和隊伍頁 Team Score、轉會頁點圖同一個數字。去年的分數用去年的歷年看板（同一套算法、去年的先發陣容），
 * 兩年才可比。只列五個位置都有評分的隊伍。
 * 去年的分數要重算去年的歷年看板與選手評分（數分鐘），而且不會再變，所以由 `npm run sync:team-ratings`
 * 算一次存到 data/cache/team-ratings-<年>.json，頁面只讀檔（ADR-069 速度優先）；檔案不存在時去年欄位為空。
 */
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import type { Team } from "@/lib/domain/esports";
import type { TransferRole } from "@/lib/esports/transfers";
import { teamLogoSrc } from "@/server/services/media/media-service";
import { cachedInsights } from "./player-profile-extras";
import { transferInsights } from "./transfer-insights";
import { TRANSFER_LEAGUES, getTransfersService } from "./transfers-service";

export interface TeamRatingMember {
  role: TransferRole;
  name: string | null;
  playerId: string | null;
  /** 選手評分（0～100）；教練為 null。 */
  rating: number | null;
  /** 成就加分。 */
  intl: number;
  /** 教練分數（只有教練）。 */
  coachScore: number | null;
}

export interface TeamRatingRow {
  rank: number;
  /** 賽區內名次。 */
  leagueRank: number;
  teamId: string;
  /** TeamMark 用（Logo 由隊伍 ID 查）。 */
  team: Team;
  code: string;
  name: string;
  logo: string | null;
  league: string;
  leagueCode: string;
  leagueLogo: string | null;
  score: number;
  /** 五人選手評分合計（不含成就）與成就合計：D 散點圖的兩軸。 */
  ratingSum: number;
  intlSum: number;
  /** 去年的戰隊評分與名次（去年的先發陣容）；去年沒有這隊或陣容不齊時為 null。 */
  prevScore: number | null;
  prevRank: number | null;
  members: TeamRatingMember[];
  coach: TeamRatingMember | null;
}

export interface TeamRankings {
  year: number;
  prevYear: number;
  /** 去年的分數檔（sync:team-ratings）存在與否；不存在時所有 prevScore 為 null。 */
  prevAvailable: boolean;
  rows: TeamRatingRow[];
  /**
   * 去年陣容的排行（使用者 2026-11-28：篩選列切換「去年陣容」）：year＝去年、prevYear＝今年，
   * 每列的 prevScore／prevRank 是同一隊今年的分數與名次（今年沒有這隊時為 null），畫面可直接共用。
   * 去年的分數檔是舊格式（只有分數、沒有陣容）時為 null，重跑 sync:team-ratings 即可。
   */
  previous?: TeamRankings | null;
}

/** 名次與比較欄以外的部分；去年的分數檔也存這個格式。 */
type BaseRow = Omit<TeamRatingRow, "rank" | "leagueRank" | "prevScore" | "prevRank">;

const CORE: TransferRole[] = ["top", "jungle", "mid", "bot", "support"];
const round1 = (v: number) => Math.round(v * 10) / 10;

/** 各賽區本季看板的戰隊評分；year 給定時用那一年的歷年看板。 */
function boardScores(year?: number) {
  const svc = getTransfersService();
  const out: Array<{
    league: string;
    teamId: string;
    score: number;
    card: ReturnType<typeof transferInsights>["rosterCards"][string];
  }> = [];
  for (const league of TRANSFER_LEAGUES) {
    const board = svc.board(league, year);
    if (!board || (year === undefined && board.historical)) continue;
    // 本季用隊伍頁共用的洞察快取；歷年看板只有同步腳本會算，直接計算。
    const insights = year === undefined ? cachedInsights(board) : transferInsights(board);
    for (const t of board.teams) {
      const score = insights.teams[t.team.id]?.rosterPrev ?? null;
      const card = insights.rosterCards[t.team.id];
      if (score === null || !card) continue;
      out.push({ league, teamId: t.team.id, score, card });
    }
  }
  return out;
}

interface HistoryFile {
  year: number;
  computedAt: string;
  /** 隊伍 ID → 那一年的戰隊評分。 */
  scores: Record<string, number>;
  /** 那一年的先發陣容與評分（去年陣容檢視用；舊檔沒有）。 */
  rows?: BaseRow[];
}

const historyFile = (year: number) =>
  path.join(process.cwd(), "data", "cache", `team-ratings-${year}.json`);

function readHistory(year: number): HistoryFile | null {
  const file = historyFile(year);
  if (!existsSync(/*turbopackIgnore: true*/ file)) return null;
  try {
    return JSON.parse(readFileSync(/*turbopackIgnore: true*/ file, "utf8")) as HistoryFile;
  } catch {
    return null;
  }
}

/** 算某一年的戰隊評分（那年的歷年看板）並存檔；同步腳本用。 */
export function syncTeamRatingHistory(year: number): { teams: number; file: string } {
  const entries = boardScores(year);
  const scores = Object.fromEntries(entries.map((x) => [x.teamId, x.score]));
  const file = historyFile(year);
  mkdirSync(path.dirname(file), { recursive: true });
  const data: HistoryFile = {
    year,
    computedAt: new Date().toISOString(),
    scores,
    rows: entries.map(baseRow),
  };
  writeFileSync(`${file}.tmp`, JSON.stringify(data));
  renameSync(`${file}.tmp`, file);
  return { teams: Object.keys(scores).length, file };
}

/** 所有賽區看板可回溯的年份（不含本季，新到舊）；同步腳本 --all 用。 */
export function ratingSyncYears(): number[] {
  const svc = getTransfersService();
  const set = new Set<number>();
  for (const league of TRANSFER_LEAGUES) for (const y of svc.years(league).slice(1)) set.add(y);
  return [...set].sort((a, b) => b - a);
}

/** 已存有陣容的歷年分數檔年份（新到舊）：排行頁年份選單用。 */
export function ratingHistoryYears(): number[] {
  let names: string[] = [];
  try {
    names = readdirSync(/*turbopackIgnore: true*/ path.join(process.cwd(), "data", "cache"));
  } catch {
    names = [];
  }
  return names
    .map((f) => /^team-ratings-(\d{4})\.json$/.exec(f)?.[1])
    .filter((y): y is string => !!y)
    .map(Number)
    .filter((y) => !!readHistory(y)?.rows)
    .sort((a, b) => b - a);
}

/**
 * 過去某一年的排行（使用者 2026-11-28：年份下拉選單看過去）：那一年的先發陣容與分數，
 * 比較欄是同一隊今年（最新）的分數與名次，所以 prevYear＝今年。沒有那年的陣容檔時為 null。
 */
export function pastRankings(year: number): TeamRankings | null {
  const now = teamRankings();
  const h = readHistory(year);
  if (!now || !h?.rows) return null;
  const nowOf = new Map(now.rows.map((r) => [r.teamId, { score: r.score, rank: r.rank }]));
  return { year, prevYear: now.year, prevAvailable: true, rows: rankRows(h.rows, nowOf) };
}

/** 本季的年份（轉會看板的上季）；沒有看板時為 null。 */
export function currentRatingYear(): number | null {
  for (const league of TRANSFER_LEAGUES) {
    const board = getTransfersService().board(league);
    if (board && !board.historical) return board.previous.year;
  }
  return null;
}

/**
 * 本季排行的輸入版本：資料庫、名單異動、教練職稱與 data/cache 裡各快照的修改時間（使用者 2026-11-28：冷啟動要算
 * 六個賽區的轉會洞察，約 15～30 秒）。輸入沒變時直接用存檔的結果，伺服器重啟、熱更新後也不必重算。
 * access-seen（每次請求都會寫）與本季快照自己不算；去年的分數檔（team-ratings-<年>.json）算。
 */
function inputVersion(): string {
  const root = path.join(process.cwd(), "data");
  const mtime = (file: string) => {
    try {
      return statSync(/*turbopackIgnore: true*/ file).mtimeMs;
    } catch {
      return 0;
    }
  };
  let latest = Math.max(
    ...["app.sqlite", "app.sqlite-wal", "roster-changes.json", "staff-titles.json"].map((f) =>
      mtime(path.join(root, f)),
    ),
  );
  let names: string[] = [];
  try {
    names = readdirSync(/*turbopackIgnore: true*/ path.join(root, "cache"));
  } catch {
    names = [];
  }
  for (const f of names)
    if (f.endsWith(".json") && !f.startsWith("access-seen") && f !== "team-ratings-current.json")
      latest = Math.max(latest, mtime(path.join(root, "cache", f)));
  return `${new Date().toISOString().slice(0, 10)}|${Math.round(latest)}`;
}

const snapshotFile = () => path.join(process.cwd(), "data", "cache", "team-ratings-current.json");
let memo: { version: string; value: TeamRankings | null } | null = null;

export function teamRankings(): TeamRankings | null {
  const version = inputVersion();
  if (memo?.version === version) return memo.value;
  const file = snapshotFile();
  if (existsSync(/*turbopackIgnore: true*/ file)) {
    try {
      const saved = JSON.parse(readFileSync(/*turbopackIgnore: true*/ file, "utf8")) as {
        version: string;
        value: TeamRankings | null;
      };
      if (saved.version === version) {
        memo = saved;
        return saved.value;
      }
    } catch {
      // 壞檔就重算。
    }
  }
  const value = computeRankings();
  memo = { version, value };
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, JSON.stringify(memo));
  renameSync(`${file}.tmp`, file);
  return value;
}

type Entry = ReturnType<typeof boardScores>[number];

function baseRow(x: Entry): BaseRow {
  const toMember = (m: (typeof x.card.prev)[number]): TeamRatingMember => ({
    role: m.role,
    name: m.name,
    playerId: m.playerId,
    rating: m.rating,
    intl: m.intl,
    coachScore: m.coach?.score?.base ?? null,
  });
  const members = CORE.flatMap((r) => {
    const m = x.card.prev.find((p) => p.role === r);
    return m ? [toMember(m)] : [];
  });
  const coach = x.card.prev.find((p) => p.role === "coach");
  return {
    teamId: x.teamId,
    team: {
      id: x.teamId,
      name: x.card.team.name,
      code: x.card.team.code ?? x.card.team.name,
      aliases: [],
      logoRef: null,
    },
    code: x.card.team.code ?? x.card.team.name,
    name: x.card.team.name,
    logo: x.card.team.logo ?? teamLogoSrc(x.teamId),
    league: x.league,
    leagueCode: x.card.leagueCode,
    leagueLogo: x.card.leagueLogo,
    score: x.score,
    ratingSum: round1(members.reduce((a, m) => a + (m.rating ?? 0), 0)),
    intlSum: round1(members.reduce((a, m) => a + m.intl, 0)),
    members,
    coach: coach ? toMember(coach) : null,
  };
}

/** 依分數排名，比較欄填另一年同一隊的分數與名次。 */
function rankRows(
  base: BaseRow[],
  compare: Map<string, { score: number; rank: number }>,
): TeamRatingRow[] {
  const leagueCount = new Map<string, number>();
  return [...base]
    .sort((a, b) => b.score - a.score)
    .map((x, i) => {
      const lr = (leagueCount.get(x.league) ?? 0) + 1;
      leagueCount.set(x.league, lr);
      const c = compare.get(x.teamId) ?? null;
      return {
        ...x,
        rank: i + 1,
        leagueRank: lr,
        prevScore: c?.score ?? null,
        prevRank: c?.rank ?? null,
      };
    });
}

function computeRankings(): TeamRankings | null {
  const now = boardScores();
  if (now.length === 0) return null;
  const year = now[0].card.prevYear;
  const history = readHistory(year - 1);
  const prevRanked = Object.entries(history?.scores ?? {}).sort((a, b) => b[1] - a[1]);
  const prevOf = new Map(prevRanked.map(([id, score], i) => [id, { score, rank: i + 1 }]));
  const rows = rankRows(now.map(baseRow), prevOf);
  const nowOf = new Map(rows.map((r) => [r.teamId, { score: r.score, rank: r.rank }]));
  const previous: TeamRankings | null = history?.rows
    ? { year: year - 1, prevYear: year, prevAvailable: true, rows: rankRows(history.rows, nowOf) }
    : null;
  return { year, prevYear: year - 1, prevAvailable: history !== null, rows, previous };
}

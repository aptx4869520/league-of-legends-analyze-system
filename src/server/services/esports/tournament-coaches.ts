/**
 * 歷年各賽事的教練名單（使用者 2026-11-26 選 B）：本站教練名單只從同步那天開始（sync:staff 抓「現在誰在隊上」），
 * 看過去的年份時隊伍頁沒有教練。改從 Leaguepedia 各賽事的參賽名單（TournamentPlayers，Role 含 Coach）抓
 * 每屆每隊的教練，存 data/cache/tournament-coaches.json（不改資料表）；隊伍頁看過去的年份或分段時用它。
 * 賽事範圍同賽事名次（RESULT_LEAGUES，一級賽事＋國際賽），自 2013 年起。`npm run sync:tournament-coaches`。
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";
import { competitionForLeague, teamNameKey } from "@/lib/esports/placements";
import { getDatabase } from "@/server/db/client";
import { EsportsRepository } from "@/server/repositories/esports-repository";
import type { LeaguepediaClient } from "@/server/providers/leaguepedia/client";
import { expandTeamNames, readResults, RESULT_LEAGUES } from "./tournament-results";

export interface TournamentCoachRow {
  /** 賽事頁（OverviewPage）。 */
  page: string;
  competitionId: string;
  /** 當時隊名。 */
  team: string;
  /** 隊伍頁名（TeamRedirects），查不到時為 null。 */
  teamPage: string | null;
  /** 教練的 Leaguepedia 頁名（Link）。 */
  link: string;
  /** 名單上的職稱（多為 Coach，少數寫 Head Coach、Strategic Coach…）。 */
  role: string;
  dateStart: string;
  dateEnd: string | null;
}

interface FileShape {
  fetchedAt: string;
  rows: TournamentCoachRow[];
}

const file = () => path.join(process.cwd(), "data", "cache", "tournament-coaches.json");
const text = (v: string | null | undefined) => (v ?? "").trim();
const FROM_YEAR = 2013;

export async function syncTournamentCoaches(options: {
  client: Pick<LeaguepediaClient, "query">;
  log?: (m: string) => void;
}): Promise<{ rows: number; tournaments: number }> {
  const log = options.log ?? (() => {});
  const list = RESULT_LEAGUES.map((l) => `'${l.replace(/'/g, "\\'")}'`).join(",");
  const raw = await options.client.query({
    tables: "TournamentPlayers=TP,Tournaments=T,Leagues=L,TeamRedirects=TRed",
    joinOn: "TP.OverviewPage=T.OverviewPage,T.League=L.League,TP.Team=TRed.AllName",
    fields:
      "TP.OverviewPage=Page,TP.Team=Team,TRed._pageName=TeamPage,TP.Link=Link,TP.Role=Role,L.League_Short=League,T.Region=Region,T.DateStart=DateStart,T.Date=DateEnd",
    where: `TP.Role LIKE '%Coach%' AND (T.TournamentLevel='Primary' OR T.TournamentLevel IS NULL OR T.TournamentLevel='') AND T.DateStart>='${FROM_YEAR}-01-01' AND L.League_Short IN (${list})`,
    orderBy: "T.DateStart",
  });
  const seen = new Set<string>();
  const rows: TournamentCoachRow[] = [];
  for (const r of raw) {
    const dateStart = text(r.DateStart);
    const competitionId = competitionForLeague(
      text(r.League),
      text(r.Region),
      Number(dateStart.slice(0, 4)),
    );
    const link = text(r.Link);
    const page = text(r.Page);
    const team = text(r.Team);
    if (!competitionId || !link || !page || !team || !dateStart) continue;
    // TeamRedirects 一個隊名可能有多筆轉址，合併查詢會重複；以賽事＋隊伍＋教練去重。
    const key = `${page}\u0000${team}\u0000${link}`;
    if (seen.has(key)) continue;
    seen.add(key);
    rows.push({
      page,
      competitionId,
      team,
      teamPage: text(r.TeamPage) || null,
      link,
      role: text(r.Role),
      dateStart,
      dateEnd: text(r.DateEnd) || null,
    });
  }
  mkdirSync(path.dirname(file()), { recursive: true });
  writeFileSync(
    file(),
    `${JSON.stringify({ fetchedAt: new Date().toISOString(), rows } satisfies FileShape)}\n`,
  );
  const tournaments = new Set(rows.map((r) => r.page)).size;
  log(`賽事教練名單：${rows.length} 筆、${tournaments} 個賽事`);
  return { rows: rows.length, tournaments };
}

let cache: { mtimeMs: number; data: FileShape } | null = null;
export function readTournamentCoaches(): FileShape | null {
  const f = file();
  if (!existsSync(f)) return null;
  try {
    const { mtimeMs } = statSync(f);
    if (cache?.mtimeMs !== mtimeMs)
      cache = { mtimeMs, data: JSON.parse(readFileSync(f, "utf8")) as FileShape };
    return cache.data;
  } catch {
    return null;
  }
}

export interface HistoricalCoach {
  /** 本站選手 ID；本站沒有這個人時為 null。 */
  playerId: string | null;
  /** 顯示名稱（Leaguepedia 頁名去掉括號裡的本名）。 */
  name: string;
  /** 該期間名單上最常出現的職稱。 */
  role: string;
}

/**
 * 某隊在某段期間（含頭尾的日期，YYYY-MM-DD）的教練：賽事期間與這段期間重疊、隊名對得上（名稱、別名、改名紀錄、
 * Leaguepedia 隊伍頁）。依出現的賽事數多到少。
 */
export function historicalCoaches(
  team: { name: string; aliases: readonly string[]; pages: readonly string[] },
  from: string,
  to: string,
  db: Database.Database = getDatabase(),
): HistoricalCoach[] {
  const data = readTournamentCoaches();
  if (!data) return [];
  const keys = new Set(
    expandTeamNames([team.name, ...team.aliases, ...team.pages], readResults().renames),
  );
  const hits = data.rows.filter(
    (r) =>
      r.dateStart.slice(0, 10) <= to &&
      (r.dateEnd ?? r.dateStart).slice(0, 10) >= from &&
      [r.team, r.teamPage ?? ""].some((n) => n && keys.has(teamNameKey(n))),
  );
  const byLink = new Map<string, { count: number; roles: Map<string, number> }>();
  for (const r of hits) {
    const cur = byLink.get(r.link) ?? { count: 0, roles: new Map<string, number>() };
    cur.count++;
    cur.roles.set(r.role, (cur.roles.get(r.role) ?? 0) + 1);
    byLink.set(r.link, cur);
  }
  if (byLink.size === 0) return [];
  // Leaguepedia 頁名 → 本站選手（外部 ID 是 lp:player:<頁名>，MediaWiki 會把首字轉大寫）。
  const ids = new Map(
    (
      db
        .prepare(
          `SELECT external_id AS ext, internal_id AS id FROM external_identity
           WHERE provider_id = 'leaguepedia' AND entity_type = 'player'`,
        )
        .all() as Array<{ ext: string; id: string }>
    ).map((r) => [r.ext.replace(/^lp:player:/, "").toLowerCase(), r.id]),
  );
  return [...byLink.entries()]
    .sort((a, b) => b[1].count - a[1].count)
    .map(([link, v]) => ({
      playerId: ids.get(link.toLowerCase()) ?? null,
      name: link.replace(/\s*\(.*\)\s*$/, ""),
      role: [...v.roles.entries()].sort((a, b) => b[1] - a[1])[0][0],
    }));
}

/** historicalCoaches 的便利版：用本站隊伍 ID 帶入名稱、別名與 Leaguepedia 隊伍頁。 */
export function historicalCoachesForTeam(
  teamId: string,
  from: string,
  to: string,
  db: Database.Database = getDatabase(),
): HistoricalCoach[] {
  const repo = new EsportsRepository(db);
  const team = repo.team(teamId);
  if (!team) return [];
  const pages = repo
    .teamExternalIds(teamId, "leaguepedia")
    .map((id) => id.replace(/^lp:team:/, ""));
  return historicalCoaches({ name: team.name, aliases: team.aliases, pages }, from, to, db);
}

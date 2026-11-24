/**
 * 教練名單（Leaguepedia Players 表 Role 含 Coach、未退休；2026-11-03 實測 T1：Easyhoon、kkOma、Mata）。
 * 依已匯入的 Leaguepedia 隊伍查詢，寫入選手與名單（role＝coach，schema 原本就允許）。
 * 重跑不重複：同隊同人同位置已有未結束的名單就略過（upsertRosterEntry）。
 *
 * 在職判斷（ADR-499）：Players.Team 是「目前隊伍」欄位，長期休假的人不會更新（例如 kkOma 2026-03 起請假，仍記在 T1）。
 * 若該隊有賽事登錄資料（roster-changes.json 的 staff），曾登錄過、但之後至少兩個已開打的聯賽賽段都沒登錄、
 * 也沒有加入紀錄的人視為不在職，不寫入；這次同步沒有列為在職、但資料庫仍未結束的教練名單，結束日設為昨天。
 */
import type Database from "better-sqlite3";
import { LEAGUEPEDIA_PROVIDER_ID } from "@/server/providers/leaguepedia/adapter";
import type { LeaguepediaClient } from "@/server/providers/leaguepedia/client";
import { EsportsRepository } from "@/server/repositories/esports-repository";
import { ProvenanceRepository } from "@/server/repositories/provenance-repository";
import { displayName, nameKey } from "@/lib/esports/transfers";
import { readRosterChanges } from "./roster-changes-store";
import {
  staffTitleKey,
  titlesFromChanges,
  writeStaffTitles,
  type StaffTitles,
} from "./staff-titles";

const quote = (s: string) => `'${s.replace(/'/g, "''")}'`;
/** 與匯入相同的內部 ID 規則（import-service 的 slug）。 */
const slug = (v: string) =>
  v
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "x";

export async function syncStaff(options: {
  db: Database.Database;
  client: LeaguepediaClient;
  /** 名單開始日（YYYY-MM-DD）；預設今天。 */
  today?: string;
  log?: (m: string) => void;
  /** 職稱對照檔（測試用）；預設 data/staff-titles.json（ADR-366）。 */
  titlesFile?: string;
}): Promise<{ teams: number; coaches: number; added: number }> {
  const { db, client } = options;
  const log = options.log ?? (() => {});
  const today = options.today ?? new Date().toISOString().slice(0, 10);
  const yesterday = new Date(Date.parse(`${today}T00:00:00Z`) - 86_400_000)
    .toISOString()
    .slice(0, 10);
  const provenance = new ProvenanceRepository(db);
  const repo = new EsportsRepository(db);
  const teams = (
    db
      .prepare(
        `SELECT external_id AS ext, internal_id AS id FROM external_identity
         WHERE provider_id = ? AND entity_type = 'team' AND external_id LIKE 'lp:team:%'`,
      )
      .all(LEAGUEPEDIA_PROVIDER_ID) as Array<{ ext: string; id: string }>
  ).map((t) => ({ name: t.ext.slice("lp:team:".length), id: t.id }));
  const teamIdByName = new Map(teams.map((t) => [t.name, t.id]));
  let coaches = 0;
  let added = 0;
  const titles: StaffTitles = {};
  // 轉會紀錄的最新職稱優先（Players 表多半只寫 Coach，ADR-366）。
  const roster = readRosterChanges();
  const changeTitles = titlesFromChanges(roster?.changes ?? []);
  const staffByTeam = new Map((roster?.staff ?? []).map((x) => [x.team, x]));
  /**
   * 不在職（ADR-499）：曾在此隊的賽事登錄過，但最後一次登錄之後，此隊已開打（開始日不晚於今天）的聯賽賽段至少兩個
   * 都沒有他，而且之後也沒有加入紀錄。只看聯賽賽段：世界賽、盃賽、青訓賽的教練名額少，沒登錄不代表離隊；
   * 從沒登錄過的教練也不判斷（名單有人數上限，很多在職教練本來就不會登錄）。
   * 例：kkOma 最後登錄是 2026-01 的 LCK Cup，之後 T1 的 LCK 例行賽各賽段都沒有他。
   */
  const inactive = (team: string, link: string) => {
    const entry = staffByTeam.get(team);
    if (!entry?.lastSeen) return false;
    const me = nameKey(displayName(link));
    const last = Object.entries(entry.lastSeen)
      .filter(([p]) => nameKey(displayName(p)) === me)
      .map(([, d]) => d)
      .sort()
      .at(-1);
    if (!last) return false;
    const missed = (entry.leagueStarts ?? []).filter((d) => d > last && d <= today).length;
    if (missed < 2) return false;
    // 同一天同隊同時有離隊與加入＝狀態變更（例如 kkOma 2026-03-22 轉為請假），不算重新加入。
    const mine = (roster?.changes ?? []).filter(
      (c) => c.team === team && nameKey(displayName(c.player)) === me,
    );
    return !mine.some(
      (c) =>
        c.direction === "join" &&
        c.date > last &&
        !mine.some((o) => o.direction === "leave" && o.date === c.date),
    );
  };
  const active = new Map<string, Set<string>>();
  let closed = 0;
  let skipped = 0;
  for (let i = 0; i < teams.length; i += 30) {
    const batch = teams.slice(i, i + 30);
    const rows = await client.query({
      tables: "Players",
      fields: "ID,OverviewPage,Team,Role,IsRetired",
      where: `Team IN (${batch.map((t) => quote(t.name)).join(",")}) AND Role LIKE '%Coach%'`,
    });
    for (const r of rows) {
      const teamId = r.Team ? teamIdByName.get(r.Team) : undefined;
      const link = r.OverviewPage || r.ID;
      if (!teamId || !link || r.IsRetired === "1") continue;
      if (inactive(r.Team!, link)) {
        skipped++;
        log(`不在職（之後聯賽未登錄）：${r.Team} ${r.ID || link}`);
        continue;
      }
      coaches++;
      const ext = `lp:player:${link}`;
      let playerId = provenance.resolveExternalId(LEAGUEPEDIA_PROVIDER_ID, "player", ext);
      if (!playerId) {
        playerId = slug(ext);
        provenance.linkExternalId(LEAGUEPEDIA_PROVIDER_ID, "player", ext, playerId);
      }
      if (!repo.player(playerId))
        repo.upsertPlayer({
          id: playerId,
          handle: r.ID || link,
          realName: null,
          nationality: null,
          aliases: [],
        });
      const title = changeTitles.get(`${r.Team}|${link}`) ?? r.Role;
      if (title) titles[staffTitleKey(teamId, playerId)] = title;
      const before = db
        .prepare(
          "SELECT COUNT(*) AS n FROM roster_membership WHERE team_id = ? AND player_id = ? AND role = 'coach'",
        )
        .get(teamId, playerId) as { n: number };
      repo.upsertRosterEntry({ teamId, playerId, role: "coach", startDate: today, endDate: null });
      if (before.n === 0) added++;
      const set = active.get(teamId) ?? new Set<string>();
      set.add(playerId);
      active.set(teamId, set);
    }
  }
  // 這次沒有列為在職、但仍未結束的教練名單：結束日設為昨天（修正紀錄，不刪除）。名單的結束日含當天
  // （roster 查詢 end_date >= 日期），設今天的話今天的名單仍會列出他；開始日是今天的則設今天（不早於開始日）。全部批次跑完才做：
  // 不同 Leaguepedia 隊名可能對到同一支隊伍（例如 Kiwoom DRX），分批判斷會把後面批次才出現的教練先結束又重開。
  for (const teamId of new Set(teams.map((t) => t.id))) {
    const keep = active.get(teamId) ?? new Set<string>();
    const open = db
      .prepare(
        "SELECT player_id AS p FROM roster_membership WHERE team_id = ? AND role = 'coach' AND end_date IS NULL",
      )
      .all(teamId) as Array<{ p: string }>;
    for (const { p } of open) {
      if (keep.has(p)) continue;
      db.prepare(
        "UPDATE roster_membership SET end_date = MAX(start_date, ?) WHERE team_id = ? AND player_id = ? AND role = 'coach' AND end_date IS NULL",
      ).run(yesterday, teamId, p);
      closed++;
    }
  }
  writeStaffTitles(titles, options.titlesFile);
  log(
    `隊伍 ${teams.length}，教練 ${coaches} 位，新增名單 ${added} 筆，不在職略過 ${skipped} 位，結束舊名單 ${closed} 筆`,
  );
  return { teams: teams.length, coaches, added };
}

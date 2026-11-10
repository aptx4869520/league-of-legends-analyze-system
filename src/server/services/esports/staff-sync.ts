/**
 * 教練名單（Leaguepedia Players 表 Role 含 Coach、未退休；2026-11-03 實測 T1：Easyhoon、kkOma、Mata）。
 * 依已匯入的 Leaguepedia 隊伍查詢，寫入選手與名單（role＝coach，schema 原本就允許）。
 * 重跑不重複：同隊同人同位置已有未結束的名單就略過（upsertRosterEntry）。
 */
import type Database from "better-sqlite3";
import { LEAGUEPEDIA_PROVIDER_ID } from "@/server/providers/leaguepedia/adapter";
import type { LeaguepediaClient } from "@/server/providers/leaguepedia/client";
import { EsportsRepository } from "@/server/repositories/esports-repository";
import { ProvenanceRepository } from "@/server/repositories/provenance-repository";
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
  const changeTitles = titlesFromChanges(readRosterChanges()?.changes ?? []);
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
    }
  }
  writeStaffTitles(titles, options.titlesFile);
  log(`隊伍 ${teams.length}，教練 ${coaches} 位，新增名單 ${added} 筆`);
  return { teams: teams.length, coaches, added };
}

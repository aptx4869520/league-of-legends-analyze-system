/**
 * 同步名單異動（Leaguepedia RosterChanges，ADR-055）與轉會傳言（RosterRumors，與異動同一段期間，ADR-500）到
 * data/roster-changes.json，轉會頁使用。
 *   npm run sync:transfers                       # 預設抓最近 12 個月，只查支援聯賽的現役隊伍
 *   npm run sync:transfers -- --since 2026-08-01
 * 選項：--no-cache（不使用本機快取，取得最新異動）。
 *   --auto（每日排程用，ADR-451、452）：休賽季轉會期（11/1～1/31）距上次同步滿約一天、年中轉會期（6～7 月）滿約一週、其他時間滿 30 天才查詢，
 *   否則直接結束；查詢時不使用也不寫入本機快取。
 */
import { parseArgs } from "node:util";
import { LeaguepediaError } from "@/server/providers/leaguepedia/client";
import { fetchRosterChanges } from "@/server/providers/leaguepedia/roster-changes";
import { fetchContracts } from "@/server/providers/leaguepedia/contracts";
import { fetchRosterRumors } from "@/server/providers/leaguepedia/roster-rumors";
import { fetchTournamentStaff } from "@/server/providers/leaguepedia/tournament-staff";
import { createLeaguepediaClient } from "@/server/services/esports/leaguepedia-import";
import {
  readRosterChanges,
  writeRosterChanges,
} from "@/server/services/esports/roster-changes-store";
import { getTeamService } from "@/server/services/esports/team-service";
import { getDatabase } from "@/server/db/client";
import { EsportsRepository } from "@/server/repositories/esports-repository";
import { SUPPORTED_COMPETITIONS } from "@/lib/config/competitions";
import { TRANSFER_PERIOD_LABEL, transferSyncDecision } from "@/lib/esports/transfer-window";

const { values } = parseArgs({
  options: {
    since: { type: "string" },
    "no-cache": { type: "boolean", default: false },
    auto: { type: "boolean", default: false },
  },
});
if (values.auto) {
  const last = readRosterChanges()?.fetchedAt;
  const d = transferSyncDecision(last, new Date());
  const period = TRANSFER_PERIOD_LABEL[d.period];
  if (!d.due) {
    console.log(
      `略過：${period}，上次同步 ${last}，下次 ${d.nextAt?.toISOString()} 之後的第一次排程才會同步`,
    );
    process.exit(0);
  }
  console.log(`${period}，上次同步 ${last ?? "無"}，開始同步`);
}
const since =
  values.since ?? new Date(Date.now() - 365 * 24 * 3_600_000).toISOString().slice(0, 10);
const client = createLeaguepediaClient({
  cache: !values["no-cache"] && !values.auto,
  log: (m) => console.log(m),
});
try {
  // 只查支援聯賽裡一年內有出賽的隊伍（轉會頁顯示的隊伍），用 Leaguepedia 隊伍頁名與顯示名查詢。
  const db = getDatabase();
  const esports = new EsportsRepository(db);
  const leagueIds = new Set(
    SUPPORTED_COMPETITIONS.filter((c) => c.kind === "league").map((c) => c.id),
  );
  const names = new Set<string>();
  for (const g of getTeamService().teamsByLeague()) {
    if (!g.competitionId || !leagueIds.has(g.competitionId)) continue;
    for (const { team } of g.active) {
      names.add(team.name);
      for (const id of esports.teamExternalIds(team.id, "leaguepedia"))
        names.add(id.replace(/^lp:team:/, ""));
    }
  }
  const changes = await fetchRosterChanges(client, since, [...names]);
  // 傳言與名單異動同一段期間（預設一年，ADR-500；原本只取 120 天）。轉會頁再依各聯賽最後一場比賽的日期篩選，
  // 賽季結束得早的聯賽（休賽季超過 120 天）才不會漏掉早期傳言。全區份量不大，不分隊伍查詢。
  const rumorSince = since;
  const rumors = await fetchRosterRumors(client, rumorSince);
  // 合約取到期日在 180 天前之後的：還沒到期的用來判斷留隊，近期到期的用來標「合約到期、未宣布」（使用者 2026-11-24）。
  const contracts = await fetchContracts(
    client,
    new Date(Date.now() - 180 * 86_400_000).toISOString().slice(0, 10),
    [...names],
  );
  // 各隊最近一次賽事登錄的教練（ADR-499）：上季教練以實際登錄為準（長期休假的人 Players.Team 不會更新）。
  const staff = await fetchTournamentStaff(client, since, [...names]);
  writeRosterChanges({
    source: "leaguepedia",
    fetchedAt: new Date().toISOString(),
    since,
    changes,
    rumors,
    contracts,
    staff,
  });
  console.log(
    `Leaguepedia 請求 ${client.requests} 次：${since} 起的名單異動 ${changes.length} 筆、${rumorSince} 起的傳言 ${rumors.length} 筆、合約（含近 180 天到期）${contracts.length} 筆、賽事登錄教練 ${staff.length} 隊，已寫入 data/roster-changes.json`,
  );
} catch (e) {
  if (e instanceof LeaguepediaError) {
    console.error(`讀取失敗：${e.message}`);
    process.exit(1);
  }
  throw e;
}

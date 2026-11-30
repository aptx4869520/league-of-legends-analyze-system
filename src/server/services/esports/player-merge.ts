/**
 * 合併重複的選手紀錄（使用者 2026-11-28）：同一個人在本站有兩筆以上——Leaguepedia 匯入的現役名單
 * （`lp-player-…`，教練通常 0 場）與 Oracle's Elixir 匯入的出賽紀錄（`oe-player-…`，OE 換過選手代號時還會再拆）。
 * 退役轉教練的人因此看不到選手時期，選手頁也只有一部分生涯。
 *
 * 同名不代表同一人（Wen、Soul 都是不同選手），所以只合併「有證據」的組合：
 * 以 Leaguepedia 那筆的頁名查 RosterChanges（全部職位）建出歷年效力期間，OE 那筆的出賽有 MATCH_SHARE 以上
 * 落在同隊效力期間（前後 SLACK_DAYS 天）內，而且兩筆從沒出現在同一局，才視為同一人。
 * 保留 Leaguepedia 那筆的 ID（名單、生日、去背照、教練任期都以它為索引），OE 那筆的引用全部改過去，
 * 外部 ID 對應一併改，之後重新匯入 OE 也會直接寫進保留的那筆；全部在同一筆交易內。
 */
import type Database from "better-sqlite3";
import { teamNameKey } from "@/lib/esports/placements";
import { getDatabase } from "@/server/db/client";
import { EsportsRepository } from "@/server/repositories/esports-repository";
import { teamIdResolver } from "./coach-careers";
import { readResults } from "./tournament-results";

export interface PlayerMergePair {
  from: string;
  into: string;
}

/** 一段效力期間（Leaguepedia 隊伍頁名）。 */
export interface Tenure {
  team: string;
  from: string;
  to: string | null;
}

export const MATCH_SHARE = 0.8;
/**
 * 隊伍改名沒對上時的備用條件（Kongdoo Monster 在本機是 HANJIN BRION、Splyce 是 Movistar KOI）：
 * 出賽日期有 DATE_SHARE 以上落在任一效力期間內，且至少 MIN_TEAM_SHARE 的出賽隊伍對得上。
 * 只看日期不夠（同名的人可能同時期在打），隊伍要部分對上才算身分證據。
 */
export const DATE_SHARE = 0.9;
export const MIN_TEAM_SHARE = 0.2;
export const SLACK_DAYS = 60;

/** RosterChanges（全部職位）→ 每隊的效力期間；同一天先加入再離開。 */
export function buildTenures(
  events: ReadonlyArray<{ team: string; date: string; direction: string }>,
): Tenure[] {
  const byTeam = new Map<string, Array<{ date: string; direction: string }>>();
  for (const e of events) byTeam.set(e.team, [...(byTeam.get(e.team) ?? []), e]);
  const out: Tenure[] = [];
  for (const [team, list] of byTeam) {
    list.sort(
      (a, b) =>
        a.date.localeCompare(b.date) ||
        (a.direction === b.direction ? 0 : a.direction === "Join" ? -1 : 1),
    );
    let open = 0;
    let from = "";
    for (const e of list) {
      if (e.direction === "Join") {
        if (open === 0) from = e.date;
        open++;
      } else if (open > 0) {
        open--;
        if (open === 0) out.push({ team, from, to: e.date });
      }
    }
    if (open > 0) out.push({ team, from, to: null });
  }
  return out.sort((a, b) => a.from.localeCompare(b.from));
}

/** 一筆候選：Leaguepedia 那筆、它的頁名、同名的其他紀錄。 */
export interface DuplicateGroup {
  lpId: string;
  page: string;
  handle: string;
  others: string[];
}

/** 同名（不分大小寫）且剛好一筆有 Leaguepedia 對應的選手群組。 */
export function duplicateGroups(db: Database.Database): DuplicateGroup[] {
  const rows = db
    .prepare(
      `SELECT p.id, p.handle,
              (SELECT e.external_id FROM external_identity e
                WHERE e.entity_type = 'player' AND e.internal_id = p.id
                  AND e.external_id LIKE 'lp:player:%' LIMIT 1) AS lp
         FROM player p
        WHERE lower(p.handle) IN (SELECT lower(handle) FROM player GROUP BY lower(handle) HAVING COUNT(*) > 1)`,
    )
    .all() as Array<{ id: string; handle: string; lp: string | null }>;
  const byHandle = new Map<string, typeof rows>();
  for (const r of rows) {
    const k = r.handle.trim().toLowerCase();
    byHandle.set(k, [...(byHandle.get(k) ?? []), r]);
  }
  const out: DuplicateGroup[] = [];
  for (const list of byHandle.values()) {
    const lp = list.filter((r) => r.lp);
    if (lp.length !== 1) continue;
    out.push({
      lpId: lp[0].id,
      page: lp[0].lp!.slice("lp:player:".length),
      handle: lp[0].handle,
      others: list.filter((r) => !r.lp).map((r) => r.id),
    });
  }
  return out.sort((a, b) => a.handle.localeCompare(b.handle));
}

export interface MatchVerdict {
  from: string;
  into: string;
  handle: string;
  games: number;
  matched: number;
  /** OE 那筆出賽的隊伍與年份（預覽用）。 */
  teams: string;
  ok: boolean;
  reason: string;
}

/**
 * 判斷每組同名紀錄是否同一人。tenures：Leaguepedia 頁名（小寫）→ 效力期間。
 * 兩筆曾在同一局出現必定不同人；沒有效力期間資料的不合併（證據不足）。
 */
export function judgeDuplicates(
  db: Database.Database,
  groups: readonly DuplicateGroup[],
  tenures: ReadonlyMap<string, readonly Tenure[]>,
): MatchVerdict[] {
  const repo = new EsportsRepository(db);
  const { keysById } = teamIdResolver(repo, readResults().renames);
  const gamesOf = db.prepare(
    `SELECT gp.game_id AS gameId, gp.team_id AS teamId, substr(s.scheduled_at, 1, 10) AS day, t.code AS code
       FROM game_participant gp
       JOIN game g ON g.id = gp.game_id
       JOIN series s ON s.id = g.series_id
       JOIN team t ON t.id = gp.team_id
      WHERE gp.player_id = ?`,
  );
  type G = { gameId: string; teamId: string; day: string; code: string };
  const shift = (d: string, days: number) =>
    new Date(Date.parse(d) + days * 86_400_000).toISOString().slice(0, 10);
  const out: MatchVerdict[] = [];
  for (const g of groups) {
    const list = tenures.get(g.page.toLowerCase()) ?? [];
    const lpGames = new Set((gamesOf.all(g.lpId) as G[]).map((x) => x.gameId));
    for (const from of g.others) {
      const games = gamesOf.all(from) as G[];
      const years = games.map((x) => x.day.slice(0, 4)).sort();
      const teams = `${years[0] ?? "–"}–${years.at(-1) ?? "–"} ${[...new Set(games.map((x) => x.code))].join(",")}`;
      const base = { from, into: g.lpId, handle: g.handle, games: games.length, teams };
      if (games.length === 0) {
        out.push({ ...base, matched: 0, ok: false, reason: "沒有出賽" });
        continue;
      }
      if (games.some((x) => lpGames.has(x.gameId))) {
        out.push({ ...base, matched: 0, ok: false, reason: "曾在同一局出現，不是同一人" });
        continue;
      }
      if (list.length === 0) {
        out.push({ ...base, matched: 0, ok: false, reason: "Leaguepedia 沒有效力紀錄" });
        continue;
      }
      const inside = (x: G, t: Tenure) =>
        x.day >= shift(t.from, -SLACK_DAYS) && (t.to === null || x.day <= shift(t.to, SLACK_DAYS));
      const matched = games.filter((x) => {
        const keys = keysById.get(x.teamId);
        return list.some((t) => keys?.has(teamNameKey(t.team)) && inside(x, t));
      }).length;
      const dated = games.filter((x) => list.some((t) => inside(x, t))).length;
      const share = matched / games.length;
      const byTeam = share >= MATCH_SHARE;
      const byDate = !byTeam && dated / games.length >= DATE_SHARE && share >= MIN_TEAM_SHARE;
      out.push({
        ...base,
        matched,
        ok: byTeam || byDate,
        reason: byTeam
          ? "效力期間吻合"
          : byDate
            ? `日期吻合（${dated}／${games.length}），隊伍對上 ${matched} 局（改名未對上）`
            : `只有 ${matched}／${games.length} 局落在同隊效力期間（日期 ${dated}）`,
      });
    }
  }
  // 同一組有兩筆以上都吻合時，它們彼此也不能同局出現。
  const okByInto = new Map<string, MatchVerdict[]>();
  for (const v of out) if (v.ok) okByInto.set(v.into, [...(okByInto.get(v.into) ?? []), v]);
  for (const list of okByInto.values()) {
    if (list.length < 2) continue;
    const seen = new Map<string, string>();
    for (const v of list)
      for (const x of gamesOf.all(v.from) as G[]) {
        const other = seen.get(x.gameId);
        if (other && other !== v.from) {
          for (const w of list) {
            w.ok = false;
            w.reason = "同組的兩筆 OE 紀錄曾在同一局出現";
          }
        }
        seen.set(x.gameId, v.from);
      }
  }
  return out;
}

export interface PlayerMergeCounts {
  participants: number;
  roster: number;
  drafts: number;
  soloq: number;
  externalIds: number;
}

export interface PlayerMergePreview {
  pairs: Array<PlayerMergePair & { counts: PlayerMergeCounts }>;
  problems: string[];
}

export function previewPlayerMerge(
  db: Database.Database,
  pairs: readonly PlayerMergePair[],
): PlayerMergePreview {
  const problems: string[] = [];
  const exists = (id: string) => !!db.prepare("SELECT 1 FROM player WHERE id = ?").get(id);
  const n = (sql: string, ...p: string[]) => (db.prepare(sql).get(...p) as { n: number }).n;
  const out: PlayerMergePreview["pairs"] = [];
  const froms = new Set<string>();
  for (const p of pairs) {
    if (!exists(p.from) || !exists(p.into) || p.from === p.into) {
      problems.push(`找不到選手或兩者相同：${p.from} → ${p.into}`);
      continue;
    }
    if (froms.has(p.from)) problems.push(`${p.from} 重複出現`);
    froms.add(p.from);
    const clash = n(
      `SELECT COUNT(*) AS n FROM game_participant a JOIN game_participant b ON a.game_id = b.game_id
        WHERE a.player_id = ? AND b.player_id = ?`,
      p.from,
      p.into,
    );
    if (clash > 0) problems.push(`${p.from} 與 ${p.into} 曾在同一局出現 ${clash} 次，不是同一人`);
    out.push({
      ...p,
      counts: {
        participants: n("SELECT COUNT(*) AS n FROM game_participant WHERE player_id = ?", p.from),
        roster: n("SELECT COUNT(*) AS n FROM roster_membership WHERE player_id = ?", p.from),
        drafts: n("SELECT COUNT(*) AS n FROM draft_action WHERE player_id = ?", p.from),
        soloq: n("SELECT COUNT(*) AS n FROM pro_soloq_account WHERE player_id = ?", p.from),
        externalIds: n(
          "SELECT COUNT(*) AS n FROM external_identity WHERE entity_type = 'player' AND internal_id = ?",
          p.from,
        ),
      },
    });
  }
  for (const p of pairs) if (froms.has(p.into)) problems.push(`${p.into} 同時是被合併與保留的一方`);
  return { pairs: out, problems };
}

/** 執行合併；預覽有問題時拒絕。 */
export function applyPlayerMerge(db: Database.Database, preview: PlayerMergePreview): void {
  if (preview.problems.length > 0) throw new Error(`合併中止：${preview.problems.join("；")}`);
  db.transaction(() => {
    const run = (sql: string, ...params: Array<string | null>) => db.prepare(sql).run(...params);
    for (const { from, into } of preview.pairs) {
      run("UPDATE game_participant SET player_id = ? WHERE player_id = ?", into, from);
      run("UPDATE draft_action SET player_id = ? WHERE player_id = ?", into, from);
      run("UPDATE pro_soloq_account SET player_id = ? WHERE player_id = ?", into, from);
      // 名單主鍵含 player_id：保留的那筆已有同隊同一天開始的名單時略過舊的。
      run(
        `INSERT OR IGNORE INTO roster_membership (team_id, player_id, role, start_date, end_date)
         SELECT team_id, ?, role, start_date, end_date FROM roster_membership WHERE player_id = ?`,
        into,
        from,
      );
      run("DELETE FROM roster_membership WHERE player_id = ?", from);
      run(
        "UPDATE external_identity SET internal_id = ? WHERE entity_type = 'player' AND internal_id = ?",
        into,
        from,
      );
      run(
        "UPDATE observation SET entity_id = ? WHERE entity_type = 'player' AND entity_id = ?",
        into,
        from,
      );
      run(
        "UPDATE manual_edit SET entity_id = ? WHERE entity_type = 'player' AND entity_id = ?",
        into,
        from,
      );
      // 本名、國籍只補空白；別名合併。
      const a = db.prepare("SELECT * FROM player WHERE id = ?").get(from) as {
        handle: string;
        real_name: string | null;
        nationality: string | null;
        aliases_json: string;
      };
      const b = db.prepare("SELECT * FROM player WHERE id = ?").get(into) as typeof a;
      const aliases = new Set([
        ...(JSON.parse(b.aliases_json || "[]") as string[]),
        ...(JSON.parse(a.aliases_json || "[]") as string[]),
      ]);
      if (a.handle !== b.handle) aliases.add(a.handle);
      run(
        "UPDATE player SET real_name = COALESCE(real_name, ?), nationality = COALESCE(nationality, ?), aliases_json = ? WHERE id = ?",
        a.real_name,
        a.nationality,
        JSON.stringify([...aliases]),
        into,
      );
      run("DELETE FROM player WHERE id = ?", from);
    }
  })();
}

/** 已被合併的舊選手 ID → 保留的 ID（舊網址轉址用）：舊 ID 是外部 ID 的 slug，對應還留在 external_identity。 */
export function mergedPlayerId(id: string, db: Database.Database = getDatabase()): string | null {
  const m = id.match(/^([a-z]+)-player-(.+)$/);
  if (!m) return null;
  const row = db
    .prepare(
      `SELECT internal_id AS id FROM external_identity
        WHERE entity_type = 'player' AND external_id = ? AND internal_id != ?`,
    )
    .get(`${m[1]}:player:${m[2]}`, id) as { id: string } | undefined;
  return row?.id ?? null;
}

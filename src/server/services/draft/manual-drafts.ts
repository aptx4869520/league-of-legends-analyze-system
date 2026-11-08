/**
 * 使用者提供的 BP 順序匯入資料庫（ADR-073）：`data/manual-drafts.json` → `draft_action`。
 * - 驗證 20 手順序（依先手方）與英雄代稱；隊伍代碼要對上本機系列賽的兩隊。
 * - 對局列還沒匯入（Leaguepedia 尚未更新）時，先建立一筆手動對局（`data_mode = manual`）；
 *   之後 Leaguepedia 匯入以「有就更新」寫入同一個 ID（`<系列賽 ID>-g<局數>`），不會刪掉禁選紀錄。
 * - 同一局重新匯入時整局覆寫。原始紀錄保留在 JSON（私人資料，不提交）。
 */
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";
import { validateManualDraft, type ManualDraft } from "@/lib/draft/manual-draft";
import { proSteps } from "@/lib/draft/next-pick";
import { CatalogRepository } from "@/server/repositories/catalog-repository";
import { EsportsRepository } from "@/server/repositories/esports-repository";

export const MANUAL_DRAFTS_FILE = () => path.join(process.cwd(), "data", "manual-drafts.json");

export function readManualDrafts(file = MANUAL_DRAFTS_FILE()): ManualDraft[] {
  if (!existsSync(/*turbopackIgnore: true*/ file)) return [];
  return JSON.parse(readFileSync(/*turbopackIgnore: true*/ file, "utf8")) as ManualDraft[];
}

export interface ImportResult {
  key: string;
  ok: boolean;
  createdGame: boolean;
  errors: string[];
}

export function importManualDrafts(
  db: Database.Database,
  drafts: readonly ManualDraft[],
  options: { catalogVersion: string; locale: string },
): ImportResult[] {
  const esports = new EsportsRepository(db);
  const catalog = new CatalogRepository(db);
  const idBySlug = new Map(
    catalog.champions(options.catalogVersion, options.locale).map((c) => [c.slug, c.id]),
  );
  return drafts.map((d) => {
    const key = `${d.seriesId} 第 ${d.game} 局`;
    const errors = validateManualDraft(d);
    for (const a of d.actions) if (!idBySlug.has(a.champion)) errors.push(`未知英雄 ${a.champion}`);
    const series = esports.series(d.seriesId);
    if (!series) errors.push("找不到系列賽");
    const teams = series
      ? [series.team1Id, series.team2Id].map((id) => (id ? esports.team(id) : null))
      : [];
    const teamId = (code: string) =>
      teams.find((t) => t?.code.toLowerCase() === code.toLowerCase())?.id ?? null;
    const blueId = teamId(d.blue);
    const redId = teamId(d.red);
    if (series && (!blueId || !redId)) errors.push(`隊伍代碼對不上系列賽（${d.blue}／${d.red}）`);
    if (errors.length > 0 || !series) return { key, ok: false, createdGame: false, errors };

    const gameId = `${d.seriesId}-g${d.game}`;
    let createdGame = false;
    db.transaction(() => {
      if (!esports.game(gameId)) {
        esports.upsertGame({
          id: gameId,
          seriesId: d.seriesId,
          ordinal: d.game,
          patchVersion: null,
          status: d.winner ? "completed" : "in_progress",
          blueTeamId: blueId,
          redTeamId: redId,
          winnerTeamId: d.winner ? teamId(d.winner) : null,
          startedAt: null,
          endedAt: null,
          dataMode: "manual",
        });
        createdGame = true;
      }
      db.prepare("DELETE FROM draft_action WHERE game_id = ?").run(gameId);
      const insert = db.prepare(
        `INSERT INTO draft_action (game_id, seq, side, type, champion_id, ruleset_id)
         VALUES (?, ?, ?, ?, ?, ?)`,
      );
      const steps = proSteps(d.first);
      d.actions.forEach((a, i) =>
        insert.run(
          gameId,
          i + 1,
          steps[i].side,
          steps[i].type,
          idBySlug.get(a.champion)!,
          d.fearless ? "fearless-v1" : "standard-v1",
        ),
      );
    })();
    return { key, ok: true, createdGame, errors: [] };
  });
}

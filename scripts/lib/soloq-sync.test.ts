import { mkdtempSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDatabase } from "@/server/db/client";
import { completeMatchIds, exportMissing, importMatches } from "./soloq-sync";

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(os.tmpdir(), "soloq-sync-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

function seed(db: Database.Database, id: string, { version = 2, players = 10 } = {}) {
  db.prepare(
    `INSERT INTO soloq_match (id, platform, queue_id, game_start, fetched_at, detail_version)
     VALUES (?, 'kr', 420, '2026-12-09T00:00:00.000Z', '2026-12-10T00:00:00.000Z', ?)`,
  ).run(id, version);
  for (let slot = 0; slot < players; slot++)
    db.prepare(
      `INSERT INTO soloq_participant (match_id, slot, team_id, champion_id, win, items_json)
       VALUES (?, ?, ?, 'Jax', ?, '["3078"]')`,
    ).run(id, slot, slot < 5 ? 100 : 200, slot < 5 ? 1 : 0);
}

describe("soloq-sync", () => {
  it("只匯出對方沒有的完整對局，匯入後兩邊一致且可重複執行", () => {
    const mac = openDatabase(path.join(dir, "mac.sqlite"));
    const host = openDatabase(path.join(dir, "host.sqlite"));
    seed(mac, "KR_1");
    seed(mac, "KR_2");
    seed(mac, "KR_3", { version: 1 });
    seed(host, "KR_1");
    seed(host, "KR_9");

    const file = path.join(dir, "out.sqlite");
    const out = new Database(file);
    expect(exportMissing(out, path.join(dir, "mac.sqlite"), completeMatchIds(host))).toBe(1);
    out.close();

    expect(importMatches(host, file)).toBe(1);
    expect(importMatches(host, file)).toBe(1);
    expect(completeMatchIds(host)).toEqual(["KR_1", "KR_2", "KR_9"]);
    const rows = (db: Database.Database) =>
      db.prepare("SELECT * FROM soloq_participant WHERE match_id = 'KR_2' ORDER BY slot").all();
    expect(rows(host)).toHaveLength(10);
    expect(rows(host)).toEqual(rows(mac));
    mac.close();
    host.close();
  });

  it("玩家資料不完整時拒絕整批，不寫入", () => {
    const mac = openDatabase(path.join(dir, "mac.sqlite"));
    const host = openDatabase(path.join(dir, "host.sqlite"));
    seed(mac, "KR_1");
    seed(mac, "KR_2", { players: 9 });
    const file = path.join(dir, "out.sqlite");
    const out = new Database(file);
    exportMissing(out, path.join(dir, "mac.sqlite"), []);
    out.close();
    expect(() => importMatches(host, file)).toThrow("不完整");
    expect(completeMatchIds(host)).toEqual([]);
    mac.close();
    host.close();
  });
});

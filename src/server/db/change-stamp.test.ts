import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { changeStamp, markDbFlushed } from "./change-stamp";

/** 伺服器（reader）與排程（writer）兩個連線開同一個檔案，模擬其他程序寫入。 */
let dir: string;
let reader: Database.Database;
let writer: Database.Database;

beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "stamp-"));
  const file = path.join(dir, "t.sqlite");
  writer = new Database(file);
  writer.pragma("journal_mode = WAL");
  writer.exec("CREATE TABLE t (v INTEGER)");
  reader = new Database(file);
});

afterEach(() => {
  reader.close();
  writer.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

describe("changeStamp", () => {
  it("網站自己的寫入立即改變戳記", () => {
    const opts = { now: () => 0, readMarker: () => 0 };
    const before = changeStamp(reader, opts);
    reader.prepare("INSERT INTO t VALUES (1)").run();
    expect(changeStamp(reader, opts)).not.toBe(before);
  });

  it("其他程序的寫入在節流時間內不改變戳記，超過後才採用", () => {
    let t = 0;
    const opts = { now: () => t, throttleMs: 1000, readMarker: () => 0 };
    const before = changeStamp(reader, opts);
    writer.prepare("INSERT INTO t VALUES (1)").run();
    t = 500;
    expect(changeStamp(reader, opts)).toBe(before);
    writer.prepare("INSERT INTO t VALUES (2)").run();
    // 節流從伺服器第一次發現外部寫入（t=500）起算，到 t=1500 才採用。
    t = 1499;
    expect(changeStamp(reader, opts)).toBe(before);
    t = 1500;
    expect(changeStamp(reader, opts)).not.toBe(before);
  });

  it("標記檔更新（排程寫完）時立刻採用外部寫入", () => {
    let marker = 1;
    const opts = { now: () => 0, throttleMs: 60_000, readMarker: () => marker };
    const before = changeStamp(reader, opts);
    writer.prepare("INSERT INTO t VALUES (1)").run();
    expect(changeStamp(reader, opts)).toBe(before);
    marker = 2;
    expect(changeStamp(reader, opts)).not.toBe(before);
  });

  it("採用後沒有新寫入，戳記保持不變", () => {
    let t = 0;
    const opts = { now: () => t, throttleMs: 1000, readMarker: () => 0 };
    changeStamp(reader, opts);
    writer.prepare("INSERT INTO t VALUES (1)").run();
    t = 0;
    changeStamp(reader, opts);
    t = 2000;
    const adopted = changeStamp(reader, opts);
    t = 9000;
    expect(changeStamp(reader, opts)).toBe(adopted);
  });
});

describe("markDbFlushed", () => {
  it("寫出標記檔", () => {
    const file = path.join(dir, "cache", "flush.json");
    markDbFlushed(file);
    expect(JSON.parse(fs.readFileSync(file, "utf8")).pid).toBe(process.pid);
  });
});

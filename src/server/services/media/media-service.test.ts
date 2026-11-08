import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { openDatabase } from "@/server/db/client";
import type { LeaguepediaClient } from "@/server/providers/leaguepedia/client";
import { MEDIA_FILE, readMediaIndex, sniffImageType, syncMedia } from "./media-service";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0, 0, 0, 0]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0, 0, 0, 0, 0, 0, 0, 0, 0]);

let dir: string | null = null;
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = null;
});

function setup() {
  const db = openDatabase(":memory:");
  db.prepare(
    "INSERT INTO source_provider (id, name, kind, license_status) VALUES ('leaguepedia', 'Leaguepedia', 'third_party', 'review-required')",
  ).run();
  const link = db.prepare(
    "INSERT INTO external_identity (provider_id, entity_type, external_id, internal_id) VALUES ('leaguepedia', ?, ?, ?)",
  );
  link.run("team", "lp:team:T1", "t1");
  link.run("team", "lp:team:No Logo Esports", "nologo");
  link.run("player", "lp:player:Faker", "faker");
  return db;
}

const client = {
  query: async (q: { tables: string }) =>
    q.tables === "Teams"
      ? [
          { Name: "T1", Image: "T1logo profile.png" },
          { Name: "No Logo Esports", Image: null },
        ]
      : [
          { Link: "Faker", FileName: "SKT Faker 2018 Spring.png", Tournament: "LCK/2018 Season" },
          { Link: "Faker", FileName: "T1 Faker 2026 Split 1.png", Tournament: "LCK/2026 Season" },
        ],
  // 只有這些檔案存在（No Logo Esports 沒有 square 版）。
  imageUrls: async (files: readonly string[]) =>
    new Map(
      files
        .filter((f) => f.startsWith("T1logo") || f.includes("Faker"))
        .map((f) => [f, `https://static.example/${encodeURIComponent(f)}/revision/latest?cb=1`]),
    ),
} as unknown as LeaguepediaClient;

describe("syncMedia", () => {
  it("downloads logos and photos for mapped entities and records them in the index", async () => {
    dir = mkdtempSync(path.join(tmpdir(), "media-"));
    const fetched: string[] = [];
    const fetchImpl = (async (url: string) => {
      fetched.push(url);
      return new Response(url.includes("2018") ? JPEG : PNG);
    }) as unknown as typeof fetch;
    const r = await syncMedia({ db: setup(), client, fetchImpl, dir, delayMs: 0 });
    expect(r).toMatchObject({ teams: { known: 2, saved: 1 }, players: { known: 1, saved: 1 } });
    const index = readMediaIndex(dir)!;
    expect(index.teams).toEqual({ t1: "t1.png" });
    // 選手取最新年份的照片（2026，非 2018）。
    expect(index.players).toEqual({ faker: "faker.png" });
    expect(fetched.some((u) => u.includes("2026"))).toBe(true);
    // 隊伍 Logo 優先用只有圖示的 square 版，不用帶隊名的 profile 版。
    expect(fetched.some((u) => u.includes(encodeURIComponent("T1logo square.png")))).toBe(true);
    expect(fetched.some((u) => u.includes("profile"))).toBe(false);
    expect(readFileSync(path.join(dir, "teams", "t1.png"))).toEqual(Buffer.from(PNG));

    // 已下載的不重抓。
    fetched.length = 0;
    await syncMedia({ db: setup(), client, fetchImpl, dir, delayMs: 0 });
    expect(fetched).toEqual([]);
  });

  it("keeps the previous index entries and tolerates download failures", async () => {
    dir = mkdtempSync(path.join(tmpdir(), "media-"));
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      path.join(dir, "index.json"),
      JSON.stringify({ meta: {}, teams: { old: "old.png" }, players: {} }),
    );
    const fetchImpl = (async () =>
      new Response("nope", { status: 404 })) as unknown as typeof fetch;
    const r = await syncMedia({ db: setup(), client, fetchImpl, dir, delayMs: 0 });
    expect(r.failed).toBe(2);
    expect(readMediaIndex(dir)!.teams).toEqual({ old: "old.png" });
  });
});

describe("sniffImageType", () => {
  it("detects the real format regardless of the URL extension", () => {
    const webp = new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ");
    expect(sniffImageType(webp)).toBe("webp");
    expect(sniffImageType(PNG)).toBe("png");
    expect(sniffImageType(JPEG)).toBe("jpg");
    expect(sniffImageType(new Uint8Array([1, 2, 3]))).toBeNull();
  });
});

describe("MEDIA_FILE", () => {
  it("only allows plain image file names", () => {
    expect(MEDIA_FILE.test("t1.png")).toBe(true);
    expect(MEDIA_FILE.test("../app.sqlite")).toBe(false);
    expect(MEDIA_FILE.test("a/b.png")).toBe(false);
    expect(MEDIA_FILE.test("x.json")).toBe(false);
  });
});

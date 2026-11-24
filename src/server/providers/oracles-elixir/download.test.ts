import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  findOracleFileId,
  isOracleCsvHeader,
  OracleDownloadError,
  oracleFileName,
  syncOracleCsv,
} from "./download";

const HEADER = "gameid,side,position,golddiffat15,csdiffat15,xpdiffat15\n";
const CSV = `${HEADER}G1,Blue,mid,1,2,3\n`;
const FOLDER = (year: number) =>
  `<div id="entry-OLD"><div class="flip-entry-title">2025_LoL_esports_match_data_from_OraclesElixir.csv</div></div>
   <div id="entry-NEW_id-1"><div class="flip-entry-title">${oracleFileName(year)}</div></div>`;

let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "oe-sync-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

/** 模擬 Drive：資料夾頁、範圍請求、整份下載。 */
const drive =
  (body: string, full: () => Response = () => new Response(body), calls: string[] = []) =>
  async (url: string | URL | Request, init?: RequestInit) => {
    const u = String(url);
    if (u.includes("embeddedfolderview")) return new Response(FOLDER(2026));
    const ranged = new Headers(init?.headers).has("Range");
    calls.push(ranged ? "probe" : "full");
    if (ranged)
      return new Response(body.slice(0, 4096), {
        status: 206,
        headers: {
          "content-type": "application/octet-stream",
          "content-range": `bytes 0-${body.length - 1}/${body.length}`,
        },
      });
    return full();
  };
const run = (fetchImpl: unknown) =>
  syncOracleCsv({
    year: 2026,
    dir,
    fetchImpl: fetchImpl as typeof fetch,
    now: () => new Date("2026-11-06T05:00:00Z"),
  });
const file = () => path.join(dir, oracleFileName(2026));

describe("findOracleFileId", () => {
  it("找到該年檔案，不會配到其他年份", () => {
    expect(findOracleFileId(FOLDER(2026), 2026)).toBe("NEW_id-1");
    expect(findOracleFileId(FOLDER(2026), 2030)).toBeNull();
  });
});

describe("isOracleCsvHeader", () => {
  it("HTML 錯誤頁與缺欄位都不算", () => {
    expect(isOracleCsvHeader(HEADER)).toBe(true);
    expect(isOracleCsvHeader("<html>Quota exceeded</html>")).toBe(false);
    expect(isOracleCsvHeader("gameid,position\n")).toBe(false);
  });
});

describe("syncOracleCsv", () => {
  it("下載新檔並記錄來源與取得時間", async () => {
    await expect(run(drive(CSV))).resolves.toMatchObject({ status: "updated", size: CSV.length });
    expect(readFileSync(file(), "utf8")).toBe(CSV);
    expect(JSON.parse(readFileSync(path.join(dir, "2026.meta.json"), "utf8"))).toMatchObject({
      fetchedAt: "2026-11-06T05:00:00.000Z",
      basis: "personal-noncommercial",
    });
    expect(existsSync(`${file()}.tmp`)).toBe(false);
  });

  it("大小沒變就不下載整份", async () => {
    writeFileSync(file(), CSV);
    const calls: string[] = [];
    await expect(run(drive(CSV, undefined, calls))).resolves.toMatchObject({ status: "unchanged" });
    expect(calls).toEqual(["probe"]);
  });

  it("配額頁（HTML）會失敗且保留舊檔", async () => {
    writeFileSync(file(), "old");
    const quota = async (url: string | URL | Request) =>
      String(url).includes("embeddedfolderview")
        ? new Response(FOLDER(2026))
        : new Response("<html>Quota exceeded</html>", {
            status: 403,
            headers: { "content-type": "text/html" },
          });
    await expect(run(quota)).rejects.toBeInstanceOf(OracleDownloadError);
    expect(readFileSync(file(), "utf8")).toBe("old");
  });

  it("下載不完整時保留舊檔，不留暫存檔", async () => {
    writeFileSync(file(), "old");
    await expect(run(drive(CSV, () => new Response(HEADER)))).rejects.toThrow(/下載不完整/);
    expect(readFileSync(file(), "utf8")).toBe("old");
    expect(existsSync(`${file()}.tmp`)).toBe(false);
  });

  it("整份下載換成 HTML 時失敗，不取代舊檔", async () => {
    writeFileSync(file(), "old");
    const html = () => new Response("<html></html>", { headers: { "content-type": "text/html" } });
    await expect(run(drive(CSV, html))).rejects.toBeInstanceOf(OracleDownloadError);
    expect(readFileSync(file(), "utf8")).toBe("old");
  });

  it("新檔比舊檔小太多時不取代", async () => {
    writeFileSync(file(), "x".repeat(CSV.length * 2));
    await expect(run(drive(CSV))).rejects.toThrow(/小太多/);
  });
});

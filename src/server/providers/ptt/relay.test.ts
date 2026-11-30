import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { fetchArticle, fetchBoardSince, searchBoard } from "./client";
import { maxAgeMs, readPage, readWanted, relayFetch, settleWanted, writePage } from "./relay";

const INDEX = "https://www.ptt.cc/bbs/LoL/index.html";
const ARTICLE = "https://www.ptt.cc/bbs/LoL/M.1795334201.A.8C1.html";
const SEARCH1 = "https://www.ptt.cc/bbs/LoL/search?q=Faker&page=1";
const SEARCH2 = "https://www.ptt.cc/bbs/LoL/search?q=Faker&page=2";

const listHtml = (prev: string | null) => `
  ${prev ? `<a class="btn wide" href="${prev}">&lsaquo; 上頁</a>` : ""}
  <div class="r-ent"><div class="title"><a href="/bbs/LoL/M.1795334201.A.8C1.html">[外絮] Faker 續約</a></div></div>`;
const articleHtml = `<div id="main-content" class="bbs-screen bbs-content">T1 宣布續約
--
簽名</div>
<div id="article-polling"></div>`;

let dir: string;
const at = (iso: string) => () => new Date(iso);
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), "ptt-relay-"));
});

describe("PTT 中轉", () => {
  it("頁面多舊要重抓：文章不重抓、搜尋 3 小時、列表 1 小時", () => {
    expect(maxAgeMs(ARTICLE)).toBe(Number.POSITIVE_INFINITY);
    expect(maxAgeMs(SEARCH1)).toBe(3 * 3_600_000);
    expect(maxAgeMs(INDEX)).toBe(3_600_000);
  });

  it("沒有的頁面回 503（呼叫端沿用上一份）並記進待抓清單", async () => {
    const f = relayFetch(dir, at("2026-11-30T10:00:00Z"));
    await expect(
      fetchBoardSince("LoL", "2026-11-01T00:00:00Z", { fetch: f, delayMs: 0 }),
    ).rejects.toThrow("PTT 503");
    expect(readWanted(dir)).toEqual({ [INDEX]: "2026-11-30T10:00:00.000Z" });
  });

  it("有頁面就照原樣交給解析；文章內文和直接抓時一樣", async () => {
    writePage(dir, {
      url: INDEX,
      fetchedAt: "2026-11-30T09:30:00Z",
      status: 200,
      body: listHtml(null),
    });
    writePage(dir, {
      url: ARTICLE,
      fetchedAt: "2026-11-01T00:00:00Z",
      status: 200,
      body: articleHtml,
    });
    const f = relayFetch(dir, at("2026-11-30T10:00:00Z"));
    const list = await fetchBoardSince("LoL", "2026-11-01T00:00:00Z", { fetch: f, delayMs: 0 });
    expect(list.map((i) => i.title)).toEqual(["[外絮] Faker 續約"]);
    expect(await fetchArticle(ARTICLE, f)).toBe("T1 宣布續約");
    expect(readWanted(dir)).toEqual({});
  });

  it("太舊的頁面照回，但記進待抓清單請 Mac 重抓", async () => {
    writePage(dir, {
      url: INDEX,
      fetchedAt: "2026-11-30T08:00:00Z",
      status: 200,
      body: listHtml(null),
    });
    const f = relayFetch(dir, at("2026-11-30T10:00:00Z"));
    await fetchBoardSince("LoL", "2026-11-01T00:00:00Z", { fetch: f, delayMs: 0 });
    expect(Object.keys(readWanted(dir))).toEqual([INDEX]);
  });

  it("搜尋第 2 頁是 404 時照原本的規則當作沒有更多結果", async () => {
    writePage(dir, {
      url: SEARCH1,
      fetchedAt: "2026-11-30T09:00:00Z",
      status: 200,
      body: listHtml("/bbs/LoL/search?page=2&q=Faker"),
    });
    writePage(dir, { url: SEARCH2, fetchedAt: "2026-11-30T09:00:00Z", status: 404, body: "" });
    const f = relayFetch(dir, at("2026-11-30T10:00:00Z"));
    expect(await searchBoard("LoL", "Faker", { fetch: f, delayMs: 0 })).toHaveLength(1);
  });

  it("拉下新頁面後，已補上的從待抓清單移除", async () => {
    await relayFetch(dir, at("2026-11-30T10:00:00Z"))(ARTICLE);
    await relayFetch(dir, at("2026-11-30T10:00:00Z"))(SEARCH1);
    writePage(dir, {
      url: ARTICLE,
      fetchedAt: "2026-11-30T10:05:00Z",
      status: 200,
      body: articleHtml,
    });
    // 搜尋頁是要求之前抓的舊版，仍要重抓。
    writePage(dir, { url: SEARCH1, fetchedAt: "2026-11-30T05:00:00Z", status: 200, body: "" });
    expect(settleWanted(dir)).toBe(1);
    expect(Object.keys(readWanted(dir))).toEqual([SEARCH1]);
  });

  it("檔名雜湊碰撞或網址不符時不誤用別頁", () => {
    writePage(dir, { url: ARTICLE, fetchedAt: "2026-11-30T10:05:00Z", status: 200, body: "x" });
    expect(readPage(dir, ARTICLE)?.body).toBe("x");
    expect(readPage(dir, SEARCH1)).toBeNull();
  });
});

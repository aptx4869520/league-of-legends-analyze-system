import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { forumPageUrl, parseHupuForumPage } from "@/server/providers/hupu/forum";
import { beijingToIso, parseHupuNews, type HupuNewsItem } from "@/server/providers/hupu/news";
import { HupuNewsService, isOffTopic, mentions, mergeNews } from "./hupu-news-service";

const raw = (nid: number, title: string) => ({
  nid: String(nid),
  title,
  img: "http://i3.hoopchina.com.cn/a.png",
  link: `https://m.hupu.com/bbs/${nid + 1000}`,
  publishTime: "2026-11-05 08:28:00",
  lights: 50,
  replies: 3,
});

describe("hupu news", () => {
  it("北京時間轉 ISO，連結改桌面版論壇帖，縮圖改 https", () => {
    expect(beijingToIso("2026-11-05 08:28:00")).toBe("2026-11-05T00:28:00.000Z");
    const [n] = parseHupuNews({ result: { news: [raw(1, " GEN 3-0 LYON ")] } });
    expect(n).toMatchObject({
      id: "1",
      title: "GEN 3-0 LYON",
      link: "https://bbs.hupu.com/1001.html",
      image: "https://i3.hoopchina.com.cn/a.png",
    });
  });

  it("英文名緊貼中文字也比對得到，但不會比對到單字的一部分", () => {
    expect(mentions("Chovy操刀岩雀发挥出色", ["Chovy"])).toBe(true);
    expect(mentions("GEN横扫LYON", ["gen"])).toBe(true);
    expect(mentions("GENERAL 新闻", ["GEN"])).toBe(false);
    expect(mentions("京东战胜对手", ["JDG", "京东"])).toBe(true);
    expect(mentions("任何标题", ["T"])).toBe(false);
  });

  it("聯盟股（虎撲站內遊戲）的帖子不算新聞，簡繁都排除", () => {
    expect(isOffTopic("联盟股每日涨跌TOP3：Kiin暴涨64.5")).toBe(true);
    expect(isOffTopic("最新聯盟股累計帶賺榜")).toBe(true);
    expect(isOffTopic("Kiin赛后采访：这场我们准备得很充分")).toBe(false);
  });

  it("合併依 ID 去重、新的在前", () => {
    const a = parseHupuNews({ result: { news: [raw(2, "b"), raw(1, "a")] } });
    const b = parseHupuNews({ result: { news: [raw(3, "c"), raw(2, "b2")] } });
    expect(mergeNews(a, b).map((i: HupuNewsItem) => `${i.id}${i.title}`)).toEqual([
      "3c",
      "2b2",
      "1a",
    ]);
  });

  it("累積存快照；之後連不上時沿用並標示", async () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), "hupu-news-")), "news.json");
    let t = Date.parse("2026-11-05T01:00:00Z");
    const ok = async () => Response.json({ result: { news: [raw(1, "Chovy 发挥出色")] } });
    const s1 = new HupuNewsService({ file, fetchImpl: ok, now: () => new Date(t) });
    expect((await s1.news(["Chovy"]))?.items).toHaveLength(1);
    t += 60 * 60_000;
    const down = async (): Promise<Response> => {
      throw new TypeError("fetch failed");
    };
    const s2 = new HupuNewsService({ file, fetchImpl: down, now: () => new Date(t) });
    const first = await s2.news(["Chovy"]);
    expect(first?.items).toHaveLength(1);
    await new Promise((r) => setTimeout(r, 0));
    expect((await s2.news(["Chovy"]))?.stale).toBe(true);
  });

  it("論壇最新发布頁：只取官方新聞帖、去掉前綴，回報最早發文時間", () => {
    const html = forumHtml([
      thread(643646968, "[流言板]Chovy赛后采访：今年不一样", Date.parse("2026-11-05T03:00:00Z")),
      thread(643593260, "都说faker {不缺} 冠军", Date.parse("2026-11-04T10:00:00Z"), "网友"),
    ]);
    const page = parseHupuForumPage(html);
    expect(page.news).toEqual([
      expect.objectContaining({
        id: "bbs-643646968",
        tid: "643646968",
        title: "Chovy赛后采访：今年不一样",
        link: "https://bbs.hupu.com/643646968.html",
        publishedAt: "2026-11-05T03:00:00.000Z",
        image: null,
      }),
    ]);
    expect(page.oldest).toBe("2026-11-04T10:00:00.000Z");
    expect(() => parseHupuForumPage("<html></html>")).toThrow();
  });

  it("新聞介面與論壇是同一帖時以帖子編號去重，保留有縮圖的版本", () => {
    const [api] = parseHupuNews({ result: { news: [raw(1, "Chovy 发挥出色")] } });
    const bbs: HupuNewsItem = { ...api, id: "bbs-1001", image: null, title: "Chovy 发挥出色" };
    const merged = mergeNews([api], [bbs]);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ id: "1", image: "https://i3.hoopchina.com.cn/a.png" });
  });

  it("最新 35 則接不上快照時從論壇往回補，接上就停", async () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), "hupu-news-")), "news.json");
    const t = Date.parse("2026-11-05T05:00:00Z");
    const pages: number[] = [];
    // 新聞介面只有 04:00 之後的；快照最新一則是 01:00，中間要靠論壇補。
    const fetchImpl = async (url: string) => {
      if (url.includes("newsList")) {
        return Response.json({
          result: { news: [{ ...raw(9, "T1 新闻"), publishTime: "2026-11-05 12:00:00" }] },
        });
      }
      const page = url === forumPageUrl(1) ? 1 : Number(url.split("-").pop());
      pages.push(page);
      const at = Date.parse("2026-11-05T04:00:00Z") - page * 60 * 60_000;
      return new Response(forumHtml([thread(5000 - page, `[流言板]Faker 第${page}页`, at)]));
    };
    const s = new HupuNewsService({ file, fetchImpl, now: () => new Date(t), pageDelay: 0 });
    // 先放一份已補過歷史、最新為 01:00 的快照。
    (s as unknown as { snapshot: unknown }).snapshot = {
      meta: {
        source: "hupu",
        basis: "personal-noncommercial",
        fetchedAt: "2026-11-05T01:00:00Z",
        historyBackfilled: true,
      },
      items: [
        {
          ...parseHupuNews({ result: { news: [raw(1, "旧 Faker")] } })[0],
          publishedAt: "2026-11-05T01:00:00.000Z",
        },
      ],
    };
    (s as unknown as { at: number }).at = Date.parse("2026-11-05T01:00:00Z");
    await s.news(["Faker"]);
    await s.backfill("2026-11-05T01:00:00.000Z");
    // 第 3 頁最早 01:00，已接上快照 → 停。
    expect(pages.slice(0, 3)).toEqual([1, 2, 3]);
    expect(Math.max(...pages)).toBe(3);
    const titles = (await s.news(["Faker"]))?.items.map((i) => i.title);
    expect(titles).toEqual(["Faker 第1页", "Faker 第2页", "Faker 第3页", "旧 Faker"]);
  });
});

function thread(tid: number, title: string, createdAt: number, author = "虎扑游戏电竞资讯") {
  return {
    tid: String(tid),
    title,
    cover: "",
    createdAt,
    lights: 1,
    replies: 2,
    author: { puname: author },
  };
}

function forumHtml(list: ReturnType<typeof thread>[]) {
  const threads = { count: 1000, size: 50, current: 1, total: 20, list };
  return `<script>window.__X__={"topic":{"name":"英雄联盟"},"threads":${JSON.stringify(threads)},"other":{}}</script>`;
}

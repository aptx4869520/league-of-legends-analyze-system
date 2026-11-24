import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parseNewsRss } from "@/server/providers/google-news/client";
import { TeamNewsService, aboutTeam, filterTeamNews, newsQuery } from "./team-news-service";

const item = (title: string, date: string, source = "Sheep Esports") =>
  `<item><title>${title} - ${source}</title><link>https://news.google.com/rss/articles/${encodeURIComponent(title)}</link><pubDate>${date}</pubDate><source url="https://www.sheepesports.com">${source}</source></item>`;
const RSS = `<?xml version="1.0"?><rss><channel>${[
  item("Worlds 2026: Playoffs Quarterfinals draw", "Tue, 03 Nov 2026 10:00:00 GMT"),
  item("Sources: TenZ set to join T1&#39;s VCT roster", "Wed, 04 Nov 2026 10:00:00 GMT"),
  item(
    "Sheep Esports: Your Top Destination for Esports News and Leaks",
    "Wed, 04 Nov 2026 09:00:00 GMT",
  ),
  item("T1 Peyz: &quot;This is my moment&quot;", "Thu, 22 Oct 2026 10:00:00 GMT"),
  item("T1 wins again", "Thu, 22 Oct 2026 10:00:00 GMT", "Other Site"),
].join("")}</channel></rss>`;

let dir: string | null = null;
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = null;
});

describe("parseNewsRss", () => {
  it("strips the source suffix, decodes entities and parses dates", () => {
    const items = parseNewsRss(RSS);
    expect(items).toHaveLength(5);
    expect(items[3]).toMatchObject({
      title: 'T1 Peyz: "This is my moment"',
      source: "Sheep Esports",
      publishedAt: "2026-10-22T10:00:00.000Z",
    });
  });
});

describe("filterTeamNews", () => {
  it("keeps only Sheep LoL articles, newest first", () => {
    expect(filterTeamNews(parseNewsRss(RSS)).map((i) => i.title)).toEqual([
      "Worlds 2026: Playoffs Quarterfinals draw",
      'T1 Peyz: "This is my moment"',
    ]);
  });

  it("builds a site-restricted query that excludes other games", () => {
    expect(newsQuery({ name: "T1" })).toBe('site:sheepesports.com "T1" -VCT');
  });
});

describe("aboutTeam", () => {
  it("keeps titles that mention the team or a current player as a whole word", () => {
    const items = parseNewsRss(RSS);
    expect(aboutTeam(items, ["T1", "Peyz"]).map((i) => i.title)).toEqual([
      "Sources: TenZ set to join T1's VCT roster",
      'T1 Peyz: "This is my moment"',
      "T1 wins again",
    ]);
    // 「T1」不會比對到「T10」之類較長的詞。
    expect(aboutTeam([{ ...items[0], title: "T10 roster" }], ["T1"])).toEqual([]);
  });
});

describe("TeamNewsService", () => {
  it("caches results and falls back to the snapshot when the feed fails", async () => {
    dir = mkdtempSync(path.join(tmpdir(), "news-"));
    let calls = 0;
    let fail = false;
    let t = Date.parse("2026-11-04T12:00:00Z");
    const service = new TeamNewsService({
      cacheDir: dir,
      now: () => new Date(t),
      fetchImpl: (async () => {
        calls++;
        if (fail) throw new Error("offline");
        return new Response(RSS);
      }) as never,
    });
    const team = { id: "t1", name: "T1" };
    // 標題沒提到 T1 的世界賽綜合文章會被篩掉。
    expect((await service.news(team))?.items.map((i) => i.title)).toEqual([
      'T1 Peyz: "This is my moment"',
    ]);
    await service.news(team);
    expect(calls).toBe(1);

    // 重新啟動、連不上：沿用快照。
    fail = true;
    t += 2 * 3_600_000;
    const restarted = new TeamNewsService({
      cacheDir: dir,
      now: () => new Date(t),
      fetchImpl: (async () => {
        throw new Error("offline");
      }) as never,
    });
    const r = await restarted.news(team, ["T1", "Worlds"]);
    expect(r?.items).toHaveLength(2);
  });
});

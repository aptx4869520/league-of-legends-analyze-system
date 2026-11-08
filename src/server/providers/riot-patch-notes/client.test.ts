import { describe, expect, it } from "vitest";
import { parseChange, parsePatchList, parsePatchNote } from "./client";

const DD = "https://am-a.akamaihd.net/image?f=https://ddragon.leagueoflegends.com/cdn/16.18.1/img";
const CMS = "https://cmsassets.rgpub.io/sanity/images/x";
const HTML = `
<meta property="og:image" content="${CMS}/hero-1920x1080.jpg?accountingTag=LoL?w=1200&amp;h=630"/>
<h2>版本概要</h2><p><img src="${CMS}/overview-1920x1080.png"></p>
<h2>英雄</h2></header>
<p><a href="#"><img src="${DD}/champion/Darius.png"></a></p>
<div><h3><a href="#">達瑞斯</a></h3><blockquote><p>稍微增強他。</p></blockquote><hr>
<h4><img src="${DD}/spell/DariusCleave.png">毀滅風暴（Q）</h4>
<ul><li><strong>冷卻時間</strong>：9 / 8 / 7 / 6 / 5秒 ⇒ <strong>9 / 8 / 7 / 6 / 4秒</strong></li></ul></div>
<p><a href="#"><img src="${DD}/champion/LeeSin.png"></a></p>
<div><h3><a href="#">李星</a></h3><h4>狂風暴雨（E）</h4>
<ul><li><strong>錯誤修正</strong>：敵人遭命中後若進入隱形，不會再現形。</li></ul></div>
<h2>道具</h2></header>
<p><img src="${DD}/item/6621.png"></p><div><h3><a href="#">破曉之核</a></h3>
<ul><li><strong>魔攻</strong>：10 ⇒ <strong>15</strong></li></ul></div>
<h2>符文</h2><p><img src="${CMS}/fleet.png"></p><h3>瞬疾步法</h3><blockquote>強調對線抗壓。</blockquote>
<li>治療：10-130 ⇒ 15-160</li>
<h2>系統</h2><h4>藍Buff</h4><blockquote>多一點爭奪理由。</blockquote><li>技能加速：10 ⇒ 10 / 15 / 20</li><li>
<h4>打野夥伴</h4><li>每次普攻傷害：20 - 150 ⇒ 25 - 160</li>
<h2>經典模式</h2>
<script>{"datePublished":"2026-10-20T18:00:00.000Z"}</script>`;

describe("parsePatchList", () => {
  it("extracts versions newest first without duplicates", () => {
    const html = [20, 21, 21, 9]
      .map((n) => `<a href="/zh-tw/news/game-updates/league-of-legends-patch-26-${n}-notes">`)
      .join("");
    expect(parsePatchList(html).map((p) => p.version)).toEqual(["26.21", "26.20", "26.9"]);
  });
});

describe("parseChange", () => {
  it("splits label, before and after", () => {
    expect(parseChange("<strong>生命</strong>：630 ⇒ <strong>610</strong>")).toEqual({
      label: "生命",
      before: "630",
      after: "610",
    });
  });
});

describe("parsePatchNote", () => {
  const n = parsePatchNote(HTML, { version: "26.21", url: "u" });

  it("parses champions with commentary, ability groups and Data Dragon keys", () => {
    expect(n.publishedAt).toBe("2026-10-20T18:00:00.000Z");
    expect(n.champions.map((c) => [c.name, c.key])).toEqual([
      ["達瑞斯", "Darius"],
      ["李星", "LeeSin"],
    ]);
    expect(n.champions[0]).toMatchObject({
      summary: "稍微增強他。",
      groups: [
        {
          title: "毀滅風暴（Q）",
          changes: [
            { label: "冷卻時間", before: "9 / 8 / 7 / 6 / 5秒", after: "9 / 8 / 7 / 6 / 4秒" },
          ],
        },
      ],
    });
    // 沒有「⇒」的說明句：before 為 null。
    expect(n.champions[1].groups[0].changes[0]).toMatchObject({ before: null });
  });

  it("extracts the hero image without crop parameters and the overview image", () => {
    expect(n.heroImage).toBe(`${CMS}/hero-1920x1080.jpg`);
    expect(n.overviewImage).toBe(`${CMS}/overview-1920x1080.png`);
  });

  it("parses runes by h3 and system changes by h4", () => {
    expect(n.others).toMatchObject([
      {
        kind: "rune",
        name: "瞬疾步法",
        image: `${CMS}/fleet.png`,
        key: null,
        summary: "強調對線抗壓。",
      },
      {
        kind: "system",
        name: "藍Buff",
        image: null,
        groups: [{ changes: [{ label: "技能加速" }] }],
      },
      { kind: "system", name: "打野夥伴", groups: [{ changes: [{ before: "20 - 150" }] }] },
    ]);
  });

  it("parses items without ability groups", () => {
    expect(n.items[0]).toMatchObject({
      name: "破曉之核",
      key: "6621",
      groups: [{ title: null, changes: [{ label: "魔攻", before: "10", after: "15" }] }],
    });
  });
});

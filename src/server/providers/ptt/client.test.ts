import { describe, expect, it } from "vitest";
import { parseArticle, parseIndex, pttTime } from "./client";

describe("PTT 解析", () => {
  it("文章 ID 換算發文時間", () => {
    expect(pttTime("M.1795334201.A.8C1")).toBe("2026-11-22T07:56:41.000Z");
    expect(pttTime("bad")).toBeNull();
  });

  it("列表頁：取文章與上頁連結，置底公告不算", () => {
    const html = `
      <div class="btn-group btn-group-paging"><a class="btn wide" href="/bbs/LoL/index100.html">&lsaquo; 上頁</a></div>
      <div class="r-ent"><div class="title">
        <a href="/bbs/LoL/M.1795334201.A.8C1.html">[閒聊] AL在跟WE談Monki的轉會</a></div></div>
      <div class="r-ent"><div class="title">(本文已被刪除)</div></div>
      <div class="r-list-sep"></div>
      <div class="r-ent"><div class="title">
        <a href="/bbs/LoL/M.1700000000.A.AAA.html">[公告] 板規</a></div></div>`;
    const { items, prev } = parseIndex(html);
    expect(items.map((i) => i.title)).toEqual(["[閒聊] AL在跟WE談Monki的轉會"]);
    expect(items[0].url).toBe("https://www.ptt.cc/bbs/LoL/M.1795334201.A.8C1.html");
    expect(prev).toBe("https://www.ptt.cc/bbs/LoL/index100.html");
  });

  it("文章：去掉標頭、圖片連結、推文與簽名檔", () => {
    const html = `<div id="main-content" class="bbs-screen bbs-content"><div class="article-metaline"><span class="article-meta-tag">作者</span><span class="article-meta-value">someone</span></div><div class="article-metaline-right"><span class="article-meta-tag">看板</span><span class="article-meta-value">LoL</span></div>
https://i.mopix.cc/AHC3nt.jpg

說是AL跟WE還在談轉會費

--
<span class="f2">※ 發信站: 批踢踢實業坊(ptt.cc)</span>
<div class="push"><span>推</span><span>好</span></div></div>
    <div id="article-polling"></div>`;
    expect(parseArticle(html)).toBe("說是AL跟WE還在談轉會費");
  });
});

import { describe, expect, it } from "vitest";
import { nextFolded, parseFolded } from "./section-fold";

describe("parseFolded", () => {
  it("讀回收起來的區塊", () => {
    expect(parseFolded('["Gold Diff","Draft"]')).toEqual(["Gold Diff", "Draft"]);
  });

  it("紀錄壞掉時當作全部展開", () => {
    expect(parseFolded("not json")).toEqual([]);
    expect(parseFolded('{"a":1}')).toEqual([]);
    expect(parseFolded('["Draft",1,null]')).toEqual(["Draft"]);
  });
});

describe("nextFolded", () => {
  it("沒收的收起來，收了的打開", () => {
    expect(nextFolded(["Draft"], "Gold Diff")).toEqual(["Draft", "Gold Diff"]);
    expect(nextFolded(["Draft", "Gold Diff"], "Draft")).toEqual(["Gold Diff"]);
  });
});

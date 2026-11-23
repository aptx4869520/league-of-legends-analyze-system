import { describe, expect, it } from "vitest";
import { splitDecimals } from "./decimal-parts";

const show = (t: string) =>
  splitDecimals(t)
    ?.map((p) => (p.frac ? `[${p.text}]` : p.text))
    .join("") ?? null;

describe("splitDecimals", () => {
  it("只把小數點後的數字切出來", () => {
    expect(show("8.9")).toBe("8.[9]");
    expect(show("61.3%")).toBe("61.[3]%");
    expect(show("KDA 3.28 · 61.3%")).toBe("KDA 3.[28] · 61.[3]%");
    expect(show("−3.2")).toBe("−3.[2]");
    expect(show("+11.7")).toBe("+11.[7]");
  });

  it("沒有小數、版本號與多段數字不處理", () => {
    expect(show("155 Games")).toBeNull();
    expect(show("v16.23")).toBeNull();
    expect(show("Patch 16.23.1")).toBeNull();
    expect(show("1.2.3")).toBeNull();
    expect(show("句號。")).toBeNull();
    expect(show("Hello.")).toBeNull();
    // 前一個文字節點以 v 結尾（JSX 的 v{version}）。
    expect(splitDecimals("16.23", "v")).toBeNull();
    expect(splitDecimals("16.23", " ")).not.toBeNull();
  });
});

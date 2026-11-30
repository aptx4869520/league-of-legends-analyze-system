import { describe, expect, it } from "vitest";
import { filterMentions, pttTag } from "./ptt-search-service";

const item = (title: string, id = title) => ({ id, title, url: "", at: "2026-11-20T00:00:00Z" });

describe("ptt search filter", () => {
  it("分類標籤：回文與沒有標籤的回 null", () => {
    expect(pttTag("[閒聊] Faker 的阿卡莉")).toBe("閒聊");
    expect(pttTag("Re: [閒聊] 誰會是冠軍")).toBeNull();
    expect(pttTag("Fw: [情報] xxx")).toBeNull();
    expect(pttTag("沒有標籤的標題")).toBeNull();
  });

  it("只留比賽相關分類、標題要提到關鍵字（英數看邊界）、去重", () => {
    const out = filterMentions(
      [
        item("[賽後] T1 vs GEN"),
        item("[問題] T1 會奪冠嗎"),
        item("[Live] 2026 LCK"),
        item("Re: [閒聊] T1 的下路"),
        item("[閒聊] T10 戰隊"),
        item("[外絮] T1 Welcome Roach"),
        item("[外絮] T1 Welcome Roach"),
      ],
      ["T1"],
    );
    expect(out.map((i) => i.title)).toEqual(["[賽後] T1 vs GEN", "[外絮] T1 Welcome Roach"]);
  });
});

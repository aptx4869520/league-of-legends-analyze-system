import { describe, expect, it } from "vitest";
import {
  classifyStatus,
  markConfirmed,
  matchEntities,
  mergeNews,
  tweetTitle,
  type TransferNewsItem,
} from "./transfer-news";

const item = (p: Partial<TransferNewsItem>): TransferNewsItem => ({
  id: "x:1",
  source: "x",
  sourceName: "@Sheep_Esports",
  url: "https://x.com/1",
  at: "2026-11-19T10:00:00.000Z",
  title: "",
  text: "",
  lang: "en",
  status: "rumor",
  players: [],
  teams: [],
  ...p,
});

describe("classifyStatus", () => {
  it("X：[SOURCES] 是傳聞、OFFICIAL 是官方、否認是謠言", () => {
    expect(classifyStatus("x", "[SOURCES] Zeus is set to join T1")).toBe("rumor");
    expect(classifyStatus("x", "OFFICIAL: Delight joins Dplus KIA")).toBe("official");
    expect(classifyStatus("x", "KT deny reports that Bdd is leaving")).toBe("denied");
    expect(classifyStatus("sheep", "Fnatic completed roster for LEC 2027")).toBe("official");
    expect(
      classifyStatus("sheep", "Life and S0NSTAR join Hanwha Life Esports coaching staff"),
    ).toBe("official");
    expect(classifyStatus("sheep", "Nongshim RedForce extend Kingen until 2028")).toBe("official");
  });
  it("PTT：官宣是官方、證實／敲定是證實、闢謠是謠言、其他是傳聞", () => {
    expect(classifyStatus("ptt", "[外絮] DK 官宣 Delight 加入")).toBe("official");
    expect(classifyStatus("ptt", "[外絮] DK Thank you Career")).toBe("official");
    expect(classifyStatus("ptt", "[情報] DK X(ShowMaker/Smash/cvMax續約)")).toBe("official");
    expect(classifyStatus("ptt", "[閒聊] 韓媒證實 Kanavi 加盟 DK")).toBe("confirmed");
    expect(classifyStatus("ptt", "[閒聊] KT 闢謠 Bdd 離隊")).toBe("denied");
    expect(classifyStatus("ptt", "[閒聊] AL 在跟 WE 談 Monki 的轉會")).toBe("rumor");
  });
});

describe("matchEntities", () => {
  const dict = [
    { kind: "player" as const, id: "p-zeus", keys: ["Zeus"] },
    { kind: "player" as const, id: "p-doran", keys: ["Doran"] },
    { kind: "team" as const, id: "t-t1", keys: ["T1"] },
    { kind: "team" as const, id: "t-dk", keys: ["DK", "Dplus KIA"] },
  ];
  it("英文名不分大小寫、短代碼要大小寫相同、不吃到其他字的一部分", () => {
    expect(matchEntities("zeus 回鍋 T1，Doran 去 DK", dict)).toEqual({
      players: ["p-zeus", "p-doran"],
      teams: ["t-t1", "t-dk"],
    });
    expect(matchEntities("Zeusxx 和 dk 不算、Dplus Kia 算", dict)).toEqual({
      players: [],
      teams: ["t-dk"],
    });
  });
  it("英文來源選手名要大小寫相同（全大寫也算），隊名不受影響", () => {
    const d = [
      { kind: "player" as const, id: "p-leave", keys: ["Leave"] },
      { kind: "player" as const, id: "p-zeus", keys: ["Zeus"] },
      { kind: "team" as const, id: "t-tl", keys: ["Team Liquid"] },
    ];
    expect(
      matchEntities("CoreJJ set to leave team liquid; ZEUS stays", d, { caseSensitive: true }),
    ).toEqual({ players: ["p-zeus"], teams: ["t-tl"] });
  });
});

describe("markConfirmed", () => {
  it("消息日期之後官方確認同一選手加入提到的隊伍時改為證實", () => {
    const rumor = item({ players: ["p-zeus"], teams: ["t-t1"] });
    const [a] = markConfirmed(
      [rumor],
      [{ playerId: "p-zeus", teamId: "t-t1", date: "2026-11-20" }],
    );
    expect(a.status).toBe("confirmed");
    expect(a.confirmedBy?.teamId).toBe("t-t1");
    // 官方異動早於消息、或隊伍不同：不改。
    const [b] = markConfirmed(
      [rumor],
      [{ playerId: "p-zeus", teamId: "t-t1", date: "2026-11-01" }],
    );
    expect(b.status).toBe("rumor");
    const [c] = markConfirmed(
      [rumor],
      [{ playerId: "p-zeus", teamId: "t-dk", date: "2026-11-20" }],
    );
    expect(c.status).toBe("rumor");
    // 官方異動和消息同一天（多半是公布後的討論）：不改。
    const [d] = markConfirmed(
      [rumor],
      [{ playerId: "p-zeus", teamId: "t-t1", date: "2026-11-19" }],
    );
    expect(d.status).toBe("rumor");
  });
});

describe("mergeNews／tweetTitle", () => {
  it("同 ID 以新的為準並依時間新到舊", () => {
    const old = item({ id: "a", at: "2026-11-01T00:00:00Z", status: "rumor" });
    const merged = mergeNews(
      [old],
      [
        item({ id: "a", at: "2026-11-01T00:00:00Z", status: "confirmed" }),
        item({ id: "b", at: "2026-11-02T00:00:00Z" }),
      ],
    );
    expect(merged.map((i) => [i.id, i.status])).toEqual([
      ["b", "rumor"],
      ["a", "confirmed"],
    ]);
  });
  it("推文標題取第一行、去掉網址", () => {
    expect(tweetTitle("[SOURCES] Zeus to T1\n\nMore https://t.co/x")).toBe("[SOURCES] Zeus to T1");
  });
});

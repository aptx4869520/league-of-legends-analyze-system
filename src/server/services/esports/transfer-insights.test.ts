import { describe, expect, it } from "vitest";
import {
  categorize,
  freeAgentKind,
  mentionsAsSubject,
  sortFreeAgents,
  tenureOf,
  type FreeAgent,
} from "./transfer-insights";
import type { TransferRow } from "./transfers-service";

const person = (name: string, playerId: string | null = null) => ({ name, playerId });
const row = (p: Partial<TransferRow>): TransferRow =>
  ({
    role: "mid",
    prev: null,
    next: null,
    status: "unknown",
    rumors: [],
    contractEnd: null,
    expiredContract: null,
    out: { kind: "unknown", team: null, contractEnd: null, rumors: [] },
    released: null,
    from: null,
    ...p,
  }) as TransferRow;

describe("轉會分類", () => {
  const none = () => false;
  it("新加入、續留、離隊、未宣布各歸一類", () => {
    expect(categorize(row({ prev: person("A"), next: person("B"), status: "new" }), none)).toEqual([
      "new",
    ]);
    expect(
      categorize(row({ prev: person("A"), next: person("A"), status: "renewed" }), none),
    ).toEqual(["stay"]);
    expect(categorize(row({ prev: person("A"), status: "left" }), none)).toEqual(["left"]);
    expect(categorize(row({ prev: person("A") }), none)).toEqual(["pending"]);
  });
  it("Leaguepedia 傳言或消息提到選手時另外標傳聞", () => {
    expect(
      categorize(
        row({ prev: person("A"), rumors: [{ name: "B", team: "X", date: "", site: "" }] }),
        none,
      ),
    ).toEqual(["pending", "rumor"]);
    expect(categorize(row({ prev: person("A", "p-a") }), (id) => id === "p-a")).toEqual([
      "pending",
      "rumor",
    ]);
  });
});

describe("自由球員", () => {
  it("確定離隊或位置被補上為 fa、沒有消息為 pending、留隊或加入他隊不算", () => {
    expect(freeAgentKind(row({ prev: person("A"), status: "left" }))).toBe("fa");
    expect(freeAgentKind(row({ prev: person("A"), next: person("B"), status: "new" }))).toBe("fa");
    expect(freeAgentKind(row({ prev: person("A") }))).toBe("pending");
    expect(
      freeAgentKind(
        row({
          prev: person("A"),
          out: { kind: "joined", team: "X", contractEnd: null, rumors: [] },
        }),
      ),
    ).toBeNull();
    expect(
      freeAgentKind(
        row({
          prev: person("A"),
          out: { kind: "stay", team: null, contractEnd: "2027-11-01", rumors: [] },
        }),
      ),
    ).toBeNull();
  });
  it("依位置再依評分排序，同一人兩隊只留確定離隊那筆", () => {
    const fa = (p: Partial<FreeAgent>): FreeAgent => ({
      key: p.name ?? "",
      kind: "pending",
      name: "",
      playerId: null,
      role: "top",
      league: "lck",
      teamId: "t",
      teamName: "T",
      score: null,
      rumorTeams: [],
      rumorNews: 0,
      card: null,
      ...p,
    });
    const out = sortFreeAgents([
      fa({ name: "M", role: "mid", score: 90 }),
      fa({ name: "T1", playerId: "p1", score: 50 }),
      fa({ name: "T2", score: 80 }),
      fa({ name: "T1", playerId: "p1", score: 50, kind: "fa", teamId: "u" }),
    ]);
    expect(out.map((x) => `${x.name}:${x.kind}`)).toEqual(["T2:pending", "T1:fa", "M:pending"]);
  });
});

describe("效力期間", () => {
  const span = (teamId: string, first: string, last: string) => ({ teamId, first, last });
  it("取在這隊最近一段連續效力：中間去過別隊就從回來那年算", () => {
    const spans = [
      span("a", "2019-02-01", "2019-10-01"),
      span("b", "2020-01-10", "2020-09-01"),
      span("a", "2021-01-15", "2021-11-01"),
      span("a", "2022-01-15", "2022-11-20"),
    ];
    expect(tenureOf(spans, "a")).toEqual({
      from: "2021-01",
      to: "2022-11",
      months: 22,
      open: true,
      capped: false,
    });
    // 已離開的隊伍：open 為 false。
    expect(tenureOf(spans, "b")?.open).toBe(false);
    expect(tenureOf(spans, "c")).toBeNull();
  });
  it("從資料最早那年就在隊上的標為 capped（實際可能更早）", () => {
    expect(tenureOf([span("a", "2015-05-07", "2015-10-31")], "a")?.capped).toBe(true);
  });
  it("被截斷的效力期間用出道日補回起點（Faker 2013 出道、本機資料 2015 起）", () => {
    const spans = [span("a", "2015-05-07", "2026-11-01")];
    expect(tenureOf(spans, "a", "2013-04-03")).toMatchObject({
      from: "2013-04",
      months: 162,
      capped: false,
    });
    // 中途才加入的隊伍不受出道日影響。
    const moved = [span("b", "2015-05-07", "2016-10-01"), span("a", "2017-01-10", "2026-11-01")];
    expect(tenureOf(moved, "a", "2013-04-03")?.from).toBe("2017-01");
    // 出道日不早於資料起點：照原本的起點，也不再標示可能更早。
    expect(tenureOf(spans, "a", "2015-05-07")).toMatchObject({ from: "2015-05", capped: false });
  });
});

describe("可能轉會的標題判斷", () => {
  it("講他本人的算，拿他當比喻的不算", () => {
    expect(mentionsAsSubject("[乳摸] JDG 的 AD 人選寫了 Ruler", "Ruler")).toBe(true);
    expect(mentionsAsSubject("Sources: Ruler set to join JDG", "Ruler")).toBe(true);
    expect(mentionsAsSubject("[閒聊] 乳摸 被譽為下一個Keria的Cloud加入GenG", "Keria")).toBe(false);
    expect(mentionsAsSubject("[閒聊] Faker的接班人會是誰", "Faker")).toBe(false);
    expect(mentionsAsSubject("[閒聊] T1 續約", "Ruler")).toBe(false);
  });
});

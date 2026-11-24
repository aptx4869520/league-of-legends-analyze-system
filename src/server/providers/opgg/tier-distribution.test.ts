import { describe, expect, it } from "vitest";
import { OpggBlockedError } from "./pro-gamers";
import { fetchTierDistribution, parseTierDistribution } from "./tier-distribution";

// 頁面裡的資料是 RSC 字串，引號被跳脫成 \"。
const page = (json: string) =>
  `<script>self.__next_f.push([1,"x:${json.replaceAll('"', '\\"')}"])</script>`;
const sample = page(
  '{"tierNameList":["CHALLENGER"],"groupByTierData":{"CHALLENGER":[{"tier":"CHALLENGER","division":1,"player":300,"playerPercent":"0.01","tier_info":{"tier":"challenger"}}],"GOLD":[{"tier":"GOLD","division":4,"player":1000},{"tier":"GOLD","division":1,"player":200}]}}',
);

describe("parseTierDistribution", () => {
  it("取出逐級玩家數，段位轉小寫", () => {
    expect(parseTierDistribution(sample)).toEqual([
      { tier: "challenger", division: 1, players: 300 },
      { tier: "gold", division: 4, players: 1000 },
      { tier: "gold", division: 1, players: 200 },
    ]);
  });
  it("沒有資料時回傳空陣列", () => {
    expect(parseTierDistribution("<html>captcha</html>")).toEqual([]);
  });
});

describe("fetchTierDistribution", () => {
  it("被擋或沒有資料時丟 OpggBlockedError", async () => {
    const res =
      (body: string, status = 200) =>
      async () =>
        new Response(body, { status });
    await expect(fetchTierDistribution("kr", res("", 403))).rejects.toBeInstanceOf(
      OpggBlockedError,
    );
    await expect(fetchTierDistribution("kr", res("<html></html>"))).rejects.toBeInstanceOf(
      OpggBlockedError,
    );
    await expect(fetchTierDistribution("kr", res(sample))).resolves.toHaveLength(3);
  });
});

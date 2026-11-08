import { describe, expect, it } from "vitest";
import { fetchProListHtml, OpggBlockedError, parseProList } from "./pro-gamers";

/** 模擬 OP.GG 頁面：RSC 字串裡的 JSON 再包一層跳脫。 */
const page = (team: unknown) =>
  `<script>self.__next_f.push([1,"b3:[\\"$\\",{\\"teamId\\":416,\\"team\\":${JSON.stringify(team).replace(/"/g, '\\"')}}]"])</script>`;

const GEN = {
  id: 416,
  name: "Gen.G",
  short_name: "GEN",
  members: [
    {
      nickname: "Chovy",
      position: "MID",
      authority: "PROGAMER",
      summoners: [
        { game_name: "calm down", tagline: "can" },
        { game_name: "Calm Down", tagline: "CAN" },
      ],
    },
    { nickname: "Coach", authority: "COACH", summoners: [{ game_name: "x", tagline: "1" }] },
    {
      nickname: "NoAccount",
      authority: "PROGAMER",
      summoners: [{ game_name: null, tagline: null }],
    },
  ],
};

describe("parseProList", () => {
  it("取出職業選手的 Riot ID，排除教練、沒有帳號的人與重複帳號", () => {
    expect(parseProList(page(GEN), "na")).toEqual([
      {
        platform: "na1",
        teamName: "Gen.G",
        teamShort: "GEN",
        playerName: "Chovy",
        position: "MID",
        gameName: "calm down",
        tagline: "can",
      },
    ]);
  });

  it("未知的伺服器代稱不解析", () => {
    expect(parseProList(page(GEN), "xx")).toEqual([]);
  });
});

describe("fetchProListHtml", () => {
  it("被擋（403）或沒有選手資料（人機驗證頁）時丟出 OpggBlockedError", async () => {
    await expect(
      fetchProListHtml("kr", async () => new Response("", { status: 403 })),
    ).rejects.toBeInstanceOf(OpggBlockedError);
    await expect(
      fetchProListHtml("kr", async () => new Response("<html>captcha</html>")),
    ).rejects.toBeInstanceOf(OpggBlockedError);
  });
});

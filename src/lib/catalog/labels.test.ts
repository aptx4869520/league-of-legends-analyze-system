import { matchPatchLabel, shortChampionName } from "./labels";
import { describe, expect, it } from "vitest";
import { championEnglishName } from "./labels";

describe("championEnglishName", () => {
  it("一般英雄照原樣，多字拆開", () => {
    expect(championEnglishName("Ashe")).toBe("Ashe");
    expect(championEnglishName("AurelionSol")).toBe("Aurelion Sol");
    expect(championEnglishName("TwistedFate")).toBe("Twisted Fate");
  });
  it("識別和實際名稱不同的英雄", () => {
    expect(championEnglishName("MonkeyKing")).toBe("Wukong");
    expect(championEnglishName("KSante")).toBe("K'Sante");
    expect(championEnglishName("JarvanIV")).toBe("Jarvan IV");
  });
});

describe("shortChampionName", () => {
  it("只留分隔符號前的短名，其他名字不變", () => {
    expect(shortChampionName("睿娜妲．格萊斯克")).toBe("睿娜妲");
    expect(shortChampionName("睿娜妲‧格萊斯克")).toBe("睿娜妲");
    expect(shortChampionName("奧莉安娜")).toBe("奧莉安娜");
    expect(shortChampionName("Renata Glasc")).toBe("Renata Glasc");
    expect(shortChampionName("Dr. Mundo")).toBe("Dr. Mundo");
  });
});

describe("matchPatchLabel", () => {
  it("內部編號換成官方版本名稱，只留前兩段", () => {
    expect(matchPatchLabel("16.20.1")).toBe("26.20");
    expect(matchPatchLabel("15.24")).toBe("25.24");
  });
  it("已經是官方寫法或 2024 以前的版本不變", () => {
    expect(matchPatchLabel("26.20")).toBe("26.20");
    expect(matchPatchLabel("14.5.1")).toBe("14.5");
  });
});

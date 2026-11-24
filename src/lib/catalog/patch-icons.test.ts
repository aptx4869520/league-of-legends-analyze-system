import { describe, expect, it } from "vitest";
import { mapObjectIcon, summonerSpellKey } from "./patch-icons";

describe("patch icons", () => {
  it("finds summoner spells mentioned in system changes", () => {
    expect(summonerSpellKey("傳送冷卻時間")).toBe("SummonerTeleport");
    expect(summonerSpellKey("打野夥伴")).toBe("SummonerSmite");
    expect(summonerSpellKey("藍Buff")).toBeNull();
  });

  it("maps map objects to minimap icons or role icons", () => {
    expect(mapObjectIcon("藍Buff")).toEqual({ minimap: "blue.png" });
    expect(mapObjectIcon("輔助角色任務")).toEqual({ role: "support" });
    expect(mapObjectIcon("角色任務獎勵")).toEqual({ minimap: "questicon.png" });
    expect(mapObjectIcon("ADC魔防")).toEqual({ role: "bot" });
    expect(mapObjectIcon("重播下載次數")).toBeNull();
  });
});

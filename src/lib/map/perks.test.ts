import { describe, expect, it } from "vitest";
import {
  buildPerkData,
  decodePage,
  EMPTY_PAGE,
  encodePage,
  perkIcon,
  pickSecondary,
} from "./perks";

const perk = (id: number, name = `P${id}`) => ({
  id,
  name,
  shortDesc: `${name} 短<br>第二行`,
  longDesc: `${name} 長<br><br><i>「引言」</i>`,
  iconPath: `/lol-game-data/assets/v1/perk-images/Styles/X/${id}.png`,
});

const style = (id: number, base: number, subs: number[]) => ({
  id,
  name: `S${id}`,
  tooltip: `定位${id}`,
  iconPath: `/lol-game-data/assets/v1/perk-images/Styles/${id}.png`,
  allowedSubStyles: subs,
  defaultPerks: [base + 1],
  defaultSubStyle: subs[0],
  slots: [
    { type: "kKeyStone", slotLabel: "", perks: [base + 1, base + 2] },
    { type: "kMixedRegularSplashable", slotLabel: "勇氣", perks: [base + 11, base + 12] },
    { type: "kMixedRegularSplashable", slotLabel: "傳奇", perks: [base + 21, base + 22] },
    { type: "kMixedRegularSplashable", slotLabel: "戰鬥", perks: [base + 31, base + 32] },
    { type: "kStatMod", slotLabel: "攻擊", perks: [5008, 5005] },
    { type: "kStatMod", slotLabel: "彈性", perks: [5008, 5010] },
    { type: "kStatMod", slotLabel: "防禦", perks: [5011, 5013] },
  ],
});

const styles = {
  styles: [style(8100, 8100, [8000]), style(8000, 8000, [8100]), style(9999, 9000, [])],
};
const ids = [8000, 8100].flatMap((b) => [1, 2, 11, 12, 21, 22, 31, 32].map((o) => b + o));
const perks = [...ids, 5008, 5005, 5010, 5011, 5013].map((id) => perk(id));
const data = buildPerkData(styles, perks)!;

describe("buildPerkData", () => {
  it("依用戶端順序、只留五系，基石與三層、碎片分開，說明轉成分行文字", () => {
    expect(data.styles.map((s) => s.id)).toEqual([8000, 8100]);
    const s = data.styles[0];
    expect(s.keystones).toEqual({ label: "基石", perks: [8001, 8002] });
    expect(s.rows.map((r) => r.label)).toEqual(["勇氣", "傳奇", "戰鬥"]);
    expect(data.shards.map((r) => r.label)).toEqual(["攻擊", "彈性", "防禦"]);
    expect(data.perks[8001]).toMatchObject({
      short: ["P8001 短", "第二行"],
      long: ["P8001 長"],
      icon: "/ddragon/cdn/img/perk-images/Styles/X/8001.png",
    });
  });

  it("圖示路徑換成本機 Data Dragon 快取", () => {
    expect(
      perkIcon("/lol-game-data/assets/v1/perk-images/StatMods/StatModsAdaptiveForceIcon.png"),
    ).toBe("/ddragon/cdn/img/perk-images/StatMods/StatModsAdaptiveForceIcon.png");
  });

  it("格式不符時回傳 null", () => {
    expect(buildPerkData(null, perks)).toBeNull();
    expect(buildPerkData(styles, null)).toBeNull();
  });
});

describe("副系選取", () => {
  const sec = data.styles.find((s) => s.id === 8100)!;
  const base = { ...EMPTY_PAGE, primary: 8000, secondary: 8100 };

  it("同一層換掉原本的；兩個不同層後再選第三層換掉最早的；再點一次取消", () => {
    let p = pickSecondary(base, sec, 8111);
    p = pickSecondary(p, sec, 8112);
    expect(p.secondaryPicks).toEqual([8112]);
    p = pickSecondary(p, sec, 8121);
    p = pickSecondary(p, sec, 8131);
    expect(p.secondaryPicks).toEqual([8121, 8131]);
    p = pickSecondary(p, sec, 8131);
    expect(p.secondaryPicks).toEqual([8121]);
  });

  it("基石不能當副系", () => {
    expect(pickSecondary(base, sec, 8101).secondaryPicks).toEqual([]);
  });
});

describe("網址編碼", () => {
  it("編碼後解碼得到相同配置；不屬於該系的值被捨棄", () => {
    const page = {
      primary: 8000,
      keystone: 8001,
      rows: [8011, null, 8031],
      secondary: 8100,
      secondaryPicks: [8121, 8111],
      shards: [5005, 5010, 5011],
    };
    const code = encodePage(page);
    expect(code).toBe("8000.8001.8011.0.8031.8100.8121.8111.5005.5010.5011");
    expect(decodePage(code, data)).toEqual(page);
    expect(decodePage("8000.8101.9999.0.0.8000", data)).toMatchObject({
      keystone: null,
      rows: [null, null, null],
      secondary: null,
    });
    expect(decodePage("garbage", data)).toEqual(EMPTY_PAGE);
    expect(encodePage(EMPTY_PAGE)).toBe("");
  });
});

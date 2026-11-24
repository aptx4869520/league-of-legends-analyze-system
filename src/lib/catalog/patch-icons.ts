/**
 * 改版說明裡沒有附圖的項目，依名稱找遊戲內圖示（使用者 2026-11-04：符文與召喚師技能、地圖物件都要有圖）。
 * - 召喚師技能：台服名稱對 Data Dragon 代稱（zh_TW summoner.json，2026-11-04 確認，只列召喚峽谷可用）；
 * - 地圖物件：CommunityDragon 小地圖圖示檔名（`minimapIcon`），或路線圖示（角色調整，例如「ADC魔防」）。
 * 比對順序就是陣列順序，越具體的關鍵字放越前面。
 */

const SUMMONER_SPELLS: ReadonlyArray<[name: string, key: string]> = [
  ["閃現", "SummonerFlash"],
  ["傳送", "SummonerTeleport"],
  ["點燃", "SummonerDot"],
  ["治療", "SummonerHeal"],
  ["光盾", "SummonerBarrier"],
  ["淨化", "SummonerBoost"],
  ["虛弱", "SummonerExhaust"],
  ["鬼步", "SummonerHaste"],
  ["重擊", "SummonerSmite"],
  // 打野夥伴綁在重擊上。
  ["打野夥伴", "SummonerSmite"],
];

/** 名稱提到的召喚師技能（Data Dragon 代稱）；沒有時為 null。 */
export function summonerSpellKey(name: string): string | null {
  return SUMMONER_SPELLS.find(([n]) => name.includes(n))?.[1] ?? null;
}

export type MapObjectIcon = { minimap: string } | { role: string };

const MAP_OBJECTS: ReadonlyArray<[pattern: RegExp, icon: MapObjectIcon]> = [
  // 路線與角色優先（「輔助角色任務」「上路路線任務」用路線圖示比任務圖示好認）。
  [/上路/, { role: "top" }],
  [/中路/, { role: "mid" }],
  [/ADC|下路|射手/i, { role: "bot" }],
  [/輔助/, { role: "support" }],
  [/任務/, { minimap: "questicon.png" }],
  [/遠古龍/, { minimap: "dragon_elder.png" }],
  [/小龍|元素龍|龍魂/, { minimap: "dragon.png" }],
  [/巴龍|納什/, { minimap: "baron.png" }],
  [/預示者/, { minimap: "riftherald.png" }],
  [/虛空幼蟲/, { minimap: "grub.png" }],
  [/阿塔坎/, { minimap: "atakhan_v.png" }],
  [/藍(色)?\s*Buff|藍霸符/i, { minimap: "blue.png" }],
  [/紅(色)?\s*Buff|紅霸符/i, { minimap: "red.png" }],
  [/兵營/, { minimap: "inhibitor.png" }],
  [/主堡|水晶樞紐/, { minimap: "nexus.png" }],
  [/防禦塔|砲塔|外塔|鍍層/, { minimap: "icon_ui_tower_minimap.png" }],
  [/守衛|眼/, { minimap: "minimap_ward_green_full.png" }],
  [/植物/, { minimap: "jungleplant.png" }],
  [/商店/, { minimap: "shop.png" }],
  [/打野|野怪|野區|營地/, { minimap: "camp.png" }],
];

/** 地圖物件或系統調整的圖示；比不到時為 null（UI 改用段落圖示）。 */
export function mapObjectIcon(name: string): MapObjectIcon | null {
  return MAP_OBJECTS.find(([p]) => p.test(name))?.[1] ?? null;
}

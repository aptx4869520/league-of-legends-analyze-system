/**
 * 召喚峽谷地圖物件（ADR-078）：Data Dragon 沒有這類資料，由 LoL Wiki 人工整理的靜態快照。
 * 只放查證過的關鍵事實（出現／重生時間、Buff 持續時間與主要效果、元素龍 Buff 與龍魂數值）；
 * 隨遊戲時間或等級變化的細節不抄，畫面連到 Wiki 原頁。改版時對照 Wiki 更新 verifiedAt 與內容。
 * 查證方式：MediaWiki API 讀頁面原始內容（資訊框 spawntime／respawntime）與展開 `Buff data` 範本。
 * 阿塔坎已於 V26.01 移除（Wiki 更新紀錄），不列入。
 */
import type { DragonType } from "@/lib/match/events";

export const WIKI_BASE = "https://wiki.leagueoflegends.com/en-us/";

export const OBJECTIVES_SOURCE = {
  name: "LoL Wiki",
  url: WIKI_BASE,
  /** 查證日期（Wiki 當時的內容，對應 16.21 前後）。 */
  verifiedAt: "2026-11-05",
  basis: "personal-noncommercial",
} as const;

/** 圖示：CommunityDragon 遊戲介面圖（記分板或小地圖資料夾）。 */
export interface ObjectiveIconRef {
  set: "scoreboard" | "minimap";
  file: string;
}

export interface MapObjective {
  key: "drake" | "elder" | "grubs" | "herald" | "baron" | "blue" | "red";
  name: string;
  icon: ObjectiveIconRef;
  /** 第一次出現（遊戲時間）或出現條件。 */
  spawn: string;
  /** 被擊殺後的重生時間；只出現一次的為 null。 */
  respawn: string | null;
  /** 只出現一次的物件消失時間。 */
  despawn?: string;
  /** 擊殺後獲得的 Buff（英文原名，台服譯名未確認前不自行翻譯）。 */
  buff?: { name: string; duration?: string };
  /** 重點效果與規則。 */
  notes: string[];
  /** Wiki 原頁（相對 WIKI_BASE）。 */
  wiki: string;
}

/** 依遊戲中出現的順序。 */
export const MAP_OBJECTIVES: readonly MapObjective[] = [
  {
    key: "blue",
    name: "藍 Buff",
    icon: { set: "scoreboard", file: "_bluebuff.png" },
    spawn: "0:55",
    respawn: "5:00",
    buff: { name: "Crest of Insight" },
    notes: ["技能急速 10／15／20（依等級）", "提高魔力或能量回復"],
    wiki: "Blue_Sentinel",
  },
  {
    key: "red",
    name: "紅 Buff",
    icon: { set: "scoreboard", file: "_redbuff.png" },
    spawn: "0:55",
    respawn: "5:00",
    buff: { name: "Crest of Cinders" },
    notes: [
      "普攻緩速 3 秒：近戰 10%／15%／25%、遠程 5%／7.5%／12.5%（依等級）",
      "普攻灼燒 2 秒，共 15–60 真實傷害（依等級，分 3 次）",
      "脫離戰鬥時回復生命",
    ],
    wiki: "Red_Brambleback",
  },
  {
    key: "drake",
    name: "小龍",
    icon: { set: "scoreboard", file: "_dragon.png" },
    spawn: "5:00",
    respawn: "5:00",
    buff: { name: "Dragon Slayer" },
    notes: [
      "前兩條為兩種不同的隨機元素；第二條被擊殺後決定第三條元素，峽谷地形隨之改變，之後都是同一種元素",
      "每條給擊殺方全隊永久的元素 Buff（可疊加，見下表）；同一隊拿到第 4 條時再獲得該元素的龍魂",
      "遠古積怨：每層 Dragon Slayer 讓小龍對該隊英雄減傷 15%，最多 60%（26.01）",
    ],
    wiki: "Dragon_pit_(League_of_Legends)",
  },
  {
    key: "grubs",
    name: "虛空幼蟲",
    icon: { set: "minimap", file: "grub.png" },
    spawn: "8:00",
    respawn: null,
    despawn: "14:45（戰鬥中 14:55）",
    buff: { name: "Touch of the Void／Hunger of the Void" },
    notes: [
      "一組 3 隻，只出現一次；每擊殺 1 隻，全隊得到 1 層 Touch of the Void（最多 3 層）",
      "對建築造成傷害時灼燒 4 秒，每 0.5 秒真實傷害：近戰 4／12／16、遠程 2／6／8（依層數）",
      "滿 3 層再獲得 Hunger of the Void：與敵方建築交戰時召喚 1 隻虛空蟲（冷卻 15 秒）",
    ],
    wiki: "Voidgrub",
  },
  {
    key: "herald",
    name: "預示者",
    icon: { set: "scoreboard", file: "_riftherald.png" },
    spawn: "15:00",
    respawn: null,
    despawn: "19:45（戰鬥中 19:55）",
    buff: { name: "Eye of the Herald" },
    notes: [
      "只出現一次；擊殺後在坑口掉落預示者之眼 20 秒，擊殺方一名隊員可拾取",
      "使用後召喚預示者沿最近的路線推進，持續攻擊敵方建築",
    ],
    wiki: "Rift_Herald",
  },
  {
    key: "baron",
    name: "巴龍",
    icon: { set: "scoreboard", file: "_baronnashor.png" },
    spawn: "20:00",
    respawn: "6:00",
    buff: { name: "Hand of Baron", duration: "180 秒" },
    notes: [
      "給擊殺時存活的隊員；死亡即失去",
      "額外攻擊力與魔法攻擊（數值依遊戲時間）",
      "強化回城：引導時間減半",
      "附近己方小兵與虛空蟲大幅強化",
    ],
    wiki: "Baron_Nashor",
  },
  {
    key: "elder",
    name: "遠古龍",
    icon: { set: "scoreboard", file: "_elderdrake.png" },
    spawn: "任一隊取得龍魂（第 4 條元素龍）後，於龍坑出現",
    respawn: "6:00",
    buff: { name: "Aspect of the Dragon", duration: "150 秒" },
    notes: [
      "給擊殺時存活的隊員；死亡即失去",
      "對敵人造成傷害時灼燒 2.25 秒，共 75–225 真實傷害（依遊戲時間）",
      "對生命低於 20% 的敵方英雄造成傷害時，0.5 秒後以龍焰處決",
    ],
    wiki: "Elder_Dragon",
  },
];

export interface DrakeElement {
  type: Exclude<DragonType, "elder">;
  /** Dragon Slayer 每層效果（1／2／3／4 層）。 */
  slayer: string;
  /** 龍魂效果（基礎數值，括號內為加成）。 */
  soul: string;
}

/** 元素龍 Buff 與龍魂（Wiki `Buff data` 範本，2026-11-05 展開）。 */
export const DRAKE_ELEMENTS: readonly DrakeElement[] = [
  {
    type: "infernal",
    slayer: "攻擊力與魔法攻擊 +3%／6%／9%／12%",
    soul: "普攻與技能造成傷害時在目標周圍爆炸，造成 100（+22.5% 額外攻擊力）（+13.5% 魔法攻擊）（+2.75% 額外生命）適性傷害，冷卻 3 秒",
  },
  {
    type: "mountain",
    slayer: "護甲與魔法防禦 +5%／10%／15%／20%",
    soul: "5 秒未受到傷害後，獲得 220（+16% 額外攻擊力）（+12% 魔法攻擊）（+12% 額外生命）的護盾",
  },
  {
    type: "ocean",
    slayer: "每 5 秒回復 2%／4%／6%／8% 已損失生命",
    soul: "對敵人造成傷害後，4 秒內回復 150（+26% 額外攻擊力）（+17% 魔法攻擊）（+7% 額外生命）生命與 100（+3.5% 最大魔力）魔力；對小兵與野怪效果為 30%",
  },
  {
    type: "cloud",
    slayer: "緩速抗性與脫離戰鬥額外移動速度 +5%／10%／15%／20%",
    soul: "額外移動速度 +15%，施放大絕後 6 秒提高為 60%（冷卻 30 秒）",
  },
  {
    type: "hextech",
    slayer: "技能急速 +5／10／15／20、額外攻擊速度 +5%／10%／15%／20%",
    soul: "普攻或技能傷害會電擊目標，造成 25–52.94（依等級）額外真實傷害並緩速（近戰 45%、遠程 35% 起，隨額外屬性提高）",
  },
  {
    type: "chemtech",
    slayer: "韌性與治療護盾效果 +6%／12%／18%／24%",
    soul: "生命低於 50% 時，造成的傷害與減傷各提高 13%",
  },
];

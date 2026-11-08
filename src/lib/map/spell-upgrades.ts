/**
 * 召喚師技能的升級與變體（使用者 2026-11-05：參考 LoL Wiki，重擊要列出升級、隨等級變化與不同圖示）。
 * 名稱與說明取自遊戲用戶端台服字串表（CommunityDragon `zh_tw/data/menu/en_us/lol.stringtable.json`，16.21），
 * 升級條件依英文 LoL Wiki（Smite、Teleport、Hextech Flashtraption 頁，2026-11-05 查證）；
 * 數字一律從遊戲數值（DataValues／計算式）代入，不寫死，取不到時整段不顯示。純函式。
 */
import { levelValues, type SpellBinValues } from "@/lib/catalog/spell-tooltip";

const ICONS2D = "https://raw.communitydragon.org/16.21/game/data/spells/icons2d";

export interface SpellUpgrade {
  name: string;
  /** CommunityDragon 遊戲內圖示（固定 16.21 路徑）。 */
  icon: string;
  /** 取得條件。 */
  when: string;
  /** 說明（數字已代入，交給 HighlightNumbers 加亮）。 */
  text: string;
  /** 同一階段依選擇而不同的版本（原始本能重擊依寵物）。 */
  variants?: Array<{ name: string; icon: string; color: string }>;
}

/** 依等級變化的數值（技能頁的逐級長條）：1–18 級。 */
export interface SpellScaling {
  label: string;
  values: number[];
  percent: boolean;
}

/** 計算式代號 → 顯示名稱；不在表裡的（內部用或雜湊名稱）不列。 */
const SCALING_LABELS: Record<string, string> = {
  ShieldStrength: "護盾量",
  TotalHeal: "治療量",
  TooltipTrueDamageCalculation: "真實傷害（總計）",
  MoveSpeedMod: "跑速提升",
};

export function spellScaling(values: SpellBinValues | undefined): SpellScaling[] {
  if (!values) return [];
  return Object.entries(values.calculations)
    .filter(([k]) => SCALING_LABELS[k])
    .map(([k, calc]) => ({
      label: SCALING_LABELS[k],
      values: levelValues(calc),
      percent: calc.percent,
    }))
    .filter((s) => s.values[0] !== s.values[s.values.length - 1]);
}

const pct = (n: number | undefined) => (n === undefined ? null : Math.round(n * 100));

/** 以 Data Dragon 技能 id（SummonerSmite 等）取升級；沒有升級或缺少必要數值時回傳空陣列。 */
export function spellUpgrades(id: string, values: SpellBinValues | undefined): SpellUpgrade[] {
  const dv = values?.dataValues ?? {};
  if (id === "SummonerSmite") {
    const pvp = dv.FirstPVPDamage;
    const slow = pct(dv.SmiteSlowAmount);
    const dur = dv.SmiteSlowDuration;
    if ([dv.SmiteUpgradedDamage, dv.Smite2ndUpgradedDamage, pvp, slow, dur].some((v) => v == null))
      return [];
    const vsChampion = `可對英雄或寵物使用：造成 ${pvp} 真實傷害並緩速 ${slow}%，持續 ${dur} 秒`;
    return [
      {
        name: "能量釋放重擊",
        icon: `${ICONS2D}/avatarsmite_firstupgrade.png`,
        when: "打野寵物吃下 15 份點心",
        text: `對野怪與敵方士兵造成 ${dv.SmiteUpgradedDamage} 真實傷害；${vsChampion}。`,
      },
      {
        name: "原始本能重擊",
        icon: `${ICONS2D}/1101_smite.png`,
        when: "打野寵物吃下 35 份點心",
        text: `對目標與周圍野怪造成 ${dv.Smite2ndUpgradedDamage} 真實傷害；${vsChampion}。依寵物種類另外獲得被動效果。`,
        variants: [
          { name: "熾爪獵犬", icon: `${ICONS2D}/1101_smite.png`, color: "#DD2E2E" },
          { name: "馭風靈狐", icon: `${ICONS2D}/1102_smite.png`, color: "#38A8E8" },
          { name: "重踏蠑螈", icon: `${ICONS2D}/1103_smite.png`, color: "#1CA935" },
        ],
      },
    ];
  }
  if (id === "SummonerTeleport") {
    const minute = dv.UpgradeMinute;
    const cd = values?.calculations.UpgradedCooldown;
    const ms = pct(dv.MSAmount);
    if (minute == null || ms == null || dv.MSDuration == null || dv.ChannelDuration == null)
      return [];
    const cooldown = cd ? levelValues(cd)[0] : null;
    return [
      {
        name: "解放型傳送",
        icon: `${ICONS2D}/unleashed_teleport_new.png`,
        when: `遊戲時間 ${minute} 分鐘`,
        text: `詠唱 ${dv.ChannelDuration} 秒後變成無法被指定，移動到友方建築物、士兵或偵察守衛旁，並提升 ${ms}% 跑速，持續 ${dv.MSDuration} 秒${cooldown ? `；冷卻 ${cooldown} 秒` : ""}。`,
      },
    ];
  }
  if (id === "SummonerFlash")
    return [
      {
        name: "海克斯閃現",
        icon: `${ICONS2D}/summoner_flashperkshextechflashtraption.png`,
        when: "帶符文「海克斯閃現」，閃現冷卻時取代",
        text: "詠唱一段時間後，朝滑鼠游標位置瞬間傳送一小段距離。",
      },
    ];
  return [];
}

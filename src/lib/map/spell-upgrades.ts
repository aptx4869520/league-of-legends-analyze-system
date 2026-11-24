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
  /** 同一階段依選擇而不同的版本（原始本能重擊依寵物）；text 是該寵物的被動（數字已代入，缺值時沒有）。 */
  variants?: Array<{
    name: string;
    icon: string;
    color: string;
    /** 被動的精簡一行（列表顯示，使用者 2026-11-08：維持一行）。 */
    text?: string;
    /** 被動的完整句子（懸停顯示）。 */
    detail?: string;
  }>;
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
export function spellUpgrades(
  id: string,
  values: SpellBinValues | undefined,
  /** 打野寵物道具（1101 熾爪、1102 馭風、1103 重踏）的遊戲數值；原始本能重擊的寵物被動用。 */
  pets?: Record<string, SpellBinValues> | null,
): SpellUpgrade[] {
  const dv = values?.dataValues ?? {};
  if (id === "SummonerSmite") {
    const slow = pct(dv.SmiteSlowAmount);
    const dur = dv.SmiteSlowDuration;
    if (
      [
        dv.SmiteUpgradedDamage,
        dv.Smite2ndUpgradedDamage,
        dv.FirstPVPDamage,
        dv.SecondPVPDamage,
        slow,
        dur,
      ].some((v) => v == null)
    )
      return [];
    // 兩階對英雄的傷害是不同的數值（FirstPVPDamage／SecondPVPDamage，用戶端字串表 16.21）。
    const vsChampion = (pvp: number | undefined) =>
      `可對英雄或寵物使用：造成 ${pvp} 真實傷害並緩速 ${slow}%，持續 ${dur} 秒`;
    return [
      {
        name: "能量釋放重擊",
        icon: `${ICONS2D}/avatarsmite_firstupgrade.png`,
        when: "打野寵物吃下 15 份點心",
        text: `對野怪與敵方士兵造成 ${dv.SmiteUpgradedDamage} 真實傷害；${vsChampion(dv.FirstPVPDamage)}。`,
      },
      {
        name: "原始本能重擊",
        icon: `${ICONS2D}/1101_smite.png`,
        when: "打野寵物吃下 35 份點心",
        text: `對目標與周圍野怪造成 ${dv.Smite2ndUpgradedDamage} 真實傷害；${vsChampion(dv.SecondPVPDamage)}。依寵物種類另外獲得被動效果。`,
        variants: [
          {
            name: "熾爪獵犬",
            icon: `${ICONS2D}/1101_smite.png`,
            color: "#DD2E2E",
            ...petPassive("1101", pets),
          },
          {
            name: "馭風靈狐",
            icon: `${ICONS2D}/1102_smite.png`,
            color: "#38A8E8",
            ...petPassive("1102", pets),
          },
          {
            name: "重踏蠑螈",
            icon: `${ICONS2D}/1103_smite.png`,
            color: "#1CA935",
            ...petPassive("1103", pets),
          },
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

/**
 * 原始本能重擊的寵物被動（使用者 2026-11-08：三種都列出來）。句子取自用戶端台服字串表
 * `spell_summonersmiteavatar{offensive,utility,defensive}`（16.21），數字從寵物道具的遊戲數值代入；缺值時回傳 undefined。
 */
export function petPassive(
  item: "1101" | "1102" | "1103",
  pets: Record<string, SpellBinValues> | null | undefined,
): { text: string; detail: string } | undefined {
  const v = pets?.[item];
  if (!v) return undefined;
  const d = v.dataValues;
  const has = (...keys: string[]) => keys.every((k) => typeof d[k] === "number");
  if (item === "1101") {
    if (
      !has(
        "AvatarMaxStacks",
        "AvatarSlowAmount",
        "AvatarSlowDuration",
        "AvatarBurnDuration",
        "AvatarMaxHPBurnTotal",
      )
    )
      return undefined;
    return {
      text: `滿 ${d.AvatarMaxStacks} 層餘燼後，傷害英雄會緩速 ${pct(d.AvatarSlowAmount)}%（${d.AvatarSlowDuration} 秒內衰減）並燃燒 ${pct(d.AvatarMaxHPBurnTotal)}% 最大生命（${d.AvatarBurnDuration} 秒）`,
      detail: `每隔一段時間或擊殺大型、史詩級野怪累加餘燼（最多 ${d.AvatarMaxStacks} 層）。滿 ${d.AvatarMaxStacks} 層後，對英雄造成傷害會緩速 ${pct(d.AvatarSlowAmount)}%（${d.AvatarSlowDuration} 秒內衰減），並在 ${d.AvatarBurnDuration} 秒內燃燒目標 ${pct(d.AvatarMaxHPBurnTotal)}% 最大生命。`,
    };
  }
  if (item === "1102") {
    if (!has("AvatarCampMoveSpeed", "CampMSDuration", "AvatarEnhancedCampMS")) return undefined;
    return {
      text: `跑速 +${pct(d.AvatarCampMoveSpeed)}%，進草叢後 ${d.CampMSDuration} 秒內衰減；擊殺大型野怪時提升至 ${pct(d.AvatarEnhancedCampMS)}%`,
      detail: `增加 ${pct(d.AvatarCampMoveSpeed)}% 跑速，進入草叢後 ${d.CampMSDuration} 秒內逐漸衰減；擊殺大型野怪時提升至 ${pct(d.AvatarEnhancedCampMS)}%。`,
    };
  }
  const shield = v.calculations.MaxShield;
  if (!shield || !has("AvatarDamageCD")) return undefined;
  const levels = levelValues(shield);
  const fixed = levels[0] === levels[levels.length - 1];
  const amount = fixed ? `${levels[0]}` : `${levels[0]}–${levels[levels.length - 1]}`;
  return {
    text: `擊殺大型或史詩級野怪獲得 ${amount} 永久護盾${fixed ? "" : "（依等級）"}；脫戰 ${d.AvatarDamageCD} 秒後再生`,
    detail: `擊殺大型或史詩級野怪獲得 ${amount} 生命${fixed ? "" : "（依等級）"}的永久護盾；脫離戰鬥 ${d.AvatarDamageCD} 秒後護盾再生。`,
  };
}

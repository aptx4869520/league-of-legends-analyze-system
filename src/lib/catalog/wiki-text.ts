/**
 * LoL Wiki 模板文字（Meraki 的 effects 欄位）轉成上色片段，以及與 Data Dragon 的一致性檢查。純函式。
 * 只處理裝備效果實際用到的模板（2026-11-03 統計）：as（數值上色）、rd（近戰／遠程）、tip、fd、ft、tt、
 * pp、g、ap 與名稱類（ii、si、bi、ui、ci、ai…）；未知模板取第一個參數。英文原句保留，不翻譯，
 * 避免翻錯係數的語意。
 */
import type { Item, WikiItem } from "@/lib/domain/catalog";
import type { ItemEffect, TextRun, TextTone } from "./item-text";

interface Template {
  name: string;
  positional: string[];
  named: Record<string, string>;
}

/** 在頂層（不在 {{ }} 或 [[ ]] 內）以 | 切分。 */
function splitArgs(body: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < body.length; i++) {
    const two = body.slice(i, i + 2);
    if (two === "{{" || two === "[[") {
      depth++;
      i++;
    } else if ((two === "}}" || two === "]]") && depth > 0) {
      depth--;
      i++;
    } else if (body[i] === "|" && depth === 0) {
      out.push(body.slice(start, i));
      start = i + 1;
    }
  }
  out.push(body.slice(start));
  return out;
}

function parseTemplate(body: string): Template {
  const [name, ...args] = splitArgs(body);
  const positional: string[] = [];
  const named: Record<string, string> = {};
  for (const arg of args) {
    const m = arg.match(/^\s*([a-zA-Z][\w ]*?)\s*=([\s\S]*)$/);
    if (m && !m[2].startsWith("=")) named[m[1].toLowerCase()] = m[2].trim();
    else positional.push(arg.trim());
  }
  return { name: name.trim().toLowerCase(), positional, named };
}

/** 依文字內容推斷顏色（as 模板沒有指定第二參數時）。順序：傷害類型優先。 */
export function inferTone(text: string, hint?: string): TextTone {
  const h = hint?.toLowerCase();
  const byHint: Record<string, TextTone> = {
    ad: "physical",
    ap: "magic",
    health: "heal",
    hp: "heal",
    mana: "mana",
    armor: "armor",
    mr: "mr",
    ms: "speed",
    as: "attack",
    crit: "attack",
    gold: "gold",
  };
  if (h && byHint[h]) return byHint[h];
  const t = text.toLowerCase();
  if (t.includes("true damage")) return "true";
  if (t.includes("magic damage")) return "magic";
  if (t.includes("physical damage")) return "physical";
  if (/\bshield/.test(t)) return "shield";
  if (/heal|health regen|life steal|omnivamp|\bhealth\b/.test(t)) return "heal";
  if (/\bmana\b/.test(t)) return "mana";
  if (/movement speed/.test(t)) return "speed";
  if (/attack speed|critical/.test(t)) return "attack";
  if (/magic resist/.test(t)) return "mr";
  if (/\barmor\b/.test(t)) return "armor";
  if (/\bap\b|ability power/.test(t)) return "magic";
  if (/\bad\b|attack damage|lethality/.test(t)) return "physical";
  return "keyword";
}

/** 渲染成片段；tone 由外層 as 決定，內層文字繼承。 */
function render(text: string, tone: TextTone | null): TextRun[] {
  const runs: TextRun[] = [];
  const push = (s: string, t: TextTone | null) => {
    if (!s) return;
    const last = runs.at(-1);
    if (last && last.tone === t) last.text += s;
    else runs.push({ text: s, tone: t });
  };
  let i = 0;
  while (i < text.length) {
    if (text.startsWith("{{", i) || text.startsWith("[[", i)) {
      const open = text.slice(i, i + 2);
      let depth = 0;
      let j = i;
      for (; j < text.length; j++) {
        const two = text.slice(j, j + 2);
        if (two === "{{" || two === "[[") {
          depth++;
          j++;
        } else if (two === "}}" || two === "]]") {
          depth--;
          j++;
          if (depth === 0) break;
        }
      }
      const inner = text.slice(i + 2, j - 1);
      i = j + 1;
      if (open === "[[") {
        const parts = splitArgs(inner);
        for (const r of render(parts.at(-1) ?? "", tone)) push(r.text, r.tone);
        continue;
      }
      for (const r of renderTemplate(parseTemplate(inner), tone)) push(r.text, r.tone);
      continue;
    }
    const next = [text.indexOf("{{", i), text.indexOf("[[", i)].filter((n) => n >= 0);
    const end = next.length > 0 ? Math.min(...next) : text.length;
    push(text.slice(i, end), tone);
    i = end;
  }
  return runs;
}

function renderTemplate(t: Template, tone: TextTone | null): TextRun[] {
  const [a, b] = t.positional;
  switch (t.name) {
    case "as": {
      const own = tone ?? inferTone(plain(a ?? ""), b);
      return render(a ?? "", own);
    }
    case "rd":
      return [
        ...render(a ?? "", tone),
        { text: " (melee) / ", tone: null },
        ...render(b ?? "", tone),
        { text: " (ranged)", tone: null },
      ];
    case "tip":
      if (t.named.icononly === "true") return [];
      return render(b ?? a ?? "", tone);
    case "g":
      return [{ text: `${a ?? ""} gold`, tone: "gold" }];
    case "pp": {
      const key = t.named.key ?? "";
      const values = (a ?? "").split(";").map((v) => `${v.trim()}${key}`);
      return [{ text: values.join(" / "), tone }];
    }
    case "ui":
    case "sti":
    case "stil":
      return render(b ?? a ?? "", tone);
    default:
      // as 以外的模板（fd、ft、tt、ap、ii、si、bi、ci、ai…）取第一個參數。
      return render(a ?? "", tone);
  }
}

function plain(text: string): string {
  return render(text, null)
    .map((r) => r.text)
    .join("");
}

/** Wiki 效果原文 → 上色片段（移除粗斜體標記、合併空白）。 */
export function wikiToRuns(text: string): TextRun[] {
  const cleaned = text
    .replace(/'''|''/g, "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  // 移除只有圖示的模板後會留下連續空白（含跨片段），統一成一個。
  const runs = render(cleaned, null);
  runs.forEach((r, i) => {
    r.text = r.text.replace(/\s{2,}/g, " ");
    if (i > 0 && runs[i - 1].text.endsWith(" ")) r.text = r.text.replace(/^\s+/, "");
  });
  return runs.filter((r) => r.text !== "");
}

/** Data Dragon 結構化屬性 → Meraki 屬性鍵與欄位（比例屬性換成百分比）。 */
const STAT_MAP: Record<string, [key: string, field: "flat" | "percent", scale: number]> = {
  FlatPhysicalDamageMod: ["attackDamage", "flat", 1],
  FlatMagicDamageMod: ["abilityPower", "flat", 1],
  FlatHPPoolMod: ["health", "flat", 1],
  FlatArmorMod: ["armor", "flat", 1],
  FlatSpellBlockMod: ["magicResistance", "flat", 1],
  FlatMPPoolMod: ["mana", "flat", 1],
  PercentAttackSpeedMod: ["attackSpeed", "percent", 100],
  FlatCritChanceMod: ["criticalStrikeChance", "percent", 100],
  FlatMovementSpeedMod: ["movespeed", "flat", 1],
};

/**
 * Wiki 資料是否與目前 Data Dragon 版本一致：總價相同，且上述屬性兩邊都相同（一邊沒有視為 0）。
 * 2026-11-03 實測 Meraki（2026-02-11 版）對 16.21.1：171／209 件一致；不一致者多為改版裝備。
 * 注意：被動係數單獨調整時無法偵測，UI 須標示資料日期。
 */
export function wikiConsistent(item: Item, wiki: WikiItem): boolean {
  if (item.gold.total !== wiki.priceTotal) return false;
  return Object.entries(STAT_MAP).every(([ddKey, [key, field, scale]]) => {
    const dd = (item.stats[ddKey] ?? 0) * scale;
    const mk = wiki.stats[key]?.[field] ?? 0;
    return Math.abs(dd - mk) < 0.01;
  });
}

/**
 * 依「被動、主動各自的順序」把 Wiki 效果對到 Data Dragon 效果。
 * 兩邊被動數與主動數都相同才對應（回傳與 effects 等長、沒有對應者為 null）；否則回傳 null，由 UI 另列。
 */
export function matchWikiEffects(
  effects: ItemEffect[],
  wiki: WikiItem,
): Array<WikiItem["effects"][number] | null> | null {
  const kinds = (["passive", "active"] as const).map((k) => ({
    dd: effects.filter((e) => e.kind === k).length,
    wiki: wiki.effects.filter((e) => e.kind === k),
  }));
  if (kinds.some((k) => k.dd !== k.wiki.length)) return null;
  const queues = { passive: [...kinds[0].wiki], active: [...kinds[1].wiki] };
  return effects.map((e) => (e.kind ? (queues[e.kind].shift() ?? null) : null));
}

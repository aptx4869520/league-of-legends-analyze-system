/**
 * 召喚師技能的實際數值（CommunityDragon 從遊戲用戶端解出的 `shared.cdtb.bin.json`，2026-11-04 確認 16.21）。
 * Data Dragon 的召喚師技能說明只有變數（例如 `{{ totalheal }}`），數值要從這裡取。
 * 檔案約 9MB，只取 `Shared/Spells/Summoner*` 的數值後由呼叫端快取；只引用、不重新散布（DATA_SOURCES）。
 */
import { parseSpellBin, type SpellBinValues } from "@/lib/catalog/spell-tooltip";

const CDRAGON = "https://raw.communitydragon.org";

/** Data Dragon 版本（16.21.1）→ CommunityDragon 路徑版本（16.21）。 */
export const cdragonVersion = (ddragonVersion: string) =>
  ddragonVersion.split(".").slice(0, 2).join(".");

/** 以 Data Dragon 技能 ID（SummonerHeal 等）為鍵；取不到時回傳 null。 */
export async function fetchSummonerSpellValues(
  ddragonVersion: string,
  fetchImpl: typeof fetch = fetch,
): Promise<Record<string, SpellBinValues> | null> {
  try {
    const res = await fetchImpl(
      `${CDRAGON}/${cdragonVersion(ddragonVersion)}/game/shared.cdtb.bin.json`,
      { signal: AbortSignal.timeout(30_000) },
    );
    if (!res.ok) return null;
    const bin = (await res.json()) as Record<string, unknown>;
    const out: Record<string, SpellBinValues> = {};
    for (const [path, entry] of Object.entries(bin)) {
      const m = path.match(/^Shared\/Spells\/(Summoner[A-Za-z]+)$/);
      if (!m) continue;
      const values = parseSpellBin(entry);
      if (values) out[m[1]] = values;
    }
    return Object.keys(out).length > 0 ? out : null;
  } catch {
    return null;
  }
}

/** 打野寵物道具（熾爪、馭風、重踏）的遊戲數值，原始本能重擊的寵物被動用；檔案約 16MB，由呼叫端快取。 */
export async function fetchJunglePetValues(
  ddragonVersion: string,
  fetchImpl: typeof fetch = fetch,
): Promise<Record<string, SpellBinValues> | null> {
  try {
    const res = await fetchImpl(
      `${CDRAGON}/${cdragonVersion(ddragonVersion)}/game/items.cdtb.bin.json`,
      { signal: AbortSignal.timeout(60_000) },
    );
    if (!res.ok) return null;
    const bin = (await res.json()) as Record<string, Record<string, unknown> | undefined>;
    const out: Record<string, SpellBinValues> = {};
    for (const id of ["1101", "1102", "1103"]) {
      const item = bin[`Items/${id}`];
      if (!item) continue;
      // 道具的數值與計算式結構和技能相同，只是欄位名稱不同：轉成技能格式後共用解析。
      const values = parseSpellBin({
        mSpell: {
          DataValues: ((item.mDataValues as Array<{ mName: string; mValue?: number }>) ?? []).map(
            (v) => ({ name: v.mName, values: v.mValue === undefined ? [] : [v.mValue] }),
          ),
          mSpellCalculations: item.mItemCalculations ?? {},
        },
      });
      if (values) out[id] = values;
    }
    return Object.keys(out).length > 0 ? out : null;
  } catch {
    return null;
  }
}

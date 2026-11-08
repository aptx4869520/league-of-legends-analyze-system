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

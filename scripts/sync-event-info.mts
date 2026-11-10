/**
 * 同步賽事的主辦國與獎金到 data/event-info.json（ADR-305）。
 *   npm run sync:event-info
 * 國際賽讀 Liquipedia（需 .env.local 的 LIQUIPEDIA_CONTACT，條款要求 User-Agent 附聯絡方式；沒設定只用 Leaguepedia），
 * 國家缺漏與聯賽讀 Leaguepedia。資料很少變，賽事公布地點或獎金後再跑一次即可。
 * 選項：--from 2014（Leaguepedia 起始年份）、--no-cache（Leaguepedia 不用本機快取）。
 */
import { setDefaultResultOrder } from "node:dns";
import { parseArgs } from "node:util";
import nextEnv from "@next/env";
import { fetchTournamentCountries } from "@/server/providers/leaguepedia/event-countries";
import { fetchLiquipediaEvents } from "@/server/providers/liquipedia/event-info";
import type { LiquipediaEvent } from "@/server/providers/liquipedia/event-info";
import {
  countriesByEvent,
  eventKey,
  LIQUIPEDIA_PAGES,
  mergeEventInfo,
  writeEventInfo,
} from "@/server/services/esports/event-info";
import { createLeaguepediaClient } from "@/server/services/esports/leaguepedia-import";
import { RESULT_LEAGUES } from "@/server/services/esports/tournament-results";

nextEnv.loadEnvConfig(process.cwd());
// Liquipedia 的 IPv6 位址在本機連不上（EHOSTUNREACH，2026-11-10），先用 IPv4。
setDefaultResultOrder("ipv4first");
const { values } = parseArgs({
  options: {
    from: { type: "string", default: "2014" },
    "no-cache": { type: "boolean", default: false },
  },
});

const client = createLeaguepediaClient({ cache: !values["no-cache"], log: (m) => console.log(m) });
const countries = countriesByEvent(
  await fetchTournamentCountries(client, RESULT_LEAGUES, Number(values.from)),
);
console.log(`Leaguepedia：${countries.size} 個賽事年度有國家`);

const liquipedia = new Map<string, LiquipediaEvent>();
const contact = process.env.LIQUIPEDIA_CONTACT?.trim();
if (!contact) {
  console.log("沒有設定 LIQUIPEDIA_CONTACT，略過 Liquipedia（只有國家、沒有獎金與城市）。");
} else {
  const lastYear = new Date().getFullYear() + 1;
  const wanted: Array<{ key: string; title: string }> = [];
  for (const [id, title] of Object.entries(LIQUIPEDIA_PAGES))
    for (let y = 2011; y <= lastYear; y++) wanted.push({ key: eventKey(id, y), title: title(y) });
  const found = await fetchLiquipediaEvents(
    wanted.map((w) => w.title),
    { contact },
  );
  for (const w of wanted) {
    const e = found.get(w.title);
    if (e) liquipedia.set(w.key, e);
  }
  console.log(`Liquipedia：查 ${wanted.length} 頁，${liquipedia.size} 頁有地點或獎金`);
}

const events = mergeEventInfo(liquipedia, countries);
writeEventInfo({ fetchedAt: new Date().toISOString(), events });
console.log(`已寫入 data/event-info.json（${Object.keys(events).length} 筆）`);
for (const key of ["worlds|2026", "msi|2026", "ewc|2026", "first-stand|2026", "lck|2026"])
  console.log(key, JSON.stringify(events[key] ?? null));

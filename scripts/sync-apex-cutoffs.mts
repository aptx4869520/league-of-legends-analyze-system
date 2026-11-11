/**
 * 各伺服器單雙排的頂尖段位門檻（ADR-390）→ data/cache/apex-cutoffs.json。
 *   npm run sync:apex-cutoffs                    # 設定裡的全部伺服器
 *   npm run sync:apex-cutoffs -- --region kr,na1
 * 每個伺服器 3 個請求；名單每天當地午夜才重算，一天跑一次就夠。
 * 金鑰在設定頁或 .env 的 RIOT_API_KEY；本程式不印出金鑰。
 */
import { parseArgs } from "node:util";
import { RIOT_PLATFORMS, type RiotPlatform } from "@/lib/config/riot";
import { RiotApiClient } from "@/server/providers/riot/client";
import { SecretStore } from "@/server/secrets/secret-store";
import { syncApexCutoffs } from "@/server/services/rankings/apex-cutoffs-service";

const { values } = parseArgs({ options: { region: { type: "string" } } });
const key = new SecretStore().get("RIOT_API_KEY");
if (!key) {
  console.error("尚未設定 RIOT_API_KEY（設定頁 /settings/api-keys 或 .env）");
  process.exit(2);
}
const known = RIOT_PLATFORMS.map((p) => p.id as RiotPlatform);
const platforms = values.region
  ? (values.region.split(",").map((s) => s.trim()) as RiotPlatform[])
  : known;
const unknown = platforms.filter((p) => !known.includes(p));
if (unknown.length) {
  console.error(`不認得的伺服器：${unknown.join(", ")}（可用：${known.join(", ")}）`);
  process.exit(2);
}

const { data, failed } = await syncApexCutoffs(
  new RiotApiClient(key, { log: (m) => console.log(m) }),
  { platforms },
);
for (const p of data.platforms.filter((x) => platforms.includes(x.platform))) {
  console.log(
    `${p.platform}：菁英 ${p.challenger.minLp ?? "–"} LP（${p.challenger.players} 人）、宗師 ${p.grandmaster.minLp ?? "–"} LP（${p.grandmaster.players} 人）、大師 ${p.master.players} 人`,
  );
}
for (const f of failed) console.error(`${f.platform} 失敗（沿用上一筆）：${f.error}`);
if (failed.length) process.exitCode = 1;

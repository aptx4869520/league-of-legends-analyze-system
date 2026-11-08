/**
 * 職業選手個人單排同步（ADR-181）：OP.GG 職業選手清單 → Riot API 牌位與最近單排。
 *   npm run sync:pro-soloq                       # GPR 前 20 隊＋今年參加過國際賽的隊伍
 *   npm run sync:pro-soloq -- --top 10 --matches 10 --region kr,na
 * 個人金鑰每 2 分鐘 100 次請求；第一次約 1 小時，之後已存的對局與 puuid 不重抓。
 * 金鑰在設定頁或 .env 的 RIOT_API_KEY；本程式不印出金鑰。
 */
import path from "node:path";
import { parseArgs } from "node:util";
import { getDatabase } from "@/server/db/client";
import { RiotApiClient, RiotApiError } from "@/server/providers/riot/client";
import { SecretStore } from "@/server/secrets/secret-store";
import { getTeamService } from "@/server/services/esports/team-service";
import { gprYears, readGpr } from "@/server/services/rankings/gpr-service";
import { syncProSoloq } from "@/server/services/soloq/pro-soloq-sync";

const { values } = parseArgs({
  options: {
    top: { type: "string", default: "20" },
    matches: { type: "string", default: "20" },
    region: { type: "string" },
    "max-accounts": { type: "string" },
  },
});
const key = new SecretStore().get("RIOT_API_KEY");
if (!key) {
  console.error("尚未設定 RIOT_API_KEY（設定頁 /settings/api-keys 或 .env）");
  process.exit(2);
}
const year = gprYears()[0];
const gpr = year ? readGpr(year) : null;
if (!gpr) {
  console.error("沒有全球排行資料，先執行 npm run sync:gpr");
  process.exit(2);
}
const started = Date.now();
try {
  const r = await syncProSoloq({
    db: getDatabase(),
    client: new RiotApiClient(key, { log: (m) => console.log(m) }),
    snapshot: gpr.snapshot,
    year,
    teams: getTeamService().teams(),
    cacheDir: path.join(process.cwd(), "data", "cache", "opgg"),
    regions: values.region?.split(",").map((s) => s.trim()),
    top: Number(values.top),
    matchesPerAccount: Number(values.matches),
    maxAccounts: values["max-accounts"] ? Number(values["max-accounts"]) : undefined,
    log: (m) => console.log(m),
  });
  const minutes = ((Date.now() - started) / 60000).toFixed(1);
  console.log(
    `完成：清單 ${r.listed} 個帳號，範圍內寫入 ${r.accounts}（有牌位 ${r.ranked}），名單過時略過 ${r.stale}、查無帳號 ${r.unresolved}；新存 ${r.gamesSaved} 場；${r.requests} 次請求，${minutes} 分鐘${r.opggFromCache.length ? `；OP.GG 用快取：${r.opggFromCache.join("、")}` : ""}`,
  );
} catch (e) {
  if (e instanceof RiotApiError) {
    console.error(`同步中止：${e.message}`);
    process.exit(1);
  }
  throw e;
}

/**
 * 單排爬取（ADR-026）：Riot API 菁英榜玩家在時間範圍內的單排對局，寫入本機資料庫。
 *   npm run crawl:soloq                          # 昨天（台北時間），KR 菁英＋宗師＋大師
 *   npm run crawl:soloq -- --window 3d           # 最近 3 天；7d 為最近 7 天
 *   npm run crawl:soloq -- --tier challenger --max-players 300 --max-matches 500
 * 每場抓對局＋時間軸（2 次請求）；個人金鑰每 2 分鐘 100 次請求，大師以上數千人需數小時，
 * 可中斷後重跑續爬（已完整的對局不重抓）。
 * 金鑰在設定頁或 .env 的 RIOT_API_KEY；本程式不印出金鑰。
 * 同時只能有一個在跑：兩個會互搶請求額度，後啟動的還會把前一個的紀錄標成中斷。
 */
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { RIOT_PLATFORMS, type RiotPlatform } from "@/lib/config/riot";
import { getDatabase } from "@/server/db/client";
import { RiotApiClient, RiotApiError, type RiotTier } from "@/server/providers/riot/client";
import { SecretStore } from "@/server/secrets/secret-store";
import { crawlSoloq, SOLOQ_WINDOWS, type SoloqWindow } from "@/server/services/soloq/soloq-crawl";
import { refreshOffMeta } from "./lib/off-meta";

const { values } = parseArgs({
  options: {
    window: { type: "string", default: "yesterday" },
    platform: { type: "string", default: "kr" },
    tier: { type: "string", default: "challenger,grandmaster,master" },
    "max-matches": { type: "string" },
    "max-players": { type: "string" },
  },
});
const window = values.window as SoloqWindow;
const platform = values.platform as RiotPlatform;
const tiers = values.tier!.split(",").map((t) => t.trim()) as RiotTier[];
if (!SOLOQ_WINDOWS.includes(window)) {
  console.error(`--window 只能是 ${SOLOQ_WINDOWS.join("、")}`);
  process.exit(2);
}
if (!RIOT_PLATFORMS.some((p) => p.id === platform)) {
  console.error(`--platform 只能是 ${RIOT_PLATFORMS.map((p) => p.id).join("、")}`);
  process.exit(2);
}
if (tiers.length === 0 || tiers.some((t) => !["challenger", "grandmaster", "master"].includes(t))) {
  console.error("--tier 只能是 challenger、grandmaster、master（可用逗號分隔多個）");
  process.exit(2);
}
const key = new SecretStore().get("RIOT_API_KEY");
if (!key) {
  console.error("尚未設定 RIOT_API_KEY（設定頁 /settings/api-keys 或 .env）");
  process.exit(2);
}
const lock = path.join(process.cwd(), "data", "cache", "cron", "crawl-soloq.pid");
if (existsSync(lock)) {
  const pid = Number(readFileSync(lock, "utf8"));
  // 看指令而不只看 PID：中斷留下的鎖檔，PID 可能已被別的程式使用。
  const { stdout } = spawnSync("ps", ["-p", String(pid), "-o", "command="], { encoding: "utf8" });
  if (pid > 0 && stdout?.includes("crawl-soloq")) {
    console.error(`已有單排爬取在執行（PID ${pid}），這次不啟動`);
    process.exit(3);
  }
}
mkdirSync(path.dirname(lock), { recursive: true });
writeFileSync(lock, String(process.pid));
process.once("exit", () => rmSync(lock, { force: true }));
const started = Date.now();
try {
  const r = await crawlSoloq({
    db: getDatabase(),
    client: new RiotApiClient(key, { log: (m) => console.log(m) }),
    platform,
    tiers,
    window,
    maxMatches: values["max-matches"] ? Number(values["max-matches"]) : undefined,
    maxPlayers: values["max-players"] ? Number(values["max-players"]) : undefined,
    log: (m) => console.log(m),
  });
  const minutes = ((Date.now() - started) / 60000).toFixed(1);
  console.log(
    `完成：${r.players} 位玩家、${r.matchIds} 場（已存在 ${r.skipped}），新寫入 ${r.saved}，失敗 ${r.failed}；${r.requests} 次請求，${minutes} 分鐘`,
  );
  // 英雄列表的 Off-meta 檢視讀快照（ADR-518），有新對局就重算。
  if (r.saved > 0) refreshOffMeta(getDatabase());
} catch (e) {
  if (e instanceof RiotApiError) {
    console.error(`爬取中止：${e.message}`);
    process.exit(1);
  }
  throw e;
}

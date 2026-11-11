/**
 * 各伺服器段位分布（OP.GG 段位統計頁，ADR-394）→ data/cache/rank-distribution.json。
 *   npm run sync:rank-distribution
 *   npm run sync:rank-distribution -- --region kr,tw2
 * 公開網頁擷取（個人非商用）：每個伺服器一個請求、間隔 2 秒，一天跑一次就夠。
 * 被擋或出現人機驗證時沿用上一筆並以結束代碼 1 回報，不嘗試繞過。
 */
import { parseArgs } from "node:util";
import { RIOT_PLATFORMS, type RiotPlatform } from "@/lib/config/riot";
import { summarizeDistribution } from "@/lib/ranked/distribution";
import { syncRankDistribution } from "@/server/services/rankings/rank-distribution-service";

const { values } = parseArgs({ options: { region: { type: "string" } } });
const known = RIOT_PLATFORMS.map((p) => p.id as RiotPlatform);
const platforms = values.region
  ? (values.region.split(",").map((s) => s.trim()) as RiotPlatform[])
  : known;
const unknown = platforms.filter((p) => !known.includes(p));
if (unknown.length) {
  console.error(`不認得的伺服器：${unknown.join(", ")}（可用：${known.join(", ")}）`);
  process.exit(2);
}

const { data, failed } = await syncRankDistribution({ platforms });
for (const r of data.regions.filter((x) => platforms.includes(x.platform))) {
  const { total, tiers } = summarizeDistribution(r.rows);
  const top = [...tiers].sort((a, b) => b.share - a.share)[0];
  console.log(
    `${r.platform}：${total.toLocaleString("en-US")} 人，最多 ${top?.tier ?? "–"} ${top?.share.toFixed(1) ?? "–"}%`,
  );
}
for (const f of failed) console.error(`${f.platform} 失敗（沿用上一筆）：${f.error}`);
if (failed.length) process.exitCode = 1;

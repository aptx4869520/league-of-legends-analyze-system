/**
 * 下載 Polymarket 已結束的英雄聯盟市場賽前價格（ADR-036）到 data/cache/polymarket/closed.json。
 *   npm run sync:markets               # 最近 1000 個已結束事件
 *   npm run sync:markets -- --max 300  # 只看最近 300 個
 * 只讀公開價格；已在快取中的市場不重抓，請求間隔 300 毫秒。需要 MARKET_ODDS=on。
 */
import nextEnv from "@next/env";
import { marketOddsEnabled, syncClosedMarkets } from "@/server/services/predict/market-service";

// 與 Next 相同的 .env 讀取順序（.env.local 優先）。
nextEnv.loadEnvConfig(process.cwd());

if (!marketOddsEnabled()) {
  console.error("盤口功能未開啟：在 .env.local 加上 MARKET_ODDS=on 後再執行（ADR-017／036）。");
  process.exit(1);
}
const args = process.argv.slice(2);
const i = args.indexOf("--max");
const maxEvents = i >= 0 ? Number(args[i + 1]) : 1000;
if (!Number.isInteger(maxEvents) || maxEvents <= 0) {
  console.error("--max 需為正整數");
  process.exit(1);
}
const r = await syncClosedMarkets({ maxEvents, log: (m) => console.log(m) });
console.log(`完成：新增 ${r.added} 個、快取共 ${r.total} 個市場；略過 ${r.skipped} 個非支援賽事。`);

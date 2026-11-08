/**
 * 補存賽後存檔（ADR-072）：即時分析頁的各局資料、盤口、B 站預測、虎撲評分存到 data/archive/matches/。
 *   npm run archive:match -- <本機系列賽 ID 或 LoL Esports 賽事 ID> [...]
 * 平常看即時分析頁時會在背景自動存，這個指令用來補存沒看過或已掉出時間窗的比賽。
 */
import nextEnv from "@next/env";
import { saveMatchArchive } from "@/server/services/esports/match-archive";

// 與 Next 相同的 .env 讀取順序（盤口、B 站、虎撲需要 MARKET_ODDS=on）。
nextEnv.loadEnvConfig(process.cwd());

const ids = process.argv.slice(2);
if (ids.length === 0) {
  console.error("用法：npm run archive:match -- <系列賽 ID 或賽事 ID> [...]");
  process.exit(1);
}
for (const id of ids) {
  const a = await saveMatchArchive(/^\d+$/.test(id) ? { eventId: id } : { seriesId: id });
  if (!a) {
    console.log(`${id}：找不到賽事`);
    continue;
  }
  const t = a.item.teams;
  console.log(
    `${id}：${t[0].code} ${t[0].gameWins}-${t[1].gameWins} ${t[1].code}，存 ${Object.keys(a.games).length} 局` +
      `；盤口 ${a.market ? "有" : "無"}、Kalshi ${a.kalshi ? "有" : "無"}、B 站 ${a.bilibili ? "有" : "無"}、虎撲 ${a.hupu ? "有" : "無"}`,
  );
}
process.exit(0);

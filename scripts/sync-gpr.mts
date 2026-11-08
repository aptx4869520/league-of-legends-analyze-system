/**
 * 下載 LoL Esports 全球排行榜（GPR，ADR-029）到 data/cache/gpr/{年}.json。
 *   npm run sync:gpr                # 今年
 *   npm run sync:gpr -- --year 2025 # 指定年份（可重複指定）
 * 公開網頁擷取，非官方 API；每個年份只請求一頁，請手動執行、不要排程高頻抓取。
 */
import { GprError } from "@/server/providers/lolesports-gpr/client";
import { syncGpr } from "@/server/services/rankings/gpr-service";

const args = process.argv.slice(2);
const years = args.flatMap((a, i) => (a === "--year" ? [Number(args[i + 1])] : []));
if (years.some((y) => !Number.isInteger(y) || y < 2024)) {
  console.error("年份格式錯誤（GPR 從 2024 年開始）：npm run sync:gpr -- --year 2025");
  process.exit(1);
}
if (years.length === 0) years.push(new Date().getFullYear());

for (const [i, year] of years.entries()) {
  // 多個年份之間間隔 2 秒，控制請求頻率。
  if (i > 0) await new Promise((r) => setTimeout(r, 2000));
  try {
    const { snapshot } = await syncGpr(year);
    const top = snapshot.teams
      .slice(0, 3)
      .map((t) => `${t.rank}. ${t.code} ${t.score}`)
      .join("、");
    console.log(
      `${year}：${snapshot.teams.length} 隊、${snapshot.leagues.length} 個賽區，計算時間 ${snapshot.calculatedAt ?? "未知"}；${top}`,
    );
  } catch (e) {
    if (e instanceof GprError) {
      console.error(`${year} 下載或解析失敗（舊快取保留）：${e.message}`);
      process.exitCode = 1;
      continue;
    }
    throw e;
  }
}

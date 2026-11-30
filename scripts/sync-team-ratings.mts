/**
 * 去年的戰隊評分（使用者 2026-11-28：排行頁 Team Rating 的去年→今年）：重算去年的歷年轉會看板與選手評分，
 * 存到 data/cache/team-ratings-<年>.json。去年的數字不會再變，換季時跑一次即可。
 *   npm run sync:team-ratings              # 本季的前一年
 *   npm run sync:team-ratings -- --year 2024
 *   npm run sync:team-ratings -- --all     # 看板能回溯的每一年（排行頁年份選單用）
 */
import { parseArgs } from "node:util";
import {
  currentRatingYear,
  ratingSyncYears,
  syncTeamRatingHistory,
} from "@/server/services/esports/team-rankings";

const { values } = parseArgs({ options: { year: { type: "string" }, all: { type: "boolean" } } });
if (values.all) {
  for (const y of ratingSyncYears()) {
    const t = Date.now();
    const r = syncTeamRatingHistory(y);
    console.log(`${y}：${r.teams} 隊（${Math.round((Date.now() - t) / 1000)} 秒）`);
  }
  process.exit(0);
}
const current = currentRatingYear();
const year = values.year ? Number(values.year) : current ? current - 1 : null;
if (!year) {
  console.error("找不到本季轉會看板，請用 --year 指定年份");
  process.exit(1);
}
const started = Date.now();
const { teams, file } = syncTeamRatingHistory(year);
console.log(
  `完成：${year} 年 ${teams} 支隊伍的戰隊評分（${Math.round((Date.now() - started) / 1000)} 秒）→ ${file}`,
);

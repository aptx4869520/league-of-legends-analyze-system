/**
 * 下載 LoL Wiki 資料（Meraki Analytics 英文 JSON，F-06，ADR-022）到 data/cache/meraki/。
 *   npm run sync:wiki
 * 不寫資料庫；頁面只顯示與目前 Data Dragon 版本一致的係數（裝備比價格與屬性、技能比冷卻與消耗）。
 */
import { MerakiError } from "@/server/providers/meraki/client";
import { syncWikiChampions } from "@/server/services/catalog/wiki-champions";
import { syncWikiItems } from "@/server/services/catalog/wiki-items";

try {
  for (const [label, sync] of [
    ["裝備", syncWikiItems],
    ["英雄", syncWikiChampions],
  ] as const) {
    const { count, meta } = await sync();
    console.log(`${label}：${count} 筆，來源更新時間 ${meta.lastModified ?? "未知"}`);
  }
  console.log("資料可能落後目前版本；頁面只顯示通過一致性檢查的數值。");
} catch (e) {
  if (e instanceof MerakiError) {
    console.error(`下載失敗：${e.message}`);
    process.exit(1);
  }
  throw e;
}

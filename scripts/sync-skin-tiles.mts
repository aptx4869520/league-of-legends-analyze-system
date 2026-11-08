/**
 * 下載 CommunityDragon 全部英雄造型的頭像裁切圖，縮成 48×48 存本機（ADR-068），BP 頁辨識轉播選用格用。
 *   npm run sync:skins            只下載新的造型
 *   npm run sync:skins -- --force 全部重抓
 * 存 data/cache/media/skins/tiles.bin、tiles.json 與預先計算的 refs-<比例>.bin，不改資料庫。
 */
import { skinReferences } from "@/server/services/draft/skin-references";
import { syncSkinTiles } from "@/server/services/media/skin-tiles";

const result = await syncSkinTiles({
  force: process.argv.includes("--force"),
  log: (m) => console.log(m),
});
console.log(
  `完成：${result.skins} 款造型（新下載 ${result.downloaded}、沿用 ${result.reused}、失敗 ${result.failed}）`,
);
// 預先算好常見轉播版面（Worlds 2026 選用格寬÷高約 0.555）的比對資料，第一次框選不用等（ADR-070）；
// 其他比例在第一次框選時計算並存檔。
const refs = skinReferences(0.555);
if (refs)
  console.log(
    `已預先計算比對資料：每張 ${refs.perTile} 個視窗、共 ${(refs.data.length / 1e6).toFixed(0)}MB`,
  );

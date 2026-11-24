/**
 * 預先下載 Data Dragon 圖片到本機（ADR-071）：目前版本的英雄、技能、被動、道具、召喚師技能圖示，
 * 符文圖示與英雄原畫（splash、置中版 centered）。存 data/cache/media/ddragon/，網站經 /ddragon/cdn/ 提供。
 * 英雄頁背景輪替用的全部造型原畫也一起下載（ADR-425，約 2,200 張；造型清單來自 npm run sync:skins 的頭像索引）。
 *   npm run sync:images
 * 已在本機的略過；沒預先下載的圖片第一次被看到時也會自動存到本機。
 * 同時確認 public/ddragon/cdn 連到 data/cache/media/ddragon（Next.js 以靜態檔案提供，比路由快約 4 倍）。
 */
import { existsSync, lstatSync, mkdirSync, symlinkSync } from "node:fs";
import path from "node:path";
import { getCatalogService } from "@/server/services/catalog/catalog-service";
import { loadRuneCatalog } from "@/server/services/catalog/rune-catalog";
import { prefetchDdragonImages } from "@/server/services/media/ddragon-images";
import { skinNumsFor } from "@/server/services/media/skin-tiles";

const catalog = getCatalogService();
const version = catalog.resolveVersion().version;
if (!version) {
  console.error("尚未同步英雄資料，請先執行 npm run sync:catalog");
  process.exit(1);
}
const paths: string[] = [];
for (const c of catalog.champions(version)) {
  // 置中版原畫（centered）：選用卡片用，角色在畫面中央、上方有空間（使用者 2026-11-09，ADR-256）。
  paths.push(
    `${version}/img/champion/${c.image}`,
    `img/champion/splash/${c.slug}_0.jpg`,
    `img/champion/centered/${c.slug}_0.jpg`,
  );
  // 其他造型原畫（背景輪替，使用者 2026-11-12：下載到本機）。Data Dragon 尚無原畫的新造型會記為失敗。
  for (const n of skinNumsFor(c.id))
    if (n !== 0) paths.push(`img/champion/splash/${c.slug}_${n}.jpg`);
  for (const a of c.abilities)
    paths.push(`${version}/img/${a.key === "P" ? "passive" : "spell"}/${a.image}`);
}
for (const i of catalog.items(version)) paths.push(`${version}/img/item/${i.image}`);
const runes = await loadRuneCatalog(version, "zh_TW");
for (const r of Object.values(runes?.runes ?? {}))
  paths.push(r.icon.replace(/^\/ddragon\/cdn\//, ""));
for (const s of Object.values(runes?.spells ?? {}))
  paths.push(s.icon.replace(/^\/ddragon\/cdn\//, ""));

console.log(`版本 ${version}：${new Set(paths).size} 張圖片`);
const r = await prefetchDdragonImages(paths, { log: (m) => console.log(m) });
console.log(
  `完成：共 ${r.total} 張（新下載 ${r.downloaded}、已在本機 ${r.cached}、失敗 ${r.failed}）`,
);

const link = path.join(process.cwd(), "public", "ddragon", "cdn");
let linked = false;
try {
  linked = lstatSync(link).isSymbolicLink();
} catch {
  linked = false;
}
if (!linked && !existsSync(link)) {
  mkdirSync(path.dirname(link), { recursive: true });
  symlinkSync("../../data/cache/media/ddragon", link);
  console.log("已建立 public/ddragon/cdn 連結");
}

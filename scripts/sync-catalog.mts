/**
 * 同步英雄／道具資料到本機資料庫。
 *   npm run sync:catalog                       # 最新 Data Dragon 版本
 *   npm run sync:catalog -- --version 16.21    # 指定 patch 的最新 build
 *   npm run sync:catalog -- --source fixture   # 離線示範資料
 */
import { parseArgs } from "node:util";
import { getDatabase } from "@/server/db/client";
import { DEFAULT_LOCALE } from "@/server/services/catalog/catalog-service";
import { syncCatalog, type CatalogSource } from "@/server/services/catalog/catalog-sync";
import { loadPerkData, loadRuneCatalog } from "@/server/services/catalog/rune-catalog";

const { values } = parseArgs({
  options: {
    source: { type: "string", default: "ddragon" },
    version: { type: "string" },
    locale: { type: "string", default: DEFAULT_LOCALE },
    "no-activate": { type: "boolean", default: false },
  },
});

if (values.source !== "ddragon" && values.source !== "fixture") {
  console.error(`未知的 --source：${values.source}（可用 ddragon、fixture）`);
  process.exit(2);
}

const result = await syncCatalog({
  db: getDatabase(),
  source: values.source as CatalogSource,
  locale: values.locale!,
  version: values.version,
  activate: !values["no-activate"],
});

if (result.ok) {
  console.log(
    `同步完成：${result.version}（${result.locale}），英雄 ${result.champions}、道具 ${result.items}。`,
  );
  // 預先抓符文、召喚師技能與打野寵物數值的快取（data/cache/ddragon/<版本>/）：
  // 新版本第一次開英雄頁單排視圖時才線上抓，CommunityDragon 回應慢會讓頁面卡約 60 秒（使用者 2026-11-12：SoloQ 卡住了）。
  if (values.source === "ddragon" && result.version) {
    const started = Date.now();
    // 符文頁的符文細節（loadPerkData）一樣依版本線上抓，一起預先快取。
    const [runes] = await Promise.all([
      loadRuneCatalog(result.version, result.locale),
      loadPerkData(result.version),
    ]);
    console.log(
      runes
        ? `符文與召喚師技能快取完成（${((Date.now() - started) / 1000).toFixed(1)} 秒）。`
        : "符文與召喚師技能快取失敗，第一次開英雄頁單排視圖時會再嘗試。",
    );
  }
} else {
  console.error(`同步失敗（既有 active 版本不受影響）：${result.error}`);
  process.exit(1);
}

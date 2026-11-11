/**
 * 下載官方單排段位徽章（CommunityDragon 轉存的客戶端 ranked-emblem，立體版）到 public/ranked-emblems/。
 *   npm run sync:rank-emblems
 * 原圖四周有大片透明留白：裁掉後縮成高 96px 的 WebP，表格裡用 22–32px 顯示（2–3 倍清晰度）。
 * 另輸出高 360px 的大徽章到 public/ranked-emblems/large/（Rank 分頁中央的發光大徽章），
 * 以及用戶端排位背景 split-start-background → public/ranked-bg/split-start.webp（Rank 分頁底圖，ADR-396）。
 * 另下載小段位徽記（ranked-mini-crests，SVG）到 public/ranked-mini-crests/，Rank 分頁段位卡頂端用（ADR-394）。
 * 換季徽章改版時重跑即可；任一張下載失敗就保留舊檔並以結束代碼 1 回報。
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

const TIERS = [
  "iron",
  "bronze",
  "silver",
  "gold",
  "platinum",
  "emerald",
  "diamond",
  "master",
  "grandmaster",
  "challenger",
] as const;
const BASE =
  "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images/ranked-emblem";
const OUT = path.resolve(import.meta.dirname, "../public/ranked-emblems");
const MINI_BASE =
  "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images/ranked-mini-crests";
const MINI_OUT = path.resolve(import.meta.dirname, "../public/ranked-mini-crests");

mkdirSync(OUT, { recursive: true });
let failed = 0;
for (const tier of TIERS) {
  const res = await fetch(`${BASE}/emblem-${tier}.png`);
  if (!res.ok) {
    console.error(`${tier}：下載失敗（HTTP ${res.status}），保留舊檔`);
    failed++;
    continue;
  }
  const file = path.join(OUT, `${tier}.webp`);
  const source = Buffer.from(await res.arrayBuffer());
  mkdirSync(path.join(OUT, "large"), { recursive: true });
  await sharp(source)
    .trim({ threshold: 4 })
    .resize({ height: 360, fit: "inside" })
    .webp({ quality: 85, alphaQuality: 100 })
    .toFile(path.join(OUT, "large", `${tier}.webp`));
  const info = await sharp(source)
    .trim({ threshold: 4 })
    .resize({ height: 96, fit: "inside" })
    .webp({ quality: 90, alphaQuality: 100 })
    .toFile(file);
  console.log(`${tier}：${info.width}×${info.height}，${(info.size / 1024).toFixed(1)} KB`);
  // CommunityDragon 是社群轉存站：間隔一下，不連續打。
  await new Promise((r) => setTimeout(r, 300));
}
mkdirSync(MINI_OUT, { recursive: true });
for (const tier of TIERS) {
  const res = await fetch(`${MINI_BASE}/${tier}.svg`);
  const svg = res.ok ? await res.text() : "";
  if (!svg.includes("<svg")) {
    console.error(`${tier} 小徽記：下載失敗（HTTP ${res.status}），保留舊檔`);
    failed++;
    continue;
  }
  writeFileSync(path.join(MINI_OUT, `${tier}.svg`), svg);
  console.log(`${tier} 小徽記：${(svg.length / 1024).toFixed(1)} KB`);
  await new Promise((r) => setTimeout(r, 300));
}
const BG_URL =
  "https://raw.communitydragon.org/latest/plugins/rcp-fe-lol-static-assets/global/default/images/split-start-background.png";
const BG_OUT = path.resolve(import.meta.dirname, "../public/ranked-bg");
mkdirSync(BG_OUT, { recursive: true });
const bg = await fetch(BG_URL);
if (bg.ok) {
  const info = await sharp(Buffer.from(await bg.arrayBuffer()))
    .resize({ width: 1600 })
    .webp({ quality: 72 })
    .toFile(path.join(BG_OUT, "split-start.webp"));
  console.log(`排位背景：${info.width}×${info.height}，${(info.size / 1024).toFixed(1)} KB`);
} else {
  console.error(`排位背景：下載失敗（HTTP ${bg.status}），保留舊檔`);
  failed++;
}
if (failed > 0) process.exit(1);
console.log("完成");

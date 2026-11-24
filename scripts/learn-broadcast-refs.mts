/**
 * 從已知答案的轉播畫面學選用格參考（ADR-119）：官方頭像和轉播的裁切差太多時（例如 Naafiri），直接用轉播畫面當參考。
 * 輸入 BP 面板「匯出」存下的 PNG＋JSON；只存特徵數字，不存圖片。同一隻英雄最多留 MAX_PER_CHAMPION 筆。
 *   npm run learn:bp-refs -- ~/Downloads/bp-frame-xxx.json "blue:1=950,red:1=526"
 * 格子從 0 開始，由左到右；答案用英雄 ID（Data Dragon key）。
 */
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import {
  pickSampleRect,
  stripSlots,
  signature,
  SAMPLE_SPECS,
} from "../src/lib/draft/screen-recognition";
import {
  addBroadcastReference,
  type BroadcastReferenceFile,
} from "../src/lib/draft/broadcast-references";

const [json, truth] = process.argv.slice(2);
if (!json || !truth) {
  console.error('用法：npm run learn:bp-refs -- <匯出的.json> "blue:1=950,red:1=526"');
  process.exit(2);
}
const sharp = createRequire(import.meta.url)("sharp");
const FILE = path.join(process.cwd(), "src/lib/draft/broadcast-references.json");
const BAN_FILE = path.join(process.cwd(), "src/lib/draft/broadcast-ban-references.json");
let store = JSON.parse(readFileSync(FILE, "utf8")) as BroadcastReferenceFile;
let banStore = JSON.parse(readFileSync(BAN_FILE, "utf8")) as BroadcastReferenceFile;
const meta = JSON.parse(readFileSync(json, "utf8")) as {
  strips: Record<string, { x: number; y: number; w: number; h: number }>;
};
const { data, info } = await sharp(json.replace(/\.json$/, ".png"))
  .ensureAlpha()
  .raw()
  .toBuffer({ resolveWithObject: true });
const px = { width: info.width, height: info.height, data: new Uint8ClampedArray(data) };
for (const item of truth.split(",")) {
  // 禁用格寫成 blue-ban:2=59（格子由左到右，0 起算）。
  const m = /^(blue|red)(-ban)?:(\d)=(\d+)$/.exec(item.trim());
  if (!m) throw new Error(`格式錯誤：${item}`);
  const side = m[1] as "blue" | "red";
  if (m[2]) {
    const b = meta.strips[`${side}-ban`];
    const slot = stripSlots({
      x: b.x * px.width,
      y: b.y * px.height,
      w: b.w * px.width,
      h: b.h * px.height,
    })[Number(m[3])];
    const { values } = signature(px, slot, SAMPLE_SPECS.ban);
    banStore = addBroadcastReference(banStore, m[4], values);
    console.log(`學到 ${side} 禁用第 ${m[3]} 格 → ${m[4]}`);
    continue;
  }
  const s = meta.strips[`${side}-pick`];
  const slot = stripSlots({
    x: s.x * px.width,
    y: s.y * px.height,
    w: s.w * px.width,
    h: s.h * px.height,
  })[Number(m[3])];
  const { values } = signature(px, pickSampleRect(slot, side), SAMPLE_SPECS.pick);
  store = addBroadcastReference(store, m[4], values);
  console.log(`學到 ${side} 第 ${m[3]} 格 → ${m[4]}`);
}
writeFileSync(FILE, `${JSON.stringify(store)}\n`);
writeFileSync(BAN_FILE, `${JSON.stringify(banStore)}\n`);
spawnSync("npx", ["prettier", "--write", FILE, BAN_FILE], { stdio: "ignore" });
console.log(`選用 ${store.refs.length} 筆、禁用 ${banStore.refs.length} 筆`);

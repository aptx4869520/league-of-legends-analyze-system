/**
 * 下載地圖物件與元素龍的美術圖（LoL Wiki 去背渲染圖）到 data/cache/media/objectives/。
 *   npm run sync:objective-art
 * 已存在的檔案略過；每張之間間隔 500ms，控制請求頻率。
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { OBJECTIVE_ART, OBJECTIVE_ART_WIKI } from "@/lib/map/objective-art";
import { mediaDir } from "@/server/services/media/media-service";

const dir = path.join(mediaDir(), "objectives");
mkdirSync(dir, { recursive: true });
let saved = 0;
for (const [key, file] of Object.entries(OBJECTIVE_ART)) {
  const out = path.join(dir, `${key}.png`);
  if (existsSync(out)) continue;
  const res = await fetch(`${OBJECTIVE_ART_WIKI}/${file}`, {
    headers: { "User-Agent": "lol-analyze-system (personal, non-commercial)" },
  });
  if (!res.ok) {
    console.error(`略過 ${key}：${res.status}`);
    continue;
  }
  writeFileSync(out, new Uint8Array(await res.arrayBuffer()));
  saved += 1;
  console.log(`已存 ${key}.png`);
  await new Promise((r) => setTimeout(r, 500));
}
console.log(`完成：新增 ${saved} 張，共 ${Object.keys(OBJECTIVE_ART).length} 張`);

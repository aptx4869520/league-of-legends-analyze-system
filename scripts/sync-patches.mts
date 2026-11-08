/**
 * 同步官方改版說明（台服 patch notes，ADR-056）到 data/cache/patch-notes/。
 *   npm run sync:patches                 # 近 12 個版本（約半年）
 *   npm run sync:patches -- --limit 24   # 約一年
 *   npm run sync:patches -- --force      # 已快取的也重抓
 * 已快取的版本預設不重抓，只有最新的版本每次都重抓（官方偶爾會補充說明）。請求之間間隔 1 秒。
 */
import { existsSync } from "node:fs";
import { parseArgs } from "node:util";
import { fetchPatchList, fetchPatchNote } from "@/server/providers/riot-patch-notes/client";
import { patchNoteFile, writePatchNote } from "@/server/services/catalog/patch-notes-service";

const { values } = parseArgs({
  options: {
    limit: { type: "string", default: "12" },
    force: { type: "boolean", default: false },
  },
});
const limit = Math.max(1, Number(values.limit) || 12);
const refs = (await fetchPatchList()).slice(0, limit);
let saved = 0;
for (const [i, ref] of refs.entries()) {
  if (!values.force && i > 0 && existsSync(patchNoteFile(ref.version))) continue;
  try {
    const note = await fetchPatchNote(ref);
    writePatchNote({ ...note, fetchedAt: new Date().toISOString() });
    saved++;
    console.log(
      `${ref.version}：英雄 ${note.champions.length}、道具 ${note.items.length}、其他 ${note.others?.length ?? 0}`,
    );
  } catch (e) {
    console.error(`${ref.version} 讀取失敗：${(e as Error).message}`);
  }
  await new Promise((r) => setTimeout(r, 1000));
}
console.log(`完成：列表 ${refs.length} 個版本，本次寫入 ${saved} 個。`);

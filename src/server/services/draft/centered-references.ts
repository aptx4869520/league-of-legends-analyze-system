/**
 * 置中版原畫的選用格比對資料（ADR-260）：照 2026 Worlds 轉播卡片的裁法，從 Data Dragon 置中版原畫
 *（`img/champion/centered`，`npm run sync:images` 下載到本機）切視窗、量化成 int8。
 * 第一次算約數秒後存 data/cache/media/ddragon/centered-refs-<比例>.bin，之後直接讀檔；
 * 原畫數量或檔案時間改變、或裁法改版（SCHEME）時重算。沒有置中版原畫時回傳 null，瀏覽器只用造型頭像比對。
 */
import {
  existsSync,
  readFileSync,
  readdirSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { centeredSplashWindows, packReferences } from "@/lib/draft/screen-recognition";
import { getCatalogService } from "@/server/services/catalog/catalog-service";
import { mediaDir } from "@/server/services/media/media-service";
import { aspectKey } from "./skin-references";

/** 裁法改版時改這個值，舊的快取檔就不再使用。 */
const SCHEME = "v1";
/** 原畫先縮到這個寬度再切視窗：每格只取 7×9 個區塊的平均色，不需要原尺寸。 */
const WORK_WIDTH = 640;

export interface CenteredReferenceFile {
  /** 每個英雄的視窗數，依資料順序：[英雄 ID, 列數]。 */
  runs: Array<[string, number]>;
  dims: number;
  version: string;
  data: Int8Array;
}

const memory = new Map<string, CenteredReferenceFile>();
const inflight = new Map<string, Promise<CenteredReferenceFile | null>>();

export async function centeredReferences(
  aspect: number,
  base = mediaDir(),
): Promise<CenteredReferenceFile | null> {
  const dir = path.join(base, "ddragon", "img", "champion", "centered");
  if (!existsSync(/*turbopackIgnore: true*/ dir)) return null;
  const catalog = getCatalogService();
  const ver = catalog.resolveVersion().version;
  if (!ver) return null;
  const files = new Set(readdirSync(/*turbopackIgnore: true*/ dir));
  const champions = catalog.champions(ver).filter((c) => files.has(`${c.slug}_0.jpg`));
  if (champions.length === 0) return null;
  const newest = Math.max(
    ...champions.map(
      (c) => statSync(/*turbopackIgnore: true*/ path.join(dir, `${c.slug}_0.jpg`)).mtimeMs,
    ),
  );
  const version = `${SCHEME}|${champions.length}|${Math.round(newest)}`;
  const key = aspectKey(aspect);
  const memoKey = `${base}|${key}`;
  const cached = memory.get(memoKey);
  if (cached?.version === version) return cached;

  const file = path.join(base, "ddragon", `centered-refs-${key}.bin`);
  const meta = path.join(base, "ddragon", `centered-refs-${key}.json`);
  if (existsSync(/*turbopackIgnore: true*/ file) && existsSync(/*turbopackIgnore: true*/ meta)) {
    const m = JSON.parse(readFileSync(/*turbopackIgnore: true*/ meta, "utf8")) as Omit<
      CenteredReferenceFile,
      "data"
    >;
    if (m.version === version) {
      const buf = readFileSync(/*turbopackIgnore: true*/ file);
      const out = { ...m, data: new Int8Array(buf.buffer, buf.byteOffset, buf.byteLength) };
      memory.set(memoKey, out);
      return out;
    }
  }

  let job = inflight.get(memoKey);
  if (!job) {
    job = (async () => {
      const runs: Array<[string, number]> = [];
      const rows: Array<{ championId: string; values: Float32Array }> = [];
      for (const c of champions) {
        const { data, info } = await sharp(path.join(dir, `${c.slug}_0.jpg`))
          .resize(WORK_WIDTH)
          .ensureAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true });
        const windows = centeredSplashWindows(
          { width: info.width, height: info.height, data: new Uint8ClampedArray(data) },
          Number(key),
        );
        runs.push([c.id, windows.length]);
        for (const values of windows) rows.push({ championId: c.id, values });
      }
      const packed = packReferences(rows);
      const out: CenteredReferenceFile = { runs, dims: packed.dims, version, data: packed.data };
      writeFileSync(
        /*turbopackIgnore: true*/ `${file}.tmp`,
        new Uint8Array(packed.data.buffer, packed.data.byteOffset, packed.data.byteLength),
      );
      renameSync(/*turbopackIgnore: true*/ `${file}.tmp`, /*turbopackIgnore: true*/ file);
      writeFileSync(
        /*turbopackIgnore: true*/ meta,
        JSON.stringify({ runs, dims: out.dims, version }),
      );
      memory.set(memoKey, out);
      return out;
    })().finally(() => inflight.delete(memoKey));
    inflight.set(memoKey, job);
  }
  return job;
}

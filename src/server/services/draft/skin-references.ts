/**
 * 選用格比對資料預先算好存本機（ADR-070）：造型頭像依選用格比例切視窗、量化成 int8，
 * 第一次算約 2 秒後存 data/cache/media/skins/refs-<比例>.bin，之後直接讀檔（瀏覽器約 0.3 秒內拿到）。
 * 頭像重新同步（tiles.json 的 fetchedAt 改變）時舊檔不再使用。
 */
import { existsSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { packReferences, skinTileWindows } from "@/lib/draft/screen-recognition";
import { mediaDir } from "@/server/services/media/media-service";
import { readSkinTileIndex } from "@/server/services/media/skin-tiles";

export interface SkinReferenceFile {
  /** 每張頭像的視窗數（同一比例下每張都一樣）。 */
  perTile: number;
  dims: number;
  tiles: number;
  /** 頭像同步時間（版本）。 */
  version: string;
  data: Int8Array;
}

/** 比例取到 0.005，差一點點的框選共用同一份。 */
export const aspectKey = (aspect: number) => (Math.round(aspect * 200) / 200).toFixed(3);

const memory = new Map<string, SkinReferenceFile>();

export function skinReferences(aspect: number, base = mediaDir()): SkinReferenceFile | null {
  const index = readSkinTileIndex(base);
  if (!index) return null;
  const key = aspectKey(aspect);
  const memoKey = `${base}|${key}`;
  const version = index.meta.fetchedAt;
  const cached = memory.get(memoKey);
  if (cached?.version === version) return cached;

  const dir = path.join(base, "skins");
  const file = path.join(dir, `refs-${key}.bin`);
  const meta = path.join(dir, `refs-${key}.json`);
  if (existsSync(/*turbopackIgnore: true*/ file) && existsSync(/*turbopackIgnore: true*/ meta)) {
    const m = JSON.parse(readFileSync(/*turbopackIgnore: true*/ meta, "utf8")) as Omit<
      SkinReferenceFile,
      "data"
    >;
    if (m.version === version) {
      const buf = readFileSync(/*turbopackIgnore: true*/ file);
      const out = { ...m, data: new Int8Array(buf.buffer, buf.byteOffset, buf.byteLength) };
      memory.set(memoKey, out);
      return out;
    }
  }

  const n = index.meta.size;
  const bin = readFileSync(/*turbopackIgnore: true*/ path.join(dir, "tiles.bin"));
  const rgba = new Uint8ClampedArray(n * n * 4);
  const parts: Int8Array[] = [];
  let perTile = 0;
  let dims = 0;
  for (let i = 0; i < index.skins.length; i++) {
    const o = i * n * n * 3;
    for (let p = 0; p < n * n; p++) {
      rgba[p * 4] = bin[o + p * 3];
      rgba[p * 4 + 1] = bin[o + p * 3 + 1];
      rgba[p * 4 + 2] = bin[o + p * 3 + 2];
      rgba[p * 4 + 3] = 255;
    }
    const packed = packReferences(
      skinTileWindows({ data: rgba, width: n, height: n }, Number(key)).map((values) => ({
        championId: "",
        values,
      })),
    );
    perTile = packed.championIds.length;
    dims = packed.dims;
    parts.push(packed.data);
  }
  const data = new Int8Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) {
    data.set(p, o);
    o += p.length;
  }
  const out: SkinReferenceFile = { perTile, dims, tiles: index.skins.length, version, data };
  writeFileSync(`${file}.tmp`, new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  renameSync(`${file}.tmp`, file);
  writeFileSync(meta, JSON.stringify({ perTile, dims, tiles: out.tiles, version }));
  memory.set(memoKey, out);
  return out;
}

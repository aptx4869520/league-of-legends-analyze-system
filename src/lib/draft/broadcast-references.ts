/**
 * 轉播畫面學到的選用格參考（ADR-119）：預設原畫在轉播上的裁切是固定的，直接用轉播畫面比官方頭像準。
 * 只存特徵數字（和造型頭像相同的 int8 量化），不存圖片；由 `npm run learn:bp-refs` 累積。
 */
import type { PackedReferences, Reference } from "./screen-recognition";

export interface BroadcastReferenceFile {
  dims: number;
  refs: Array<{ championId: string; values: number[] }>;
}

export const MAX_PER_CHAMPION = 4;
const QUANT = 32;

/** 加一筆參考；同一隻英雄超過上限時丟掉最舊的。 */
export function addBroadcastReference(
  file: BroadcastReferenceFile,
  championId: string,
  values: Float32Array,
): BroadcastReferenceFile {
  const row = Array.from(values, (v) =>
    Number.isNaN(v) ? 0 : Math.max(-127, Math.min(127, Math.round(v * QUANT))),
  );
  const same = file.refs.filter((r) => r.championId === championId);
  const drop = same.length >= MAX_PER_CHAMPION ? same[0] : null;
  return {
    dims: values.length,
    refs: [...file.refs.filter((r) => r !== drop), { championId, values: row }],
  };
}

/**
 * 禁用格學到的參考（使用者 2026-11-08：嘉文的禁用小圖和官方頭像差太多）：解回浮點數，
 * 接在官方頭像參考後面一起比對。維度不同（樣本規格改過）就不用。
 */
export function decodeBroadcastReferences(
  file: BroadcastReferenceFile,
  dims: number | null,
): Reference[] {
  if (dims !== null && file.dims !== dims) return [];
  return file.refs.map((r) => ({
    championId: r.championId,
    values: Float32Array.from(r.values, (v) => v / QUANT),
  }));
}

/** 把學到的參考併進比對資料；維度不同（樣本規格改過）就略過，不影響原本的比對。 */
export function withBroadcastReferences(
  pack: PackedReferences,
  file: BroadcastReferenceFile,
): PackedReferences {
  if (file.dims !== pack.dims || file.refs.length === 0) return pack;
  const data = new Int8Array(pack.data.length + file.refs.length * pack.dims);
  data.set(pack.data);
  file.refs.forEach((r, i) => data.set(r.values, pack.data.length + i * pack.dims));
  return {
    championIds: [...pack.championIds, ...file.refs.map((r) => r.championId)],
    dims: pack.dims,
    data,
  };
}

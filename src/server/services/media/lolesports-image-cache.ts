/**
 * lolesports 官方圖片的本機快取（`/lolesports-img/<路徑>`，見 `localImage`）：本機有就直接回傳；
 * 沒有就向 static.lolesports.com 取一次、存到 data/cache/media/lolesports/ 後回傳。只允許白名單路徑。
 * 取不到時回 null，路由改導向原網址（AGENTS 第 10、11 條：缺檔退回線上來源）。
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { LOLESPORTS_IMAGE_PATH, LOLESPORTS_STATIC } from "@/lib/media/lolesports-image";
import { mediaDir } from "./media-service";

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;
const inflight = new Map<string, Promise<Buffer | null>>();

export const isLolesportsImagePath = (p: string) =>
  LOLESPORTS_IMAGE_PATH.test(p) && !p.split("/").some((s) => s === ".." || s === ".");

const fileOf = (p: string, base = mediaDir()) => path.join(base, "lolesports", ...p.split("/"));

/** 存檔的最長邊：站內最大顯示約 128px，2 倍螢幕要 256px。 */
const MAX_EDGE = 256;
/** 小於這個大小的檔案不檢查尺寸（已經夠小，或已經縮過）。 */
const SHRINK_ABOVE_BYTES = 30_000;

/**
 * 縮小過大的 Logo（LIVE 提速，使用者 2026-11-09：原圖最大 2084px、245KB，實際只顯示二三十像素）：
 * 最長邊縮到 MAX_EDGE、維持原格式，副檔名與回傳類型不變。SVG、已經夠小或處理失敗時回傳原檔。
 */
export async function shrinkImage(body: Buffer, p: string): Promise<Buffer> {
  const ext = p.split(".").pop()?.toLowerCase();
  if (!ext || !["png", "jpg", "jpeg", "webp"].includes(ext)) return body;
  try {
    const img = sharp(body);
    const meta = await img.metadata();
    if (!meta.width || !meta.height || Math.max(meta.width, meta.height) <= MAX_EDGE) return body;
    const resized = img.resize({ width: MAX_EDGE, height: MAX_EDGE, fit: "inside" });
    const out = await (
      ext === "png"
        ? resized.png({ compressionLevel: 9 })
        : ext === "webp"
          ? resized.webp({ quality: 85 })
          : resized.jpeg({ quality: 85 })
    ).toBuffer();
    return out.length < body.length ? out : body;
  } catch {
    return body;
  }
}

const writeAtomic = (file: string, body: Buffer) => {
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, body);
  renameSync(`${file}.tmp`, file);
};

export async function lolesportsImage(
  p: string,
  options: { base?: string; fetchImpl?: FetchLike } = {},
): Promise<Buffer | null> {
  if (!isLolesportsImagePath(p)) return null;
  const file = fileOf(p, options.base);
  if (existsSync(/*turbopackIgnore: true*/ file)) {
    const body = readFileSync(/*turbopackIgnore: true*/ file);
    if (body.length <= SHRINK_ABOVE_BYTES) return body;
    // 舊快取的大圖：第一次讀到時縮一次並覆寫。
    const small = await shrinkImage(body, p);
    if (small !== body) writeAtomic(file, small);
    return small;
  }
  let job = inflight.get(file);
  if (!job) {
    job = (async () => {
      try {
        const url = `${LOLESPORTS_STATIC}/${p.split("/").map(encodeURIComponent).join("/")}`;
        const res = await (options.fetchImpl ?? fetch)(url, {
          signal: AbortSignal.timeout(15_000),
        });
        if (!res.ok) return null;
        const body = await shrinkImage(Buffer.from(await res.arrayBuffer()), p);
        writeAtomic(file, body);
        return body;
      } catch {
        return null;
      } finally {
        inflight.delete(file);
      }
    })();
    inflight.set(file, job);
  }
  return job;
}

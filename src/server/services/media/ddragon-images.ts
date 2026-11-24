/**
 * Data Dragon 圖片本機快取（ADR-071，AGENTS 第 11 條）：英雄、道具、技能、被動、召喚師技能圖示、
 * 符文圖示與英雄原畫，經 `/ddragon/cdn/<路徑>` 提供。本機有就直接回傳；沒有就由伺服器向 Data Dragon
 * 取一次、存檔後回傳（之後都從本機讀）。`npm run sync:images` 一次預先下載全部。
 * 實測（BP 頁 173 個英雄圖示，沒有快取時）：外部 0.9–3.2 秒、本機 0.11–0.14 秒；Data Dragon 沒有 Cache-Control 標頭。
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { isDdragonImagePath } from "@/lib/catalog/images";
import { mediaDir } from "./media-service";

export const DDRAGON_CDN = "https://ddragon.leagueoflegends.com/cdn";

export { isDdragonImagePath } from "@/lib/catalog/images";
export { isVersionedImagePath as isVersionedPath } from "@/lib/catalog/images";

const dir = (base = mediaDir()) => path.join(base, "ddragon");
const fileOf = (p: string, base?: string) => path.join(dir(base), ...p.split("/"));

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

const inflight = new Map<string, Promise<Buffer | null>>();

/** 讀本機檔；沒有時向 Data Dragon 取一次並存檔。取不到回傳 null（路由改導向外部網址）。 */
export async function ddragonImage(
  p: string,
  options: { base?: string; fetchImpl?: FetchLike } = {},
): Promise<Buffer | null> {
  if (!isDdragonImagePath(p)) return null;
  const file = fileOf(p, options.base);
  if (existsSync(/*turbopackIgnore: true*/ file))
    return readFileSync(/*turbopackIgnore: true*/ file);
  const key = file;
  let job = inflight.get(key);
  if (!job) {
    job = (async () => {
      try {
        const res = await (options.fetchImpl ?? fetch)(`${DDRAGON_CDN}/${p}`, {
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) return null;
        const body = Buffer.from(await res.arrayBuffer());
        mkdirSync(path.dirname(file), { recursive: true });
        writeFileSync(`${file}.tmp`, body);
        renameSync(`${file}.tmp`, file);
        return body;
      } catch {
        return null;
      } finally {
        inflight.delete(key);
      }
    })();
    inflight.set(key, job);
  }
  return job;
}

/** 預先下載（同步腳本用）；已在本機的略過。 */
export async function prefetchDdragonImages(
  paths: readonly string[],
  options: {
    base?: string;
    fetchImpl?: FetchLike;
    concurrency?: number;
    log?: (m: string) => void;
  } = {},
): Promise<{ total: number; downloaded: number; cached: number; failed: number }> {
  const unique = [...new Set(paths)].filter(isDdragonImagePath);
  const todo = unique.filter((p) => !existsSync(fileOf(p, options.base)));
  let downloaded = 0;
  let failed = 0;
  const queue = [...todo];
  const worker = async () => {
    for (let p = queue.shift(); p; p = queue.shift()) {
      if (await ddragonImage(p, options)) downloaded++;
      else {
        failed++;
        options.log?.(`失敗：${p}`);
      }
      if ((downloaded + failed) % 300 === 0)
        options.log?.(`已處理 ${downloaded + failed}／${todo.length}`);
    }
  };
  await Promise.all(Array.from({ length: options.concurrency ?? 8 }, worker));
  return { total: unique.length, downloaded, cached: unique.length - todo.length, failed };
}

/**
 * 符文頁素材本機快取（ADR-079，AGENTS 第 11 條）：遊戲用戶端符文頁的背景循環影片、靜態場景、雕塑、
 * 基石光芒與副系裝飾（CommunityDragon `rcp-fe-lol-collections/.../perks`），經 `/cdragon/perks/<路徑>` 提供。
 * 本機有就直接回傳；沒有就向 CommunityDragon 取一次、存檔後回傳。只允許白名單內的路徑。
 * 固定 16.21 版本路徑（與 game-icons 相同，避免 latest 換圖）；用戶端改版素材時再更新。
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { mediaDir } from "./media-service";

export const CDRAGON_PERKS =
  "https://raw.communitydragon.org/16.21/plugins/rcp-fe-lol-collections/global/default/perks";

/** 符文系 → 素材資料夾名稱。 */
export const PERK_STYLE_SLUGS: Record<number, string> = {
  8000: "precision",
  8100: "domination",
  8200: "sorcery",
  8300: "inspiration",
  8400: "resolve",
};

const ALLOWED = new RegExp(
  [
    String.raw`images/construct/8[0-4]00/(construct\.png|environment\.jpg|keystones/\d{4}\.png|second/8[0-4]00\.png)`,
    String.raw`video/(precision|domination|sorcery|inspiration|resolve)/background_loop\.webm`,
    // 總覽欄（ADR-080）：各系光柱、圖示、懸停光環；共用的裝飾線與圓環；配置頁的基石外框。
    String.raw`images/(precision|domination|sorcery|inspiration|resolve)/(glow|icon|vfx)-[pdsri]\.png`,
    String.raw`images/style-picker-column/(ring|lines)\.png`,
    String.raw`images/primary-perk-selector/keystone-border\.svg`,
  ]
    .map((p) => `(?:${p})`)
    .join("|"),
);

export const isPerkAssetPath = (p: string) => new RegExp(`^(?:${ALLOWED.source})$`).test(p);

const fileOf = (p: string, base = mediaDir()) => path.join(base, "cdragon-perks", ...p.split("/"));

type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;
const inflight = new Map<string, Promise<Buffer | null>>();

/** 讀本機檔；沒有時向 CommunityDragon 取一次並存檔。取不到回傳 null（路由改導向外部網址）。 */
export async function perkAsset(
  p: string,
  options: { base?: string; fetchImpl?: FetchLike } = {},
): Promise<Buffer | null> {
  if (!isPerkAssetPath(p)) return null;
  const file = fileOf(p, options.base);
  if (existsSync(/*turbopackIgnore: true*/ file))
    return readFileSync(/*turbopackIgnore: true*/ file);
  let job = inflight.get(file);
  if (!job) {
    job = (async () => {
      try {
        const res = await (options.fetchImpl ?? fetch)(`${CDRAGON_PERKS}/${p}`, {
          signal: AbortSignal.timeout(20_000),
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
        inflight.delete(file);
      }
    })();
    inflight.set(file, job);
  }
  return job;
}

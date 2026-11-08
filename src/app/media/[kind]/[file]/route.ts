import { readFile } from "node:fs/promises";
import path from "node:path";
import { MEDIA_FILE, mediaDir } from "@/server/services/media/media-service";

const TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  svg: "image/svg+xml",
  json: "application/json",
  bin: "application/octet-stream",
};

/** 造型頭像（npm run sync:skins，ADR-068）只提供這兩個檔案。 */
const SKIN_FILES = new Set(["tiles.bin", "tiles.json"]);

/** 本機快取的戰隊 Logo／選手照片（npm run sync:media）、賽事 Logo（npm run sync:logos）、選手去背照（npm run sync:cutouts）、地圖物件美術圖（npm run sync:objective-art）、隊伍合照（npm run sync:team-photos）與造型頭像（npm run sync:skins）；檔名白名單避免路徑穿越。 */
export async function GET(_req: Request, ctx: RouteContext<"/media/[kind]/[file]">) {
  const { kind, file } = await ctx.params;
  const allowed =
    kind === "skins"
      ? SKIN_FILES.has(file)
      : ["teams", "players", "competitions", "cutouts", "objectives", "team-photos"].includes(
          kind,
        ) && MEDIA_FILE.test(file);
  if (!allowed) {
    return new Response("Not found", { status: 404 });
  }
  try {
    const body = await readFile(path.join(mediaDir(), kind, file));
    const ext = file.split(".").pop()!.toLowerCase();
    return new Response(new Uint8Array(body), {
      headers: {
        "Content-Type": TYPES[ext] ?? "application/octet-stream",
        "Cache-Control": "public, max-age=86400",
      },
    });
  } catch {
    return new Response("Not found", { status: 404 });
  }
}

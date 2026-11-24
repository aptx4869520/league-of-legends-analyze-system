import { CDRAGON_PERKS, isPerkAssetPath, perkAsset } from "@/server/services/media/perk-assets";

const TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  webm: "video/webm",
  svg: "image/svg+xml",
};

/**
 * 符文頁素材本機快取（ADR-079）：`/cdragon/perks/<與 CommunityDragon 相同的路徑>`。
 * 影片支援 Range（Safari 播放影片必須回 206）。本機沒有且外部也取不到時，導向外部網址。
 */
export async function GET(req: Request, ctx: RouteContext<"/cdragon/perks/[...path]">) {
  const { path } = await ctx.params;
  const p = path.map(decodeURIComponent).join("/");
  if (!isPerkAssetPath(p)) return new Response("Not found", { status: 404 });
  const body = await perkAsset(p);
  if (!body) return Response.redirect(`${CDRAGON_PERKS}/${p}`, 302);
  const headers: Record<string, string> = {
    "Content-Type": TYPES[p.split(".").pop()!] ?? "application/octet-stream",
    // 固定版本路徑，內容不會變。
    "Cache-Control": "public, max-age=31536000, immutable",
    "Accept-Ranges": "bytes",
  };
  const range = req.headers.get("range")?.match(/^bytes=(\d*)-(\d*)$/);
  if (range) {
    const size = body.length;
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start >= size || start > end)
      return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    return new Response(new Uint8Array(body.subarray(start, end + 1)), {
      status: 206,
      headers: {
        ...headers,
        "Content-Range": `bytes ${start}-${end}/${size}`,
        "Content-Length": String(end - start + 1),
      },
    });
  }
  return new Response(new Uint8Array(body), {
    headers: { ...headers, "Content-Length": String(body.length) },
  });
}

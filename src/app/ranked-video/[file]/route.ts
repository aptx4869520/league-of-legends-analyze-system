import {
  parseRankVideoName,
  rankVideoSource,
  readRankVideo,
} from "@/server/services/media/rank-videos";

/**
 * 官方段位影片（ADR-399）：`/ranked-video/{tier}-{promo|wings}.webm`，讀 data/cache/ranked-video/。
 * 支援 Range（瀏覽器播放影片會分段要）；本機沒有時導向 CommunityDragon 原檔。
 */
export async function GET(req: Request, ctx: RouteContext<"/ranked-video/[file]">) {
  const { file } = await ctx.params;
  const name = parseRankVideoName(file);
  if (!name) return new Response("Not found", { status: 404 });
  const body = await readRankVideo(file);
  if (!body) return Response.redirect(rankVideoSource(name.tier, name.kind), 302);
  const headers = {
    "Content-Type": "video/webm",
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=604800",
  };
  const range = /bytes=(\d*)-(\d*)/.exec(req.headers.get("range") ?? "");
  if (range) {
    const start = range[1] ? Number(range[1]) : 0;
    const end = range[2] ? Math.min(Number(range[2]), body.length - 1) : body.length - 1;
    return new Response(new Uint8Array(body.subarray(start, end + 1)), {
      status: 206,
      headers: { ...headers, "Content-Range": `bytes ${start}-${end}/${body.length}` },
    });
  }
  return new Response(new Uint8Array(body), { headers });
}

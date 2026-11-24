import { LOLESPORTS_STATIC } from "@/lib/media/lolesports-image";
import {
  isLolesportsImagePath,
  lolesportsImage,
} from "@/server/services/media/lolesports-image-cache";

const TYPES: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  svg: "image/svg+xml",
};

/**
 * lolesports 官方圖片本機快取：`/lolesports-img/<與 static.lolesports.com 相同的路徑>`。
 * 本機沒有且外部也取不到時，導向原網址。檔名含時間戳，內容不會變，可長期快取。
 */
export async function GET(_req: Request, ctx: RouteContext<"/lolesports-img/[...path]">) {
  const { path } = await ctx.params;
  const p = path.map(decodeURIComponent).join("/");
  if (!isLolesportsImagePath(p)) return new Response("Not found", { status: 404 });
  const body = await lolesportsImage(p);
  if (!body)
    return Response.redirect(`${LOLESPORTS_STATIC}/${path.map(encodeURIComponent).join("/")}`, 302);
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": TYPES[p.split(".").pop()!.toLowerCase()] ?? "application/octet-stream",
      "Cache-Control": "public, max-age=31536000, immutable",
      "Content-Length": String(body.length),
    },
  });
}

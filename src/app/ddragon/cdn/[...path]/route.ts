import {
  ddragonImage,
  DDRAGON_CDN,
  isDdragonImagePath,
  isVersionedPath,
} from "@/server/services/media/ddragon-images";

const TYPES: Record<string, string> = { png: "image/png", jpg: "image/jpeg" };

/**
 * Data Dragon 圖片本機快取（ADR-071）：`/ddragon/cdn/<與 Data Dragon 相同的路徑>`。
 * 本機沒有、而且 Data Dragon 也取不到時，導向外部網址讓瀏覽器自己試（AGENTS 第 10 條）。
 */
export async function GET(_req: Request, ctx: RouteContext<"/ddragon/cdn/[...path]">) {
  const { path } = await ctx.params;
  const p = path.map(decodeURIComponent).join("/");
  if (!isDdragonImagePath(p)) return new Response("Not found", { status: 404 });
  const body = await ddragonImage(p);
  if (!body) return Response.redirect(`${DDRAGON_CDN}/${p}`, 302);
  return new Response(new Uint8Array(body), {
    headers: {
      "Content-Type": TYPES[p.split(".").pop()!] ?? "application/octet-stream",
      "Cache-Control": isVersionedPath(p)
        ? "public, max-age=31536000, immutable"
        : "public, max-age=604800",
    },
  });
}

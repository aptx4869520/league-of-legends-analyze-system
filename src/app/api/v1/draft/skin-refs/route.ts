import { connection } from "next/server";
import { aspectKey, skinReferences } from "@/server/services/draft/skin-references";

/**
 * 選用格比對資料（ADR-070）：GET ?aspect=<選用格寬÷高>，回傳 int8 二進位；
 * 標頭帶每張頭像的視窗數、特徵維度與版本。本機沒有同步頭像時 404（瀏覽器改用預設造型原畫）。
 */
export async function GET(request: Request) {
  await connection();
  const aspect = Number(new URL(request.url).searchParams.get("aspect"));
  if (!Number.isFinite(aspect) || aspect < 0.2 || aspect > 3) {
    return Response.json({ error: "aspect 參數錯誤" }, { status: 400 });
  }
  const refs = skinReferences(aspect);
  if (!refs)
    return Response.json({ error: "尚未同步造型頭像（npm run sync:skins）" }, { status: 404 });
  // Node 的 Buffer 底層型別是 ArrayBufferLike，Response 只接受 ArrayBuffer。
  const body = new Uint8Array(
    refs.data.buffer as ArrayBuffer,
    refs.data.byteOffset,
    refs.data.byteLength,
  );
  return new Response(body, {
    headers: {
      "Content-Type": "application/octet-stream",
      "X-Per-Tile": String(refs.perTile),
      "X-Dims": String(refs.dims),
      "X-Tiles": String(refs.tiles),
      "X-Aspect": aspectKey(aspect),
      "X-Version": refs.version,
      "Cache-Control": "private, max-age=86400",
    },
  });
}

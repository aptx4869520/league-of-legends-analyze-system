import { connection } from "next/server";
import { aspectKey } from "@/server/services/draft/skin-references";
import { centeredReferences } from "@/server/services/draft/centered-references";

/**
 * 置中版原畫的選用格比對資料（ADR-260）：GET ?aspect=<選用格寬÷高>，回傳 int8 二進位；
 * 標頭帶特徵維度與每個英雄的視窗數（X-Runs，JSON：[英雄 ID, 列數]）。本機沒有置中版原畫時 404（瀏覽器只用造型頭像）。
 */
export async function GET(request: Request) {
  await connection();
  const aspect = Number(new URL(request.url).searchParams.get("aspect"));
  if (!Number.isFinite(aspect) || aspect < 0.2 || aspect > 3) {
    return Response.json({ error: "aspect 參數錯誤" }, { status: 400 });
  }
  const refs = await centeredReferences(aspect);
  if (!refs)
    return Response.json({ error: "尚未下載置中版原畫（npm run sync:images）" }, { status: 404 });
  const body = new Uint8Array(
    refs.data.buffer as ArrayBuffer,
    refs.data.byteOffset,
    refs.data.byteLength,
  );
  return new Response(body, {
    headers: {
      "Content-Type": "application/octet-stream",
      "X-Dims": String(refs.dims),
      "X-Runs": JSON.stringify(refs.runs),
      "X-Aspect": aspectKey(aspect),
      "X-Version": refs.version,
      "Cache-Control": "private, max-age=86400",
    },
  });
}

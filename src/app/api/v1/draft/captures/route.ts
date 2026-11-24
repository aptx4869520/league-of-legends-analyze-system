import { CaptureStore, MAX_FRAME_BYTES } from "@/server/services/draft/capture-store";
import { resolveIdentity } from "@/server/access/access";

/**
 * 讀轉播時自動存畫面（ADR-138）。只接受擁有者（ADR-267）：畫面寫到這台電腦的 data/captures/，朋友不能寫入。
 * 有 image 欄位＝存一張畫面；只有 summary＝存這一局的結果與自評。
 */
export async function POST(request: Request) {
  if (resolveIdentity(request.headers).role !== "owner")
    return Response.json({ error: "只有擁有者可以存畫面" }, { status: 403 });
  if (Number(request.headers.get("content-length") ?? 0) > MAX_FRAME_BYTES + 512 * 1024)
    return Response.json({ error: "資料太大" }, { status: 413 });
  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return Response.json({ error: "格式錯誤" }, { status: 400 });
  }
  const session = form.get("session");
  if (typeof session !== "string") return Response.json({ error: "缺少場次" }, { status: 400 });
  const store = new CaptureStore();
  const image = form.get("image");
  const meta = form.get("meta");
  const summary = form.get("summary");
  const result =
    image instanceof Blob && typeof meta === "string"
      ? store.saveFrame(session, Buffer.from(await image.arrayBuffer()), meta)
      : typeof summary === "string"
        ? store.saveSummary(session, summary)
        : ({ ok: false, error: "缺少內容" } as const);
  return result.ok
    ? Response.json({ data: { frames: result.frames } })
    : Response.json({ error: result.error }, { status: 400 });
}

import { NextResponse, type NextRequest } from "next/server";
import { decideAccess, pageOf, recordSeen } from "@/server/access/access";

/**
 * 存取控制（ADR-267）：每個請求先判斷是誰——擁有者全部可用；朋友唯讀、不能進 /settings 與 /admin、
 * 不能做任何寫入；不在名單內的一律 403。寫入動作本身另有 requireOwner()，這裡只是第一道。
 */
export function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const decision = decideAccess({ path, method: request.method, headers: request.headers });
  if (!decision.allowed) {
    const wantsJson = path.startsWith("/api/");
    return wantsJson
      ? NextResponse.json({ error: decision.reason }, { status: 403 })
      : new NextResponse(
          `<!doctype html><meta charset="utf-8"><title>403</title><body style="font-family:system-ui;background:#0b0b0c;color:#ccc;display:grid;place-items:center;height:100vh;margin:0"><p>${decision.reason}</p></body>`,
          { status: 403, headers: { "content-type": "text/html; charset=utf-8" } },
        );
  }
  recordSeen(decision.identity, pageOf(path));
  return NextResponse.next();
}

export const config = {
  // 靜態檔與圖片最佳化不需要判斷；其他（分頁、API、本機圖片快取）都要。
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};

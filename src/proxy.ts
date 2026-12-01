import { NextResponse, type NextRequest } from "next/server";
import {
  VERIFIED_EMAIL_HEADER,
  accessMode,
  decideAccess,
  pageOf,
  recordSeen,
} from "@/server/access/access";
import { cfAccessConfigFromEnv, verifyCfAccessJwt } from "@/server/access/cf-access";
import { DEPLOY_TOKEN_HEADER, isDeployRequest } from "@/server/access/deploy-token";
import {
  INVITE_COOKIE,
  INVITE_HEADER,
  inviteBaseUrl,
  inviteHeaderValue,
  redeemInvite,
  sessionCookie,
  verifySession,
} from "@/server/access/invites";

const page403 = (reason: string) =>
  new NextResponse(
    `<!doctype html><meta charset="utf-8"><title>403</title><body style="font-family:system-ui;background:#0b0b0c;color:#ccc;display:grid;place-items:center;height:100vh;margin:0"><p>${reason}</p></body>`,
    { status: 403, headers: { "content-type": "text/html; charset=utf-8" } },
  );

/**
 * 存取控制（ADR-267）：每個請求先判斷是誰——擁有者全部可用；朋友唯讀、不能進 /settings 與 /admin、
 * 不能做任何寫入；不在名單內的一律 403。寫入動作本身另有 requireOwner()，這裡只是第一道。
 */
export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  // 內部標頭只能由這裡設定：外部送進來的一律先刪掉，避免偽造身分。
  const headers = new Headers(request.headers);
  headers.delete(VERIFIED_EMAIL_HEADER);
  headers.delete(DEPLOY_TOKEN_HEADER);
  headers.delete(INVITE_HEADER);
  if (accessMode() === "cloudflare") {
    // 部署腳本在主機本機的健康檢查與預熱：匿名、唯讀放行（src/server/access/deploy-token.ts）。
    if (isDeployRequest(request.headers.get(DEPLOY_TOKEN_HEADER), request.method))
      return NextResponse.next({ request: { headers } });
    // 雲端：驗證 Cloudflare Access 的 JWT，通過才放入 email（使用者 2026-11-30，方案 C）。
    const cfg = cfAccessConfigFromEnv();
    if (cfg) {
      try {
        const result = await verifyCfAccessJwt(request.headers.get("cf-access-jwt-assertion"), cfg);
        if (result.ok && result.email) headers.set(VERIFIED_EMAIL_HEADER, result.email);
      } catch {
        // 取不到公鑰等錯誤：視為沒登入（拒絕），不放行。
      }
    }
    // 邀請連結（src/server/access/invites.ts）：開 /i/<token> 換 cookie，之後憑 cookie 以訪客唯讀。
    const base = inviteBaseUrl();
    if (base && path.startsWith("/i/")) {
      const invite = redeemInvite(path.slice(3));
      if (!invite) return page403("邀請連結無效、已過期或已撤銷");
      const res = NextResponse.redirect(`${base}/`);
      res.cookies.set(INVITE_COOKIE, sessionCookie(invite), {
        httpOnly: true,
        secure: true,
        sameSite: "lax",
        path: "/",
        expires: new Date(invite.expiresAt),
      });
      return res;
    }
    if (base && !headers.get(VERIFIED_EMAIL_HEADER)) {
      const invite = verifySession(request.cookies.get(INVITE_COOKIE)?.value);
      if (invite) headers.set(INVITE_HEADER, inviteHeaderValue(invite));
    }
  }
  const decision = decideAccess({ path, method: request.method, headers });
  if (!decision.allowed) {
    // 邀請用的子網域沒有有效 cookie：多半是連結過期或被撤銷。
    const base = inviteBaseUrl();
    if (base && request.headers.get("host") === new URL(base).host && !path.startsWith("/api/"))
      return page403("邀請已過期或已撤銷，請向網站擁有者索取新的連結");
    const wantsJson = path.startsWith("/api/");
    return wantsJson
      ? NextResponse.json({ error: decision.reason }, { status: 403 })
      : page403(decision.reason);
  }
  recordSeen(decision.identity, pageOf(path));
  return NextResponse.next({ request: { headers } });
}

export const config = {
  // 靜態檔與圖片最佳化不需要判斷；其他（分頁、API、本機圖片快取）都要。
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};

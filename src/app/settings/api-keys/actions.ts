"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { RIOT_PLATFORMS } from "@/lib/config/riot";
import { resolveIdentity } from "@/server/access/access";
import { getApiKeyService, SECRET_NAMES } from "@/server/services/settings/api-key-service";

const PAGE = "/settings/api-keys";
const nameSchema = z.enum(SECRET_NAMES);
const platformSchema = z.enum(RIOT_PLATFORMS.map((p) => p.id) as [string, ...string[]]);

/** Server Action 可被直接 POST，因此每個 action 都重新檢查身分與輸入（ADR-018；ADR-267 改看身分，只有擁有者）。 */
async function requireLocal() {
  const who = resolveIdentity(await headers());
  // 金鑰只能在執行本程式的電腦上設定（ADR-018），經由 Tailscale 的擁有者也不行。
  if (who.role !== "owner" || who.via !== "local")
    redirect(`${PAGE}?error=${encodeURIComponent("只能在執行本程式的電腦上設定金鑰")}`);
}

function done(result: { ok: true } | { ok: false; error: string }, okMessage: string): never {
  // 訊息只含固定文字，不含金鑰。
  redirect(
    result.ok
      ? `${PAGE}?ok=${encodeURIComponent(okMessage)}`
      : `${PAGE}?error=${encodeURIComponent(result.error)}`,
  );
}

export async function saveKeyAction(formData: FormData) {
  await requireLocal();
  const name = nameSchema.safeParse(formData.get("name"));
  const value = z.string().max(500).safeParse(formData.get("value"));
  if (!name.success || !value.success) done({ ok: false, error: "輸入格式錯誤" }, "");
  done(getApiKeyService().save(name.data, value.data), "已儲存（只顯示末 4 碼）");
}

export async function removeKeyAction(formData: FormData) {
  await requireLocal();
  const name = nameSchema.safeParse(formData.get("name"));
  if (!name.success) done({ ok: false, error: "輸入格式錯誤" }, "");
  done(getApiKeyService().remove(name.data), "已移除");
}

export async function testRiotKeyAction(formData: FormData) {
  await requireLocal();
  const platform = platformSchema.safeParse(formData.get("platform"));
  if (!platform.success) done({ ok: false, error: "平台選擇錯誤" }, "");
  const result = await getApiKeyService().testRiot(
    platform.data as (typeof RIOT_PLATFORMS)[number]["id"],
  );
  done(result, "Riot API key 驗證成功");
}

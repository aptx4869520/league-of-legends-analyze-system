"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { loadAccess, requireOwner } from "@/server/access/access";
import {
  removeMember,
  syncCurrentAccess,
  upsertMember,
  writeAccess,
  type StoreResult,
} from "@/server/access/access-store";

const PAGE = "/settings/access";

function back(kind: "ok" | "error", message: string): never {
  redirect(`${PAGE}?${kind}=${encodeURIComponent(message)}`);
}

/** 存檔後同步 Cloudflare；本機模式（沒有 CF_* 設定）只存檔。同步失敗時名單仍已存檔，可按重新同步。 */
async function commit(result: StoreResult, okMessage: string): Promise<never> {
  if (!result.ok) back("error", result.error);
  writeAccess(result.config);
  const sync = await syncCurrentAccess();
  if (sync === null) back("ok", okMessage);
  if (sync.ok) back("ok", `${okMessage}，已同步 Cloudflare（${sync.count} 人）`);
  back("error", `${okMessage}，但 Cloudflare 同步失敗：${sync.error}`);
}

const memberSchema = z.object({
  login: z.string().max(254),
  name: z.string().max(80).optional(),
  role: z.enum(["owner", "friend"]),
});

/** Server Action 可被直接 POST，每個都重新確認是擁有者（ADR-267）。 */
export async function saveMemberAction(formData: FormData) {
  await requireOwner();
  const parsed = memberSchema.safeParse({
    login: formData.get("login"),
    name: formData.get("name") || undefined,
    role: formData.get("role"),
  });
  if (!parsed.success) back("error", "輸入格式錯誤");
  await commit(
    upsertMember(loadAccess(), parsed.data),
    `已儲存 ${parsed.data.login.trim().toLowerCase()}`,
  );
}

export async function removeMemberAction(formData: FormData) {
  await requireOwner();
  const login = z.string().max(254).safeParse(formData.get("name"));
  if (!login.success) back("error", "輸入格式錯誤");
  await commit(removeMember(loadAccess(), login.data), `已移除 ${login.data}`);
}

export async function resyncAction() {
  await requireOwner();
  const sync = await syncCurrentAccess();
  if (sync === null) back("error", "這台主機沒有設定 Cloudflare（本機模式不需要同步）");
  if (sync.ok) back("ok", `已同步 Cloudflare（${sync.count} 人）`);
  back("error", `Cloudflare 同步失敗：${sync.error}`);
}

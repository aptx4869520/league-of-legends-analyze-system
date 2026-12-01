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
import { createInvite, inviteBaseUrl, revokeInvite } from "@/server/access/invites";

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

/** 邀請連結（src/server/access/invites.ts）：產生一條 24 小時有效的連結。 */
export async function createInviteAction(formData: FormData) {
  await requireOwner();
  if (!inviteBaseUrl()) back("error", "這台主機沒有設定 INVITE_BASE_URL，無法產生邀請連結");
  const label = z.string().max(80).safeParse(formData.get("label"));
  if (!label.success) back("error", "輸入格式錯誤");
  const r = createInvite(label.data);
  if (!r.ok) back("error", r.error);
  back("ok", `已產生「${r.invite.label}」的邀請連結，24 小時內有效`);
}

export async function revokeInviteAction(formData: FormData) {
  await requireOwner();
  const id = z
    .string()
    .regex(/^[0-9a-f]{12}$/)
    .safeParse(formData.get("name"));
  if (!id.success) back("error", "輸入格式錯誤");
  if (!revokeInvite(id.data)) back("error", "找不到這條連結，或已經撤銷");
  back("ok", "已撤銷邀請連結，用這條連結進來的人會立即失去權限");
}

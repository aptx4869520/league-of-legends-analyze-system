"use server";

import { requireOwner } from "@/server/access/access";
import { SOLOQ_WINDOWS, type SoloqWindow } from "@/server/services/soloq/soloq-crawl";
import { createTierListFromAuto } from "@/server/services/tier/auto-tier-service";
import { getTierService } from "@/server/services/tier/tier-service";

/*
 * Tier 表的 Server Functions。只有擁有者能寫入（ADR-267，朋友唯讀）；
 * 所有輸入在 service 內以 zod 重新驗證。公開部署前必須另行評估驗證與授權（TESTING §5）。
 */
export async function createTierListAction(name: string): Promise<string> {
  await requireOwner();
  return getTierService().create(String(name ?? "")).id;
}

export async function saveTierListAction(list: unknown) {
  await requireOwner();
  return getTierService().save(list);
}

export async function importTierListAction(list: unknown) {
  await requireOwner();
  return getTierService().importAsNew(list);
}

export async function deleteTierListAction(id: string): Promise<boolean> {
  await requireOwner();
  return getTierService().remove(String(id ?? ""));
}

/** 以系統 Tier 為起點建立新的手排表（ADR-052）；來源與篩選條件在這裡重新驗證。 */
export async function createTierListFromAutoAction(input: {
  source?: "pro" | "soloq";
  competitionIds?: string[];
  year?: number | null;
  patch?: string | null;
  window?: string;
  name: string;
}): Promise<string> {
  await requireOwner();
  const name = String(input.name ?? "").slice(0, 40) || "系統 Tier（起點）";
  if (input.source === "soloq") {
    const window = (SOLOQ_WINDOWS as readonly string[]).includes(String(input.window))
      ? (input.window as SoloqWindow)
      : "7d";
    return createTierListFromAuto({ kind: "soloq", window }, name);
  }
  const competitionIds = (input.competitionIds ?? []).filter((c) => /^[a-z0-9-]{1,40}$/.test(c));
  const year = Number.isInteger(input.year) ? input.year : null;
  const patch =
    typeof input.patch === "string" && /^\d+\.\d+$/.test(input.patch) ? input.patch : null;
  return createTierListFromAuto({ kind: "pro", filter: { competitionIds, year, patch } }, name);
}

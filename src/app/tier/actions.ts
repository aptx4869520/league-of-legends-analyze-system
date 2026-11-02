"use server";

import { getTierService } from "@/server/services/tier/tier-service";

/*
 * Tier 表的 Server Functions。本工具只在本機執行、沒有登入（PRD 非目標）；
 * 所有輸入在 service 內以 zod 重新驗證。公開部署前必須加入驗證與授權（TESTING §5）。
 */
export async function createTierListAction(name: string): Promise<string> {
  return getTierService().create(String(name ?? "")).id;
}

export async function saveTierListAction(list: unknown) {
  return getTierService().save(list);
}

export async function importTierListAction(list: unknown) {
  return getTierService().importAsNew(list);
}

export async function deleteTierListAction(id: string): Promise<boolean> {
  return getTierService().remove(String(id ?? ""));
}

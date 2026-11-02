"use server";

import { getDraftService } from "@/server/services/draft/draft-service";

/* BP 輸入（本機單人工具；service 內驗證規則與英雄 ID）。 */
export async function draftActAction(
  gameId: string,
  championId: string | null,
  rulesetId: string | null,
) {
  return getDraftService().act(
    String(gameId),
    championId === null ? null : String(championId),
    rulesetId,
  );
}

export async function draftUndoAction(gameId: string) {
  return getDraftService().undo(String(gameId));
}

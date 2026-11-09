"use server";

import { requireOwner } from "@/server/access/access";
import { redirect } from "next/navigation";
import { getMatchService } from "@/server/services/match/match-service";

/** 開始下一局並前往控制台（本機單人工具；輸入在 service 內驗證）。 */
export async function startNextGameAction(formData: FormData) {
  await requireOwner();
  const seriesId = String(formData.get("seriesId") ?? "");
  const blueTeamId = String(formData.get("blueTeamId") ?? "");
  const result = getMatchService().startNextGame(seriesId, blueTeamId);
  if (!result.ok) redirect(`/series/${seriesId}?error=${encodeURIComponent(result.error)}`);
  redirect(`/series/${seriesId}/games/${result.ordinal}`);
}

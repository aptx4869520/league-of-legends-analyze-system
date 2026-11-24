"use server";

import { requireOwner } from "@/server/access/access";
import { getMatchService } from "@/server/services/match/match-service";

/*
 * 單局事件的 Server Functions（本機單人工具，無登入；輸入在 service 內重新驗證）。
 */
export async function recordEventAction(input: {
  gameId: string;
  clientEventId: string;
  payload: unknown;
  gameTimeMs: number | null;
}) {
  await requireOwner();
  return getMatchService().record({
    gameId: String(input?.gameId ?? ""),
    clientEventId: String(input?.clientEventId ?? ""),
    payload: input?.payload,
    gameTimeMs: typeof input?.gameTimeMs === "number" ? input.gameTimeMs : null,
  });
}

export async function voidEventAction(gameId: string, eventId: number, reason: string) {
  await requireOwner();
  return getMatchService().void(String(gameId), Number(eventId), String(reason ?? ""));
}

export async function correctEventAction(
  gameId: string,
  eventId: number,
  payload: unknown,
  gameTimeMs: number | null,
  reason: string,
) {
  await requireOwner();
  return getMatchService().correct(
    String(gameId),
    Number(eventId),
    payload,
    typeof gameTimeMs === "number" ? gameTimeMs : null,
    String(reason ?? ""),
  );
}

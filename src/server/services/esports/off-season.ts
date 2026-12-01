/**
 * Live 頁沒有比賽時的資料（使用者 2026-11-25 選 B＋A）：下一場已排定的比賽與計算倒數用的當下時間。
 * 全部是本機資料，不發外部請求。
 */
import { showEventOf } from "./show-events";
import { getDatabase } from "@/server/db/client";
import { EsportsRepository } from "@/server/repositories/esports-repository";

export function offSeasonData() {
  const repo = new EsportsRepository(getDatabase());
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const next = repo.listSeries({ finished: false, from: nowIso })[0] ?? null;
  const event = next ? showEventOf(next.id) : null;
  return {
    now,
    next,
    event: event && { name: event.name, logoId: event.logoId },
  };
}

/** 最近結束的 5 場（賽程頁 Events 下方，使用者 2026-12-01 從 Live 頁搬過去）。本機資料，不發外部請求。 */
export function recentResultsData() {
  const repo = new EsportsRepository(getDatabase());
  return repo.listSeries({ finished: true, to: new Date().toISOString() }).slice(0, 5);
}

/**
 * 賽程頁空狀態用：下一場比賽與當下時間。
 * 依目前篩選的範圍找（使用者 2026-11-25：選 Main／Cups 時不該出現表演賽）：competitionIds 限定賽事，
 * eventSlug 限定表演賽活動；都不給時是全站。
 */
export function nextMatchData(
  scope: { competitionIds?: readonly string[] | null; eventSlug?: string | null } = {},
) {
  const now = Date.now();
  const next =
    new EsportsRepository(getDatabase())
      .listSeries({
        finished: false,
        from: new Date(now).toISOString(),
        ...(scope.competitionIds ? { competitionIds: [...scope.competitionIds] } : {}),
      })
      .find((s) => !scope.eventSlug || showEventOf(s.id)?.slug === scope.eventSlug) ?? null;
  // 表演賽附上活動名稱與 Logo（使用者 2026-11-25）。
  const event = next ? showEventOf(next.id) : null;
  return { now, next, event: event && { name: event.name, logoId: event.logoId } };
}

import { connection } from "next/server";
import { tournamentStats } from "@/server/services/draft/tournament-stats";

/** 鎖定資訊卡用（ADR-124）：GET ?team=a&team=b，回傳兩隊目前這段賽事的英雄 Fearless 數據。 */
export async function GET(request: Request) {
  await connection();
  const teams = new URL(request.url).searchParams.getAll("team").filter(Boolean).slice(0, 2);
  return Response.json({
    data: tournamentStats(teams),
    meta: { source: "local-import", dataMode: "historical", note: "已匯入的賽後資料" },
  });
}

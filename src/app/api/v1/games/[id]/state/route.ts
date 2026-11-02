import { connection } from "next/server";
import { getMatchService } from "@/server/services/match/match-service";

/** 單局狀態（ARCHITECTURE §7）。第二個視窗以輪詢取得更新。 */
export async function GET(_request: Request, { params }: RouteContext<"/api/v1/games/[id]/state">) {
  await connection();
  const { id } = await params;
  const state = getMatchService().state(id);
  if (!state) {
    return Response.json(
      { type: "about:blank", title: "找不到對局", status: 404 },
      { status: 404, headers: { "content-type": "application/problem+json" } },
    );
  }
  return Response.json(
    { data: state, meta: state.meta },
    { headers: { "cache-control": "no-store" } },
  );
}

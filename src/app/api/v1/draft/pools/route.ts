import { connection } from "next/server";
import {
  currentLineupWithHandles,
  getDraftPredictor,
} from "@/server/services/draft/draft-predictor";

/**
 * BP 頁雙方選手英雄池（使用者 2026-11-06）。GET ?blue=<隊伍 ID>&red=<隊伍 ID>，任一方可省略。
 * 回傳先發每位選手近半年的比賽英雄場數、勝場與「雙方選手中只有他用過」標記。
 */
export async function GET(request: Request) {
  await connection();
  const params = new URL(request.url).searchParams;
  const now = Date.now();
  const predictor = getDraftPredictor();
  const lineup = (key: "blue" | "red") => {
    const teamId = params.get(key);
    return teamId ? currentLineupWithHandles(teamId) : [];
  };
  const blue = lineup("blue");
  // 雙方十人一起比較「只有他用過」，再依原本的隊伍分開。
  const all = predictor.pools([...blue, ...lineup("red")], now);
  return Response.json({
    // 近半年沒有比賽紀錄的選手（新人、替補）不列，免得多出空列。
    data: {
      blue: all.slice(0, blue.length).filter((p) => p.champions.length > 0),
      red: all.slice(blue.length).filter((p) => p.champions.length > 0),
    },
    meta: { source: "local-db", dataMode: "historical", days: 180 },
  });
}

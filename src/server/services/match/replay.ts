import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { gameEventPayloadSchema, type GameEventPayload } from "@/lib/match/events";

export interface ReplayEvent {
  gameTimeMs: number;
  payload: GameEventPayload;
}

const schema = z.object({
  events: z.array(
    z.object({ gameTimeMs: z.number().int().min(0), payload: gameEventPayloadSchema }),
  ),
});

/** 自製模擬時間軸（E-03）。只供前端重播，不寫入資料庫，畫面標示為「模擬」。 */
export function loadDemoReplay(): ReplayEvent[] {
  const file = path.join(process.cwd(), "data", "fixtures", "events", "demo-timeline.json");
  return schema
    .parse(JSON.parse(readFileSync(file, "utf8")))
    .events.sort((a, b) => a.gameTimeMs - b.gameTimeMs);
}

/// <reference lib="webworker" />
/**
 * 轉播辨識的比對放在背景執行緒（使用者 2026-11-09：讀轉播時畫面卡卡的）：實測一輪完整比對在主執行緒上
 * 卡 255ms，每 0.5 秒一次，動畫與點擊都會頓。這裡只做「一格跟所有參考圖比」這件重活，其餘判斷（穩定、
 * 計時條、選完沒）仍在畫面那邊。比對函式與主執行緒共用同一份程式（screen-recognition.ts），結果相同。
 */
import {
  matchPacked,
  matchSlot,
  type Match,
  type PackedReferences,
  type Pixels,
  type Rect,
  type Reference,
  type SlotKind,
} from "@/lib/draft/screen-recognition";

export interface MatchJob {
  id: string;
  kind: SlotKind;
  /** 這一格周圍裁下來的像素（cropForMatch）。 */
  px: Pixels;
  rect: Rect;
  /** 選用格是哪一方：遮掉選手名那一欄用（ADR-263）。 */
  side?: "blue" | "red";
}

export type MatchWorkerRequest =
  | { type: "refs"; ban: Reference[]; pick: Reference[]; packed: PackedReferences | null }
  | { type: "match"; seq: number; jobs: MatchJob[] };

export interface MatchWorkerResponse {
  type: "result";
  seq: number;
  results: Array<{ id: string; match: Match }>;
}

let refs: Record<SlotKind, Reference[]> = { ban: [], pick: [] };
let packed: PackedReferences | null = null;

self.onmessage = (e: MessageEvent<MatchWorkerRequest>) => {
  const msg = e.data;
  if (msg.type === "refs") {
    refs = { ban: msg.ban, pick: msg.pick };
    packed = msg.packed;
    return;
  }
  const results = msg.jobs.map((j) => ({
    id: j.id,
    match:
      j.kind === "pick" && packed
        ? matchPacked(j.px, j.rect, packed, undefined, j.side)
        : matchSlot(j.px, j.rect, j.kind, refs[j.kind]),
  }));
  (self as unknown as Worker).postMessage({
    type: "result",
    seq: msg.seq,
    results,
  } satisfies MatchWorkerResponse);
};

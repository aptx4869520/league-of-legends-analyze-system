import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

/**
 * 讀轉播時自動存下的畫面（使用者 2026-11-07，ADR-138）：之後用來學辨識參考（`npm run learn:bp-refs`）。
 * 存在 `data/captures/<場次>/`（已排除於 git），PNG＋JSON 與手動匯出同格式。只存使用者自己分享的畫面。
 */
export const MAX_FRAME_BYTES = 12 * 1024 * 1024;
export const MAX_META_BYTES = 256 * 1024;
/** 一個場次最多存幾張；超過就不再存，避免忘記關掉時一直累積。 */
export const MAX_FRAMES_PER_SESSION = 120;

const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47];

export type CaptureResult = { ok: true; frames: number } | { ok: false; error: string };

/** 場次名稱只留安全字元，不能跳出 captures 資料夾；清完沒有內容就回傳 null。 */
export function captureSession(raw: string): string | null {
  const clean = raw
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 100);
  return clean || null;
}

type SideHits = {
  ban: { hit: number; total: number };
  pick: { hit: number; total: number };
};

export interface CaptureSummary {
  session: string;
  at: string;
  label: string | null;
  hits: { blue: SideHits; red: SideHits };
}

export class CaptureStore {
  constructor(private readonly root = path.join(process.cwd(), "data", "captures")) {}

  private dir(session: string) {
    const name = captureSession(session);
    return name ? path.join(this.root, name) : null;
  }

  private frameCount(dir: string) {
    try {
      return readdirSync(dir).filter((f) => f.endsWith(".png")).length;
    } catch {
      return 0;
    }
  }

  saveFrame(session: string, png: Buffer, meta: string, at = new Date()): CaptureResult {
    const dir = this.dir(session);
    if (!dir) return { ok: false, error: "場次名稱不正確" };
    if (png.length === 0 || png.length > MAX_FRAME_BYTES)
      return { ok: false, error: "圖片大小不符" };
    if (!PNG_MAGIC.every((b, i) => png[i] === b)) return { ok: false, error: "不是 PNG 圖片" };
    if (Buffer.byteLength(meta) > MAX_META_BYTES) return { ok: false, error: "資料太大" };
    try {
      JSON.parse(meta);
    } catch {
      return { ok: false, error: "資料格式錯誤" };
    }
    const frames = this.frameCount(dir);
    if (frames >= MAX_FRAMES_PER_SESSION) return { ok: false, error: "這個場次已達上限" };
    mkdirSync(dir, { recursive: true });
    const stamp = at.toISOString().replace(/[:.]/g, "-");
    // 同名檔案是 learn:bp-refs 配對 PNG 與 JSON 的方式。
    writeFileSync(path.join(dir, `bp-frame-${stamp}.png`), png);
    writeFileSync(path.join(dir, `bp-frame-${stamp}.json`), meta);
    return { ok: true, frames: frames + 1 };
  }

  /** 所有場次的自評（Analysis 頁走勢用）；壞掉或沒有自評的略過，時間取檔案修改時間。 */
  summaries(): CaptureSummary[] {
    let sessions: string[];
    try {
      sessions = readdirSync(this.root);
    } catch {
      return [];
    }
    const out: CaptureSummary[] = [];
    for (const session of sessions) {
      const file = path.join(this.root, session, "summary.json");
      try {
        const d = JSON.parse(readFileSync(file, "utf8")) as {
          game?: number;
          names?: { blue?: string; red?: string };
          hits?: CaptureSummary["hits"];
        };
        if (!d.hits?.blue?.ban || !d.hits.red?.ban) continue;
        out.push({
          session,
          at: statSync(file).mtime.toISOString(),
          label: d.names ? `${d.names.blue} vs ${d.names.red} G${d.game}` : null,
          hits: d.hits,
        });
      } catch {
        continue;
      }
    }
    return out;
  }

  /** 這一局的結果與自評（覆寫），之後比較模型有沒有進步。 */
  saveSummary(session: string, summary: string): CaptureResult {
    const dir = this.dir(session);
    if (!dir) return { ok: false, error: "場次名稱不正確" };
    if (Buffer.byteLength(summary) > MAX_META_BYTES) return { ok: false, error: "資料太大" };
    try {
      JSON.parse(summary);
    } catch {
      return { ok: false, error: "資料格式錯誤" };
    }
    mkdirSync(dir, { recursive: true });
    writeFileSync(path.join(dir, "summary.json"), summary);
    return { ok: true, frames: this.frameCount(dir) };
  }
}

/**
 * 官方改版說明的本機快取（ADR-056）：`npm run sync:patches` 寫入 data/cache/patch-notes/<版本>.json，改版頁讀取。
 * 不動資料庫結構；預設只保留近 12 個版本（約半年）。
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type {
  PatchChange,
  PatchEntity,
  PatchNote,
} from "@/server/providers/riot-patch-notes/client";

// UI 只能透過 service 取得型別（lint 禁止 UI 直接引用 provider）。
export type { PatchChange, PatchEntity, PatchNote };

export interface StoredPatchNote extends PatchNote {
  fetchedAt: string;
}

const defaultDir = () => path.join(process.cwd(), "data", "cache", "patch-notes");
const byVersion = (a: { version: string }, b: { version: string }) =>
  b.version.localeCompare(a.version, undefined, { numeric: true });

export function patchNoteFile(version: string, dir = defaultDir()) {
  return path.join(dir, `${version.replace(/[^0-9.]/g, "")}.json`);
}

export function writePatchNote(note: StoredPatchNote, dir = defaultDir()) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(patchNoteFile(note.version, dir), `${JSON.stringify(note)}\n`);
}

/** 已快取的所有版本（新到舊）。 */
export function readPatchNotes(dir = defaultDir()): StoredPatchNote[] {
  if (!existsSync(dir)) return [];
  const out: StoredPatchNote[] = [];
  for (const f of readdirSync(dir)) {
    if (!/^\d+\.\d+\.json$/.test(f)) continue;
    try {
      out.push(JSON.parse(readFileSync(path.join(dir, f), "utf8")) as StoredPatchNote);
    } catch {
      // 壞掉的檔案略過，下次同步會重寫。
    }
  }
  return out.sort(byVersion);
}

/** 某英雄（Data Dragon 代稱）在近期各版本的官方改動（新到舊）。 */
export function championPatchHistory(key: string, dir = defaultDir()) {
  return readPatchNotes(dir).flatMap((n) =>
    n.champions
      .filter((c) => c.key === key)
      .map((c) => ({ version: n.version, publishedAt: n.publishedAt, url: n.url, change: c })),
  );
}

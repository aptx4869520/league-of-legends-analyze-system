/**
 * 選手頁、隊伍頁的 PTT 分頁（使用者 2026-11-25）：和轉會區的抓取規則分開。轉會消息管線只收「轉會相關、最近 30 天」，
 * 選手頁常常只剩一兩篇；這裡改用 PTT LoL 板站內搜尋，依選手名字或隊伍代號抓最近兩頁（約 40 篇），
 * 篩成和比賽、選手表現比較相關的原文：
 * - 保留：[賽後] [情報] [外絮] [新聞] [討論] [閒聊]（閒聊常是在討論比賽與表現）。
 * - 排除：Re:／Fw: 回文、[問題] [Live] [心得] [影片] 與沒有分類標籤的文章。
 * - 標題要真的提到關鍵字（英數關鍵字看英數邊界，避免 T1 配到 T10）。
 * 快取：每個關鍵字 3 小時更新一次；有舊資料時先回舊的、背景更新；連不上時沿用上一份並標示（AGENTS 第 10 條），
 * 快照存在 data/cache/ptt-search/，重啟後仍可沿用。個人非商用（ADR-020），每頁之間間隔 800ms。
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { searchBoard, type PttListItem } from "@/server/providers/ptt/client";
import { mentions } from "./hupu-news-service";

const TTL = 3 * 60 * 60_000;
const ERROR_BACKOFF = 10 * 60_000;
const KEEP_TAGS = new Set(["賽後", "情報", "外絮", "新聞", "討論", "閒聊"]);

export interface PttMentions {
  items: PttListItem[];
  fetchedAt: string;
  stale: boolean;
}

interface Entry {
  value: PttMentions | null;
  checkedAt: number;
  inflight: Promise<void> | null;
}

const memory = new Map<string, Entry>();
const dir = () => path.join(process.cwd(), "data", "cache", "ptt-search");
const fileOf = (key: string) =>
  path.join(dir(), `${Buffer.from(key).toString("base64url").slice(0, 80)}.json`);

/** 標題的分類標籤，例如「[閒聊] …」→「閒聊」；回文與沒有標籤的回 null。 */
export function pttTag(title: string): string | null {
  if (/^\s*(re|fw)\s*:/i.test(title)) return null;
  return /^\s*\[([^\]]+)\]/.exec(title)?.[1]?.trim() ?? null;
}

/** 篩選：保留和比賽、表現比較相關的原文，且標題真的提到關鍵字。 */
export function filterMentions(items: readonly PttListItem[], keywords: readonly string[]) {
  const seen = new Set<string>();
  return items.filter((i) => {
    if (seen.has(i.id)) return false;
    seen.add(i.id);
    const tag = pttTag(i.title);
    return !!tag && KEEP_TAGS.has(tag) && mentions(i.title, keywords);
  });
}

function readSnapshot(key: string): PttMentions | null {
  const file = fileOf(key);
  if (!existsSync(file)) return null;
  try {
    const v = JSON.parse(readFileSync(file, "utf8")) as PttMentions;
    return { ...v, stale: false };
  } catch {
    return null;
  }
}

async function refresh(key: string, query: string, keywords: readonly string[], e: Entry) {
  try {
    const items = filterMentions(await searchBoard("LoL", query), keywords).sort((a, b) =>
      b.at.localeCompare(a.at),
    );
    const value: PttMentions = { items, fetchedAt: new Date().toISOString(), stale: false };
    e.value = value;
    mkdirSync(dir(), { recursive: true });
    writeFileSync(fileOf(key), JSON.stringify({ query, ...value }));
  } catch {
    if (e.value) e.value = { ...e.value, stale: true };
    e.checkedAt = Date.now() - TTL + ERROR_BACKOFF;
    return;
  }
  e.checkedAt = Date.now();
}

/**
 * 依關鍵字搜尋 PTT LoL 板。query 是搜尋字（選手名字或隊伍代號），keywords 是標題比對用的名稱（含 query）。
 * 第一次（沒有快照）會等搜尋完成；之後有舊資料就先回、背景更新。
 */
export async function pttMentions(
  query: string,
  keywords: readonly string[] = [query],
): Promise<PttMentions | null> {
  const key = query.trim().toLowerCase();
  if (key.length < 2) return null;
  let e = memory.get(key);
  if (!e) {
    const snap = readSnapshot(key);
    e = { value: snap, checkedAt: snap ? Date.parse(snap.fetchedAt) : 0, inflight: null };
    memory.set(key, e);
  }
  if (Date.now() - e.checkedAt > TTL && !e.inflight) {
    const entry = e;
    entry.inflight = refresh(key, query, keywords, entry).finally(() => {
      entry.inflight = null;
    });
  }
  if (!e.value && e.inflight) await e.inflight;
  return e.value;
}

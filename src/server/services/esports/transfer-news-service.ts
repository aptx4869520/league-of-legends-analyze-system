/**
 * 轉會消息同步（ADR-512 階段 2）：PTT LoL 板、Sheep Esports（Google News）、X（@Sheep_Esports）、
 * Leaguepedia 官方異動，整理成 `data/cache/transfer-news.json`，轉會頁讀取。不動資料庫結構。
 * 各來源各自失敗：保留上一份成功的消息並記下錯誤（AGENTS.md 第 10 條）；PTT 內文抓過就快取，不重抓。
 */
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";
import { SUPPORTED_COMPETITIONS } from "@/lib/config/competitions";
import {
  classifyStatus,
  markConfirmed,
  matchEntities,
  mergeNews,
  TRANSFER_WORDS_EN,
  TRANSFER_WORDS_ZH,
  tweetTitle,
  type EntityKey,
  type TransferNewsItem,
  type TransferNewsSource,
} from "@/lib/esports/transfer-news";
import { getDatabase } from "@/server/db/client";
import { searchNews } from "@/server/providers/google-news/client";
import { fetchArticle, fetchBoardSince } from "@/server/providers/ptt/client";
import { fetchProfileTimeline } from "@/server/providers/x-syndication/client";
import { EsportsRepository } from "@/server/repositories/esports-repository";
import { readRosterChanges } from "./roster-changes-store";

export interface TransferNewsFile {
  fetchedAt: string;
  since: string;
  sources: Partial<
    Record<TransferNewsSource, { at: string | null; ok: boolean; count: number; error?: string }>
  >;
  items: TransferNewsItem[];
}

const DIR = () => path.join(process.cwd(), "data", "cache");
const NEWS_FILE = () => path.join(DIR(), "transfer-news.json");
const PTT_FILE = () => path.join(DIR(), "ptt-articles.json");

let cache: { mtime: number; data: TransferNewsFile } | null = null;

export function readTransferNews(file = NEWS_FILE()): TransferNewsFile | null {
  if (!existsSync(file)) return null;
  try {
    const { mtimeMs } = statSync(file);
    if (cache && cache.mtime === mtimeMs) return cache.data;
    const data = JSON.parse(readFileSync(file, "utf8")) as TransferNewsFile;
    if (!Array.isArray(data.items)) return null;
    cache = { mtime: mtimeMs, data };
    return data;
  } catch {
    return null;
  }
}

/** 名字也是常見英文字的選手：比對時要大小寫完全相同。 */
const COMMON_WORDS = new Set(
  "about after again also bin care cube duke fate hope jet light ming one peter saber sky star tian wei xun zero mid top bot ad on in out king kid".split(
    " ",
  ),
);

/** 近一年半在支援聯賽出賽過的選手與隊伍 → 比對字典。 */
export function entityDict(db: Database.Database = getDatabase(), now = new Date()): EntityKey[] {
  const since = new Date(now.getTime() - 548 * 86_400_000).toISOString();
  const { players, teams } = new EsportsRepository(db).activeEntities(
    SUPPORTED_COMPETITIONS.map((c) => c.id),
    since,
  );
  const ascii = (s: string) => /^[\x20-\x7e]+$/.test(s);
  return [
    ...players.map((p) => ({
      kind: "player" as const,
      id: p.id,
      keys: [p.handle, ...p.aliases.filter(ascii)].filter((k) => k.length >= 2),
      exact: COMMON_WORDS.has(p.handle.toLowerCase()) || p.handle.length <= 2,
    })),
    ...teams.map((t) => ({
      kind: "team" as const,
      id: t.id,
      keys: [t.name, t.code, ...t.aliases].filter((k) => k && k.length >= 2),
    })),
  ];
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const clip = (s: string, n = 200) => (s.length > n ? `${s.slice(0, n)}…` : s);

/** PTT LoL 板：標題有轉會字眼或提到選手／隊伍的文章，抓內文（已快取的不重抓）。 */
async function pttItems(since: string, dict: EntityKey[], log: (m: string) => void) {
  const bodies: Record<string, string> = existsSync(PTT_FILE())
    ? (JSON.parse(readFileSync(PTT_FILE(), "utf8")) as Record<string, string>)
    : {};
  const list = await fetchBoardSince("LoL", since, { maxPages: 120 });
  const picked = list.filter((a) => {
    if (!pttCandidate(a.title)) return false;
    if (TRANSFER_WORDS_ZH.test(a.title)) return true;
    // 外絮、乳摸、情報等標題沒有轉會字眼時，要提到選手和隊伍才收。
    const hit = matchEntities(a.title, dict);
    return hit.players.length > 0 && hit.teams.length > 0;
  });
  log(`PTT：列表 ${list.length} 篇，轉會相關 ${picked.length} 篇`);
  const items: TransferNewsItem[] = [];
  let fetched = 0;
  for (const a of picked) {
    if (bodies[a.id] === undefined) {
      try {
        bodies[a.id] = await fetchArticle(a.url);
        fetched++;
        await sleep(800);
      } catch (e) {
        log(`PTT 內文讀取失敗：${a.url}（${(e as Error).message}）`);
        continue;
      }
    }
    const body = bodies[a.id];
    const { players, teams } = pttEntities(a.title, body, dict);
    if (players.length === 0 && teams.length === 0) continue;
    items.push({
      id: `ptt:${a.id}`,
      source: "ptt",
      sourceName: "PTT LoL",
      url: a.url,
      at: a.at,
      title: a.title,
      text: clip(body.replace(/\s+/g, " ").trim()),
      lang: "zh",
      status: classifyStatus("ptt", a.title, body),
      players,
      teams,
    });
  }
  mkdirSync(DIR(), { recursive: true });
  writeFileSync(PTT_FILE(), `${JSON.stringify(bodies)}\n`);
  log(`PTT：新抓內文 ${fetched} 篇，收錄 ${items.length} 則`);
  return items;
}

/** PTT 是消息的標籤（其他如閒聊、心得是討論文）。 */
const NEWS_TAG = /^\[(外絮|乳摸|情報|新聞|官方)\]/;

/**
 * 只看標題、不需要選手字典的初步篩選：可能是轉會消息的 PTT 文章（回文、問題、公告、實況、賽事除外；
 * 有轉會字眼，或是消息類標籤）。PTT 中轉（Mac）用它決定要預先抓哪些文章內文。
 */
export function pttCandidate(title: string): boolean {
  if (/^Re:|^Fw:|\[問題\]|\[公告\]|\[實況\]|\[賽事\]/.test(title)) return false;
  // 閒聊、心得等討論文標題沒有轉會字眼就不算消息。
  return TRANSFER_WORDS_ZH.test(title) || NEWS_TAG.test(title);
}

/**
 * PTT 文章提到的選手與隊伍：以標題為準；標題沒提到選手（或隊伍）才從內文補，最多 3 個，
 * 避免內文順帶提到的一長串人名讓「證實」誤判。
 */
function pttEntities(title: string, body: string, dict: EntityKey[]) {
  const t = matchEntities(title, dict);
  if (t.players.length > 0 && t.teams.length > 0) return t;
  const b = matchEntities(body, dict);
  return {
    players: t.players.length > 0 ? t.players : b.players.slice(0, 3),
    teams: t.teams.length > 0 ? t.teams : b.teams.slice(0, 3),
  };
}

/** 不是 LoL 的電競項目（Sheep 也報 Valorant、CS）。 */
const OTHER_GAME = /\bVCT\b|valorant|counter-strike|\bCS2\b|\bVCL\b/i;

/** Sheep Esports 文章（Google News RSS，Sheep 本站有 Cloudflare 人機驗證不直接抓）。 */
async function sheepItems(since: string, dict: EntityKey[]) {
  const queries = [
    "site:sheepesports.com sources when:30d",
    "site:sheepesports.com (official OR announces OR joins OR parts ways OR leaves) when:30d",
  ];
  const seen = new Set<string>();
  const items: TransferNewsItem[] = [];
  for (const q of queries) {
    for (const n of await searchNews(q)) {
      const at = n.publishedAt;
      if (!at || at < since || seen.has(n.title) || !TRANSFER_WORDS_EN.test(n.title)) continue;
      if (OTHER_GAME.test(n.title)) continue;
      seen.add(n.title);
      const { players, teams } = matchEntities(n.title, dict, { caseSensitive: true });
      if (players.length === 0 && teams.length === 0) continue;
      items.push({
        id: `sheep:${n.title
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .slice(0, 120)}`,
        source: "sheep",
        sourceName: "Sheep Esports",
        url: n.link,
        at,
        title: n.title,
        text: "",
        lang: "en",
        status: classifyStatus("sheep", n.title),
        players,
        teams,
      });
    }
    await sleep(1000);
  }
  return items;
}

/** X：@Sheep_Esports 的公開時間軸（只回熱門與近期推文，覆蓋率有限，當補充）。 */
async function xItems(since: string, dict: EntityKey[]) {
  const tweets = await fetchProfileTimeline("Sheep_Esports");
  return tweets
    .filter((t) => t.at >= since && TRANSFER_WORDS_EN.test(t.text) && !OTHER_GAME.test(t.text))
    .flatMap((t): TransferNewsItem[] => {
      const { players, teams } = matchEntities(t.text, dict, { caseSensitive: true });
      if (players.length === 0 && teams.length === 0) return [];
      const title = tweetTitle(t.text);
      return [
        {
          id: `x:${t.id}`,
          source: "x",
          sourceName: `@${t.screenName}`,
          url: t.url,
          at: t.at,
          title,
          text: clip(
            t.text
              .replace(/https?:\/\/\S+/g, "")
              .replace(/\s+/g, " ")
              .trim(),
          ),
          lang: "en",
          status: classifyStatus("x", title, t.text),
          players,
          teams,
        },
      ];
    });
}

/** Leaguepedia 官方異動：同隊同一天合成一則（「A 加入、B 離隊」）；另回傳加入紀錄（判斷證實用）。 */
function leaguepediaItems(since: string, dict: EntityKey[]) {
  const data = readRosterChanges();
  const changes = (data?.changes ?? []).filter((c) => c.date >= since);
  const byName = (kind: EntityKey["kind"], name: string) => {
    const bare = name.replace(/\s*\(.*\)\s*$/, "").toLowerCase();
    return (
      dict.find((e) => e.kind === kind && e.keys.some((k) => k.toLowerCase() === bare))?.id ?? null
    );
  };
  const groups = new Map<string, typeof changes>();
  for (const c of changes) {
    const k = `${c.team}|${c.date}`;
    groups.set(k, [...(groups.get(k) ?? []), c]);
  }
  const items: TransferNewsItem[] = [];
  for (const [k, list] of groups) {
    const [team, date] = k.split("|");
    const teamId = byName("team", team);
    const name = (p: string) => p.replace(/\s*\(.*\)\s*$/, "");
    const joins = list
      .filter((c) => c.direction === "join")
      .map((c) => `${name(c.player)}（${c.role}）`);
    const leaves = list
      .filter((c) => c.direction === "leave")
      .map((c) => `${name(c.player)}（${c.role}）`);
    const parts = [
      joins.length ? `${joins.join("、")} 加入` : "",
      leaves.length ? `${leaves.join("、")} 離隊` : "",
    ].filter(Boolean);
    const en = (dir: "join" | "leave") =>
      list.filter((c) => c.direction === dir).map((c) => `${name(c.player)} (${c.role})`);
    const partsEn = [
      en("join").length ? `${en("join").join(", ")} joined` : "",
      en("leave").length ? `${en("leave").join(", ")} left` : "",
    ].filter(Boolean);
    items.push({
      id: `lp:${k}`,
      source: "leaguepedia",
      sourceName: "Leaguepedia",
      url: `https://lol.fandom.com/wiki/${encodeURIComponent(team.replace(/ /g, "_"))}`,
      at: `${date}T12:00:00.000Z`,
      title: `${team}：${parts.join("；")}`,
      titleEn: `${team}: ${partsEn.join("; ")}`,
      text: "",
      lang: "zh",
      status: "official",
      players: [
        ...new Set(list.map((c) => byName("player", c.player)).filter((x): x is string => !!x)),
      ],
      teams: teamId ? [teamId] : [],
    });
  }
  const joins = changes
    .filter((c) => c.direction === "join")
    .flatMap((c) => {
      const playerId = byName("player", c.player);
      const teamId = byName("team", c.team);
      return playerId && teamId ? [{ playerId, teamId, date: c.date }] : [];
    });
  return { items, joins };
}

/** 同步所有來源並寫檔；回傳寫入的內容。 */
export async function syncTransferNews(opts: {
  since: string;
  /** 只往回抓到這天（每小時同步用，省請求）；這天之前的舊消息沿用上一份。省略＝與 since 相同。 */
  fetchSince?: string;
  log?: (m: string) => void;
  db?: Database.Database;
}): Promise<TransferNewsFile> {
  const log = opts.log ?? (() => {});
  const dict = entityDict(opts.db);
  const previous = readTransferNews();
  const now = new Date().toISOString();
  const sources: TransferNewsFile["sources"] = { ...(previous?.sources ?? {}) };
  let incoming: TransferNewsItem[] = [];
  /** 這次成功抓到的來源：同步區間內的舊消息以這次為準（規則改了、文章被刪都會反映）。 */
  const refreshed = new Set<TransferNewsSource>(["leaguepedia"]);
  const run = async (src: TransferNewsSource, f: () => Promise<TransferNewsItem[]>) => {
    try {
      const got = await f();
      incoming = incoming.concat(got);
      sources[src] = { at: now, ok: true, count: got.length };
      refreshed.add(src);
      log(`${src}：${got.length} 則`);
    } catch (e) {
      // 失敗：保留上一份（previous 裡同來源的消息由 mergeNews 留著），記下錯誤與上次成功時間。
      sources[src] = {
        at: previous?.sources?.[src]?.at ?? null,
        ok: false,
        count: 0,
        error: (e as Error).message,
      };
      log(`${src} 失敗：${(e as Error).message}`);
    }
  };
  const fetchSince = opts.fetchSince && opts.fetchSince > opts.since ? opts.fetchSince : opts.since;
  await run("ptt", () => pttItems(fetchSince, dict, log));
  await run("sheep", () => sheepItems(fetchSince, dict));
  await run("x", () => xItems(fetchSince, dict));
  const lp = leaguepediaItems(opts.since, dict);
  incoming = incoming.concat(lp.items);
  sources.leaguepedia = {
    at: readRosterChanges()?.fetchedAt ?? null,
    ok: true,
    count: lp.items.length,
  };

  // 沿用的舊消息依目前的規則重新判斷狀態（來源這次失敗時，規則更新也能生效）；證實由 markConfirmed 重新比對。
  const kept = (previous?.items ?? [])
    .filter((i) => !(refreshed.has(i.source) && i.at >= fetchSince))
    .map((i): TransferNewsItem => {
      if (i.source === "leaguepedia") return i;
      return { ...i, confirmedBy: undefined, status: classifyStatus(i.source, i.title, i.text) };
    });
  const merged = mergeNews(kept, incoming).filter((i) => i.at >= opts.since);
  const items = markConfirmed(merged, lp.joins);
  const data: TransferNewsFile = { fetchedAt: now, since: opts.since, sources, items };
  mkdirSync(DIR(), { recursive: true });
  writeFileSync(NEWS_FILE(), `${JSON.stringify(data)}\n`);
  cache = null;
  return data;
}

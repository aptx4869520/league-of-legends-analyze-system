/**
 * LoL Esports 網站的賽程／比分查詢（ADR-034，ADR-020 個人非商用）。
 * 使用網站自己的 GraphQL（`lolesports.com/api/gql`）與已登記的持久化查詢 `homeEvents`；
 * **非公開文件化，不是授權的官方即時 API**。CDN 快取 120 秒，結果只能當延遲資料。
 * 只負責取得與解析，不碰資料庫；快取與對應本機系列賽由 service 處理。2026-11-04 實測可用、不需金鑰。
 */
import { z } from "zod";

export const LOLESPORTS_SITE = "https://lolesports.com";
export const LOLESPORTS_GQL = `${LOLESPORTS_SITE}/api/gql`;

/** 2026-11-04 從網站的持久化查詢清單取得；失效時用 discoverQueryHash 重新找。 */
export const HOME_EVENTS_QUERY = {
  name: "homeEvents",
  hash: "e4da9fd0ab89ecdb783912d74799688d1f52f1edc9b87497d3409c74d9b4291a",
};

/** 伺服器要求帶用戶端名稱與版本（否則回「No client headers set」）；用本專案自己的名稱，不冒充官網。 */
const HEADERS = {
  "content-type": "application/json",
  "apollographql-client-name": "lolas-personal",
  "apollographql-client-version": "1",
};

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export class LolesportsLiveError extends Error {
  constructor(
    message: string,
    readonly code: "query_not_found" | "http" | "parse",
  ) {
    super(message);
  }
}

export type EventState = "unstarted" | "inProgress" | "completed";

export interface LolesportsEvent {
  id: string;
  startTime: string;
  state: EventState;
  leagueSlug: string;
  blockName: string | null;
  bestOf: number | null;
  teams: Array<{ code: string; name: string; image: string | null; gameWins: number }>;
  /** 單局 ID 供 livestats 使用；未排定的局可能沒有。 */
  games: Array<{ id: string | null; number: number; state: string }>;
}

const state = z.enum(["unstarted", "inProgress", "completed"]);
const eventMatch = z.object({
  __typename: z.literal("EventMatch"),
  id: z.string(),
  startTime: z.string(),
  state,
  blockName: z.string().nullish(),
  league: z.object({ slug: z.string() }),
  match: z
    .object({
      strategy: z.object({ type: z.string(), count: z.number() }).nullish(),
      games: z
        .array(z.object({ id: z.string().nullish(), number: z.number(), state: z.string() }))
        .nullish(),
    })
    .nullish(),
  matchTeams: z.array(
    z.object({
      code: z.string(),
      name: z.string(),
      image: z.string().nullish(),
      result: z.object({ gameWins: z.number().nullish() }).nullish(),
    }),
  ),
});
const response = z.object({
  data: z
    .object({
      esports: z.object({
        events: z.array(z.union([eventMatch, z.object({ __typename: z.string() })])),
      }),
    })
    .nullish(),
  errors: z
    .array(z.object({ message: z.string(), extensions: z.object({ code: z.string() }).nullish() }))
    .nullish(),
});

/** 解析 homeEvents 的回應；只保留對戰（EventMatch），節目類（EventShow）略過。 */
export function parseEvents(json: unknown): LolesportsEvent[] {
  const parsed = response.safeParse(json);
  if (!parsed.success) throw new LolesportsLiveError("回應格式不符", "parse");
  const { data, errors } = parsed.data;
  if (errors?.length) {
    const code = errors[0].extensions?.code;
    throw new LolesportsLiveError(
      errors[0].message,
      code === "PERSISTED_QUERY_NOT_IN_LIST" || code === "PERSISTED_QUERY_NOT_FOUND"
        ? "query_not_found"
        : "parse",
    );
  }
  const out: LolesportsEvent[] = [];
  for (const e of data?.esports.events ?? []) {
    const m = eventMatch.safeParse(e);
    if (!m.success) continue;
    const v = m.data;
    if (v.matchTeams.length !== 2) continue;
    out.push({
      id: v.id,
      startTime: v.startTime,
      state: v.state,
      leagueSlug: v.league.slug,
      blockName: v.blockName ?? null,
      bestOf: v.match?.strategy?.type === "bestOf" ? v.match.strategy.count : null,
      teams: v.matchTeams.map((t) => ({
        code: t.code,
        name: t.name,
        image: t.image ?? null,
        gameWins: t.result?.gameWins ?? 0,
      })),
      games: (v.match?.games ?? []).map((g) => ({
        id: g.id ?? null,
        number: g.number,
        state: g.state,
      })),
    });
  }
  return out;
}

/** 取得時間範圍內的英雄聯盟賽事（含已結束、進行中、未開始）。 */
export async function fetchEvents(options: {
  from: Date;
  to: Date;
  hash?: string;
  fetchImpl?: FetchLike;
}): Promise<LolesportsEvent[]> {
  const url = new URL(LOLESPORTS_GQL);
  url.searchParams.set("operationName", HOME_EVENTS_QUERY.name);
  url.searchParams.set(
    "variables",
    JSON.stringify({
      hl: "en-US",
      sport: ["lol"],
      eventDateStart: options.from.toISOString(),
      eventDateEnd: options.to.toISOString(),
      pageSize: 50,
    }),
  );
  url.searchParams.set(
    "extensions",
    JSON.stringify({
      persistedQuery: { version: 1, sha256Hash: options.hash ?? HOME_EVENTS_QUERY.hash },
    }),
  );
  const res = await (options.fetchImpl ?? fetch)(url.toString(), {
    headers: HEADERS,
    signal: AbortSignal.timeout(15_000),
  });
  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new LolesportsLiveError(`HTTP ${res.status}`, "http");
  }
  // 查詢 ID 失效時伺服器回 404 並附錯誤碼，交給 parseEvents 判斷。
  if (!res.ok && res.status !== 404) throw new LolesportsLiveError(`HTTP ${res.status}`, "http");
  return parseEvents(json);
}

const HASH_RE = /"id":"([0-9a-f]{64})","name":"homeEvents"/;
const SCRIPT_RE = /\/_next\/static\/chunks\/[A-Za-z0-9_.-]+\.js/g;
const NESTED_RE = /static\/chunks\/[A-Za-z0-9_.-]+\.js/g;

/**
 * 從網站首頁載入的前端程式找 homeEvents 的查詢 ID（網站改版後舊 ID 會失效）。
 * 查詢清單在延遲載入的程式片段裡，所以也追一層片段內提到的其他片段；最多抓 maxFiles 個檔案。
 */
export async function discoverQueryHash(
  fetchImpl: FetchLike = fetch,
  maxFiles = 120,
): Promise<string | null> {
  const get = async (url: string) => {
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(15_000) });
    return res.ok ? res.text() : "";
  };
  const home = await get(`${LOLESPORTS_SITE}/en-US`);
  const queue = [...new Set(home.match(SCRIPT_RE) ?? [])];
  const seen = new Set(queue);
  for (let i = 0; i < queue.length && i < maxFiles; i++) {
    const text = await get(`${LOLESPORTS_SITE}${queue[i]}`);
    const hit = text.match(HASH_RE);
    if (hit) return hit[1];
    for (const ref of text.match(NESTED_RE) ?? []) {
      const p = `/_next/${ref}`;
      if (!seen.has(p)) {
        seen.add(p);
        queue.push(p);
      }
    }
  }
  return null;
}

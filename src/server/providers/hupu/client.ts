/**
 * 虎撲評分（ADR-046，ADR-020 個人非商用）：虎撲網頁評分頁使用的公開查詢，
 * **非公開文件化，不是授權的 API**；不需登入、不需簽名（2026-11-04 實測）。
 * 結構：比賽 `lol_match`（例如 4522「TES 1-3 IG」，最上層、沒有可列舉的父節點）
 *   → 各局 `lol_bo`（第 N 局）→ 評分對象 `lol_item`（選手、教練、替補、禁用、解說、趣評…）。
 * 比賽節點在開賽時才建立、ID 依序遞增，所以由 service 從已知 ID 往後探測。
 * 只負責取得與解析，不碰資料庫；對應本機賽事與快取由 service 處理。
 */
import { z } from "zod";

export const HUPU_API = "https://games.mobileapi.hupu.com/1/8.0.99/bplcommentapi/bpl/score_tree";
/** 網頁評分頁（給使用者點開）。 */
export const hupuScoreUrl = (bizType: string, bizNo: string | number) =>
  `https://m.hupu.com/score/detail.html?outBizType=${bizType}&outBizNo=${bizNo}`;

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export interface HupuMatch {
  /** 評分節點 ID（outBizNo）。 */
  id: number;
  /** 例如「TES 1-3 IG」。 */
  name: string;
  /** 主客隊簡稱（例如 TES、IG）與虎撲隊伍 ID。 */
  home: { code: string; teamId: string };
  away: { code: string; teamId: string };
  /** 開賽時間（ISO）。 */
  startTime: string;
  status: string | null;
}

export interface HupuItem {
  id: number;
  name: string;
  /** player、coach、bpHero（禁用）；其他（解說、趣評…）為 null。 */
  type: string | null;
  teamId: string | null;
  /** 例如「K/D/A:5/2/6」。 */
  desc: string | null;
  /** 標籤，例如「節奏發動機」。 */
  label: string | null;
  scoreAvg: number;
  scoreCount: number;
  /** 最熱門的一則評論（內容與按讚數）；評論者名稱不保留。 */
  hotComment: { text: string; likes: number } | null;
  /** 評分對象的圖（選手為定裝照；虎撲圖床有防盜連，畫面不直接引用）。 */
  image: string | null;
  /** 分數分布：五顆星（10 分）到一顆星（2 分）各有幾人。 */
  distribution: [number, number, number, number, number];
}

/** 單則回覆：只保留內容、按讚數、發表時間與評論者打的分數，不保留評論者名稱與 IP 屬地。 */
export interface HupuReply {
  text: string;
  likes: number;
  publishedAt: string | null;
  /** 評論者給的分數（0 表示沒有評分）。 */
  score: number;
}

export interface HupuGame {
  id: number;
  /** 第幾局。 */
  number: number;
  items: HupuItem[];
}

const first = (v: unknown) => (Array.isArray(v) ? v[0] : undefined);
const str = (v: unknown) => {
  const x = first(v);
  return typeof x === "string" && x ? x : null;
};

const node = z.object({
  bizId: z.string(),
  bizType: z.string(),
  name: z.string().nullish(),
  image: z.array(z.string()).nullish(),
  infoJson: z.record(z.string(), z.unknown()).nullish(),
  scoreAvg: z.number().nullish(),
  scorePersonCount: z.number().nullish(),
  scoreDistribution: z.record(z.string(), z.number()).nullish(),
  hotCommentModels: z
    .array(z.object({ commentContent: z.string().nullish(), lightCount: z.number().nullish() }))
    .nullish(),
});
const response = z.object({
  code: z.number(),
  msg: z.string().nullish(),
  data: z
    .object({
      self: z.object({ node }).nullish(),
      pageResult: z
        .object({ data: z.array(z.object({ node })).nullish(), totalCount: z.number().nullish() })
        .nullish(),
    })
    .nullish(),
});

async function getNode(
  bizType: string,
  bizNo: string | number,
  pageSize: number,
  fetchImpl: FetchLike,
) {
  const q = new URLSearchParams({
    relation: "CHILD",
    page: "1",
    pageSize: String(pageSize),
    outBizNo: String(bizNo),
    outBizType: bizType,
  });
  const res = await fetchImpl(`${HUPU_API}/getCurAndSubNodeByBizKey?${q}`, {
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`虎撲 HTTP ${res.status}`);
  const r = response.safeParse(await res.json());
  if (!r.success) throw new Error("虎撲回應格式不符");
  if (r.data.code !== 1) throw new Error(`虎撲錯誤 ${r.data.code}：${r.data.msg ?? ""}`);
  return r.data.data ?? null;
}

/** 解析比賽節點；不是英雄聯盟比賽（或節點不存在）時回傳 null。 */
export function parseMatch(n: z.infer<typeof node> | null | undefined): HupuMatch | null {
  if (!n || n.bizType !== "lol_match") return null;
  const i = n.infoJson ?? {};
  const time = Number(str(i.matchTime));
  const home = str(i.homeTeamName);
  const away = str(i.awayTeamName);
  if (!home || !away || !Number.isFinite(time) || time <= 0) return null;
  return {
    id: Number(n.bizId),
    name: n.name ?? `${home} vs ${away}`,
    home: { code: home, teamId: str(i.homeTeamId) ?? "" },
    away: { code: away, teamId: str(i.awayTeamId) ?? "" },
    startTime: new Date(time * 1000).toISOString(),
    status: str(i.matchStatus),
  };
}

export function parseItem(n: z.infer<typeof node>): HupuItem {
  const i = n.infoJson ?? {};
  const label = first(i.label) as { text?: unknown } | undefined;
  const hot = n.hotCommentModels?.find((c) => c.commentContent);
  return {
    id: Number(n.bizId),
    name: n.name ?? "",
    type: str(i.type),
    teamId: str(i.teamId),
    desc: str(i.desc),
    label: typeof label?.text === "string" ? label.text : null,
    scoreAvg: n.scoreAvg ?? 0,
    scoreCount: n.scorePersonCount ?? 0,
    hotComment: hot ? { text: hot.commentContent!, likes: hot.lightCount ?? 0 } : null,
    image: n.image?.[0] ?? null,
    distribution: [10, 8, 6, 4, 2].map(
      (k) => n.scoreDistribution?.[k] ?? 0,
    ) as HupuItem["distribution"],
  };
}

/** 取比賽節點；節點還不存在（尚未開賽）時回傳 null。 */
export async function fetchMatch(id: number, fetchImpl: FetchLike = fetch) {
  const data = await getNode("lol_match", id, 10, fetchImpl);
  return parseMatch(data?.self?.node);
}

/**
 * 某節點的上一層節點編號（評分對象 → 局 → 比賽）；節點不存在時回傳 null。
 * 用 relation=PARENT 查詢，上一層在 pageResult 裡（2026-11-05 實測）。
 */
export async function fetchParentId(
  bizType: "lol_item" | "lol_bo",
  id: number,
  fetchImpl: FetchLike = fetch,
): Promise<number | null> {
  const q = new URLSearchParams({
    relation: "PARENT",
    page: "1",
    pageSize: "1",
    outBizNo: String(id),
    outBizType: bizType,
  });
  const res = await fetchImpl(`${HUPU_API}/getCurAndSubNodeByBizKey?${q}`, {
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`虎撲 HTTP ${res.status}`);
  const r = response.safeParse(await res.json());
  if (!r.success) throw new Error("虎撲回應格式不符");
  if (r.data.code !== 1) throw new Error(`虎撲錯誤 ${r.data.code}：${r.data.msg ?? ""}`);
  if (!r.data.data?.self?.node) return null;
  const parent = r.data.data.pageResult?.data?.[0]?.node;
  const n = Number(parent?.bizId);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** 取比賽各局與每局的評分對象（每局一次請求，最多 50 個對象）。 */
export async function fetchMatchGames(
  id: number,
  fetchImpl: FetchLike = fetch,
): Promise<HupuGame[]> {
  const data = await getNode("lol_match", id, 10, fetchImpl);
  const bos = (data?.pageResult?.data ?? [])
    .map((x) => x.node)
    .filter((n) => n.bizType === "lol_bo");
  const games: HupuGame[] = [];
  for (const bo of bos) {
    const number = Number(str(bo.infoJson?.boNum) ?? bo.name?.match(/\d+/)?.[0]);
    const child = await getNode("lol_bo", bo.bizId, 50, fetchImpl);
    games.push({
      id: Number(bo.bizId),
      number: Number.isFinite(number) ? number : games.length + 1,
      items: (child?.pageResult?.data ?? [])
        .map((x) => x.node)
        .filter((n) => n.bizType === "lol_item")
        .map(parseItem),
    });
  }
  return games.sort((a, b) => a.number - b.number);
}

const replies = z.object({
  code: z.number(),
  msg: z.string().nullish(),
  data: z
    .array(
      z.object({
        commentContent: z.string().nullish(),
        lightCount: z.number().nullish(),
        publishTime: z.number().nullish(),
        score: z.number().nullish(),
      }),
    )
    .nullish(),
});

/** 評分對象（例如某局的某位選手）按讚最多的回覆，最多 limit 則。 */
export async function fetchHotReplies(
  itemId: number,
  limit = 20,
  fetchImpl: FetchLike = fetch,
): Promise<HupuReply[]> {
  const q = new URLSearchParams({
    outBizNo: String(itemId),
    outBizType: "lol_item",
    clientCode: "",
  });
  const res = await fetchImpl(
    `https://games.mobileapi.hupu.com/1/8.2.99/bplcommentapi/bpl/comment/list/primarySingleRow/hottest?${q}`,
    { signal: AbortSignal.timeout(15_000) },
  );
  if (!res.ok) throw new Error(`虎撲 HTTP ${res.status}`);
  const r = replies.safeParse(await res.json());
  if (!r.success) throw new Error("虎撲回覆格式不符");
  if (r.data.code !== 1) throw new Error(`虎撲錯誤 ${r.data.code}：${r.data.msg ?? ""}`);
  return (r.data.data ?? [])
    .filter((c) => c.commentContent)
    .map((c) => ({
      text: c.commentContent!,
      likes: c.lightCount ?? 0,
      publishedAt: c.publishTime ? new Date(c.publishTime).toISOString() : null,
      score: c.score ?? 0,
    }))
    .sort((a, b) => b.likes - a.likes)
    .slice(0, limit);
}

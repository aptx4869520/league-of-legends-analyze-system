/**
 * LoL Esports 官網隊伍頁的選手照（ADR-058，ADR-020 個人非商用）：`lolesports.com/en-US/teams/<代稱>`
 * 是伺服器輸出的 HTML，每位選手一個 `<article>`，內含選手 ID、本名與 static.lolesports.com 的去背 PNG。
 * robots.txt 沒有限制（2026-11-04 確認）。**非公開文件化的網頁**，改版時解析會失效；只負責取得與解析。
 * 隊伍代稱是隊名轉小寫、空格換成連字號、去掉句點（T1 → t1、Gen.G → geng、Hanwha Life Esports → hanwha-life-esports）。
 */

export const LOLESPORTS_TEAM_PAGE = "https://lolesports.com/en-US/teams";
const HEADERS = { "user-agent": "Mozilla/5.0 (personal LoL analysis app)" };

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export interface SitePlayer {
  /** 選手 ID（例如 "Faker"）。 */
  handle: string;
  /** 官網的去背照原圖（https）；官網只有預設頭像時不列。 */
  image: string;
}

/** 隊名 → 官網代稱候選（依序嘗試）。 */
export function teamSlugs(team: { name: string; code: string }): string[] {
  const slug = (s: string) =>
    s
      .toLowerCase()
      .replace(/\./g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
  return [...new Set([slug(team.name), slug(team.code)].filter(Boolean))];
}

/** 解析隊伍頁的選手卡片；預設頭像（default-headshot）略過。 */
export function parseTeamRoster(html: string): SitePlayer[] {
  const out: SitePlayer[] = [];
  for (const [article] of html.matchAll(/<article[\s\S]*?<\/article>/g)) {
    const encoded = article.match(/f=(http%3A%2F%2Fstatic\.lolesports\.com%2Fplayers%2F[^"&\s]+)/);
    if (!encoded) continue;
    const image = decodeURIComponent(encoded[1]).replace(/^http:/, "https:");
    if (/default-headshot/i.test(image)) continue;
    // 卡片內第一段文字是選手 ID，第二段是本名。
    const handle = [...article.matchAll(/>([^<>]+)</g)].map((m) => m[1].trim()).find(Boolean);
    if (handle) out.push({ handle, image });
  }
  return out;
}

/** 依代稱候選逐一嘗試；全部 404 時回傳 null。 */
export async function fetchTeamRoster(
  team: { name: string; code: string },
  fetchImpl: FetchLike = fetch,
): Promise<{ slug: string; players: SitePlayer[] } | null> {
  for (const slug of teamSlugs(team)) {
    const res = await fetchImpl(`${LOLESPORTS_TEAM_PAGE}/${slug}`, {
      headers: HEADERS,
      signal: AbortSignal.timeout(20_000),
    });
    if (res.status === 404) continue;
    if (!res.ok) throw new Error(`${slug} 隊伍頁回應 ${res.status}`);
    return { slug, players: parseTeamRoster(await res.text()) };
  }
  return null;
}

/** 下載用的縮圖網址（官網圖片服務，保留透明背景；512px 寬約 0.1MB）。 */
export const cutoutUrl = (image: string, width = 512) =>
  `https://am-a.akamaihd.net/image?resize=${width}:&f=${encodeURIComponent(image.replace(/^https:/, "http:"))}`;

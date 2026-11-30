/**
 * X（Twitter）帳號時間軸（ADR-512，ADR-020 個人非商用）：用網站嵌入推文時的公開端點
 * `syndication.twitter.com/srv/timeline-profile/screen-name/<帳號>`，不需登入或金鑰，也不是繞過人機驗證。
 * 非官方端點：回傳的是該帳號的熱門與近期推文（約 100 則，不保證完整、不保證依時間），格式可能改變；
 * 抓不到時由 service 保留上一份成功的資料（AGENTS.md 第 10 條）。只負責取得與解析。
 */

export const X_SYNDICATION = "https://syndication.twitter.com/srv/timeline-profile/screen-name";

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export interface Tweet {
  id: string;
  /** ISO 時間。 */
  at: string;
  text: string;
  url: string;
  screenName: string;
}

/** 解析頁面裡的 `__NEXT_DATA__` JSON；格式不符回空陣列。 */
export function parseTimeline(html: string, screenName: string): Tweet[] {
  const m = /<script id="__NEXT_DATA__" type="application\/json">([\s\S]*?)<\/script>/.exec(html);
  if (!m) return [];
  try {
    const data = JSON.parse(m[1]) as {
      props?: {
        pageProps?: { timeline?: { entries?: Array<{ content?: { tweet?: RawTweet } }> } };
      };
    };
    const entries = data.props?.pageProps?.timeline?.entries ?? [];
    return entries.flatMap((e) => {
      const t = e.content?.tweet;
      if (!t?.id_str || !t.created_at) return [];
      const at = new Date(t.created_at);
      if (Number.isNaN(at.getTime())) return [];
      const name = t.user?.screen_name ?? screenName;
      return [
        {
          id: t.id_str,
          at: at.toISOString(),
          text: t.full_text ?? t.text ?? "",
          url: `https://x.com/${name}/status/${t.id_str}`,
          screenName: name,
        },
      ];
    });
  } catch {
    return [];
  }
}

interface RawTweet {
  id_str?: string;
  created_at?: string;
  full_text?: string;
  text?: string;
  user?: { screen_name?: string };
}

export async function fetchProfileTimeline(
  screenName: string,
  f: FetchLike = fetch,
): Promise<Tweet[]> {
  const res = await f(`${X_SYNDICATION}/${encodeURIComponent(screenName)}`, {
    // 自訂 UA 會被回 429，改用一般瀏覽器 UA（使用者 2026-11-25，AGENTS 第 6 條）；頻率仍由每小時排程控制。
    headers: {
      "User-Agent":
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
    },
  });
  if (!res.ok) throw new Error(`X ${res.status}：@${screenName}`);
  const tweets = parseTimeline(await res.text(), screenName);
  if (tweets.length === 0) throw new Error(`X：@${screenName} 沒有解析到推文（格式可能改變）`);
  return tweets;
}

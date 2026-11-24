/**
 * Liquipedia 賽事資訊（MediaWiki API 的頁面原始碼，2026-11-10 實測）：infobox 的 `country`、`city`（多地為
 * `country2`、`city2`…）與 `prizepoolusd`。只讀 api.php，不抓 HTML 頁面（條款禁止）。
 * 條款：每 2 秒最多 1 次、要支援 gzip、User-Agent 要能辨識專案並附聯絡方式；內容 CC-BY-SA 3.0，畫面須標示來源。
 * https://liquipedia.net/api-terms-of-use
 */

const API = "https://liquipedia.net/leagueoflegends/api.php";
const BATCH = 50;
const MIN_INTERVAL_MS = 2_000;

export interface LiquipediaEvent {
  /** 實際頁名（經轉址）。 */
  page: string;
  /** 主辦地點，依 infobox 順序；同一國家可能出現多次（不同城市）。 */
  locations: Array<{ country: string; city: string | null }>;
  /** 總獎金（美元）；沒填為 null。 */
  prizeUsd: number | null;
}

/** Liquipedia 的國名和本站國旗對照不同的寫法。 */
const COUNTRY_ALIASES: Record<string, string> = {
  Korea: "South Korea",
  "Republic of Korea": "South Korea",
  USA: "United States",
  UK: "United Kingdom",
  UAE: "United Arab Emirates",
};

const field = (text: string, name: string) => {
  const m = new RegExp(`\\|\\s*${name}\\s*=([^\\n|}]*)`).exec(text);
  const v = m?.[1].trim() ?? "";
  return v || null;
};

/** 解析 infobox；沒有地點也沒有獎金時回傳 null。 */
export function parseEventInfobox(page: string, wikitext: string): LiquipediaEvent | null {
  const locations: LiquipediaEvent["locations"] = [];
  for (let i = 1; i <= 12; i++) {
    const suffix = i === 1 ? "" : String(i);
    const country = field(wikitext, `country${suffix}`);
    if (!country) {
      if (i > 1) break;
      continue;
    }
    locations.push({
      country: COUNTRY_ALIASES[country] ?? country,
      city: field(wikitext, `city${suffix}`),
    });
  }
  const raw = field(wikitext, "prizepoolusd");
  const usd = raw ? Number(raw.replace(/[$,\s]/g, "")) : NaN;
  const prizeUsd = Number.isFinite(usd) && usd > 0 ? usd : null;
  if (locations.length === 0 && prizeUsd === null) return null;
  return { page, locations, prizeUsd };
}

/**
 * 依頁名批次讀取（每次最多 50 頁、兩次請求間隔 2 秒）。回傳以「要求的頁名」為鍵；不存在或沒有資訊的頁不會出現。
 * `contact` 放進 User-Agent（條款要求），由呼叫端從環境變數帶入，不寫死在程式裡。
 */
export async function fetchLiquipediaEvents(
  titles: readonly string[],
  options: {
    contact: string;
    fetchImpl?: typeof fetch;
    sleep?: (ms: number) => Promise<void>;
  },
): Promise<Map<string, LiquipediaEvent>> {
  const fetchImpl = options.fetchImpl ?? fetch;
  const sleep = options.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
  const out = new Map<string, LiquipediaEvent>();
  const normalizeTitle = (t: string) => t.replace(/_/g, " ");
  for (let i = 0; i < titles.length; i += BATCH) {
    if (i > 0) await sleep(MIN_INTERVAL_MS);
    const batch = titles.slice(i, i + BATCH);
    const params = new URLSearchParams({
      action: "query",
      format: "json",
      redirects: "1",
      prop: "revisions",
      rvprop: "content",
      rvslots: "main",
      titles: batch.join("|"),
    });
    const res = await fetchImpl(`${API}?${params}`, {
      headers: {
        "User-Agent": `LOL-AS/1.0 (personal non-commercial esports viewer; ${options.contact})`,
        "Accept-Encoding": "gzip",
      },
    });
    if (!res.ok) throw new Error(`Liquipedia 回應 ${res.status}`);
    const json = (await res.json()) as {
      query?: {
        normalized?: Array<{ from: string; to: string }>;
        redirects?: Array<{ from: string; to: string }>;
        pages?: Record<
          string,
          {
            title: string;
            missing?: string;
            revisions?: Array<{ slots?: { main?: { "*"?: string } } }>;
          }
        >;
      };
    };
    // 要求的頁名 → 最後的頁名（先正規化底線，再沿轉址）。
    const redirect = new Map((json.query?.redirects ?? []).map((r) => [r.from, r.to]));
    const byTitle = new Map(Object.values(json.query?.pages ?? {}).map((p) => [p.title, p]));
    for (const requested of batch) {
      const normalized = normalizeTitle(requested);
      const final = redirect.get(normalized) ?? normalized;
      const p = byTitle.get(final);
      const text = p?.revisions?.[0]?.slots?.main?.["*"];
      if (!p || p.missing !== undefined || !text) continue;
      const info = parseEventInfobox(p.title, text);
      if (info) out.set(requested, info);
    }
  }
  return out;
}

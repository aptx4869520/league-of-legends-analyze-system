/**
 * Leaguepedia（lol.fandom.com）Cargo 查詢客戶端（F-03，ADR-020）。
 * - 限速：請求之間至少間隔 minIntervalMs；遇到 `ratelimited` 依 backoffMs 依序等待後重試，用完即停止並回報。
 * - 分頁：Cargo 單次最多 500 筆，以 offset 讀到不足一頁為止。
 * - 快取：同一查詢的結果存成 JSON（呼叫端提供目錄），重複匯入不再請求。
 * - 登入：有 Bot Password 時走 MediaWiki 標準登入（較高額度）；帳密一律由呼叫端傳入，本檔不讀環境變數。
 * - 欄位名稱：Cargo 回傳時會把底線換成空格（查 `DateTime_UTC` 回 `DateTime UTC`），
 *   這裡統一換回底線，讓呼叫端用查詢時的名稱讀取（2026-11-03 實測）。
 * 錯誤訊息不包含帳密或 Cookie。
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

export const LEAGUEPEDIA_API = "https://lol.fandom.com/api.php";
const PAGE_SIZE = 500;
const USER_AGENT = "lol-as-personal/0.1 (personal non-commercial analysis tool)";

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export interface CargoQuery {
  tables: string;
  fields: string;
  where?: string;
  joinOn?: string;
  orderBy?: string;
  /** Cargo 的 group_by（搭配 MIN／MAX／COUNT 彙總欄位）。 */
  groupBy?: string;
}

export interface LeaguepediaClientOptions {
  fetchImpl?: FetchLike;
  sleep?: (ms: number) => Promise<void>;
  minIntervalMs?: number;
  backoffMs?: readonly number[];
  cacheDir?: string | null;
  credentials?: { username: string; password: string } | null;
  log?: (message: string) => void;
}

export class LeaguepediaError extends Error {}

/** Cargo 回傳的欄位名稱空格 → 底線。 */
function normalizeKeys(row: Record<string, string | null>): Record<string, string | null> {
  return Object.fromEntries(Object.entries(row).map(([k, v]) => [k.replace(/ /g, "_"), v]));
}

export class LeaguepediaClient {
  private readonly fetchImpl: FetchLike;
  private readonly sleep: (ms: number) => Promise<void>;
  private readonly minIntervalMs: number;
  private readonly backoffMs: readonly number[];
  private readonly cacheDir: string | null;
  private readonly credentials: LeaguepediaClientOptions["credentials"];
  private readonly log: (message: string) => void;
  private lastRequestAt = 0;
  private cookies = new Map<string, string>();
  private loggedIn = false;
  requests = 0;

  constructor(options: LeaguepediaClientOptions = {}) {
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.sleep = options.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.minIntervalMs = options.minIntervalMs ?? 2000;
    this.backoffMs = options.backoffMs ?? [30_000, 60_000, 120_000];
    this.cacheDir = options.cacheDir ?? null;
    this.credentials = options.credentials ?? null;
    this.log = options.log ?? (() => {});
  }

  /** 讀取查詢的全部結果（自動分頁、快取）。回傳 Cargo 的 title 物件陣列。 */
  async query(q: CargoQuery): Promise<Array<Record<string, string | null>>> {
    const cacheFile = this.cacheFile(q);
    if (cacheFile && existsSync(cacheFile)) {
      return (
        JSON.parse(readFileSync(cacheFile, "utf8")) as Array<Record<string, string | null>>
      ).map(normalizeKeys);
    }
    if (this.credentials && !this.loggedIn) await this.login();
    const rows: Array<Record<string, string | null>> = [];
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const page = await this.request({
        action: "cargoquery",
        format: "json",
        tables: q.tables,
        fields: q.fields,
        ...(q.where ? { where: q.where } : {}),
        ...(q.joinOn ? { join_on: q.joinOn } : {}),
        ...(q.orderBy ? { order_by: q.orderBy } : {}),
        ...(q.groupBy ? { group_by: q.groupBy } : {}),
        limit: String(PAGE_SIZE),
        offset: String(offset),
      });
      const items = (page.cargoquery as Array<{ title: Record<string, string | null> }>) ?? [];
      rows.push(...items.map((i) => normalizeKeys(i.title)));
      if (items.length < PAGE_SIZE) break;
    }
    if (cacheFile) {
      mkdirSync(path.dirname(cacheFile), { recursive: true });
      writeFileSync(cacheFile, JSON.stringify(rows));
    }
    return rows;
  }

  /**
   * 圖檔名稱 → 縮圖網址（MediaWiki imageinfo，每次最多 50 個標題）。不存在的檔案不會出現在結果中。
   * 結果同樣快取；檔名不含 "File:" 前綴。
   */
  async imageUrls(files: readonly string[], width = 128): Promise<Map<string, string>> {
    const unique = [...new Set(files.filter(Boolean))];
    const out = new Map<string, string>();
    for (let i = 0; i < unique.length; i += 50) {
      const batch = unique.slice(i, i + 50);
      const key = { imageinfo: batch, width } as unknown as CargoQuery;
      const cacheFile = this.cacheFile(key);
      let pairs: Array<[string, string]>;
      if (cacheFile && existsSync(cacheFile)) {
        pairs = JSON.parse(readFileSync(cacheFile, "utf8")) as Array<[string, string]>;
      } else {
        if (this.credentials && !this.loggedIn) await this.login();
        const body = await this.request({
          action: "query",
          format: "json",
          prop: "imageinfo",
          iiprop: "url",
          iiurlwidth: String(width),
          titles: batch.map((f) => `File:${f}`).join("|"),
        });
        const query = body.query as
          | {
              normalized?: Array<{ from: string; to: string }>;
              pages?: Record<
                string,
                { title: string; imageinfo?: Array<{ thumburl?: string; url?: string }> }
              >;
            }
          | undefined;
        // MediaWiki 會把檔名正規化（例如底線換空格），對回原本的檔名。
        const original = new Map((query?.normalized ?? []).map((n) => [n.to, n.from]));
        pairs = Object.values(query?.pages ?? {}).flatMap((page) => {
          const info = page.imageinfo?.[0];
          const url = info?.thumburl ?? info?.url;
          if (!url) return [];
          const title = original.get(page.title) ?? page.title;
          return [[title.replace(/^File:/, ""), url] as [string, string]];
        });
        if (cacheFile) {
          mkdirSync(path.dirname(cacheFile), { recursive: true });
          writeFileSync(cacheFile, JSON.stringify(pairs));
        }
      }
      for (const [file, url] of pairs) out.set(file, url);
    }
    return out;
  }

  /** 頁面原始 wikitext（例如賽事主頁的參賽名單表格不在 Cargo 裡）；結果同樣快取。 */
  async wikitext(page: string): Promise<string> {
    return this.cachedText({ wikitext: page }, async () => {
      const body = await this.request({ action: "parse", format: "json", prop: "wikitext", page });
      const text = (body.parse as { wikitext?: { "*"?: string } } | undefined)?.wikitext?.["*"];
      if (typeof text !== "string") throw new LeaguepediaError(`讀不到頁面內容：${page}`);
      return text;
    });
  }

  /** 以 wiki 本身的模板展開文字（例如 {{team|GEN}} → 隊伍頁連結）；結果同樣快取。 */
  async expandTemplates(text: string): Promise<string> {
    return this.cachedText({ expand: text }, async () => {
      const body = await this.request({
        action: "expandtemplates",
        format: "json",
        prop: "wikitext",
        text,
      });
      const out = (body.expandtemplates as { wikitext?: string } | undefined)?.wikitext;
      if (typeof out !== "string") throw new LeaguepediaError("模板展開失敗");
      return out;
    });
  }

  private async cachedText(key: unknown, load: () => Promise<string>): Promise<string> {
    const cacheFile = this.cacheFile(key as CargoQuery);
    if (cacheFile && existsSync(cacheFile)) return JSON.parse(readFileSync(cacheFile, "utf8"));
    if (this.credentials && !this.loggedIn) await this.login();
    const text = await load();
    if (cacheFile) {
      mkdirSync(path.dirname(cacheFile), { recursive: true });
      writeFileSync(cacheFile, JSON.stringify(text));
    }
    return text;
  }

  private cacheFile(q: CargoQuery): string | null {
    if (!this.cacheDir) return null;
    const key = createHash("sha256").update(JSON.stringify(q)).digest("hex").slice(0, 24);
    return path.join(this.cacheDir, `${key}.json`);
  }

  /** MediaWiki 登入（Bot Password）：先取 login token，再以表單 POST。 */
  private async login(): Promise<void> {
    const creds = this.credentials!;
    const tokenRes = await this.request({
      action: "query",
      meta: "tokens",
      type: "login",
      format: "json",
    });
    const token = (tokenRes.query as { tokens?: { logintoken?: string } } | undefined)?.tokens
      ?.logintoken;
    if (!token) throw new LeaguepediaError("無法取得登入 token");
    const res = await this.request(
      { action: "login", format: "json" },
      { lgname: creds.username, lgpassword: creds.password, lgtoken: token },
    );
    const result = (res.login as { result?: string } | undefined)?.result;
    if (result !== "Success")
      throw new LeaguepediaError(`登入失敗（${result ?? "未知"}）；請確認 Bot Password 名稱與密碼`);
    this.loggedIn = true;
    this.log("已登入 Leaguepedia（Bot Password）");
  }

  private async request(
    params: Record<string, string>,
    form?: Record<string, string>,
  ): Promise<Record<string, unknown>> {
    for (let attempt = 0; ; attempt++) {
      const wait = this.lastRequestAt + this.minIntervalMs - Date.now();
      if (wait > 0) await this.sleep(wait);
      this.lastRequestAt = Date.now();
      this.requests++;
      const url = `${LEAGUEPEDIA_API}?${new URLSearchParams(params)}`;
      const headers: Record<string, string> = { "User-Agent": USER_AGENT };
      if (this.cookies.size > 0)
        headers.Cookie = [...this.cookies].map(([k, v]) => `${k}=${v}`).join("; ");
      let res: Response;
      try {
        res = await this.fetchImpl(url, {
          method: form ? "POST" : "GET",
          headers: form
            ? { ...headers, "Content-Type": "application/x-www-form-urlencoded" }
            : headers,
          body: form ? new URLSearchParams(form).toString() : undefined,
          signal: AbortSignal.timeout(20_000),
        });
      } catch {
        throw new LeaguepediaError("無法連線到 Leaguepedia，請確認網路");
      }
      this.storeCookies(res.headers);
      const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
      const code = (body?.error as { code?: string } | undefined)?.code;
      const limited = res.status === 429 || code === "ratelimited";
      if (limited) {
        const delay = this.backoffMs[attempt];
        if (delay === undefined)
          throw new LeaguepediaError(
            "Leaguepedia 持續限流；請稍後再試，或設定 Bot Password 取得較高額度",
          );
        this.log(`被限流，${Math.round(delay / 1000)} 秒後重試（第 ${attempt + 1} 次）`);
        await this.sleep(delay);
        continue;
      }
      if (!res.ok || !body) throw new LeaguepediaError(`Leaguepedia 回應異常（${res.status}）`);
      if (code) throw new LeaguepediaError(`Leaguepedia 查詢錯誤（${code}）`);
      return body;
    }
  }

  private storeCookies(headers: Headers) {
    const list =
      typeof headers.getSetCookie === "function"
        ? headers.getSetCookie()
        : [headers.get("set-cookie")].filter((v): v is string => !!v);
    for (const c of list) {
      const [pair] = c.split(";");
      const i = pair.indexOf("=");
      if (i > 0) this.cookies.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
    }
  }
}

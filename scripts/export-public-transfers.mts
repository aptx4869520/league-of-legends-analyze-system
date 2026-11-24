/**
 * 公開轉會頁靜態快照（ADR-485）：把 `/transfers/<賽區>/<檢視>` 輸出成純靜態網站，給 Cloudflare Pages 公開瀏覽。
 * 私人網站本身不對外開放；公開的只有這份快照。
 *
 *   npm run export:transfers                 # 建置＋匯出到 out/transfers-site
 *   npm run export:transfers -- --skip-build # 沿用上次的 .next-public 建置（只換資料）
 *   npm run export:transfers -- --deploy     # 匯出後用 wrangler 上傳 Cloudflare Pages（需先 npx wrangler login）
 *   npm run export:transfers -- --skip-build --deploy --if-newer
 *                                            # 每日排程用（ADR-487）：轉會資料取得時間與上次上傳相同就略過；
 *                                            # 只換資料、不重新建置，未完成的程式改動不會被自動公開
 *
 * 流程：另外建置到 .next-public（不碰開發伺服器的 .next）→ 在 127.0.0.1:3301 啟動 → 抓本季 12 頁與歷年轉會期的 HTML、頁面用到的圖檔（中文 /transfers/ 與英文 /en/transfers/ 各一組）
 * → 複製 Next 的靜態檔 → 寫入 Cloudflare 的 _redirects、_headers。資料是建置後伺服器讀到的最新 data/roster-changes.json。
 */
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { SUPPORTED_COMPETITIONS } from "@/lib/config/competitions";
import { getTransfersService } from "@/server/services/esports/transfers-service";

const { values } = parseArgs({
  options: {
    "skip-build": { type: "boolean", default: false },
    deploy: { type: "boolean", default: false },
    port: { type: "string", default: "3301" },
    project: { type: "string", default: "lol-as-transfers" },
    "if-newer": { type: "boolean", default: false },
  },
});

const ROOT = process.cwd();
const DIST = ".next-public";
const OUT = path.join(ROOT, "out", "transfers-site");
const PORT = Number(values.port);
const BASE = `http://127.0.0.1:${PORT}`;
// 與 transfers-service 的 TRANSFER_LEAGUES 相同。
const LEAGUES = SUPPORTED_COMPETITIONS.filter((c) => c.kind === "league").map((c) => c.id);
const VIEWS = ["in", "out"] as const;
const env = { ...process.env, NEXT_DIST_DIR: DIST, NEXT_TELEMETRY_DISABLED: "1" };
/** 上次上傳時的轉會資料取得時間（--if-newer 比對用）。 */
const STAMP = path.join(ROOT, "data", "cache", "public-transfers-deploy.json");

function sourceFetchedAt(): string | null {
  try {
    const raw = JSON.parse(readFileSync(path.join(ROOT, "data", "roster-changes.json"), "utf8"));
    return typeof raw.fetchedAt === "string" ? raw.fetchedAt : null;
  } catch {
    return null;
  }
}

function lastDeployed(): string | null {
  try {
    return (JSON.parse(readFileSync(STAMP, "utf8")) as { fetchedAt?: string }).fetchedAt ?? null;
  } catch {
    return null;
  }
}

function run(cmd: string, args: string[]) {
  const r = spawnSync(cmd, args, { stdio: "inherit", env });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} 失敗（結束代碼 ${r.status}）`);
}

async function waitReady(server: ChildProcess) {
  for (let i = 0; i < 120; i++) {
    if (server.exitCode !== null) throw new Error("next start 已結束，無法匯出");
    try {
      const res = await fetch(`${BASE}/transfers/${LEAGUES[0]}/in`);
      if (res.ok) return;
    } catch {
      // 還沒啟動完成。
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  throw new Error("等候 next start 逾時（120 秒）");
}

/**
 * HTML 與 CSS 裡要一起匯出的站內靜態資源：只收圖片與字型（依副檔名或媒體路徑），不收一般連結。
 * 頁面裡（隱藏的）站內導覽列有 /teams、/live 等私人頁連結，若當成資源下載會把私人頁內容一起公開。
 */
const ASSET_EXT = /\.(png|jpe?g|webp|gif|svg|ico|avif|woff2?|ttf|otf)(\?|$)/i;
const MEDIA_PREFIX = /^\/(media|lolesports-img|ddragon|cdragon)\//;
function assetPaths(text: string): string[] {
  const found = new Set<string>();
  const add = (u: string) => {
    const clean = u.replace(/&amp;/g, "&").trim();
    if (!clean.startsWith("/") || clean.startsWith("//")) return;
    if (clean.startsWith("/_next/static/")) return;
    if (!ASSET_EXT.test(clean) && !MEDIA_PREFIX.test(clean)) return;
    found.add(clean);
  };
  for (const m of text.matchAll(/(?:src|href)="(\/[^"]+)"/g)) add(m[1]);
  for (const m of text.matchAll(/srcSet="([^"]+)"|srcset="([^"]+)"/g))
    for (const part of (m[1] ?? m[2]).split(",")) add(part.trim().split(/\s+/)[0]);
  for (const m of text.matchAll(/url\((["']?)(\/[^)"']+)\1\)/g)) add(m[2]);
  // RSC 內嵌資料裡的圖片路徑（例如 Logo），與畫面上的相同但保險起見一起收。
  for (const m of text.matchAll(/\\?"(\/(?:media|lolesports-img|ddragon|cdragon)\/[^"\\]+)\\?"/g))
    add(m[1]);
  return [...found];
}

/** 網址路徑 → 輸出檔案路徑。靜態主機會忽略查詢字串（例如 /icon.svg?icon.xxx.svg），所以只用路徑。 */
function fileFor(urlPath: string) {
  const p = urlPath.split("?")[0];
  const safe = decodeURIComponent(p).replace(/\.\.+/g, ".");
  return path.join(OUT, safe);
}

async function main() {
  const fetchedAt = sourceFetchedAt();
  if (values["if-newer"] && fetchedAt && fetchedAt === lastDeployed()) {
    console.log(`略過：公開頁已是最新（轉會資料取得時間 ${fetchedAt}，與上次上傳相同）`);
    return;
  }
  if (!values["skip-build"]) {
    // 每次都從零建置：Turbopack 的建置快取曾沿用舊的 globals.css（JS 是新的、CSS 是舊的，
    // 2026-11-22 觸控規則沒上線），整個 .next-public 刪掉重建，慢一點但不會半新半舊。
    console.log("清掉舊的 .next-public，建置公開版…");
    rmSync(path.join(ROOT, DIST), { recursive: true, force: true });
    try {
      run("npx", ["next", "build"]);
    } catch {
      // Next 偵測到自身版本有安全公告時，第一次執行會中止並提示「重跑即可繼續」（2026-11-20 實測），重試一次。
      console.log("建置中止，重試一次…");
      run("npx", ["next", "build"]);
    }
  } else if (!existsSync(path.join(ROOT, DIST, "BUILD_ID"))) {
    throw new Error("找不到 .next-public 的建置，請拿掉 --skip-build");
  }

  console.log(`啟動 ${BASE}…`);
  const server = spawn("npx", ["next", "start", "-H", "127.0.0.1", "-p", String(PORT)], {
    env,
    stdio: ["ignore", "ignore", "inherit"],
  });
  try {
    await waitReady(server);
    rmSync(OUT, { recursive: true, force: true });
    mkdirSync(OUT, { recursive: true });

    const assets = new Set<string>();
    // 本季，加上年份選單裡的歷年轉會期（ADR-500，/transfers/<賽區>/<檢視>/<年份>/）；
    // 中文與英文兩組（使用者 2026-11-24：公開站中英切換，英文在 /en/transfers/ 底下）。
    const svc = getTransfersService();
    for (const prefix of ["transfers", "en/transfers"])
      for (const league of LEAGUES) {
        const past = svc.years(league).slice(1);
        for (const year of [null, ...past])
          for (const view of VIEWS) {
            const rel = year === null ? `${league}/${view}` : `${league}/${view}/${year}`;
            const url = `${BASE}/${prefix}/${rel}`;
            const res = await fetch(url);
            if (!res.ok) throw new Error(`${url} 回應 ${res.status}`);
            const html = await res.text();
            const dir = path.join(OUT, ...prefix.split("/"), ...rel.split("/"));
            mkdirSync(dir, { recursive: true });
            writeFileSync(path.join(dir, "index.html"), html);
            for (const a of assetPaths(html)) assets.add(a);
            console.log(`  ${prefix}/${rel}（${(html.length / 1024).toFixed(0)} KB）`);
          }
      }

    // Next 的靜態檔（JS、CSS）整包複製，用戶端載入的分塊都在裡面。
    cpSync(path.join(ROOT, DIST, "static"), path.join(OUT, "_next", "static"), { recursive: true });
    // CSS 裡引用的圖檔也要。
    const cssDir = path.join(OUT, "_next", "static");
    const { readdirSync, statSync } = await import("node:fs");
    const walk = (d: string): string[] =>
      readdirSync(d).flatMap((f) => {
        const full = path.join(d, f);
        return statSync(full).isDirectory() ? walk(full) : [full];
      });
    for (const f of walk(cssDir).filter((f) => f.endsWith(".css")))
      for (const a of assetPaths(readFileSync(f, "utf8"))) assets.add(a);

    let missing = 0;
    for (const a of assets) {
      const res = await fetch(`${BASE}${a}`);
      const type = res.headers.get("content-type") ?? "";
      // 第二道防線：只寫入圖片、字型與 SVG；回應是 HTML 或 JSON（頁面、API）一律不匯出。
      if (!res.ok || !/^(image\/|font\/|application\/font|application\/octet-stream)/.test(type)) {
        missing++;
        console.warn(`  略過 ${a}（${res.status} ${type}）`);
        continue;
      }
      const file = fileFor(a);
      mkdirSync(path.dirname(file), { recursive: true });
      writeFileSync(file, Buffer.from(await res.arrayBuffer()));
    }
    console.log(
      `圖檔與其他資源 ${assets.size - missing} 個${missing ? `，略過 ${missing} 個` : ""}`,
    );

    // 首頁與 /transfers 轉到 LCK；Next 靜態檔長期快取，HTML 不快取（每天更新）。
    const first = `/transfers/${LEAGUES[0]}/in/`;
    const firstEn = `/en${first}`;
    writeFileSync(
      path.join(OUT, "_redirects"),
      `/ ${first} 302\n/transfers ${first} 302\n/transfers/ ${first} 302\n/en ${firstEn} 302\n/en/ ${firstEn} 302\n/en/transfers ${firstEn} 302\n/en/transfers/ ${firstEn} 302\n`,
    );
    writeFileSync(
      path.join(OUT, "_headers"),
      "/_next/static/*\n  Cache-Control: public, max-age=31536000, immutable\n/transfers/*\n  Cache-Control: public, max-age=0, must-revalidate\n  X-Robots-Tag: noindex\n/en/*\n  Cache-Control: public, max-age=0, must-revalidate\n  X-Robots-Tag: noindex\n",
    );
    console.log(`已匯出到 ${path.relative(ROOT, OUT)}`);
  } finally {
    server.kill("SIGTERM");
  }

  if (values.deploy) {
    console.log(`上傳 Cloudflare Pages（專案 ${values.project}）…`);
    run("npx", [
      "wrangler@4",
      "pages",
      "deploy",
      OUT,
      "--project-name",
      values.project,
      "--branch",
      "main",
      "--commit-dirty=true",
    ]);
    mkdirSync(path.dirname(STAMP), { recursive: true });
    writeFileSync(
      STAMP,
      JSON.stringify(
        { fetchedAt, deployedAt: new Date().toISOString(), project: values.project },
        null,
        2,
      ),
    );
    console.log(
      `已上傳：https://${values.project}.pages.dev/（轉會資料取得時間 ${fetchedAt ?? "未知"}）`,
    );
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});

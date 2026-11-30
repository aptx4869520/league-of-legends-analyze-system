/**
 * 本機正式版藍綠切換（使用者 2026-11-30「接著做」：部署規劃第二步）。
 *
 *   npm run deploy:local            # 建置 → 在備用埠啟動 → 預熱 → 切換大門（3200）→ 關掉舊版
 *   npm run deploy:local -- --status    # 看目前上線的是哪一份
 *   npm run deploy:local -- --stop      # 關掉正式版（大門改退回開發伺服器 3210）
 *   npm run deploy:local -- --resume    # 開機恢復：沿用上次上線的建置直接啟動（launchd 呼叫）
 *
 * 兩份輪流：a＝3201（.next-deploy/a）、b＝3202（.next-deploy/b）。上線中的那份完全不動，新版確認能開、
 * 主要頁面預熱完才把大門（scripts/front-proxy.mjs）切過去，朋友不會遇到 502 或冷啟動。
 * 建置時 Next 會改寫 next-env.d.ts 與 tsconfig.json 指向建置資料夾，這裡建置前備份、建置後還原，
 * 不影響開發伺服器（同 ADR-485 的公開站建置）。
 */
import { spawn, spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import { DEPLOY_TOKEN_HEADER, ensureDeployToken } from "@/server/access/deploy-token";

const ROOT = process.cwd();
const DEPLOY_DIR = path.join(ROOT, "data", "cache", "deploy");
const ACTIVE_FILE = path.join(DEPLOY_DIR, "active.json");
const SLOTS = {
  a: { port: 3201, dist: ".next-deploy/a" },
  b: { port: 3202, dist: ".next-deploy/b" },
} as const;
type Slot = keyof typeof SLOTS;

/** 切換前先預熱的頁面（開過一次，伺服器的計算快取與編譯好的頁面就都在記憶體裡）。 */
const WARM_PAGES = [
  "/",
  "/competitions",
  "/rankings",
  "/rankings?view=rating",
  "/rankings?view=coach",
  "/teams",
  "/players",
  "/champions",
  "/transfers",
  "/bp",
];

interface Active {
  slot: Slot;
  port: number;
  pid: number;
  since: string;
  ms?: { build: number; warm: number };
}

const { values } = parseArgs({
  options: {
    status: { type: "boolean", default: false },
    stop: { type: "boolean", default: false },
    // 開機恢復：沿用上次上線的建置直接啟動（不重建），launchd 開機時呼叫（使用者 2026-11-30「設定自動啟動」）。
    resume: { type: "boolean", default: false },
  },
});

function readActive(): Active | null {
  try {
    return JSON.parse(fs.readFileSync(ACTIVE_FILE, "utf8")) as Active;
  } catch {
    return null;
  }
}

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** 關掉某份正式版：送 SIGTERM 給整個行程群組，等不到就 SIGKILL。 */
async function stopPid(pid: number) {
  if (!alive(pid)) return;
  try {
    process.kill(-pid, "SIGTERM");
  } catch {
    process.kill(pid, "SIGTERM");
  }
  for (let i = 0; i < 50 && alive(pid); i++) await sleep(200);
  if (alive(pid)) {
    try {
      process.kill(-pid, "SIGKILL");
    } catch {
      process.kill(pid, "SIGKILL");
    }
  }
}

/** 埠上還有殘留的行程（例如上次中斷）時先清掉。 */
async function freePort(port: number) {
  const r = spawnSync("lsof", ["-t", `-iTCP:${port}`, "-sTCP:LISTEN"], { encoding: "utf8" });
  for (const pid of r.stdout.split("\n").filter(Boolean).map(Number)) await stopPid(pid);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function get(
  port: number,
  url: string,
  timeoutMs: number,
): Promise<{ status: number; ms: number }> {
  const t0 = Date.now();
  const res = await fetch(`http://127.0.0.1:${port}${url}`, {
    // 雲端登入模式會擋掉沒登入的請求；帶本機通行證以匿名唯讀通過（src/server/access/deploy-token.ts）。
    headers: { host: `localhost:${port}`, [DEPLOY_TOKEN_HEADER]: ensureDeployToken() },
    signal: AbortSignal.timeout(timeoutMs),
  });
  await res.arrayBuffer();
  return { status: res.status, ms: Date.now() - t0 };
}

function build(dist: string): boolean {
  // next-env.d.ts 不進 git，剛 clone 的主機上不存在；只還原原本就有的檔案。
  const keep = ["next-env.d.ts", "tsconfig.json"]
    .filter((f) => fs.existsSync(path.join(ROOT, f)))
    .map((f) => [f, fs.readFileSync(path.join(ROOT, f), "utf8")] as const);
  try {
    for (let attempt = 1; attempt <= 2; attempt++) {
      // Next 16 第一次執行有時會顯示安全公告後中止（ADR-485 已知問題），失敗重試一次。
      const r = spawnSync("npx", ["next", "build"], {
        stdio: "inherit",
        env: { ...process.env, NEXT_DIST_DIR: dist },
      });
      if (r.status === 0) return true;
      console.warn(`[deploy] 建置失敗（第 ${attempt} 次）`);
    }
    return false;
  } finally {
    for (const [f, text] of keep) fs.writeFileSync(path.join(ROOT, f), text);
  }
}

/** 在指定的一份上啟動 next start → 健康檢查 → 預熱；失敗回傳 null（已關掉該行程）。 */
async function startSlot(slot: Slot): Promise<{ pid: number; warmMs: number } | null> {
  const { port, dist } = SLOTS[slot];
  const log = fs.openSync(path.join(DEPLOY_DIR, `slot-${slot}.log`), "w");
  const child = spawn("npx", ["next", "start", "-H", "127.0.0.1", "-p", String(port)], {
    env: { ...process.env, NEXT_DIST_DIR: dist },
    detached: true,
    stdio: ["ignore", log, log],
  });
  child.unref();
  const pid = child.pid!;

  // 等到健康檢查通過。
  let ok = false;
  for (let i = 0; i < 120 && !ok; i++) {
    await sleep(500);
    try {
      ok = (await get(port, "/api/v1/health", 5000)).status === 200;
    } catch {
      ok = false;
    }
  }
  if (!ok) {
    await stopPid(pid);
    console.error(
      `[deploy] ${slot} 在 60 秒內沒有通過健康檢查（看 ${path.join(DEPLOY_DIR, `slot-${slot}.log`)}），已關掉。`,
    );
    return null;
  }

  // 預熱：每頁開一次，失敗或太慢只記錄、不擋切換（伺服器已經能回應）。
  const w0 = Date.now();
  for (const url of WARM_PAGES) {
    try {
      const r = await get(port, url, 180_000);
      console.log(`[deploy] 預熱 ${url} → ${r.status}（${(r.ms / 1000).toFixed(1)} 秒）`);
    } catch (err) {
      console.warn(`[deploy] 預熱 ${url} 失敗：${(err as Error).message}`);
    }
  }
  return { pid, warmMs: Date.now() - w0 };
}

async function main() {
  fs.mkdirSync(DEPLOY_DIR, { recursive: true });
  const current = readActive();

  if (values.status) {
    if (!current) console.log("目前沒有上線的正式版（大門使用開發伺服器 3210）。");
    else
      console.log(
        `上線中：${current.slot}（埠 ${current.port}，pid ${current.pid}${alive(current.pid) ? "" : "，行程已不在"}），自 ${current.since}`,
      );
    return;
  }

  if (values.stop) {
    if (current) await stopPid(current.pid);
    fs.rmSync(ACTIVE_FILE, { force: true });
    console.log("已關掉正式版，大門改退回開發伺服器 3210。");
    return;
  }

  if (values.resume) {
    if (current && alive(current.pid)) {
      console.log(`[deploy] 正式版 ${current.slot}（埠 ${current.port}）已在執行，不用恢復。`);
      return;
    }
    if (current && fs.existsSync(path.join(ROOT, SLOTS[current.slot].dist, "BUILD_ID"))) {
      // 啟動前大門會退回 3210 開發伺服器，所以開機這段時間網站仍可用。
      console.log(`[deploy] 開機恢復：沿用 ${current.slot} 的建置，在埠 ${current.port} 啟動`);
      await freePort(current.port);
      const started = await startSlot(current.slot);
      if (!started) process.exit(1);
      const resumed: Active = { ...current, pid: started.pid, since: new Date().toISOString() };
      fs.writeFileSync(ACTIVE_FILE, JSON.stringify(resumed, null, 2));
      console.log(
        `[deploy] 已恢復 ${current.slot}（預熱 ${(started.warmMs / 1000).toFixed(0)} 秒）`,
      );
      return;
    }
    console.log("[deploy] 沒有可沿用的建置，改為完整部署。");
  }

  const slot: Slot = current?.slot === "a" ? "b" : "a";
  const { port, dist } = SLOTS[slot];
  console.log(
    `[deploy] 建置新版到 ${dist}（上線中：${current ? `${current.slot}／${current.port}` : "無"}）`,
  );

  const t0 = Date.now();
  await freePort(port);
  fs.rmSync(path.join(ROOT, dist), { recursive: true, force: true });
  if (!build(dist)) {
    console.error("[deploy] 建置失敗，上線中的版本不受影響。");
    process.exit(1);
  }
  const buildMs = Date.now() - t0;

  const started = await startSlot(slot);
  if (!started) {
    console.error("[deploy] 上線中的版本不受影響。");
    process.exit(1);
  }
  const { pid, warmMs } = started;

  const next: Active = {
    slot,
    port,
    pid,
    since: new Date().toISOString(),
    ms: { build: buildMs, warm: warmMs },
  };
  fs.writeFileSync(ACTIVE_FILE, JSON.stringify(next, null, 2));
  console.log(`[deploy] 大門已切到 ${slot}（埠 ${port}）`);

  // 給舊版把進行中的請求（含串流）送完再關。
  if (current && current.pid !== pid) {
    await sleep(15_000);
    await stopPid(current.pid);
    console.log(`[deploy] 已關掉舊版 ${current.slot}（埠 ${current.port}）`);
  }
  console.log(
    `[deploy] 完成：建置 ${(buildMs / 1000).toFixed(0)} 秒、預熱 ${(warmMs / 1000).toFixed(0)} 秒。`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

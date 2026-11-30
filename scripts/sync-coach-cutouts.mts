/**
 * 教練去背照（使用者 2026-11-28：教練圖都去背）：官網隊伍頁沒有教練卡，`sync:cutouts` 抓不到，
 * 改用本機的 Leaguepedia 照片（`sync:media`）以 macOS Vision 抽出人物（scripts/native/lift-subject.swift）。
 *   npm run sync:coach-cutouts            # 只處理還沒有去背照的教練
 *   npm run sync:coach-cutouts -- --force # 本機產生的全部重做（官網的去背照不動）
 * 寫進 data/cache/media/cutouts/ 與 cutouts.json（和官網去背照同一份索引）；之後官網有教練照時 sync:cutouts 會覆蓋。
 * 只能在 macOS 執行（需要 swiftc 與 Vision）。
 * 比例（使用者 2026-11-28：太大張，和選手一致）：Leaguepedia 照片是頭肩特寫，直接放大頭會比官網去背照大約 1.3 倍；
 * 改成放進和官網一樣的 512×406 透明畫布，人物縮到畫布高度的 SCALE、貼齊底部置中（頭頂上方留白約兩成，同官網）。
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { parseArgs } from "node:util";
import sharp from "sharp";
import { getDatabase } from "@/server/db/client";
import { readCoachTenures } from "@/server/services/esports/coach-careers";
import { mediaDir, readMediaIndex } from "@/server/services/media/media-service";
import { readCutoutIndex, type CutoutIndex } from "@/server/services/media/player-cutouts";

const CANVAS = { width: 512, height: 406 };
const SCALE = 0.78;

const { values } = parseArgs({ options: { force: { type: "boolean", default: false } } });
const root = process.cwd();
const source = path.join(root, "scripts", "native", "lift-subject.swift");
const tool = path.join(root, "data", "cache", "tools", "lift-subject");
if (!existsSync(tool) || statSync(tool).mtimeMs < statSync(source).mtimeMs) {
  mkdirSync(path.dirname(tool), { recursive: true });
  execFileSync("swiftc", ["-O", source, "-o", tool], { stdio: "inherit" });
}

const db = getDatabase();
// 教練：目前名單上的教練，加上有教練任期的本站選手（卸任的教練頁也會顯示）。
const ids = new Set(
  (
    db
      .prepare("SELECT DISTINCT player_id AS id FROM roster_membership WHERE role = 'coach'")
      .all() as Array<{ id: string }>
  ).map((r) => r.id),
);
for (const key of Object.keys(readCoachTenures()?.coaches ?? {}))
  if (!key.startsWith("name:")) ids.add(key);

const dir = mediaDir();
const photos = readMediaIndex(dir)?.players ?? {};
const index: CutoutIndex = readCutoutIndex(dir) ?? {
  meta: { source: "lolesports.com", fetchedAt: "", basis: "personal-noncommercial" },
  players: {},
};
mkdirSync(path.join(dir, "cutouts"), { recursive: true });
let done = 0;
let skipped = 0;
let failed = 0;
for (const id of ids) {
  const photo = photos[id];
  if (!photo) continue;
  const generated = new Set(index.generated ?? []);
  // 官網的去背照一律不覆蓋；--force 只重做本機產生的。
  if (index.players[id] && (!values.force || !generated.has(id))) {
    skipped++;
    continue;
  }
  const file = `${id.replace(/[^A-Za-z0-9_-]/g, "_")}.png`;
  const target = path.join(dir, "cutouts", file);
  try {
    execFileSync(tool, [path.join(dir, "players", photo), `${target}.lift.png`], { stdio: "pipe" });
    const h = Math.round(CANVAS.height * SCALE);
    const body = await sharp(`${target}.lift.png`).resize({ height: h }).png().toBuffer();
    const w = (await sharp(body).metadata()).width ?? h;
    await sharp({
      create: { ...CANVAS, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
    })
      .composite([
        { input: body, left: Math.round((CANVAS.width - w) / 2), top: CANVAS.height - h },
      ])
      .png()
      .toFile(`${target}.tmp.png`);
    renameSync(`${target}.tmp.png`, target);
    rmSync(`${target}.lift.png`, { force: true });
    index.players[id] = file;
    index.generated = [...new Set([...(index.generated ?? []), id])];
    done++;
  } catch (e) {
    failed++;
    console.log(
      `${id}：去背失敗（${(e as { status?: number }).status === 3 ? "找不到人物" : (e as Error).message}）`,
    );
  }
}
// fetchedAt 是去背照網址的版本參數，更新後瀏覽器才會換新圖。
index.meta.fetchedAt = new Date().toISOString();
const indexFile = path.join(dir, "cutouts.json");
writeFileSync(`${indexFile}.tmp`, JSON.stringify(index));
renameSync(`${indexFile}.tmp`, indexFile);
console.log(
  `完成：教練 ${ids.size} 位，去背 ${done} 張，已有略過 ${skipped} 張，失敗 ${failed} 張`,
);

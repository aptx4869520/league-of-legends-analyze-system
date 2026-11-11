/**
 * 官方段位影片（用戶端 rcp-fe-lol-static-assets/videos/ranked，經 CommunityDragon，ADR-399）→ data/cache/ranked-video/。
 *   npm run sync:rank-videos
 * - {tier}-promo.webm：升段動畫（原檔 1280×720、6.8 秒），裁出中央 720×480 並降位元率；Rank 分頁懸停時在中央播放。
 * - {tier}-wings.webm：翅膀能量光效（循環），降位元率；段位詳情的徽章後方循環播放。
 * 都保留透明度（VP9 yuva420p）。需要本機有 ffmpeg；檔案不進版控，缺檔時路由改導向 CommunityDragon 原檔。
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { RANK_VIDEO_TIERS, rankVideoSource } from "@/server/services/media/rank-videos";

const OUT = path.resolve(import.meta.dirname, "../data/cache/ranked-video");
mkdirSync(OUT, { recursive: true });
const tmp = mkdtempSync(path.join(os.tmpdir(), "rank-video-"));
let failed = 0;
try {
  for (const tier of RANK_VIDEO_TIERS) {
    for (const kind of ["promo", "wings"] as const) {
      const res = await fetch(rankVideoSource(tier, kind));
      if (!res.ok) {
        console.error(`${tier}-${kind}：下載失敗（HTTP ${res.status}），保留舊檔`);
        failed++;
        continue;
      }
      const src = path.join(tmp, `${tier}-${kind}-src.webm`);
      writeFileSync(src, Buffer.from(await res.arrayBuffer()));
      const out = path.join(OUT, `${tier}-${kind}.webm`);
      // 先用 libvpx-vp9 解碼才讀得到透明度。
      const args = ["-v", "error", "-y", "-c:v", "libvpx-vp9", "-i", src];
      if (kind === "promo") args.push("-vf", "crop=720:480:280:110", "-b:v", "600k");
      else args.push("-b:v", "250k");
      args.push("-c:v", "libvpx-vp9", "-pix_fmt", "yuva420p", "-an", out);
      execFileSync("ffmpeg", args);
      console.log(`${tier}-${kind}：完成`);
      await new Promise((r) => setTimeout(r, 300));
    }
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
if (failed > 0) process.exit(1);
console.log("完成");

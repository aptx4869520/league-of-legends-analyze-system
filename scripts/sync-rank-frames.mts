/**
 * 遊戲載入畫面的段位卡框（CommunityDragon 轉存的 game/assets/ux/loadingscreen/loadingscreen_frames_atlas7–12，ADR-400）
 * → public/rank-frames/<tier>/ 九宮格切片＋ src/lib/ranked/rank-frames.json 尺寸。
 *   npm run sync:rank-frames
 * Rank 分頁的整頁外框比卡框大很多、比例也不同：直接拉伸會讓上方中央的寶石飾件變形，
 * 所以切成四角＋上方飾件（固定大小）與四條邊（1px 長條，畫面上延伸），由 TierFrame 元件組回去。
 * 切帶高度依金屬像素（不透明且夠亮）的最大深度自動量測；切點用固定比例（見 prepare）。換季圖集改版時重跑即可；任一張下載失敗就保留舊檔並以結束代碼 1 回報。
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";

const BASE = "https://raw.communitydragon.org/latest/game/assets/ux/loadingscreen";
const OUT = path.resolve(import.meta.dirname, "../public/rank-frames");
const META = path.resolve(import.meta.dirname, "../src/lib/ranked/rank-frames.json");

/** 新版圖集（有翡翠）：圖集編號與左右位置（依顏色辨識，2026-11-11 檢視）。 */
const SOURCES: Record<string, { atlas: number; side: 0 | 1 }> = {
  iron: { atlas: 7, side: 0 },
  bronze: { atlas: 7, side: 1 },
  silver: { atlas: 8, side: 0 },
  gold: { atlas: 8, side: 1 },
  platinum: { atlas: 12, side: 0 },
  emerald: { atlas: 12, side: 1 },
  diamond: { atlas: 9, side: 1 },
  master: { atlas: 10, side: 0 },
  grandmaster: { atlas: 10, side: 1 },
  challenger: { atlas: 11, side: 0 },
};

type Raw = { data: Buffer; w: number; h: number };
const alphaAt = (r: Raw, x: number, y: number) => r.data[(y * r.w + x) * 4 + 3];

/** 圖集裡依不透明欄位切出各卡框的 x 範圍與 y 範圍。 */
function frames(r: Raw) {
  const col = Array.from({ length: r.w }, (_, x) => {
    let s = 0;
    for (let y = 0; y < Math.min(r.h, 820); y++) if (alphaAt(r, x, y) > 12) s++;
    return s;
  });
  const segs: Array<[number, number]> = [];
  let st = -1;
  for (let x = 0; x <= r.w; x++) {
    const on = x < r.w && col[x] > 0;
    if (on && st < 0) st = x;
    if (!on && st >= 0) {
      if (x - st > 40) segs.push([st, x - 1]);
      st = -1;
    }
  }
  return segs.map(([x0, x1]) => {
    let y0 = r.h,
      y1 = 0;
    for (let x = x0; x <= x1; x++)
      for (let y = 0; y < r.h; y++)
        if (alphaAt(r, x, y) > 12) {
          y0 = Math.min(y0, y);
          y1 = Math.max(y1, y);
        }
    return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
  });
}

/**
 * 量測並清理單一卡框（已裁切的 RGBA，就地修改）。
 * 新版卡框上緣是一整片從兩側往中央加深的翼形金屬，只有靠近四角一小段是平的，所以：
 * - 上帶：左 20%／右 20% 當角塊、中央 60% 當飾件；延伸用的邊條直接取接縫那一欄，接縫天生連續。
 * - 下帶：左右各 25% 當角塊，中央平的部分延伸。
 * - 框內的深色內襯漸層先清掉（依每列、每欄最內側的金屬位置淡出），保留外圍光暈，頁面上方才不會多一塊被截斷的陰影。
 */
function prepare(r: Raw) {
  const i4 = (x: number, y: number) => (y * r.w + x) * 4;
  const metal = (x: number, y: number) => {
    const i = i4(x, y);
    return (
      r.data[i + 3] > 110 && 0.3 * r.data[i] + 0.59 * r.data[i + 1] + 0.11 * r.data[i + 2] > 60
    );
  };
  const maxH = Math.round(r.h * 0.45),
    maxW = Math.round(r.w * 0.3);
  const topM = Array.from({ length: r.w }, (_, x) => {
    let d = 0;
    for (let y = 0; y < maxH; y++) if (metal(x, y)) d = y + 1;
    return d;
  });
  const botM = Array.from({ length: r.w }, (_, x) => {
    let d = 0;
    for (let y = 0; y < maxH; y++) if (metal(x, r.h - 1 - y)) d = y + 1;
    return d;
  });
  const leftM = Array.from({ length: r.h }, (_, y) => {
    let d = 0;
    for (let x = 0; x < maxW; x++) if (metal(x, y)) d = x + 1;
    return d;
  });
  const rightM = Array.from({ length: r.h }, (_, y) => {
    let d = 0;
    for (let x = 0; x < maxW; x++) if (metal(r.w - 1 - x, y)) d = x + 1;
    return d;
  });
  // 清掉框內：到最近一側金屬的距離 d（像素），d>0 起 3px 內淡出
  for (let y = 0; y < r.h; y++)
    for (let x = 0; x < r.w; x++) {
      const d = Math.min(y - topM[x], r.h - 1 - y - botM[x], x - leftM[y], r.w - 1 - x - rightM[y]);
      if (d > 0) r.data[i4(x, y) + 3] = Math.round(r.data[i4(x, y) + 3] * Math.max(0, 1 - d / 3));
    }
  const mid = (arr: number[], a: number, b: number) =>
    Math.max(...arr.slice(Math.round(a), Math.round(b)));
  const band = {
    top: mid(topM, r.w * 0.12, r.w * 0.88) + 6, // 避開兩側粗邊（大師以上側邊約 32px）
    bottom: mid(botM, r.w * 0.12, r.w * 0.88) + 6,
    side: mid(leftM, r.h * 0.2, r.h * 0.8) + 6,
  };
  const cut = {
    top: [Math.round(r.w * 0.2), Math.round(r.w * 0.8)],
    bottom: [Math.round(r.w * 0.25), Math.round(r.w * 0.75)],
  };
  // 上緣金屬條（平直段）的頂端與底端 y：頁面背景從這條線開始鋪，金屬條上方才不會露出背景色帶（ADR-402）
  const barX = Math.round(r.w * 0.12);
  let barTop = 0;
  while (barTop < maxH && !metal(barX, barTop)) barTop++;
  let barBottom = barTop;
  while (barBottom < maxH && metal(barX, barBottom)) barBottom++;
  // 下緣金屬條距離卡框底端的距離（各段位不同，外框要據此往外偏移，金屬線才會對齊容器邊緣）
  let barBelow = 0;
  while (barBelow < maxH && !metal(Math.round(r.w * 0.5), r.h - 1 - barBelow)) barBelow++;
  // 側邊金屬條在延伸條裡的左右範圍（給光澤與斜面細節對位）
  const sideY = Math.round(r.h / 2);
  let s0 = 0;
  while (s0 < maxW && !metal(s0, sideY)) s0++;
  let s1 = s0;
  while (s1 < maxW && metal(s1, sideY)) s1++;
  return {
    w: r.w,
    h: r.h,
    band,
    cut,
    bar: { top: barTop, bottom: barBottom, below: barBelow },
    sideMetal: { x: s0, w: s1 - s0 },
  };
}

mkdirSync(OUT, { recursive: true });
const atlases = new Map<number, Raw>();
const meta: Record<string, ReturnType<typeof prepare>> = {};
let failed = 0;
for (const [tier, src] of Object.entries(SOURCES)) {
  let atlas = atlases.get(src.atlas);
  if (!atlas) {
    const res = await fetch(`${BASE}/loadingscreen_frames_atlas${src.atlas}.png`);
    if (!res.ok) {
      console.error(`圖集 ${src.atlas}：下載失敗（HTTP ${res.status}）`);
      failed++;
      continue;
    }
    const { data, info } = await sharp(Buffer.from(await res.arrayBuffer()))
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    atlas = { data, w: info.width, h: info.height };
    atlases.set(src.atlas, atlas);
    await new Promise((r) => setTimeout(r, 300));
  }
  const box = frames(atlas)[src.side];
  const { data, info } = await sharp(atlas.data, {
    raw: { width: atlas.w, height: atlas.h, channels: 4 },
  })
    .extract({ left: box.x, top: box.y, width: box.w, height: box.h })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const r: Raw = { data, w: info.width, h: info.height };
  const m = prepare(r);
  meta[tier] = m;
  const dir = path.join(OUT, tier);
  mkdirSync(dir, { recursive: true });
  const png = (left: number, top: number, width: number, height: number, name: string) =>
    sharp(r.data, { raw: { width: r.w, height: r.h, channels: 4 } })
      .extract({ left, top, width, height })
      .png()
      .toFile(path.join(dir, `${name}.png`));
  const { band, cut } = m;
  const [t0, t1] = cut.top,
    [b0, b1] = cut.bottom;
  await png(0, 0, t0, band.top, "tl");
  await png(t0, 0, t1 - t0, band.top, "orn");
  await png(t1, 0, r.w - t1, band.top, "tr");
  await png(t0, 0, 1, band.top, "top-l"); // 左延伸條＝左角與飾件的接縫欄
  await png(t1 - 1, 0, 1, band.top, "top-r"); // 右延伸條＝飾件與右角的接縫欄
  await png(0, r.h - band.bottom, b0, band.bottom, "bl");
  await png(b1, r.h - band.bottom, r.w - b1, band.bottom, "br");
  await png(b0, r.h - band.bottom, 1, band.bottom, "bottom");
  await png(0, Math.round(r.h / 2), band.side, 1, "left");
  await png(r.w - band.side, Math.round(r.h / 2), band.side, 1, "right");
  const img = sharp(r.data, { raw: { width: r.w, height: r.h, channels: 4 } });
  // 整張也留一份（說明卡或日後其他用途）
  await img.clone().webp({ quality: 92, alphaQuality: 100 }).toFile(path.join(dir, "full.webp"));
  console.log(`${tier}：${r.w}×${r.h}，上帶 ${band.top}、下帶 ${band.bottom}、側邊 ${band.side}`);
}
writeFileSync(META, `${JSON.stringify(meta, null, 1)}\n`);
if (failed > 0) process.exit(1);
console.log("完成");

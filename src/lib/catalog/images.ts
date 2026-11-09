import cardFocus from "./champion-card-focus.json";
import championFocus from "./champion-focus.json";
/**
 * Data Dragon 圖片 URL，經本機快取路由 `/ddragon/cdn/`（ADR-071，路徑與 Data Dragon 相同）；
 * 離線或載入失敗時由 UI 顯示文字替代。
 */
const CDN = "/ddragon/cdn";

export const championImageUrl = (version: string, file: string) =>
  `${CDN}/${version}/img/champion/${file}`;
/** 英雄直式原畫（載入畫面圖，308×560，無版本），BP 轉播樣式的選用卡片用；file 為圖示檔名（例如 Ahri.png）。 */
/**
 * 直式原畫的水平裁切位置（使用者 2026-11-07：卡蜜兒的臉被切掉）：原畫都置中裁切，但有些英雄的臉不在中間。
 * 表裡是偏離中央的英雄（macOS Vision 人臉偵測，逐張看過，認不出的人工補），沒有的維持置中。
 */
/**
 * 直式原畫構圖不適合卡片的英雄，改用橫式原畫（splash）並指定水平焦點（%）：
 * 燼的直式原畫右半邊是一面破鏡子，人物偏到邊上（使用者 2026-11-08「燼的圖片怪怪的」），轉播用的是橫式原畫。
 */
const SPLASH_CARDS: Record<string, number> = { Jhin: 62 };

export const championLoadingPosition = (file: string) => {
  const key = file.replace(/\.png$/, "");
  return `${SPLASH_CARDS[key] ?? (championFocus as Record<string, number>)[key] ?? 50}% 50%`;
};

/**
 * 選用卡片的放大裁切（使用者 2026-11-09：比照轉播，原畫放大到上半身；同日改成臉在 1/3、不要太近）：以臉為中心放大 CARD_ZOOM 倍。
 * champion-card-focus.json 是直式原畫裡臉的位置（%，macOS Vision 人臉偵測；偵測不到的取水平焦點、
 * 高度 15%，偏上放大才不會切到頭），全部看過對照圖。用 transform 放大，臉的位置不動、四周不會露出空白。
 * 改用橫式原畫的英雄（SPLASH_CARDS）本來就是近景，不放大。
 */
const CARD_ZOOM = 1.35;
/** 臉的目標位置：卡片高度 1/3、水平置中（使用者 2026-11-09：比照轉播，臉在畫面 1/3 處、不要太近）。 */
const CARD_FACE_Y = 1 / 3;
const CARD_FACE_X = 0.5;
/** 直式原畫四周本來就有一圈暗邊（實測左右約 5%、上下約 3%）：裁切範圍不能碰到。 */
const CARD_EDGE_X = 0.05;
const CARD_EDGE_Y = 0.03;
/**
 * 以臉為原點放大 CARD_ZOOM 倍，再把臉往目標位置移；移動量受「看得到的範圍不能超出原畫、也不能碰到暗邊」限制。
 * 看得到的範圍左緣是 fx − (dx + fx) / z，要 ≥ 邊距；右緣是 fx + (1 − dx − fx) / z，要 ≤ 1 − 邊距，上下同理。
 * 直式原畫的臉多在 23% 左右，1.35 倍時大約移到 27%：要到 1/3 得放大更多，又太近。
 */
export function cardFaceShift(fx: number, fy: number, zoom = CARD_ZOOM) {
  const range = (f: number, edge: number) => ({
    lo: -(1 - f) * (zoom - 1) + edge * zoom,
    hi: f * (zoom - 1) - edge * zoom,
  });
  const clamp = (v: number, { lo, hi }: { lo: number; hi: number }) =>
    lo > hi ? (lo + hi) / 2 : Math.min(hi, Math.max(lo, v));
  return {
    dx: clamp(CARD_FACE_X - fx, range(fx, CARD_EDGE_X)),
    dy: clamp(CARD_FACE_Y - fy, range(fy, CARD_EDGE_Y)),
  };
}
export const championCardZoom = (file: string) => {
  const key = file.replace(/\.png$/, "");
  if (key in SPLASH_CARDS) return undefined;
  const [x, y] = (cardFocus as unknown as Record<string, [number, number]>)[key] ?? [50, 15];
  const { dx, dy } = cardFaceShift(x / 100, y / 100);
  const pct = (v: number) => `${Math.round(v * 1000) / 10}%`;
  return {
    transformOrigin: `${x}% ${y}%`,
    // 先以臉為原點放大，再平移（transform 由右往左套用）。
    transform: `translate(${pct(dx)}, ${pct(dy)}) scale(${CARD_ZOOM})`,
  };
};

export const championLoadingUrl = (file: string) => {
  const key = file.replace(/\.png$/, "");
  return key in SPLASH_CARDS
    ? `${CDN}/img/champion/splash/${key}_0.jpg`
    : `${CDN}/img/champion/loading/${key}_0.jpg`;
};
export const passiveImageUrl = (version: string, file: string) =>
  `${CDN}/${version}/img/passive/${file}`;
export const spellImageUrl = (version: string, file: string) =>
  `${CDN}/${version}/img/spell/${file}`;
export const itemImageUrl = (version: string, file: string) => `${CDN}/${version}/img/item/${file}`;

/**
 * 本機快取允許的路徑（相對 /cdn/，ADR-071）：有版本的圖示，與無版本的原畫、符文圖示。
 * 只允許英數與少數符號，避免路徑穿越與被當成任意代理。
 */
const VERSIONED = /^\d+\.\d+\.\d+\/img\/(champion|item|spell|passive)\/[A-Za-z0-9_.-]+\.png$/;
const UNVERSIONED =
  /^img\/(champion\/(splash|loading)\/[A-Za-z0-9_]+\.jpg|perk-images\/[A-Za-z0-9_/ -]+\.png)$/;

export const isDdragonImagePath = (p: string) =>
  !p.includes("..") && (VERSIONED.test(p) || UNVERSIONED.test(p));

/** 有版本的圖示內容不會變，可長期快取。 */
export const isVersionedImagePath = (p: string) => VERSIONED.test(p);

/**
 * Data Dragon 的絕對網址轉成本機快取路徑；不符合時原樣回傳。
 * 也解開官方改版說明用的 akamai 圖片代理（`am-a.akamaihd.net/image?f=<Data Dragon 網址>`，裁切參數忽略，
 * 改版頁的圖示都是小圖，原圖即可）。
 */
export function localDdragonUrl(src: string): string;
export function localDdragonUrl(src: string | null): string | null;
export function localDdragonUrl(src: string | null): string | null {
  if (!src) return src;
  let url = src;
  const proxy = src.match(/^https?:\/\/am-a\.akamaihd\.net\/image\?(.*)$/);
  if (proxy) {
    const f = new URLSearchParams(proxy[1]).get("f");
    if (!f) return src;
    url = f;
  }
  const m = url.match(/^https?:\/\/ddragon\.leagueoflegends\.com\/cdn\/([^?#]+)$/);
  return m && isDdragonImagePath(m[1]) ? `${CDN}/${m[1]}` : src;
}

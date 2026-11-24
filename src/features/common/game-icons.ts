/**
 * 遊戲內介面圖示（CommunityDragon 從遊戲用戶端解出的素材，2026-11-04 確認）。
 * 固定 16.21 版本路徑，避免 latest 換圖；只引用網址、不重新散布（DATA_SOURCES）。
 * - 記分板：小龍元素、巴龍、預示者、遠古龍（`ux/scoreboard`）；
 * - 小地圖：推塔、兵營、虛空幼蟲（`ux/minimap/icons`）；
 * - 龍魂：`data/shared/spells/icons2d/dragonsoulicon<元素>.png`；
 * - 英雄聯盟徽章：用戶端靜態素材 `lol_icon.png`（改版頁「版本概要圖」按鈕）。
 */
const CDRAGON_GAME = "https://raw.communitydragon.org/16.21/game";
const CDRAGON_UX = `${CDRAGON_GAME}/assets/ux`;

export const scoreboardIcon = (file: string) => `${CDRAGON_UX}/scoreboard/${file}`;
export const minimapIcon = (file: string) => `${CDRAGON_UX}/minimap/icons/${file}`;
export const dragonSoulIcon = (element: string) =>
  `${CDRAGON_GAME}/data/shared/spells/icons2d/dragonsoulicon${element}.png`;
export const LEAGUE_ICON =
  "https://raw.communitydragon.org/16.21/plugins/rcp-fe-lol-static-assets/global/default/images/lol_icon.png";
/** 召喚峽谷地圖圖示（用戶端收藏頁 map_11_on.png，去背；地圖頁「地圖物件」分頁）。 */
export const RIFT_MAP_ICON =
  "https://raw.communitydragon.org/16.21/plugins/rcp-fe-lol-collections/global/default/map_11_on.png";

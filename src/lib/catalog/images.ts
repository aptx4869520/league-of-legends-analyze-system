/** Data Dragon 圖片 URL；離線或載入失敗時由 UI 顯示文字替代。 */
const CDN = "https://ddragon.leagueoflegends.com/cdn";

export const championImageUrl = (version: string, file: string) =>
  `${CDN}/${version}/img/champion/${file}`;
export const passiveImageUrl = (version: string, file: string) =>
  `${CDN}/${version}/img/passive/${file}`;
export const spellImageUrl = (version: string, file: string) =>
  `${CDN}/${version}/img/spell/${file}`;
export const itemImageUrl = (version: string, file: string) => `${CDN}/${version}/img/item/${file}`;

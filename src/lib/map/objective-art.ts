/**
 * 地圖物件與元素龍的美術圖（使用者 2026-11-05：選中時當整頁背景，半透明）。
 * 來源：LoL Wiki（wiki.leagueoflegends.com）的去背渲染圖 `*_Render.png`，2026-11-05 查證檔名；
 * 遊戲素材屬 Riot，個人非商用依 Riot 粉絲創作政策使用。由 `npm run sync:objective-art` 下載到
 * `data/cache/media/objectives/<key>.png`，經 `/media/objectives/` 提供（規則 11：靜態圖下載到本機）。
 */
export const OBJECTIVE_ART_WIKI = "https://wiki.leagueoflegends.com/en-us/images";

/** 本機檔名（不含副檔名）→ Wiki 檔名。物件用 MAP_OBJECTIVES 的 key，元素龍用 drake-<type>。 */
export const OBJECTIVE_ART: Record<string, string> = {
  blue: "Blue_Sentinel_Render.png",
  red: "Red_Brambleback_Render.png",
  drake: "Infernal_Drake_Render.png",
  grubs: "Voidgrub_Render.png",
  herald: "Rift_Herald_Render.png",
  baron: "Territorial_Baron_Nashor_Render.png",
  elder: "Elder_Dragon_Render.png",
  "drake-infernal": "Infernal_Drake_Render.png",
  "drake-mountain": "Mountain_Drake_Render.png",
  "drake-ocean": "Ocean_Drake_Render.png",
  "drake-cloud": "Cloud_Drake_Render.png",
  "drake-hextech": "Hextech_Drake_Render.png",
  "drake-chemtech": "Chemtech_Drake_Render.png",
};

/** 本機美術圖網址；沒有對應時回傳 null。 */
export const objectiveArtSrc = (key: string) =>
  OBJECTIVE_ART[key] ? `/media/objectives/${key}.png` : null;

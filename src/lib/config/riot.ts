/** Riot API 平台路由（ADR-015）。台服為 tw2；LPL 選手的中國伺服器不在 Riot API 範圍內。 */
export const RIOT_PLATFORMS = [
  { id: "tw2", label: "台灣（TW2）" },
  { id: "kr", label: "韓國（KR）" },
  { id: "jp1", label: "日本（JP1）" },
  { id: "na1", label: "北美（NA1）" },
  { id: "euw1", label: "西歐（EUW1）" },
  { id: "vn2", label: "越南（VN2）" },
  { id: "br1", label: "巴西（BR1）" },
] as const;

export type RiotPlatform = (typeof RIOT_PLATFORMS)[number]["id"];

/** Riot 開發／個人金鑰格式：RGAPI- 加 UUID。 */
export const RIOT_KEY_PATTERN =
  /^RGAPI-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Anthropic API key 格式（只檢查前綴與長度，不驗證內容）。 */
export const ANTHROPIC_KEY_PATTERN = /^sk-ant-[A-Za-z0-9_-]{20,}$/;

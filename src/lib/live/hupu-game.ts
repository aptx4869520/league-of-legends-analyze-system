/** 虎撲選手評分中這裡用到的欄位（完整型別在服務層，`src/lib` 不依賴 server）。 */
interface HupuGameScores {
  score: number;
  games: ReadonlyArray<{ number: number; score: number }>;
}

/** 虎撲卡一位選手要顯示的分數；game 為 null 是全場，該局沒上場或沒有評分時回傳 null。 */
export function hupuScoreAt(player: HupuGameScores, game: number | null): number | null {
  if (game === null) return player.score;
  return player.games.find((g) => g.number === game)?.score ?? null;
}

/** 打開選手詳情時要停在第幾個分頁：目前看的那一局，沒有時停在最近一局。 */
export function hupuGameIndex(player: HupuGameScores, game: number | null): number {
  const i = player.games.findIndex((g) => g.number === game);
  return i >= 0 ? i : player.games.length - 1;
}

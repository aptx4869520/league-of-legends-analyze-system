/**
 * BO 勝場燈的動畫狀態：系列賽還沒分出勝負才循環流光；差一勝時下一盞燈呼吸。
 * Bo1 沒有「賽點」可言（開局就是決勝），比分格也只有一盞，不提示。
 */
export function seriesLights(wins: { blue: number; red: number }, need: number) {
  const finished = wins.blue >= need || wins.red >= need;
  const matchPoint = (side: "blue" | "red") => !finished && need > 1 && wins[side] === need - 1;
  return { finished, matchPoint: { blue: matchPoint("blue"), red: matchPoint("red") } };
}

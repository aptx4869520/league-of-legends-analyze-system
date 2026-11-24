export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * 樹狀圖版面（squarified treemap，Bruls 等人 2000）：依數值把矩形切成面積成比例的格子，
 * 逐列加入，讓每格的長寬比盡量接近 1（比單純直切橫切好讀）。items 要先由大到小排序；數值 ≤ 0 的略過。
 * 回傳的格子順序與輸入相同（略過的不回傳）。
 */
export function squarify<T extends { value: number }>(
  items: readonly T[],
  box: Rect,
): Array<T & Rect> {
  const list = items.filter((i) => i.value > 0);
  const total = list.reduce((s, i) => s + i.value, 0);
  if (total <= 0 || box.w <= 0 || box.h <= 0) return [];
  const scale = (box.w * box.h) / total;
  let rest = list.map((item) => ({ item, area: item.value * scale }));
  let { x, y, w, h } = box;
  const out: Array<T & Rect> = [];
  // 一列的最差長寬比：越接近 1 越好。
  const worst = (row: typeof rest, side: number) => {
    const sum = row.reduce((s, r) => s + r.area, 0);
    const max = Math.max(...row.map((r) => r.area));
    const min = Math.min(...row.map((r) => r.area));
    return Math.max((side * side * max) / (sum * sum), (sum * sum) / (side * side * min));
  };
  while (rest.length > 0) {
    const side = Math.min(w, h);
    let n = 1;
    while (n < rest.length && worst(rest.slice(0, n + 1), side) <= worst(rest.slice(0, n), side))
      n++;
    const row = rest.slice(0, n);
    const sum = row.reduce((s, r) => s + r.area, 0);
    if (w >= h) {
      // 沿左邊直放一欄。
      const cw = rest.length === n ? w : sum / h;
      let cy = y;
      for (const r of row) {
        const ch = (r.area / sum) * h;
        out.push({ ...r.item, x, y: cy, w: cw, h: ch });
        cy += ch;
      }
      x += cw;
      w -= cw;
    } else {
      // 沿上緣橫放一列。
      const rh = rest.length === n ? h : sum / w;
      let cx = x;
      for (const r of row) {
        const cw = (r.area / sum) * w;
        out.push({ ...r.item, x: cx, y, w: cw, h: rh });
        cx += cw;
      }
      y += rh;
      h -= rh;
    }
    rest = rest.slice(n);
  }
  return out;
}

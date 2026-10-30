export interface Tile {
  x: number;
  y: number;
  w: number;
  h: number;
}

function worstRatio(row: number[], length: number): number {
  const sum = row.reduce((a, b) => a + b, 0);
  if (sum === 0 || length === 0) return Infinity;
  let max = -Infinity;
  let min = Infinity;
  for (const a of row) {
    if (a > max) max = a;
    if (a < min) min = a;
  }
  const s2 = sum * sum;
  const l2 = length * length;
  return Math.max((l2 * max) / s2, s2 / (l2 * min));
}

/** Squarified treemap: returns a rect per input value (same order). */
export function squarify(values: number[], width: number, height: number): Tile[] {
  const n = values.length;
  const tiles: Tile[] = new Array(n);
  if (n === 0 || width <= 0 || height <= 0) return tiles;

  const total = values.reduce((a, b) => a + b, 0);
  if (total <= 0) return tiles;

  const area = width * height;
  const scaled = values.map((v) => (v / total) * area);
  const order = scaled.map((_, i) => i).sort((a, b) => scaled[b] - scaled[a]);

  let x = 0;
  let y = 0;
  let w = width;
  let h = height;

  let row: number[] = [];
  let rowSum = 0;

  const layout = () => {
    if (row.length === 0) return;
    if (w >= h) {
      const colW = rowSum / h;
      let cy = y;
      for (const idx of row) {
        const th = (scaled[idx] / rowSum) * h;
        tiles[idx] = { x, y: cy, w: colW, h: th };
        cy += th;
      }
      x += colW;
      w -= colW;
    } else {
      const rowH = rowSum / w;
      let cx = x;
      for (const idx of row) {
        const tw = (scaled[idx] / rowSum) * w;
        tiles[idx] = { x: cx, y, w: tw, h: rowH };
        cx += tw;
      }
      y += rowH;
      h -= rowH;
    }
    row = [];
    rowSum = 0;
  };

  for (const idx of order) {
    const short = Math.min(w, h);
    const a = scaled[idx];
    if (row.length === 0) {
      row.push(idx);
      rowSum += a;
      continue;
    }
    const current = worstRatio(row.map((i) => scaled[i]), short);
    const next = worstRatio([...row.map((i) => scaled[i]), a], short);
    if (next <= current) {
      row.push(idx);
      rowSum += a;
    } else {
      layout();
      row.push(idx);
      rowSum += a;
    }
  }
  layout();
  return tiles;
}

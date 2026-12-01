// 面積の比でタイルを敷き詰める（squarified treemap。Bruls ほか 2000）。React に依存しない計算（TileMap が使う）。

export interface Tile<T> { item: T; x: number; y: number; w: number; h: number }

/**
 * items を width × height の枠に、面積が size に比例するタイルで敷き詰める。大きい順に置き、タイルを正方形に近づける。
 * size が 0 以下の項目は置かない
 */
export function squarify<T>(items: T[], size: (t: T) => number, width: number, height: number): Tile<T>[] {
  const list: { item: T; area: number }[] = []
  items.forEach((item) => {
    const weight = size(item)
    if (weight > 0) list.push({ item, area: weight })
  })
  if (!list.length || width <= 0 || height <= 0) return []
  list.sort((a, b) => b.area - a.area)
  const k = (width * height) / list.reduce((sum, t) => sum + t.area, 0)
  for (const t of list) t.area *= k

  const out: Tile<T>[] = []
  let x = 0, y = 0, w = width, h = height
  // 大きい順なので、行の最大・最小は両端にある。次の 1 枠を足すたびに行全体を測り直さない。
  for (let start = 0; start < list.length;) {
    const side = Math.min(w, h)
    const worst = (sum: number, min: number) => Math.max(
      (side * side * list[start].area) / (sum * sum), (sum * sum) / (side * side * min),
    )
    let end = start + 1
    let sum = list[start].area
    let ratio = worst(sum, sum)
    while (end < list.length) {
      const area = list[end].area
      const next = worst(sum + area, area)
      if (!(next <= ratio)) break
      ratio = next
      sum += area
      end++
    }
    if (w >= h) {
      const cw = sum / h
      let cy = y
      for (let i = start; i < end; i++) {
        const ch = list[i].area / cw
        out.push({ item: list[i].item, x, y: cy, w: cw, h: ch })
        cy += ch
      }
      x += cw; w -= cw
    } else {
      const rh = sum / w
      let cx = x
      for (let i = start; i < end; i++) {
        const rw = list[i].area / rh
        out.push({ item: list[i].item, x: cx, y, w: rw, h: rh })
        cx += rw
      }
      y += rh; h -= rh
    }
    start = end
  }
  return out
}

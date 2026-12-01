// 積み上げの年表（StackTimeline）の大きさと並びの計算。表示は ui/StackTimeline.tsx / styles/components/stacktimeline.css。
// 期間ごとの項目（顔など）を軸から上へ積む。列の幅は人数に合わせ、0 件の期間は続くものを 1 列にまとめる。

/** 軸の帯の高さ（stacktimeline.css の .stk-axis と同じ） */
export const STACK_AXIS = 52
/** 塔の下の余白（stacktimeline.css の .stk-tower の padding-bottom と同じ） */
export const STACK_TOWER_BOTTOM = 12
/** 塔の上の余白（stacktimeline.css の .stk-track の padding-top と同じ） */
export const STACK_TOP = 24

/**
 * 1 項目の大きさ size（px）と、1 期間に横へ並べる最大の数 cols から決まる並びの寸法。
 * 間隔・余白は大きさに比例させる（大きさを変えても並び方の比率は変わらない）。
 * 例外は軸のラベル（2 段）が隣と重ならない最小幅で、項目が小さいときだけ効く。
 */
export function stackLayout(size: number, cols = 6) {
  return { size, cols, gap: size * 0.15, pad: size * 0.8, periodMin: Math.max(64, size * 2.6), emptyW: Math.max(60, size * 2.2) }
}
export type StackLayout = ReturnType<typeof stackLayout>

/**
 * 年表の列。kind は項目のある期間（period）か、0 件の期間をまとめた列（empty）。
 * from / to は期間の番号（まとめた列は最初と最後）、x は左端からの位置（px）。幅は CSS（.stk-seg）と同じ式
 */
export interface StackSegment { kind: 'period' | 'empty'; from: number; to: number; count: number; cols: number; rows: number; x: number; width: number }

export function stackSegments(counts: readonly number[], l: StackLayout): StackSegment[] {
  const segs: StackSegment[] = []
  let x = 0
  counts.forEach((count, i) => {
    const last = segs[segs.length - 1]
    if (!count && last?.kind === 'empty') { last.to = i; return }
    const cols = Math.min(l.cols, Math.max(1, count))
    const width = count ? Math.max(l.periodMin, cols * (l.size + l.gap) - l.gap + l.pad) : l.emptyW
    segs.push({ kind: count ? 'period' : 'empty', from: i, to: i, count, cols, rows: count ? Math.ceil(count / cols) : 0, x, width })
    x += width
  })
  return segs
}

/** 列の並びの全体の幅 */
export const stackWidth = (segs: readonly StackSegment[]) => (segs.length ? segs[segs.length - 1].x + segs[segs.length - 1].width : 0)

/** 塔の部分の高さ（軸より上。いちばん段の多い塔で決まる） */
export function stackTowersHeight(segs: readonly StackSegment[], l: StackLayout): number {
  const rows = segs.reduce((most, g) => Math.max(most, g.rows), 0)
  return rows ? STACK_TOWER_BOTTOM + rows * (l.size + l.gap) - l.gap : 0
}

/** 位置 x がどの列の、左端から何割のところか（列の外は端の列） */
export function stackSegmentAt(segs: readonly StackSegment[], x: number): { i: number; f: number } {
  if (!segs.length) return { i: 0, f: 0 }
  let i = 0, end = segs.length - 1
  while (i < end) {
    const mid = Math.floor((i + end) / 2)
    const s = segs[mid]
    if (x < s.x + s.width) end = mid
    else i = mid + 1
  }
  const s = segs[i]
  return { i, f: Math.min(1, Math.max(0, (x - s.x) / s.width)) }
}

/**
 * 項目の大きさと、1 期間に横へ並べる数。いちばん多い期間の塔が高さ height に収まるよう、まず大きさを sizes の範囲で
 * 小さくし（上限は size）、いちばん小さくしても収まらないときは横に並べる数を増やす（塔を高くせず横に広げる）
 */
export function stackFit(maxCount: number, height: number, { size = 28, sizes = [16, 40], cols = 6 }: { size?: number; sizes?: readonly [number, number]; cols?: number } = {}): { size: number; cols: number } {
  const [lo, hi] = sizes
  const fits = (s: number, c: number) => {
    const l = stackLayout(s, c)
    return Math.ceil(maxCount / c) * (l.size + l.gap) + STACK_AXIS + STACK_TOP + STACK_TOWER_BOTTOM <= height
  }
  const top = Math.max(lo, Math.min(hi, size))
  for (let s = top; s >= lo; s--) if (fits(s, cols)) return { size: s, cols }
  // 横に1列ずつ増やしたとき、初めて高さに収まる列数を探す。全て入らなければ横一列。
  let add = 0, end = Math.max(0, Math.ceil(maxCount - cols))
  while (add < end) {
    const mid = Math.floor((add + end) / 2)
    if (fits(lo, cols + mid)) end = mid
    else add = mid + 1
  }
  return { size: lo, cols: cols + add }
}

/**
 * 縮図（ミニマップ）の点。年表を縦横別々に縮めると点がつぶれるので、点の大きさは全期間で同じにして、各列の幅に入るだけ
 * 横に並べ、下の段から積み直す（最後の段は中央寄せ）。いちばん高い塔が高さ height に収まる最大の大きさ（直径 8px まで）を選ぶ。
 * x は年表の横位置を縮図の横位置に直す関数、bottom は積み始める縮図の高さ（軸の上）。順番は期間の順・各期間の項目の順
 */
export function stackMiniDots(segs: readonly StackSegment[], x: (contentX: number) => number, bottom: number, height = bottom): { r: number; dots: { x: number; y: number }[] } {
  const colsOf = (g: StackSegment, pitch: number) => Math.max(1, Math.floor((x(g.x + g.width) - x(g.x)) / pitch))
  const fits = (d: number) => segs.every((g) => !g.count || Math.ceil(g.count / colsOf(g, d + 1)) * (d + 1) <= height)
  let d = 8
  while (d > 1 && !fits(d)) d -= 0.25
  const pitch = d + 1
  const dots: { x: number; y: number }[] = []
  for (const g of segs) {
    if (!g.count) continue
    const left = x(g.x)
    const w = x(g.x + g.width) - left
    const cols = colsOf(g, pitch)
    for (let r = 0; r * cols < g.count; r++) {
      const n = Math.min(cols, g.count - r * cols)
      const x0 = left + (w - n * pitch) / 2 + pitch / 2
      for (let c = 0; c < n; c++) dots.push({ x: x0 + c * pitch, y: bottom - pitch / 2 - r * pitch })
    }
  }
  return { r: d / 2, dots }
}

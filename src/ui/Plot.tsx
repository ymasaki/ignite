// グラフの部品（縦棒・円・散布図・レーダー・ヒートマップ・ゲージ・滝・箱ひげ）。Chart.tsx と同じく 1 色（--chart-1〜5 の濃淡）で描く。
// 見た目は styles/components/plot.css。形で見せる値は、読み上げに要約の名前と見えない表（SrTable）で渡す

import { ChartTooltip, chartTip } from './ChartTooltip'

import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'

import { reducedMotion, rollingText } from './Motion'

import { PlotFrame, SrTable, rulePath, seriesSummary, seriesExtent, useWidth } from './Chart'

// ---- 共通 ----

/** 値の変化を動かす長さ（DESIGN.md 4 章の「数字・棒の長さの変化」0.6s。RollingNumber と同じ） */
const TWEEN_MS = 600
/** --ease-spring（cubic-bezier(.34,1.32,.5,1)）に近い、少し行き過ぎて戻る動き */
const springOut = (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2

/**
 * 数の並びが変わったとき、前の値から新しい値へ TWEEN_MS かけて近づけた値を返す（SVG の棒の高さは CSS では動かせないため）。
 * 初めの表示と、動きを減らす設定のときは新しい値をそのまま返す。並びの長さが変わったときも動かさない
 */
export function useTween(target: number[]): number[] {
  const [shown, setShown] = useState(target)
  const from = useRef(target)
  const key = useMemo(() => target.join(','), [target])
  useLayoutEffect(() => {
    const start = from.current
    if (start.length !== target.length || start.every((v, i) => v === target[i]) || reducedMotion()) {
      from.current = target
      setShown(target)
      return
    }
    const t0 = performance.now()
    let f = 0
    const step = (now: number) => {
      const p = Math.min(1, (now - t0) / TWEEN_MS)
      const e = springOut(p)
      // 最後のフレームは目標そのものを返す（足し引きの誤差を残さず、呼び出し側が「動きが済んだ」を値の一致で見分けられるように）
      const cur = p < 1 ? target.map((v, i) => start[i] + (v - start[i]) * e) : target
      from.current = cur
      setShown(cur)
      if (p < 1) f = requestAnimationFrame(step)
    }
    f = requestAnimationFrame(step)
    return () => cancelAnimationFrame(f)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return shown.length === target.length ? shown : target
}

/** 補間中は図だけを描き直し、操作領域・凡例・読み上げ表は入力が変わるまで保つ。moving は、目標の値へ動いている途中か */
function Tween({ values, children }: { values: number[]; children: (values: number[], moving: boolean) => ReactNode }) {
  const shown = useTween(values)
  return children(shown, shown !== values && values.some((v, i) => v !== shown[i]))
}

/** 小数のずれ（0.1 + 0.2 など）を消した数 */
const clean = (v: number) => Number(v.toPrecision(12))

/** 目盛りの間隔（1・2・5 × 10 の累乗。小数にも使える） */
function nice(v: number): number {
  if (!(v > 0)) return 1
  const p = 10 ** Math.floor(Math.log10(v))
  const m = v / p
  return clean((m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p)
}

/** nice より細かい間隔（1・2・2.5・5 × 10 の累乗）。本数の決まった目盛り（右の目盛り）で上端を空けすぎないため */
function niceFine(v: number): number {
  if (!(v > 0)) return 1
  const p = 10 ** Math.floor(Math.log10(v))
  const m = v / p
  return clean((m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p)
}

/**
 * 目盛りの値（下から上へ）。lo〜hi を覆う最小の範囲で、間隔は 1・2・5 × 10 の累乗（区切りがおよそ count になる）。
 * 値がすべて同じときは 0 からその値まで（0 なら 0〜1）
 */
export function axisTicks(lo: number, hi: number, count = 4): number[] {
  if (!Number.isFinite(lo) || !Number.isFinite(hi)) lo = hi = 0
  if (lo === hi) {
    if (lo === 0) hi = 1
    else if (lo > 0) lo = 0
    else hi = 0
  }
  const step = nice((hi - lo) / count)
  const bottom = Math.floor(clean(lo / step)), top = Math.ceil(clean(hi / step))
  return Array.from({ length: top - bottom + 1 }, (_, i) => clean((bottom + i) * step))
}

/** 目盛りの数の文字 */
const tick = (v: number) => String(clean(v))

/** 縦の目盛り（横の罫線と左の数）。負の数があるときの 0 の線だけは色が違うので、別のパスにする */
function YGrid({ ticks, y, L, R, W }: { ticks: number[]; y: (v: number) => number; L: number; R: number; W: number }) {
  const zero = ticks[0] < 0 && ticks.includes(0)
  const lines = zero ? ticks.filter((v) => v !== 0) : ticks
  return (
    <>
      <path className="line-grid" fill="none" d={rulePath(lines.map(y), L, W - R)} />
      {zero && <path className="line-grid plot-zero" fill="none" d={rulePath([y(0)], L, W - R)} />}
      {ticks.map((v) => <text key={v} className="line-ax" x={L - 6} y={y(v) + 4} textAnchor="end">{tick(v)}</text>)}
    </>
  )
}

/** 横の項目名。gap px（既定 56。区分の名前が欠かせない滝・箱ひげは 36）に 1 つまで間引き、current は太字にして必ず出す */
function XLabels({ labels, cx, y, W, current, gap = 56 }: { labels: string[]; cx: (i: number) => number; y: number; W: number; current?: number; gap?: number }) {
  const every = Math.max(1, Math.ceil(labels.length / Math.max(2, Math.floor(W / gap))))
  return <>{labels.map((t, i) => (i % every === 0 || i === current) && <text key={i} className={`line-ax${i === current ? ' on' : ''}`} x={cx(i)} y={y} textAnchor="middle">{t}</text>)}</>
}

/** ホバーの帯（項目ごとに 1 本。操作する範囲を広げるため HTML で重ねる） */
function Hits({ tips, box }: { tips: string[]; box: { left: number; top: number; width: number; height: number } }) {
  return (
    <div className="plot-hits" style={box}>
      {tips.map((t, i) => <span key={i} {...chartTip(t)} />)}
    </div>
  )
}

/** 凡例（見える文字だけ。読み上げは見えない表で渡す） */
function Legend({ items }: { items: { label: string; tone: string; kind?: 'line' | 'box' }[] }) {
  return (
    <div className="line-legend" aria-hidden="true">
      {items.map((it) => <span key={it.label}><i className={`${it.kind === 'line' ? 'line-key' : 'sc-key'} ${it.tone}`} />{it.label}</span>)}
    </div>
  )
}

/** 棒の形（0 から離れた側の角だけを丸める） */
function barPath(x: number, w: number, y0: number, y1: number, r = 6): string {
  const h = Math.abs(y1 - y0)
  const k = Math.max(0, Math.min(r, w / 2, h))
  const top = Math.min(y0, y1), bot = Math.max(y0, y1)
  if (y1 <= y0) return `M${x} ${bot}V${top + k}Q${x} ${top} ${x + k} ${top}H${x + w - k}Q${x + w} ${top} ${x + w} ${top + k}V${bot}Z`
  return `M${x} ${top}V${bot - k}Q${x} ${bot} ${x + k} ${bot}H${x + w - k}Q${x + w} ${bot} ${x + w} ${bot - k}V${top}Z`
}

const valueText = (v: number | null | undefined, unit: string) => (v == null || !Number.isFinite(v) ? '—' : `${clean(v)}${unit}`)

// ---- 縦棒 ----

// 棒が少ないときは、図の幅いっぱいの面を動かすより細い棒を別々に動かす。
const GROW_TOGETHER = 48

/** 初回から残る正の棒は下端が同じなので、系列ごとに 0 の線を基準にまとめて伸ばす。 */
function useGrowthGroups(series: ColumnSeries[]) {
  const previous = useRef<(Uint8Array | null)[] | null>(null)
  const before = previous.current
  const groups = series.map(({ values }, k) => {
    // 消えてから再び現れる棒や新しい棒は、現れた時点から個別に伸ばす。
    const old = before?.[k]
    if (before ? !old : values.length < GROW_TOGETHER) return null
    const mask = new Uint8Array(old ? Math.min(old.length, values.length) : values.length)
    let count = 0
    for (let i = 0; i < mask.length; i++) {
      const v = values[i]
      if (v != null && (old ? old[i] && v !== 0 : v > 0)) {
        mask[i] = 1
        count++
      }
    }
    return count >= (old ? 1 : GROW_TOGETHER) ? mask : null
  })
  useLayoutEffect(() => { previous.current = groups })
  return groups
}

export interface ColumnSeries {
  label: string
  values: (number | null)[]
}

/**
 * 縦棒（期間・区分ごとの数）。series は 3 系列まで並べ（--chart-1 から濃い順）、縦の目盛りは 0 から。負の数は 0 の線から下に伸ばす。
 * histogram は隙間なく並べる度数の分布（1 系列）。line は棒に重ねる折れ線（右の目盛り。件数と率のような単位の違う値。棒は薄い段 --chart-3 からになり、2 系列まで）。current の項目名を太字にする
 */
export function ColumnChart({ labels, series, line, unit = '', lineUnit = '', histogram = false, current, height = 200, legend }: {
  labels: string[]; series: ColumnSeries[]; line?: ColumnSeries; unit?: string; lineUnit?: string; histogram?: boolean; current?: number; height?: number; legend?: boolean
}) {
  const ss = series.slice(0, line ? 2 : 3)
  const n = Math.max(1, labels.length)
  const barsExtent = seriesExtent(ss)
  const ticks = axisTicks(Math.min(0, barsExtent.min), Math.max(0, barsExtent.max))
  const right = seriesExtent(line ? [line] : [])
  // 右の目盛りは左と同じ本数にして、罫線の位置にそろえる（負の値があるときは独自の目盛り）
  const rStep = niceFine(Math.max(1e-9, right.max) / Math.max(1, ticks.length - 1))
  const rTicks = !line ? [] : right.min < 0 ? axisTicks(right.min, Math.max(0, right.max)) : ticks.map((_, i) => clean(i * rStep))
  const H = height, L = 40, R = line ? 44 : 12, T = 10, B = 20
  // 値が変わったら、棒の高さ・線の点・目盛りの範囲を前の値から動かす（欠けた値は 0 として動かし、描かない）
  const plotted = line ? [...ss, line] : ss
  const flat = new Array<number>(plotted.length * labels.length)
  // 補間用の数値と、読み上げ表と吹き出しで共有する文字列を1回で作る。
  const names = plotted.map(s => s.label)
  const rows = labels.map((label, i) => {
    const row = [label]
    for (let k = 0; k < plotted.length; k++) {
      const value = plotted[k].values[i]
      flat[k * labels.length + i] = value ?? 0
      row.push(valueText(value, k === ss.length ? lineUnit : unit))
    }
    return row
  })
  flat.push(ticks[0], ticks.at(-1)!, rTicks[0] ?? 0, rTicks.at(-1) ?? 0)
  const showLegend = legend ?? (ss.length > 1 || !!line)
  // 折れ線を重ねるときは、棒を薄い段（--chart-3 から）にして線を見せる
  const tone = line ? 3 : 1
  const summary = columnSummary(labels, ss, line, unit, lineUnit)
  const hits = rows.map((row, i) => {
    let tip = row[0]
    for (let k = 0; k < names.length; k++) tip += '　' + (ss.length > 1 || line ? names[k] + ' ' : '') + row[k + 1]
    return <span key={i} {...chartTip(tip)} />
  })
  const groups = useGrowthGroups(ss)
  const draw = (W: number) => {
    const band = (W - L - R) / n
    const cx = (i: number) => L + band * (i + 0.5)
    const groupW = histogram ? band - 1 : Math.min(band * 0.64, 40 * ss.length)
    const barW = histogram ? groupW : (groupW - 2 * (ss.length - 1)) / ss.length
    const xLabels = <XLabels labels={labels} cx={cx} y={H - 4} W={W} current={current} />
    const frame = (tw: number[], moving: boolean) => {
      const at = (k: number, i: number) => tw[k * n + i]
      const [lo, hi, rlo, rhi] = tw.slice(-4)
      const y = (v: number) => T + (1 - (v - lo) / (hi - lo)) * (H - T - B)
      const ry = (v: number) => T + (1 - (v - rlo) / (rhi - rlo)) * (H - T - B)
      const linePts = line ? line.values.map((v, i) => [i, v == null ? null : at(ss.length, i)] as const).filter((p): p is readonly [number, number] => p[1] != null) : []
      const zero = y(0)
      const bars = ss.map((s, k) => {
        const group = groups[k]
        const grown: ReactNode[] = [], single: ReactNode[] = []
        s.values.forEach((v, i) => {
          if (v == null || v === 0) return
          const paths = group?.[i] ? grown : single
          const x = cx(i) - groupW / 2 + k * (barW + 2)
          paths.push(<path key={i} className={`plot-bar chart-f${k + tone}`} d={barPath(x, barW, zero, y(at(k, i)), histogram ? 2 : 6)} />)
        })
        // 値が動いている間だけ、まとめた棒を別の面に描く（plot.css の .tween）
        if (group) single.unshift(<g key="grow" className={moving ? 'plot-grow tween' : 'plot-grow'} style={{ transformOrigin: `0 ${zero}px` }}>{grown}</g>)
        return single
      })
      return (
        <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={summary}>
          <YGrid ticks={ticks} y={y} L={L} R={R} W={W} />
          {line && rTicks.map((v) => <text key={v} className="line-ax" x={W - R + 6} y={ry(v) + 4}>{tick(v)}</text>)}
          {xLabels}
          {bars}
          {linePts.length > 1 && <path className="line-p" d={linePts.map(([i, v], k) => `${k ? 'L' : 'M'}${cx(i).toFixed(1)} ${ry(v).toFixed(1)}`).join('')} />}
          {linePts.map(([i, v]) => <circle key={i} className="line-dot" cx={cx(i)} cy={ry(v)} r={4} />)}
        </svg>
      )
    }
    return <Tween values={flat}>{frame}</Tween>
  }
  return (
    <PlotFrame kind="plot" left={L} right={R} top={T} height={H - T - B} svgHeight={H} draw={draw} hits={hits}>
      {showLegend && <Legend items={[...ss.map((s, k) => ({ label: s.label, tone: `chart-c${k + tone}` })), ...(line ? [{ label: line.label, tone: '', kind: 'line' as const }] : [])]} />}
      <SrTable head={['項目', ...names]} rows={rows} />
    </PlotFrame>
  )
}

/** 縦棒の読み上げ用の名前（項目の範囲と、系列ごとの要約） */
export function columnSummary(labels: string[], series: ColumnSeries[], line?: ColumnSeries, unit = '', lineUnit = ''): string {
  const range = labels.length > 1 ? `${labels[0]}〜${labels.at(-1)}` : labels[0] || ''
  return [range, ...series.map((s) => `${s.label} ${seriesSummary(s.values, unit)}`), ...(line ? [`${line.label} ${seriesSummary(line.values, lineUnit)}`] : [])].filter(Boolean).join('、')
}

// ---- 滝 ----

/**
 * 増減の積み上げ（期首 → 増えた・減った分 → 期末）。最初の棒は start、増えた分は --chart-2、減った分は灰色で、
 * 棒の上に符号つきの数を書く（色だけに頼らない）。total は最後に置く合計の棒の名前
 */
export function Waterfall({ start, steps, total, unit = '', height = 220 }: { start: { label: string; value: number }; steps: { label: string; value: number }[]; total?: string; unit?: string; height?: number }) {
  const [ref, W, ready] = useWidth()
  const bars = waterfallBars(start, steps, total)
  let low = 0, high = 0
  for (const b of bars) {
    low = Math.min(low, b.from, b.to)
    high = Math.max(high, b.from, b.to)
  }
  const ticks = axisTicks(low, high)
  const H = height, L = 40, R = 12, T = 18, B = 20
  const band = (W - L - R) / bars.length
  const bw = Math.min(band * 0.64, 48)
  const y = (v: number) => T + (1 - (v - ticks[0]) / (ticks.at(-1)! - ticks[0])) * (H - T - B)
  const cx = (i: number) => L + band * (i + 0.5)
  const sign = (v: number) => (v > 0 ? `+${clean(v)}` : v < 0 ? `−${clean(-v)}` : '±0')
  return (
    <ChartTooltip>
    <div className="plot" ref={ref}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${start.label} ${clean(start.value)}${unit}から${total ?? '最後'} ${clean(bars.at(-1)!.to)}${unit}`}>
        {ready && (
          <>
            <YGrid ticks={ticks} y={y} L={L} R={R} W={W} />
            <XLabels labels={bars.map((b) => b.label)} cx={cx} y={H - 4} W={W} gap={36} />
            {bars.map((b, i) => (
              <g key={i}>
                {i > 0 && <line className="plot-link" x1={cx(i - 1) + bw / 2} x2={cx(i) - bw / 2} y1={y(bars[i - 1].to)} y2={y(bars[i - 1].to)} />}
                <path className={`plot-bar ${b.kind === 'down' ? 'chart-fm' : b.kind === 'up' ? 'chart-f2' : 'chart-f1'}`} d={barPath(cx(i) - bw / 2, bw, y(b.from), y(b.to), b.kind === 'down' ? 0 : 6)} />
                <text className="plot-v" x={cx(i)} y={y(Math.max(b.from, b.to)) - 4} textAnchor="middle">{b.kind === 'up' || b.kind === 'down' ? sign(b.to - b.from) : tick(b.to)}</text>
              </g>
            ))}
          </>
        )}
      </svg>
      {ready && (
        <>
          <Hits box={{ left: L, top: T, width: W - L - R, height: H - T - B }} tips={bars.map((b) => `${b.label}　${b.kind === 'up' || b.kind === 'down' ? `${sign(b.to - b.from)}${unit}　累計 ` : ''}${clean(b.to)}${unit}`)} />
          <SrTable head={['項目', '増減', '累計']} rows={bars.map((b) => [b.label, b.kind === 'up' || b.kind === 'down' ? `${sign(b.to - b.from)}${unit}` : '—', `${clean(b.to)}${unit}`])} />
        </>
      )}
    </div>
    </ChartTooltip>
  )
}

/** 滝の棒（下端 from・上端 to と種類）。start と total は 0 から、増減は前の累計から */
export function waterfallBars(start: { label: string; value: number }, steps: { label: string; value: number }[], total?: string) {
  const out: { label: string; from: number; to: number; kind: 'start' | 'up' | 'down' | 'total' }[] = [{ label: start.label, from: 0, to: start.value, kind: 'start' }]
  let sum = start.value
  for (const s of steps) {
    out.push({ label: s.label, from: sum, to: clean(sum + s.value), kind: s.value < 0 ? 'down' : 'up' })
    sum = clean(sum + s.value)
  }
  if (total) out.push({ label: total, from: 0, to: sum, kind: 'total' })
  return out
}

// ---- 箱ひげ ----

export interface BoxItem {
  label: string
  min: number
  q1: number
  median: number
  q3: number
  max: number
  /** ひげの外の値（点で打つ） */
  outliers?: number[]
}

/** 値の並びから箱ひげの 5 つの数を求める（四分位は線形補間。ひげは箱から 1.5 倍の幅の内側でいちばん遠い値、その外は outliers）。値がなければ null */
export function boxStats(values: number[]): Omit<BoxItem, 'label'> | null {
  const v = values.filter(Number.isFinite).sort((a, b) => a - b)
  if (!v.length) return null
  const q = (p: number) => {
    const i = (v.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i)
    return clean(v[lo] + (v[hi] - v[lo]) * (i - lo))
  }
  const q1 = q(0.25), q3 = q(0.75), w = (q3 - q1) * 1.5
  const inside = v.filter((x) => x >= q1 - w && x <= q3 + w)
  return { min: inside[0], q1, median: q(0.5), q3, max: inside.at(-1)!, outliers: v.filter((x) => x < q1 - w || x > q3 + w) }
}

/** 箱ひげ図（区分ごとのばらつき。箱は第 1〜第 3 四分位、太い線は中央値、ひげは最小〜最大、点は外れ値）。縦の目盛りは値のある範囲に合わせる */
export function BoxPlot({ items, unit = '', height = 220 }: { items: BoxItem[]; unit?: string; height?: number }) {
  const [ref, W, ready] = useWidth()
  let low = Infinity, high = -Infinity
  for (const b of items) {
    low = Math.min(low, b.min, b.max)
    high = Math.max(high, b.min, b.max)
    for (const v of b.outliers ?? []) {
      low = Math.min(low, v)
      high = Math.max(high, v)
    }
  }
  const ticks = axisTicks(low, high)
  const H = height, L = 40, R = 12, T = 10, B = 20
  const band = (W - L - R) / Math.max(1, items.length)
  const bw = Math.min(band * 0.5, 48)
  const y = (v: number) => T + (1 - (v - ticks[0]) / (ticks.at(-1)! - ticks[0])) * (H - T - B)
  const cx = (i: number) => L + band * (i + 0.5)
  const u = (v: number) => `${clean(v)}${unit}`
  return (
    <ChartTooltip>
    <div className="plot" ref={ref}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={items.map((b) => `${b.label} 中央値 ${u(b.median)}`).join('、')}>
        {ready && (
          <>
            <YGrid ticks={ticks} y={y} L={L} R={R} W={W} />
            <XLabels labels={items.map((b) => b.label)} cx={cx} y={H - 4} W={W} gap={36} />
            {items.map((b, i) => (
              <g key={i}>
                {/* ひげは縦の線と両端の横線で分ける（1 つのパスにすると、交わる所の縁の濃さが変わる） */}
                <path className="plot-whisker" fill="none" d={`M${cx(i)} ${y(b.max)}V${y(b.q3)}M${cx(i)} ${y(b.q1)}V${y(b.min)}`} />
                <path className="plot-whisker" fill="none" d={rulePath([y(b.max), y(b.min)], cx(i) - bw / 4, cx(i) + bw / 4)} />
                <rect className="plot-box" x={cx(i) - bw / 2} width={bw} y={y(b.q3)} height={Math.max(1, y(b.q1) - y(b.q3))} rx={4} />
                <line className="plot-median" x1={cx(i) - bw / 2} x2={cx(i) + bw / 2} y1={y(b.median)} y2={y(b.median)} />
                {b.outliers?.map((o, k) => <circle key={k} className="plot-out" cx={cx(i)} cy={y(o)} r={3} />)}
              </g>
            ))}
          </>
        )}
      </svg>
      {ready && (
        <>
          <Hits box={{ left: L, top: T, width: W - L - R, height: H - T - B }} tips={items.map((b) => `${b.label}　最小 ${u(b.min)}・25% ${u(b.q1)}・中央値 ${u(b.median)}・75% ${u(b.q3)}・最大 ${u(b.max)}${b.outliers?.length ? `・外れ値 ${b.outliers.length}件` : ''}`)} />
          <SrTable head={['区分', '最小', '第1四分位', '中央値', '第3四分位', '最大', '外れ値']} rows={items.map((b) => [b.label, u(b.min), u(b.q1), u(b.median), u(b.q3), u(b.max), b.outliers?.length ? b.outliers.map(u).join('・') : '—'])} />
        </>
      )}
    </div>
    </ChartTooltip>
  )
}

// ---- 散布図 ----

/** 散布図で、点の縁からこの距離（px）までのポインタを一番近い点に寄せる */
const SCATTER_NEAR = 32

export interface ScatterPoint {
  /** 吹き出しと読み上げの名前 */
  label?: string
  x: number
  y: number
  /** 点の大きさ（バブル）。1 つでもあれば面積で大きさを示す */
  size?: number
  /** 薄い点（比べる対象・その他） */
  muted?: boolean
}

/**
 * 散布図（2 つの量の関係）。size を渡すとバブル（面積が size に比例）。目盛りは 0 から、fit で値のある範囲に合わせる。
 * xLabel・yLabel は軸の名前（必ず書く）。点は半透明の 1 色で、重なりを濃さで見せる
 */
export function ScatterChart({ points, xLabel, yLabel, sizeLabel = '大きさ', xUnit = '', yUnit = '', sizeUnit = '', fit = false, height = 260 }: {
  points: ScatterPoint[]; xLabel: string; yLabel: string; sizeLabel?: string; xUnit?: string; yUnit?: string; sizeUnit?: string; fit?: boolean; height?: number
}) {
  const [ref, W, ready] = useWidth()
  let minX = fit ? Infinity : 0, minY = minX
  let maxX = fit ? -Infinity : 0, maxY = maxX
  let maxSize = 1e-9, bubble = false
  for (const p of points) {
    minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x)
    minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y)
    if (p.size != null) { bubble = true; maxSize = Math.max(maxSize, p.size) }
  }
  const xt = axisTicks(minX, maxX, 4), yt = axisTicks(minY, maxY, 4)
  const H = height, L = 40, R = 16, T = 22, B = 36
  // 点が軸の名前・枠の端に重ならないよう、いちばん大きい点の半径だけ内側で描く
  const pad = bubble ? 20 : 6
  const x = (v: number) => L + pad + ((v - xt[0]) / (xt.at(-1)! - xt[0])) * (W - L - R - pad * 2)
  const y = (v: number) => T + pad + (1 - (v - yt[0]) / (yt.at(-1)! - yt[0])) * (H - T - B - pad * 2)
  const r = (p: ScatterPoint) => (bubble ? 3 + 17 * Math.sqrt(Math.max(0, p.size ?? 0) / maxSize) : 5)
  const tip = (p: ScatterPoint) => [p.label, `${xLabel} ${clean(p.x)}${xUnit}`, `${yLabel} ${clean(p.y)}${yUnit}`, ...(bubble ? [`${sizeLabel} ${valueText(p.size, sizeUnit)}`] : [])].filter(Boolean).join('　')
  // 大きい点を先に描き、小さい点が隠れないようにする
  const order = points.map((p, i) => ({ p, i, radius: r(p) }))
  if (bubble) order.sort((a, b) => b.radius - a.radius)
  // 画面上の位置を保存するとスクロールや拡大でずれる。描画に使った図内の座標と半径だけを描画順に持つ。
  const positions = new Float64Array(points.length * 3)
  const dots = ready && order.map(({ p, i, radius }, k) => {
    const left = x(p.x), top = y(p.y)
    positions[3 * k] = left
    positions[3 * k + 1] = top
    positions[3 * k + 2] = radius
    return <i key={i} className={`xy-pt${p.muted ? ' muted' : ''}${bubble ? ' bubble' : ''}`} style={{ left, top, '--d': `${radius * 2}px` } as CSSProperties} {...chartTip(tip(p))} />
  })
  // 点の縁から SCATTER_NEAR px 以内で一番近い点。等倍では座標の丸め誤差を見込んでも届かない点を除く。
  // 候補の比較には実寸を使う。拡大・回転などで軸が変わった場合も、以前と同じ距離と同点の扱いを保つ。
  const nearest = (cx: number, cy: number) => {
    const layer = ref.current?.querySelector('.xy-pts')
    if (!layer) return null
    const pts = layer.children
    const n = pts.length
    const m = ref.current?.querySelector('svg')?.getScreenCTM?.()
    // getScreenCTM が返す SVGMatrix には is2D がない場合がある。2次元の成分でも等倍・平行移動を確認する。
    const unit = m && m.is2D !== false && m.a === 1 && m.d === 1 && !m.b && !m.c && positions.length === n * 3
    const box = unit ? layer.getBoundingClientRect() : null
    let best: HTMLElement | null = null, bestD = SCATTER_NEAR
    for (let i = 0; i < n; i++) {
      if (box && box.height === H) {
        const limit = bestD + positions[i * 3 + 2] + 1
        if (Math.abs(cx - box.left - positions[i * 3]) > limit || Math.abs(cy - box.top - positions[i * 3 + 1]) > limit) continue
      }
      const el = pts[i] as HTMLElement
      const b = el.getBoundingClientRect()
      const d = Math.hypot(cx - (b.left + b.width / 2), cy - (b.top + b.height / 2)) - b.width / 2
      if (d <= bestD) { best = el; bestD = d }
    }
    return best
  }
  return (
    <ChartTooltip nearest={nearest}>
    <div className="plot" ref={ref}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${xLabel}と${yLabel}、${points.length}点`}>
        {ready && (
          <>
            <YGrid ticks={yt} y={y} L={L} R={R} W={W} />
            {xt.map((v) => <text key={v} className="line-ax" x={x(v)} y={H - 20} textAnchor="middle">{tick(v)}</text>)}
            <text className="line-ax plot-axis-t" x={L - 6} y={11} textAnchor="start">{yLabel}{yUnit && `（${yUnit}）`}</text>
            <text className="line-ax plot-axis-t" x={W - R} y={H - 3} textAnchor="end">{xLabel}{xUnit && `（${xUnit}）`}</text>
          </>
        )}
      </svg>
      <div className="xy-pts">{dots}</div>
      {ready && <SrTable head={['名前', xLabel, yLabel, ...(bubble ? [sizeLabel] : [])]} rows={points.map((p, i) => [p.label ?? String(i + 1), `${clean(p.x)}${xUnit}`, `${clean(p.y)}${yUnit}`, ...(bubble ? [valueText(p.size, sizeUnit)] : [])])} />}
    </div>
    </ChartTooltip>
  )
}

// ---- レーダー ----

export interface RadarSeries {
  label: string
  values: number[]
  /** 淡い線（比べる対象。前の期・平均など） */
  soft?: boolean
}

/** レーダー（項目ごとの数の釣り合い）。中心が 0、外周が max（省略時は最大値を切り上げた目盛り）。主な系列は --chart-1 の面、soft は淡い線 */
export function RadarChart({ axes, series, max, unit = '', height = 260 }: { axes: string[]; series: RadarSeries[]; max?: number; unit?: string; height?: number }) {
  const [ref, W, ready] = useWidth()
  const [active, setActive] = useState<number | null>(null)
  const top = max ?? axisTicks(0, Math.max(0, seriesExtent(series).max), 4).at(-1)!
  const H = height, cx = W / 2, cy = H / 2, R = Math.max(20, Math.min(W / 2 - 64, H / 2 - 24))
  const n = Math.max(3, axes.length)
  const at = (i: number, v: number) => {
    const a = (i / n) * Math.PI * 2, d = (Math.max(0, Math.min(v, top)) / top) * R
    return [cx + d * Math.sin(a), cy - d * Math.cos(a)] as const
  }
  const poly = (vs: number[]) => axes.map((_, i) => at(i, vs[i] ?? 0).map((c) => c.toFixed(1)).join(',')).join(' ')
  const ordered = [...series.filter((s) => s.soft), ...series.filter((s) => !s.soft)]
  // 面・頂点・輪の中では、ポインタの向きに一番近い項目の内訳を出す（吹き出しは項目名に添える。キー操作と同じ対象）
  const nearest = (px: number, py: number) => {
    const svg = ref.current?.querySelector('svg')
    if (!svg) return null
    const b = svg.getBoundingClientRect(), dx = px - b.left - cx, dy = py - b.top - cy
    if (Math.hypot(dx, dy) > R + 12) return null
    const i = ((Math.round((Math.atan2(dx, -dy) / (Math.PI * 2)) * n) % n) + n) % n
    return ref.current?.querySelectorAll<HTMLElement>('.radar-l')[i] ?? null
  }
  const onTarget = (el: HTMLElement | SVGElement | null) => {
    const raw = el?.getAttribute('data-axis')
    setActive(raw != null && raw !== '' ? Number(raw) : null)
  }
  return (
    <ChartTooltip nearest={nearest} onTarget={onTarget}>
    <div className="plot" ref={ref}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={series.map((s) => `${s.label} ${axes.map((a, i) => `${a} ${valueText(s.values[i], unit)}`).join('・')}`).join('、')}>
        {ready && (
          <>
            {[0.25, 0.5, 0.75, 1].map((f) => <polygon key={f} className="line-grid plot-ring" points={poly(axes.map(() => top * f))} />)}
            {axes.map((_, i) => <line key={i} className={`line-grid radar-axis${active === i ? ' on' : ''}`} x1={cx} y1={cy} x2={at(i, top)[0]} y2={at(i, top)[1]} />)}
            <text className="line-ax" x={cx + 5} y={cy - R + 14}>{tick(top)}</text>
            {ordered.map((s) => <polygon key={s.label} className={`plot-radar${s.soft ? ' soft' : ''}`} points={poly(s.values)} />)}
          </>
        )}
      </svg>
      <div className="radar-pts" aria-hidden="true">
        {ready && ordered.map((s) => axes.map((_, i) => {
          const [x, y] = at(i, s.values[i] ?? 0)
          return <i key={`${s.label}-${i}`} className={`radar-pt${s.soft ? ' soft' : ''}${active === i ? ' on' : ''}`} style={{ left: x, top: y }} />
        }))}
      </div>
      <div className="radar-axes">
        {ready && axes.map((a, i) => {
          const ang = (i / n) * Math.PI * 2, s = Math.sin(ang), c = Math.cos(ang)
          const side = Math.abs(s) < 0.2 ? 'mid' : s > 0 ? 'right' : 'left'
          return (
            <span key={i} className={`radar-l ${side}`} data-axis={i} style={{ left: cx + (R + 10) * s, top: cy - (R + 10) * c - (c < -0.2 ? -8 : c > 0.2 ? 8 : 0) }} {...chartTip([a, ...series.map((x) => `${series.length > 1 ? `${x.label} ` : ''}${valueText(x.values[i], unit)}`)].join('　'))}>{a}</span>
          )
        })}
      </div>
      {series.length > 1 && <Legend items={series.map((s) => ({ label: s.label, tone: s.soft ? 'soft' : '', kind: 'line' }))} />}
      {ready && <SrTable head={['項目', ...series.map((s) => s.label)]} rows={axes.map((a, i) => [a, ...series.map((s) => valueText(s.values[i], unit))])} />}
    </div>
    </ChartTooltip>
  )
}

// ---- ヒートマップ ----

/**
 * 行と列の表の濃淡（曜日×時間帯の件数、週×曜日の活動など）。濃さは min〜max（省略時は値の範囲）で --chart-5 から --chart-1 へ。
 * null は値なし（薄い地）。values は行ごとの配列。showValues でセルに数を書く。square は正方形のセル（カレンダーの形）。
 * colEvery は列の名前を何列ごとに出すか。列が多ければ枠の中だけを横にスクロールする。corner は読み上げの表の左上の見出し（行の名前の列）
 */
export function HeatMap({ rows, cols, values, unit = '', min, max, scale, showValues = false, square = false, colEvery = 1, corner = '項目' }: {
  rows: string[]; cols: string[]; values: (number | null)[][]; unit?: string; min?: number; max?: number; scale?: [string, string]; showValues?: boolean; square?: boolean; colEvery?: number; corner?: string
}) {
  let smallest = 0, largest = -Infinity
  if (min == null || max == null) {
    values.forEach((row) => {
      for (const v of row) {
        if (v == null || !Number.isFinite(v)) continue
        smallest = Math.min(smallest, v)
        largest = Math.max(largest, v)
      }
    })
  }
  const lo = min ?? smallest, hi = max ?? Math.max(lo + 1e-9, largest)
  const ratio = (v: number) => Math.max(0, Math.min(1, (v - lo) / (hi - lo || 1)))
  return (
    <ChartTooltip>
    <div className="heatmap">
      <div className="hm-scroll">
        <div className={`hm-grid${square ? ' square' : ''}`} style={{ gridTemplateColumns: `max-content repeat(${cols.length}, ${square ? 'minmax(14px, 24px)' : 'minmax(28px, 1fr)'})` }}>
          <span />
          {cols.map((c, j) => <span key={j} className="hm-col">{j % colEvery === 0 ? c : ''}</span>)}
          {rows.map((r, i) => (
            <div className="hm-row" key={i}>
              <span className="hm-rl">{r}</span>
              {cols.map((c, j) => {
                const v = values[i]?.[j]
                const none = v == null || !Number.isFinite(v)
                return (
                  <span key={j} className={`hm-c${none ? ' none' : ''}${!none && ratio(v) > 0.55 ? ' dark' : ''}`} style={{ '--r': none ? 0 : ratio(v) } as CSSProperties} {...chartTip(`${r} ${c}　${valueText(v, unit)}`)}>
                    {showValues && !none && <span className="num">{clean(v)}</span>}
                  </span>
                )
              })}
            </div>
          ))}
        </div>
      </div>
      {scale && <div className="tm-scale"><span className="num">{scale[0]}</span><i /><span className="num">{scale[1]}</span></div>}
      <SrTable head={[corner, ...cols]} rows={rows.map((r, i) => [r, ...cols.map((_, j) => valueText(values[i]?.[j], unit))])} />
    </div>
    </ChartTooltip>
  )
}

// ---- 円 ----

export interface PieItem {
  label: string
  value: number
  /** 灰色で描く（「なし」「その他」など） */
  muted?: boolean
}

/** 円の区分（4 つまでを --chart-1〜4 で塗り、5 つ目からは rest の名前の灰色にまとめる）。share は全体に対する割合（0〜1） */
export function pieSlices(items: PieItem[], rest = 'その他') {
  const shown = items.filter((it) => it.value > 0)
  const colored = shown.filter((it) => !it.muted)
  const keep = colored.slice(0, 4)
  const folded = colored.slice(4).reduce((a, it) => a + it.value, 0)
  const list = [...keep.map((it, k) => ({ label: it.label, value: it.value, tone: `${k + 1}` })), ...shown.filter((it) => it.muted).map((it) => ({ label: it.label, value: it.value, tone: 'm' }))]
  if (folded) list.push({ label: rest, value: folded, tone: 'm' })
  const total = list.reduce((a, s) => a + s.value, 0)
  return list.map((s) => ({ ...s, share: total ? s.value / total : 0 }))
}

/** 扇形（角度は上から時計回りのラジアン。r0 > 0 でドーナツの輪）。1 周ぶんは半分ずつ描く（円弧は始点と終点が同じだと描けないため） */
function arcPath(cx: number, cy: number, r0: number, r1: number, a0: number, a1: number): string {
  if (a1 - a0 >= Math.PI * 2 - 1e-6) return arcPath(cx, cy, r0, r1, a0, a0 + Math.PI) + arcPath(cx, cy, r0, r1, a0 + Math.PI, a1)
  const p = (r: number, a: number) => `${(cx + r * Math.sin(a)).toFixed(2)} ${(cy - r * Math.cos(a)).toFixed(2)}`
  const large = a1 - a0 > Math.PI ? 1 : 0
  return `M${p(r1, a0)}A${r1} ${r1} 0 ${large} 1 ${p(r1, a1)}` + (r0 > 0 ? `L${p(r0, a1)}A${r0} ${r0} 0 ${large} 0 ${p(r0, a0)}Z` : `L${cx} ${cy}Z`)
}

/**
 * 円グラフ（全体に対する内訳）。donut は中央に合計（center で差し替え）を出す輪。区分は大きい順に渡す。
 * 4 区分までを主要色の濃淡で塗り、残りは「その他」の灰色にまとめる。横に名前・数・割合の凡例を並べ（読み上げもこれを読む）、
 * 区分か凡例にポインタを載せると、その区分を強調する
 */
export function PieChart({ items, donut = false, unit = '', center, centerLabel = '合計', rest = 'その他', size = 160 }: {
  items: PieItem[]; donut?: boolean; unit?: string; center?: ReactNode; centerLabel?: string; rest?: string; size?: number
}) {
  const ref = useRef<HTMLDivElement>(null)
  const restoreFocus = () => {
    const legends = ref.current?.querySelectorAll('.pie-legend li')
    const i = legends ? [...legends].indexOf(document.activeElement!) : -1
    setOn(i < 0 ? null : i)
  }
  const [on, setOn] = useState<number | null>(null)
  const slices = pieSlices(items, rest)
  const total = slices.reduce((a, s) => a + s.value, 0)
  const c = size / 2, r1 = c - 2, r0 = donut ? r1 * 0.62 : 0
  let a = 0
  const pct = (s: number) => `${clean(Math.round(s * 1000) / 10)}%`
  return (
    <ChartTooltip>
    <div ref={ref} className={`pie${on !== null ? ' focus' : ''}`} onMouseLeave={restoreFocus} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOn(null) }}>
      <div className="pie-fig" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
          {!total && <circle className="pie-empty" cx={c} cy={c} r={r1 - (r1 - r0) / 2} strokeWidth={donut ? r1 - r0 : r1} />}
          {slices.map((s, i) => {
            const a0 = a
            a += s.share * Math.PI * 2
            return <path key={i} className={`pie-s chart-f${s.tone}${on === i ? ' on' : ''}`} d={arcPath(c, c, r0, r1, a0, a)} data-chart-tip={`${s.label}　${clean(s.value)}${unit}　${pct(s.share)}`} onMouseEnter={() => setOn(i)} onMouseLeave={restoreFocus} />
          })}
        </svg>
        {donut && <span className="pie-c"><span className="num">{rollingText(center ?? `${clean(total)}${unit}`)}</span><small>{centerLabel}</small></span>}
      </div>
      <ul className="pie-legend">
        {slices.map((s, i) => (
          <li key={i} className={on === i ? 'on' : ''} {...chartTip(`${s.label}　${clean(s.value)}${unit}　${pct(s.share)}`)} role="listitem" onFocus={() => setOn(i)} onMouseEnter={() => setOn(i)} onMouseLeave={restoreFocus}>
            <i className={`sc-key ${s.tone === 'm' ? 'chart-muted' : `chart-c${s.tone}`}`} />
            <span className="pie-l">{s.label}</span>
            <span className="pie-v num">{rollingText(clean(s.value))}{unit}</span>
            <span className="pie-p num">{rollingText(pct(s.share))}</span>
          </li>
        ))}
      </ul>
    </div>
    </ChartTooltip>
  )
}

// ---- ゲージ ----

/**
 * 半円のゲージ（目標・上限に対する今の値。達成率・使用量など）。min〜max の弧を値まで --chart-1 で塗り、中央に値、
 * target は目標の目盛り。読み上げには meter として値・範囲を渡す。value が null は「—」
 */
export function Gauge({ value, label, min = 0, max = 100, unit = '', target, decimals = 0, size = 200 }: { value: number | null; label: string; min?: number; max?: number; unit?: string; target?: number; decimals?: number; size?: number }) {
  const W = size, sw = Math.max(10, size * 0.08), r = W / 2 - sw / 2 - 1, cx = W / 2, cy = r + sw / 2 + 1
  const H = cy + 2
  const f = (v: number) => Math.max(0, Math.min(1, (v - min) / (max - min || 1)))
  const pt = (t: number, rr: number) => [cx - rr * Math.cos(Math.PI * t), cy - rr * Math.sin(Math.PI * t)] as const
  const d = `M${pt(0, r).join(' ')}A${r} ${r} 0 0 1 ${pt(1, r).join(' ')}`
  const text = value === null ? '—' : value.toFixed(decimals)
  return (
    <ChartTooltip>
    {/* 値がないときは meter にしない（meter は今の値が必須のため）。「値なし」と読ませる */}
    <div className="gauge" {...chartTip(`${label}　${value === null ? '値なし' : `${text}${unit}`}　範囲 ${clean(min)}〜${clean(max)}${unit}${target != null ? `　目標 ${clean(target)}${unit}` : ''}`)} {...(value === null ? { role: 'img', 'aria-label': `${label} 値なし` } : { role: 'meter', 'aria-label': label, 'aria-valuemin': min, 'aria-valuemax': max, 'aria-valuenow': value, 'aria-valuetext': `${text}${unit}${target != null ? `（目標 ${clean(target)}${unit}）` : ''}` })} style={{ width: W }}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
        <path className="gauge-track" d={d} strokeWidth={sw} />
        {value !== null && f(value) > 0 && <path className="gauge-fill" d={d} strokeWidth={sw} pathLength={100} strokeDasharray={`${f(value) * 100} 100`} />}
        {target != null && <line className="gauge-target" x1={pt(f(target), r - sw / 2 - 3)[0]} y1={pt(f(target), r - sw / 2 - 3)[1]} x2={pt(f(target), r + sw / 2 + 3)[0]} y2={pt(f(target), r + sw / 2 + 3)[1]} />}
      </svg>
      <span className="gauge-v num" aria-hidden="true">{value === null ? text : rollingText(text)}{value !== null && unit && <small>{unit}</small>}</span>
      <span className="gauge-ends num" aria-hidden="true"><span>{clean(min)}</span><span>{clean(max)}</span></span>
    </div>
    </ChartTooltip>
  )
}

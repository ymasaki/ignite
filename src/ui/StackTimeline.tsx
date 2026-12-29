// 積み上げの年表。期間（年・月など）ごとの項目（加わった人の顔など）を、下の時間軸から上へ積む。人数がそのまま塔の高さになる。
// 列の幅は件数に合わせ（少ない期間は細く）、0 件の期間は続くものを破線の 1 列にまとめる。軸は下に固定し、2 段のラベル（「2019年／6名」）を書く。
// 項目の大きさは、いちばん多い期間が枠の高さに収まるように選ぶ（stackFit）。下にミニマップ（ScrollMap の縦横）を置き、点を列ごとに積み直して描く。
// 何を積むか（renderItem）・押したとき（onItem / onPeriod）・単位の切り替えなどの操作（aside）はアプリが渡す。見た目は styles/components/stacktimeline.css。

import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react'

import { measureThenWrite, watchMotion } from './frame'
import { ChartTooltip } from './ChartTooltip'
import { ScrollMap } from './ScrollOverview'
import { STACK_AXIS, stackFit, stackLayout, stackMiniDots, stackSegments, stackTowersHeight, stackWidth, type StackLayout, type StackSegment } from './stackGeometry'

/** 年表の 1 期間。label は軸の 1 段目（「2019年」「4月」）、sub は 2 段目（省略すると件数）、short はまとめた列やミニマップの目盛りの短い名前（「2019」「2022/4」） */
export interface StackPeriod<T> {
  key: string
  label: string
  sub?: string
  short?: string
  items: readonly T[]
}

/** 開いたとき（periods が変わったとき）の横の位置。end は末尾（新しい期間）、関数は列の並びと表示幅から scrollLeft を返す（単位を切り替えても同じ時期を見せるなど） */
export type StackStart = 'start' | 'end' | ((segs: StackSegment[], view: number) => number)

// 開いたとき、項目が軸の側から順にフェードインする。塔の中の順番の割合でずらすので、件数によらず 0.6s で最後まで流れる
const popDelay = (i: number, n: number) => `${Math.round((i / Math.max(1, n)) * 600)}ms`

const layoutVars = (l: StackLayout) => ({ '--s': `${l.size}px`, '--gap': `${l.gap}px`, '--pad': `${l.pad}px`, '--pmin': `${l.periodMin}px`, '--ew': `${l.emptyW}px` }) as CSSProperties

interface TrackProps<T> {
  periods: readonly StackPeriod<T>[]
  segs: StackSegment[]
  layout: StackLayout
  unit: string
  itemKey: (item: T) => string
  itemLabel: (item: T) => string
  renderItem: (item: T) => ReactNode
  active?: string | null
  mark?: string | null
  onItem?: (item: T) => void
  onPeriod?: (period: StackPeriod<T>) => void
  periodLabel?: (period: StackPeriod<T>) => string
}

/** 塔と軸。スクロールでは描き直さない（件数が多いと重いため） */
const Track = /* @__PURE__ */ memo(function Track<T>({ periods, segs, layout, unit, itemKey, itemLabel, renderItem, active, mark, onItem, onPeriod, periodLabel }: TrackProps<T>) {
  const shortOf = (p: StackPeriod<T>) => p.short ?? p.label
  return (
    <div className="stk-track" style={layoutVars(layout)}>
      <div className="stk-towers">
        {segs.map((g) => {
          if (g.kind === 'empty') return <div key={g.from} className="stk-seg empty" />
          const p = periods[g.from]
          return (
            <div key={g.from} className="stk-seg stk-tower" style={{ '--cols': g.cols } as CSSProperties} role="group" aria-label={`${p.label} ${p.items.length}${unit}`}>
              {p.items.map((it, i) => {
                const k = itemKey(it)
                const text = itemLabel(it)
                const cls = `stk-item${k === active ? ' on' : ''}${k === mark ? ' me' : ''}`
                const ref = k === mark ? watchMotion : undefined
                const style = { animationDelay: popDelay(i, p.items.length) }
                return onItem
                  ? <button key={k} ref={ref} type="button" className={cls} style={style} data-chart-tip={text} aria-label={text} aria-pressed={k === active ? true : undefined} onClick={() => onItem(it)}>{renderItem(it)}</button>
                  : <span key={k} ref={ref} className={cls} style={style} data-chart-tip={text} aria-label={text} role="img" tabIndex={0}>{renderItem(it)}</span>
              })}
            </div>
          )
        })}
      </div>
      <div className="stk-axes">
        {segs.map((g) => {
          const p = periods[g.from]
          if (g.kind === 'empty') {
            const last = periods[g.to]
            return (
              <div key={g.from} className="stk-seg stk-axis empty" data-scroll-mark={shortOf(p)}>
                <span className="stk-dot" />
                {/* 役割のない要素の aria-label は読まれないので、読み上げには期間を書いた文を別に置く */}
                <span className="stk-axis-label">
                  <span aria-hidden="true">{shortOf(p)}</span>
                  <small aria-hidden="true">{g.to > g.from ? `〜${shortOf(last)}` : `0${unit}`}</small>
                  <span className="sr-only">{`${p.label}${g.to > g.from ? `〜${last.label}` : ''} 0${unit}`}</span>
                </span>
              </div>
            )
          }
          const body = <>{p.label}<small>{p.sub ?? `${p.items.length}${unit}`}</small></>
          return (
            <div key={g.from} className="stk-seg stk-axis" style={{ '--cols': g.cols } as CSSProperties} data-scroll-mark={shortOf(p)}>
              <span className="stk-dot" />
              {onPeriod
                ? <button type="button" className="stk-axis-label" data-key={p.key} aria-label={periodLabel ? periodLabel(p) : `${p.label} ${p.items.length}${unit}を表示`} onClick={() => onPeriod(p)}>{body}</button>
                : <span className="stk-axis-label">{body}</span>}
            </div>
          )
        })}
      </div>
    </div>
  )
}) as <T>(props: TrackProps<T>) => ReactNode

/**
 * ミニマップの縮図（ScrollMap の帯いっぱいに広げる canvas）。項目 1 つを点 1 つにして列ごとに積み直し、目印（mark）の項目は主要色で少し大きく描く。
 * 横は年表の列の位置をそのまま縮め、縦は塔の高さを年表の高さに対する割合で縮める（窓が囲む範囲と本文に見えている範囲がそろう）
 */
function StackMiniMap({ segs, markAt, contentW, contentH, towersH, offset }: { segs: StackSegment[]; markAt: number; contentW: number; contentH: number; towersH: number; offset: number }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [box, setBox] = useState({ w: 0, h: 0 })
  useLayoutEffect(() => {
    const c = canvas.current
    if (!c || typeof ResizeObserver !== 'function') return
    const ro = new ResizeObserver(() => setBox({ w: c.clientWidth, h: c.clientHeight }))
    ro.observe(c)
    return () => ro.disconnect()
  }, [])
  useLayoutEffect(() => {
    const c = canvas.current
    const ctx = c?.getContext?.('2d')
    if (!c || !ctx || !box.w || !box.h || !contentW || !contentH) return
    let active = true
    measureThenWrite(() => {
      if (!active) return
      // canvas の大きさを変えるとレイアウトがやり直しになるので、色は先に読む
      const css = getComputedStyle(c)
      const [line, ink, pri] = ['--line-2', '--ink-3', '--pri'].map((name) => css.getPropertyValue(name))
      return () => {
        if (!active) return
        const dpr = window.devicePixelRatio || 1
        c.width = Math.round(box.w * dpr)
        c.height = Math.round(box.h * dpr)
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        ctx.clearRect(0, 0, box.w, box.h)
        const kx = box.w / contentW
        const X = (x: number) => (offset + x) * kx
        // 軸の線（0 件をまとめた列は破線）。軸の帯の上端の高さに引く
        const axisY = Math.round(box.h * (1 - STACK_AXIS / contentH)) - 0.5
        ctx.strokeStyle = line
        ctx.lineWidth = 1
        for (const g of segs) {
          ctx.setLineDash(g.kind === 'empty' ? [2, 2] : [])
          ctx.beginPath()
          ctx.moveTo(X(g.x), axisY)
          ctx.lineTo(X(g.x + g.width), axisY)
          ctx.stroke()
        }
        ctx.setLineDash([])
        const { r, dots } = stackMiniDots(segs, X, axisY - 1, Math.max(4, (box.h * towersH) / contentH))
        const dot = (d: { x: number; y: number }, grow = 0) => {
          ctx.moveTo(d.x + r + grow, d.y)
          ctx.arc(d.x, d.y, r + grow, 0, Math.PI * 2)
        }
        ctx.fillStyle = ink
        ctx.beginPath()
        dots.forEach((d, i) => { if (i !== markAt) dot(d) })
        ctx.fill()
        if (dots[markAt]) {
          ctx.fillStyle = pri
          ctx.beginPath()
          dot(dots[markAt], 1)
          ctx.fill()
        }
      }
    })
    return () => { active = false }
  }, [segs, markAt, box, contentW, contentH, towersH, offset])
  return <canvas ref={canvas} className="stk-map" />
}

/**
 * 積み上げの年表。label は年表の読み上げの名前（「メンバーの年表」）、periods は古い順の期間と項目。
 * renderItem は項目の中身（顔なら Avatar。.av は大きさ --s に合わせて伸び縮みする）、itemLabel は吹き出しと読み上げの文。
 * onItem を渡すと項目がボタンになり、onPeriod を渡すと軸の期間がボタンになる。active は選んでいる項目、mark は目印の項目（閲覧している本人など。輪とパルス）。
 * 大きさは size（上限）と sizes（範囲）の中で、いちばん多い期間が高さに収まるように選ぶ。cols は 1 期間に横へ並べる基本の数。
 * start は開いたときの横の位置、scrollRef はスクロール枠（アプリが位置を読んだり動かしたりする）、aside はミニマップの右に置く操作（単位の切り替えなど）、
 * onLayout は列の並び（単位を切り替える前の位置から時期を求めるのに使う）
 */
export function StackTimeline<T>({ label, periods, itemKey, itemLabel, renderItem, onItem, onPeriod, periodLabel, active = null, mark = null, unit = '件', size = 28, sizes = [16, 40], cols = 6, start = 'end', scrollRef, aside, mapLabel, onLayout }: {
  label: string
  periods: readonly StackPeriod<T>[]
  itemKey: (item: T) => string
  itemLabel: (item: T) => string
  renderItem: (item: T) => ReactNode
  onItem?: (item: T) => void
  onPeriod?: (period: StackPeriod<T>) => void
  /** 軸の期間のボタンの読み上げ（既定は「2019年 6件を表示」） */
  periodLabel?: (period: StackPeriod<T>) => string
  active?: string | null
  mark?: string | null
  /** 件数の単位（「名」「件」） */
  unit?: string
  size?: number
  sizes?: readonly [number, number]
  cols?: number
  start?: StackStart
  scrollRef?: RefObject<HTMLDivElement | null>
  aside?: ReactNode
  /** ミニマップの読み上げの名前（既定は「〈label〉の表示位置」） */
  mapLabel?: string
  /** 列の並びが変わったときに知らせる（アプリがスクロール位置から期間・時期を求めるときに使う。stackSegmentAt と合わせる） */
  onLayout?: (segs: StackSegment[], layout: StackLayout) => void
}) {
  const own = useRef<HTMLDivElement>(null)
  const box = scrollRef ?? own
  const [fit, setFit] = useState({ size, cols })
  const counts = useMemo(() => periods.map((p) => p.items.length), [periods])
  const layout = useMemo(() => stackLayout(fit.size, fit.cols), [fit])
  const segs = useMemo(() => stackSegments(counts, layout), [counts, layout])
  const [dims, setDims] = useState({ cw: 0, sh: 0 })
  // 軸からの距離（下端からのスクロール量）。高さが変わったときに保つ（そのままだと上端の位置が保たれ、軸のすぐ上の項目が軸の帯に隠れる）
  const anchor = useRef({ h: 0, bottom: 0 })
  const startRef = useRef(start)
  startRef.current = start
  // 合わせ直した大きさ。描き直して列が並び替わったあとに、開いたときの位置へ送る
  const pending = useRef<typeof fit | null>(null)

  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const measure = () => {
      const a = anchor.current
      if (a.h && el.clientHeight !== a.h) el.scrollTop = el.scrollHeight - el.clientHeight - a.bottom
      a.h = el.clientHeight
      a.bottom = el.scrollHeight - el.clientHeight - el.scrollTop
      setDims((d) => (d.cw === el.clientWidth && d.sh === el.scrollHeight ? d : { cw: el.clientWidth, sh: el.scrollHeight }))
    }
    measure()
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null
    ro?.observe(el)
    if (el.firstElementChild) ro?.observe(el.firstElementChild)
    return () => ro?.disconnect()
  }, [box])

  // 開いたときの位置へ送る（いま描いている列の並びで決める）
  const toStart = () => {
    const el = box.current
    if (!el) return
    const s = startRef.current
    const view = el.clientWidth
    el.scrollLeft = s === 'start' ? 0 : s === 'end' ? el.scrollWidth : s(segs, view)
    el.scrollTop = el.scrollHeight
    anchor.current = { h: el.clientHeight, bottom: 0 }
    setDims({ cw: el.clientWidth, sh: el.scrollHeight })
  }
  // 期間が変わったら（開いたとき・単位を切り替えたとき）、大きさを合わせ直し、開いたときの位置へ送る
  useLayoutEffect(() => {
    const el = box.current
    const next = stackFit(counts.reduce((most, n) => Math.max(most, n), 0), el?.clientHeight ?? 0, { size, sizes, cols })
    // 今の大きさのままでよければ、列を並べ直さずに送る
    if (next.size === fit.size && next.cols === fit.cols) {
      pending.current = null
      toStart()
      return
    }
    pending.current = next
    setFit(next)
    // 大きさの範囲を変えたときも合わせ直す。sizes は配列なので値で比べる
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periods, size, sizes[0], sizes[1], cols])
  useLayoutEffect(() => {
    if (pending.current !== fit) return
    pending.current = null
    toStart()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fit, segs, box])

  const onLayoutRef = useRef(onLayout)
  onLayoutRef.current = onLayout
  useLayoutEffect(() => onLayoutRef.current?.(segs, layout), [segs, layout])

  useEffect(() => {
    const el = box.current
    if (!el) return
    const onScroll = () => {
      if (el.clientHeight === anchor.current.h) anchor.current.bottom = el.scrollHeight - el.clientHeight - el.scrollTop
    }
    el.addEventListener('scroll', onScroll, { passive: true })
    return () => el.removeEventListener('scroll', onScroll)
  }, [box])

  // 縮図の目印の点の番号（点は期間の順・各期間の項目の順に並ぶ）
  const markAt = useMemo(() => {
    if (mark == null) return -1
    let k = 0
    for (const g of segs) {
      if (g.kind !== 'period') continue
      const i = periods[g.from].items.findIndex((it) => itemKey(it) === mark)
      if (i >= 0) return k + i
      k += g.count
    }
    return -1
  }, [segs, periods, mark, itemKey])

  const segW = stackWidth(segs)
  const contentW = Math.max(segW, dims.cw)
  return (
    <div className="stk">
      <ChartTooltip>
        <div ref={box} className="stk-scroll" tabIndex={0} role="region" aria-label={label}>
          <Track periods={periods} segs={segs} layout={layout} unit={unit} itemKey={itemKey} itemLabel={itemLabel} renderItem={renderItem} active={active} mark={mark} onItem={onItem} onPeriod={onPeriod} periodLabel={periodLabel} />
        </div>
      </ChartTooltip>
      <div className="stk-controls">
        <ScrollMap target={box} axis="both" label={mapLabel ?? `${label}の表示位置`} size={48}>
          <StackMiniMap segs={segs} markAt={markAt} contentW={contentW} contentH={dims.sh} towersH={stackTowersHeight(segs, layout)} offset={(contentW - segW) / 2} />
        </ScrollMap>
        {aside}
      </div>
    </div>
  )
}

// スクロール枠のミニマップ ScrollMap（旧名 ScrollOverview。年表・積み上げの年表・長いタイムライン・長い文書など）。見た目は styles/components/scrolloverview.css。
// 全体を縮めた帯に、いま見えている範囲の窓と目盛りを重ねる。本文を送ると窓が動き、窓のドラッグ・押した位置・キーで本文が動く。
// 向きは横（x）・縦（y）・縦横（both。帯は横に置き、窓が横にも縦にも動く）。Canvas の右下の縮図（拡大縮小する面）とは別の部品。
// 中身の型は持たない。目盛りは本文の要素に付けた data-scroll-mark（値は data-scroll-value）を測るか、marks で位置を渡す。

import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from 'react'

import { afterLayout, measureThenWrite, observeResize } from './frame'

/** 目盛り。at は本文の先頭からの位置（px。横は左端、縦は上端から）。value を渡すと帯に量の棒を描く */
export interface ScrollMark {
  at: number
  label: string
  value?: number
}

/** 帯の向き。both は横に置いた帯の窓が縦にも動く（目盛りは横） */
export type ScrollAxis = 'x' | 'y' | 'both'
type Line = 'x' | 'y'

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v))

/** 見えている範囲を、全体に対する割合（start・size は 0〜1）にする */
export function overviewWindow(pos: number, view: number, total: number): { start: number; size: number } {
  if (total <= 0 || view >= total) return { start: 0, size: 1 }
  const size = clamp(view / total, 0, 1)
  return { start: clamp(pos / total, 0, 1 - size), size }
}

/** 帯の上の割合 ratio に窓の先頭を合わせたときのスクロール位置（端では枠の中に収める） */
export function overviewSeek(ratio: number, view: number, total: number): number {
  return clamp(Math.round(ratio * total), 0, Math.max(0, total - view))
}

/**
 * キーで送った先のスクロール位置。扱わないキーは null。
 * ←→↑↓ は目盛りがあれば前後の目盛りへ、なければ見えている幅の 1/10。PageUp・PageDown は 1 画面分（少し重ねる）、Home・End は端へ
 */
export function overviewKeySeek(key: string, pos: number, view: number, total: number, marks: readonly number[] = []): number | null {
  const max = Math.max(0, total - view)
  const fwd = key === 'ArrowRight' || key === 'ArrowDown'
  const back = key === 'ArrowLeft' || key === 'ArrowUp'
  let next: number
  if (key === 'Home') next = 0
  else if (key === 'End') next = max
  else if (key === 'PageDown') next = pos + view * 0.9
  else if (key === 'PageUp') next = pos - view * 0.9
  else if (fwd || back) {
    if (marks.length && back) {
      next = 0
      for (let i = marks.length - 1; i >= 0; i--) {
        if (marks[i] < pos - 1) {
          next = marks[i]
          break
        }
      }
    } else if (marks.length) {
      // 進むときは、いま見ている目盛りより後ろへ（本文に余白があり、先頭の目盛りが位置 0 より後ろにあっても、その目盛りに留まらない）
      const ahead = marks.findIndex((m) => m > pos + 1)
      const i = ahead < 0 ? -1 : Math.max(ahead, overviewCurrent(marks, pos, view, total) + 1)
      next = marks[i] ?? max
    } else next = pos + (fwd ? 1 : -1) * Math.max(1, view / 10)
  } else return null
  return clamp(Math.round(next), 0, max)
}

/** 名前を書く目盛りの番号。帯の上で前に書いた目盛りから minGap（px）以上離れたものだけを先頭から選ぶ */
export function thinMarks(ratios: readonly number[], band: number, minGap: number): number[] {
  const out: number[] = []
  let last = -Infinity
  ratios.forEach((r, i) => {
    const px = r * band
    if (px - last >= minGap) {
      out.push(i)
      last = px
    }
  })
  return out
}

/**
 * いま見ている目盛りの番号（なければ -1）。読む位置は普段は表示の先頭（目盛りを押して送った先がそのまま選ばれる）で、
 * 残りのスクロールが 1 画面を切ると表示の末尾へ向けて動かす（末尾まで送れば、先頭まで来られない最後の目盛りも選ばれる）
 */
export function overviewCurrent(marks: readonly number[], pos: number, view: number, total: number): number {
  return currentIndex(marks, pos, view, total, false)
}

function currentIndex(marks: readonly number[], pos: number, view: number, total: number, sorted: boolean): number {
  if (!marks.length) return -1
  const max = total - view
  const line = max > 0 ? pos + clamp(view - (max - pos), 0, view) : 0
  // 測定済みの位置は昇順。同じ位置が複数あれば最後を選ぶ。任意の順の入力では配列順を守る。
  if (sorted) {
    let lo = 0, hi = marks.length
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2)
      if (marks[mid] <= line + 1) lo = mid + 1
      else hi = mid
    }
    return Math.max(0, lo - 1)
  }
  let cur = 0
  for (let i = 0; i < marks.length; i++) if (marks[i] <= line + 1) cur = i
  return cur
}

const sameMarks = (a: ScrollMark[], b: ScrollMark[]) => a.length === b.length && a.every((m, i) => m.at === b[i].at && m.label === b[i].label && m.value === b[i].value)

/** スクロール枠の中の [data-scroll-mark] を、本文の先頭からの位置の順に測る */
function readMarks(el: HTMLElement, axis: Line): ScrollMark[] {
  const box = el.getBoundingClientRect()
  const marks: ScrollMark[] = []
  el.querySelectorAll<HTMLElement>('[data-scroll-mark]').forEach((n) => {
    const r = n.getBoundingClientRect()
    const at = axis === 'x' ? r.left - box.left - el.clientLeft + el.scrollLeft : r.top - box.top - el.clientTop + el.scrollTop
    const raw = n.dataset.scrollValue
    const value = raw === undefined || raw === '' ? undefined : Number(raw)
    marks.push({ at: Math.round(at), label: n.dataset.scrollMark || '', value: Number.isFinite(value) ? value : undefined })
  })
  return marks.sort((a, b) => a.at - b.at)
}

const sizeOf = (el: HTMLElement, axis: Line) =>
  axis === 'x' ? { pos: el.scrollLeft, view: el.clientWidth, total: el.scrollWidth } : { pos: el.scrollTop, view: el.clientHeight, total: el.scrollHeight }

/**
 * スクロール枠 target のミニマップ。target の兄弟に置く（横・縦横なら下、縦なら横）。target には data-scroll-overview を付け、OS のスクロールバーを隠す。
 * 縦横（axis="both"）では窓が縦にも動き、↑↓・PageUp・PageDown は縦に送る。
 * 帯の上には、目盛りの value から作る量の棒と、children（アプリが描く縮図。帯いっぱいに広げる）を重ねる。
 * 窓をつかむとその位置関係のまま、窓の外を押すとそこが窓の中央になるように本文を送る。目盛りの名前を押すとその目盛りへ送る。
 * キーは ←→↑↓（前後の目盛り）・PageUp・PageDown・Home・End。読み上げは slider で、値はいま見ている目盛りの名前
 */
export function ScrollMap({ target, label, axis = 'x', marks: given, minGap, size, children }: {
  target: RefObject<HTMLElement | null>
  /** 読み上げの名前（「年表の表示位置」など） */
  label: string
  axis?: ScrollAxis
  /** 目盛りを直接渡す（本文を仮想化していて要素がないときなど）。省略すると本文の [data-scroll-mark] を測る */
  marks?: ScrollMark[]
  /** 名前を書く目盛りどうしの最小の間隔（px。既定は横 64・縦 28） */
  minGap?: number
  /** 帯の太さ（px。既定は横 32・縦 28・縦横 96）。children に縮図を描くときに太くする */
  size?: number
  children?: ReactNode
}) {
  // 目盛り・量の棒・帯の並びの向き。縦横は横に置き、縦は窓だけが動く
  const line: Line = axis === 'y' ? 'y' : 'x'
  const both = axis === 'both'
  const root = useRef<HTMLDivElement>(null)
  const area = useRef<HTMLDivElement>(null)
  const win = useRef<HTMLSpanElement>(null)
  const [measured, setMeasured] = useState<ScrollMark[]>([])
  const [dims, setDims] = useState({ view: 0, total: 0, band: 0, crossFits: true })
  const barBand = useRef<HTMLSpanElement>(null)
  const ticks = useRef<HTMLDivElement>(null)
  const active = useRef<{ index: number; bar?: Element; tick?: Element | null }>({ index: -1 })
  const marks = given ?? measured
  const ats = marks.map((m) => m.at)
  const sorted = ats.every((at, i) => i === 0 || at >= ats[i - 1])
  const grab = useRef<{ id: number; offset: number; cross: number } | null>(null)

  // 本文のスクロールでは窓・読み上げ・新旧の強調だけを更新する。目盛りを作り直したら同じ番号でも再反映する。
  // 測った値をその場で読み、書き込みを返す。すぐ書くときは apply、ほかの部品と一緒に描かれたときは measureThenWrite に渡す。
  const read = (rebuilt = false) => {
    const el = target.current
    const node = root.current
    const w = win.current
    if (!el || !node || !w) return
    const { pos, view, total } = sizeOf(el, line)
    const y = both ? sizeOf(el, 'y') : null
    return () => write(node, w, pos, view, total, y, rebuilt)
  }
  const write = (node: HTMLElement, w: HTMLElement, pos: number, view: number, total: number, y: ReturnType<typeof sizeOf> | null, rebuilt: boolean) => {
    const { start, size } = overviewWindow(pos, view, total)
    if (line === 'x') {
      w.style.left = `${start * 100}%`
      w.style.width = `${size * 100}%`
      if (y) {
        const cross = overviewWindow(y.pos, y.view, y.total)
        w.style.top = `${cross.start * 100}%`
        w.style.height = `${cross.size * 100}%`
      }
    } else {
      w.style.top = `${start * 100}%`
      w.style.height = `${size * 100}%`
    }
    const cur = currentIndex(ats, pos, view, total, sorted)
    if (rebuilt || active.current.index !== cur) {
      active.current.bar?.classList.remove('on')
      active.current.tick?.classList.remove('on')
      const bar = barBand.current?.children[barOffsets[cur]]
      const tick = named.has(cur) ? ticks.current?.querySelector(`[data-mark-index="${cur}"]`) : null
      bar?.classList.add('on')
      tick?.classList.add('on')
      active.current = { index: cur, bar, tick }
    }
    const max = Math.max(0, total - view)
    const pct = max > 0 ? Math.round((clamp(pos, 0, max) / max) * 100) : 0
    node.setAttribute('aria-valuenow', String(pct))
    node.setAttribute('aria-valuetext', cur >= 0 ? marks[cur].label : `${pct}%`)
  }
  const readRef = useRef(read)
  useLayoutEffect(() => { readRef.current = read })
  const apply = () => readRef.current()?.()

  useEffect(() => {
    const el = target.current
    const band = area.current
    if (!el || !band) return
    let frame = 0
    const measure = () => {
      const { view, total } = sizeOf(el, line)
      const bandPx = line === 'x' ? band.clientWidth : band.clientHeight
      const y = sizeOf(el, 'y')
      const crossFits = !both || y.total <= y.view + 1
      setDims((d) => (d.view === view && d.total === total && d.band === bandPx && d.crossFits === crossFits ? d : { view, total, band: bandPx, crossFits }))
      if (!given) {
        const next = readMarks(el, line)
        setMeasured((prev) => (sameMarks(prev, next) ? prev : next))
      }
      return readRef.current()
    }
    const place = () => measureThenWrite(measure)
    const onScroll = () => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        readRef.current()?.()
      })
    }
    const first = measure()
    measureThenWrite(() => first)
    el.addEventListener('scroll', onScroll, { passive: true })
    let cancelLayout = () => {}
    const later = () => {
      cancelLayout()
      cancelLayout = afterLayout(place)
    }
    let child = el.firstElementChild
    const stopEl = observeResize(el, later)
    const stopBand = observeResize(band, later)
    let stopChild = child ? observeResize(child, later) : () => {}
    const mo =
      typeof MutationObserver === 'function'
        ? new MutationObserver(() => {
            if (el.firstElementChild !== child) {
              stopChild()
              child = el.firstElementChild
              stopChild = child ? observeResize(child, later) : () => {}
            }
            later()
          })
        : null
    mo?.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-scroll-mark', 'data-scroll-value'] })
    return () => {
      cancelAnimationFrame(frame)
      cancelLayout()
      el.removeEventListener('scroll', onScroll)
      stopEl()
      stopBand()
      stopChild()
      mo?.disconnect()
    }
  }, [target, line, both, given])

  // 帯が位置を示して送る役を担うので、つないだ枠の OS のスクロールバーは隠す（ホイール・タッチ・キーでは今までどおり送れる）
  useEffect(() => {
    const el = target.current
    if (!el) return
    let on = true
    measureThenWrite(() => () => { if (on) el.setAttribute('data-scroll-overview', '') })
    return () => {
      on = false
      el.removeAttribute('data-scroll-overview')
    }
  }, [target])

  // 目盛りや大きさが変わったら、窓と読み上げの値を合わせ直す
  useLayoutEffect(() => measureThenWrite(() => readRef.current(true)), [marks, dims, minGap, line, both])

  const fits = dims.total <= dims.view + 1 && dims.crossFits
  // cross は縦横のときの縦の位置（省略すると縦は動かさない）
  const scrollTo = (pos: number, cross?: number) => {
    const el = target.current
    if (!el) return
    if (line === 'x') el.scrollLeft = pos
    else el.scrollTop = pos
    if (both && cross !== undefined) el.scrollTop = cross
    // jsdom や、すでに端にいて scroll が起きないときも窓を合わせる
    apply()
  }
  const ratioAt = (e: { clientX: number; clientY: number }, along: Line = line) => {
    const r = area.current?.getBoundingClientRect()
    if (!r) return 0
    return along === 'x' ? (r.width ? (e.clientX - r.left) / r.width : 0) : r.height ? (e.clientY - r.top) / r.height : 0
  }
  // 縦横のときの縦の送り先（窓の上端を割合 ratio に合わせる）
  const crossSeek = (el: HTMLElement, ratio: number) => {
    const y = sizeOf(el, 'y')
    return overviewSeek(ratio, y.view, y.total)
  }
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const el = target.current
    if (!el || fits || e.isPrimary === false || (e.pointerType === 'mouse' && e.button !== 0)) return
    const { pos, view, total } = sizeOf(el, line)
    // 目盛りの名前を押したときは、その目盛りへ送る（ドラッグにしない）
    const tick = (e.target as HTMLElement).closest<HTMLElement>('[data-mark-index]')
    if (tick) {
      const m = marks[Number(tick.dataset.markIndex)]
      if (m) scrollTo(clamp(m.at, 0, Math.max(0, total - view)))
      return
    }
    e.preventDefault()
    e.currentTarget.focus({ preventScroll: true })
    e.currentTarget.setPointerCapture?.(e.pointerId)
    const f = ratioAt(e)
    const w = overviewWindow(pos, view, total)
    const offset = f >= w.start && f <= w.start + w.size ? f - w.start : w.size / 2
    let cross = 0
    let crossTo: number | undefined
    if (both) {
      const y = sizeOf(el, 'y')
      const fy = ratioAt(e, 'y')
      const wy = overviewWindow(y.pos, y.view, y.total)
      cross = fy >= wy.start && fy <= wy.start + wy.size ? fy - wy.start : wy.size / 2
      crossTo = crossSeek(el, fy - cross)
    }
    grab.current = { id: e.pointerId, offset, cross }
    root.current?.setAttribute('data-dragging', '')
    scrollTo(overviewSeek(f - offset, view, total), crossTo)
  }
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = grab.current
    const el = target.current
    if (!g || g.id !== e.pointerId || !el) return
    const { view, total } = sizeOf(el, line)
    scrollTo(overviewSeek(ratioAt(e) - g.offset, view, total), both ? crossSeek(el, ratioAt(e, 'y') - g.cross) : undefined)
  }
  const endDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (grab.current?.id !== e.pointerId) return
    grab.current = null
    root.current?.removeAttribute('data-dragging')
  }
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const el = target.current
    if (!el || fits) return
    // 縦横では ↑↓・PageUp・PageDown を縦に送る（目盛りは横だけ）
    if (both && /^(ArrowUp|ArrowDown|PageUp|PageDown)$/.test(e.key)) {
      const y = sizeOf(el, 'y')
      const next = overviewKeySeek(e.key, y.pos, y.view, y.total)
      if (next === null) return
      e.preventDefault()
      el.scrollTop = next
      apply()
      return
    }
    const { pos, view, total } = sizeOf(el, line)
    const next = overviewKeySeek(e.key, pos, view, total, ats)
    if (next === null) return
    e.preventDefault()
    scrollTo(next)
  }

  // 量の棒: 目盛りから次の目盛り（最後は末尾）までの幅に、value の最大値に対する高さで描く
  const total = Math.max(1, dims.total)
  const ratios = ats.map((at) => clamp(at / total, 0, 1))
  const maxValue = marks.reduce((most, m) => Math.max(most, m.value ?? 0), 0)
  // 中間のオブジェクトをスクロール中も抱えないよう、描く棒を直接作る。
  const bars: ReactNode[] = []
  const barOffsets: number[] = []
  if (maxValue > 0) {
    for (let i = 0; i < marks.length; i++) {
      const from = ratios[i], to = ratios[i + 1] ?? 1
      const h = clamp((marks[i].value ?? 0) / maxValue, 0, 1)
      if (h > 0 && to > from) {
        barOffsets[i] = bars.length
        bars.push(<i key={i} style={line === 'x'
          ? { left: `${from * 100}%`, width: `${(to - from) * 100}%`, height: `${h * 100}%` }
          : { top: `${from * 100}%`, height: `${(to - from) * 100}%`, width: `${h * 100}%` }} />)
      }
    }
  }
  const names = thinMarks(ratios, dims.band, minGap ?? (line === 'x' ? 64 : 28))
  const named = new Set(names)
  // 名前のない目盛りも短い線で示す（4px より詰まるときは線も省く）
  const ruled = dims.band > 0 && marks.length > 1 && dims.band / marks.length >= 4
  // 名前は割合の分だけ自分の幅をずらす（先頭は左寄せ・末尾は右寄せで、端の名前が帯からはみ出さない）
  const place = (r: number) => ({ [line === 'x' ? 'left' : 'top']: `${r * 100}%`, '--r': r }) as CSSProperties

  return (
    <div
      ref={root}
      className={`scroll-overview ${line}${both ? ' both' : ''}`}
      role="slider"
      tabIndex={fits ? -1 : 0}
      aria-label={label}
      aria-orientation={line === 'x' ? 'horizontal' : 'vertical'}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-disabled={fits || undefined}
      data-fits={fits ? '' : undefined}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onLostPointerCapture={endDrag}
      onKeyDown={onKeyDown}
    >
      <div ref={area} className="sov-area" style={size ? (line === 'x' ? { height: size } : { width: size }) : undefined}>
        {bars.length > 0 && <span ref={barBand} className="sov-bars" aria-hidden="true">{bars}</span>}
        {children && <div className="sov-art" aria-hidden="true">{children}</div>}
        <span ref={win} className="sov-win" aria-hidden="true" />
      </div>
      {marks.length > 0 && (
        <div ref={ticks} className="sov-ticks" aria-hidden="true">
          {/* 縦の帯: 名前は絶対配置で列の幅に数えられないので、見えない写しを積んで列をいちばん長い名前の幅にする（本文に重ねない） */}
          {line === 'y' && <span className="sov-sizer">{marks.map((m, i) => <span key={i}>{m.label}</span>)}</span>}
          {ruled && marks.map((_, i) => !named.has(i) && <i key={`r${i}`} className="sov-rule" style={place(ratios[i])} />)}
          {names.map((i) => (
            <span key={i} className="sov-tick" data-mark-index={i} style={place(ratios[i])}>{marks[i].label}</span>
          ))}
        </div>
      )}
    </div>
  )
}

/** ScrollMap の旧名（同じ部品）。新しいコードでは ScrollMap を使う */
export const ScrollOverview = ScrollMap

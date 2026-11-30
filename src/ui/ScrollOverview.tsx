// スクロール枠と連動する概観の帯（年表・長いタイムライン・長い文書など）。見た目は styles/components/scrolloverview.css。
// 全体を縮めた帯に、いま見えている範囲の窓と目盛りを重ねる。本文を送ると窓が動き、窓のドラッグ・押した位置・キーで本文が動く。
// 中身の型は持たない。目盛りは本文の要素に付けた data-scroll-mark（値は data-scroll-value）を測るか、marks で位置を渡す。

import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject } from 'react'

import { afterLayout } from './frame'

/** 目盛り。at は本文の先頭からの位置（px。横は左端、縦は上端から）。value を渡すと帯に量の棒を描く */
export interface ScrollMark {
  at: number
  label: string
  value?: number
}

export type ScrollAxis = 'x' | 'y'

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
    if (marks.length) {
      // 進むときは、いま見ている目盛りより後ろへ（本文に余白があり、先頭の目盛りが位置 0 より後ろにあっても、その目盛りに留まらない）
      const ahead = marks.findIndex((m) => m > pos + 1)
      const i = ahead < 0 ? -1 : Math.max(ahead, overviewCurrent(marks, pos, view, total) + 1)
      const target = fwd ? marks[i] : [...marks].reverse().find((m) => m < pos - 1)
      next = target ?? (fwd ? max : 0)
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
  if (!marks.length) return -1
  const max = total - view
  const line = max > 0 ? pos + clamp(view - (max - pos), 0, view) : 0
  let cur = 0
  for (let i = 0; i < marks.length; i++) if (marks[i] <= line + 1) cur = i
  return cur
}

const sameMarks = (a: ScrollMark[], b: ScrollMark[]) => a.length === b.length && a.every((m, i) => m.at === b[i].at && m.label === b[i].label && m.value === b[i].value)

/** スクロール枠の中の [data-scroll-mark] を、本文の先頭からの位置の順に測る */
function readMarks(el: HTMLElement, axis: ScrollAxis): ScrollMark[] {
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

const sizeOf = (el: HTMLElement, axis: ScrollAxis) =>
  axis === 'x' ? { pos: el.scrollLeft, view: el.clientWidth, total: el.scrollWidth } : { pos: el.scrollTop, view: el.clientHeight, total: el.scrollHeight }

/**
 * スクロール枠 target と連動する概観の帯。target の兄弟に置く（横なら下、縦なら横）。target には data-scroll-overview を付け、OS のスクロールバーを隠す。
 * 帯の上には、目盛りの value から作る量の棒と、children（アプリが描く縮図。帯いっぱいに広げる）を重ねる。
 * 窓をつかむとその位置関係のまま、窓の外を押すとそこが窓の中央になるように本文を送る。目盛りの名前を押すとその目盛りへ送る。
 * キーは ←→↑↓（前後の目盛り）・PageUp・PageDown・Home・End。読み上げは slider で、値はいま見ている目盛りの名前
 */
export function ScrollOverview({ target, label, axis = 'x', marks: given, minGap, size, children }: {
  target: RefObject<HTMLElement | null>
  /** 読み上げの名前（「年表の表示位置」など） */
  label: string
  axis?: ScrollAxis
  /** 目盛りを直接渡す（本文を仮想化していて要素がないときなど）。省略すると本文の [data-scroll-mark] を測る */
  marks?: ScrollMark[]
  /** 名前を書く目盛りどうしの最小の間隔（px。既定は横 64・縦 28） */
  minGap?: number
  /** 帯の太さ（px。既定は横 32・縦 28）。children に縮図を描くときに太くする */
  size?: number
  children?: ReactNode
}) {
  const root = useRef<HTMLDivElement>(null)
  const area = useRef<HTMLDivElement>(null)
  const win = useRef<HTMLSpanElement>(null)
  const [measured, setMeasured] = useState<ScrollMark[]>([])
  const [dims, setDims] = useState({ view: 0, total: 0, band: 0 })
  const [current, setCurrent] = useState(-1)
  const marks = given ?? measured
  const live = useRef({ marks, dims, axis })
  live.current = { marks, dims, axis }
  const grab = useRef<{ id: number; offset: number } | null>(null)

  // スクロールのたびに描き直さず、窓と読み上げの値だけを書き換える。いま見ている目盛りが変わったときだけ描き直す
  const apply = () => {
    const el = target.current
    const node = root.current
    const w = win.current
    if (!el || !node || !w) return
    const { pos, view, total } = sizeOf(el, axis)
    const { start, size } = overviewWindow(pos, view, total)
    if (axis === 'x') {
      w.style.left = `${start * 100}%`
      w.style.width = `${size * 100}%`
    } else {
      w.style.top = `${start * 100}%`
      w.style.height = `${size * 100}%`
    }
    const ats = live.current.marks.map((m) => m.at)
    const cur = overviewCurrent(ats, pos, view, total)
    setCurrent(cur)
    const max = Math.max(0, total - view)
    const pct = max > 0 ? Math.round((clamp(pos, 0, max) / max) * 100) : 0
    node.setAttribute('aria-valuenow', String(pct))
    node.setAttribute('aria-valuetext', cur >= 0 ? live.current.marks[cur].label : `${pct}%`)
  }
  const applyRef = useRef(apply)
  applyRef.current = apply

  useEffect(() => {
    const el = target.current
    const band = area.current
    if (!el || !band) return
    let frame = 0
    const measure = () => {
      const { view, total } = sizeOf(el, axis)
      const bandPx = axis === 'x' ? band.clientWidth : band.clientHeight
      setDims((d) => (d.view === view && d.total === total && d.band === bandPx ? d : { view, total, band: bandPx }))
      if (!given) {
        const next = readMarks(el, axis)
        setMeasured((prev) => (sameMarks(prev, next) ? prev : next))
      }
      applyRef.current()
    }
    const onScroll = () => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        frame = 0
        applyRef.current()
      })
    }
    measure()
    el.addEventListener('scroll', onScroll, { passive: true })
    let cancelLayout = () => {}
    const later = () => {
      cancelLayout()
      cancelLayout = afterLayout(measure)
    }
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(later) : null
    let child = el.firstElementChild
    if (ro) {
      ro.observe(el)
      ro.observe(band)
      if (child) ro.observe(child)
    }
    const mo =
      typeof MutationObserver === 'function'
        ? new MutationObserver(() => {
            if (ro && el.firstElementChild !== child) {
              if (child) ro.unobserve(child)
              child = el.firstElementChild
              if (child) ro.observe(child)
            }
            later()
          })
        : null
    mo?.observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-scroll-mark', 'data-scroll-value'] })
    return () => {
      cancelAnimationFrame(frame)
      cancelLayout()
      el.removeEventListener('scroll', onScroll)
      ro?.disconnect()
      mo?.disconnect()
    }
  }, [target, axis, given])

  // 帯が位置を示して送る役を担うので、つないだ枠の OS のスクロールバーは隠す（ホイール・タッチ・キーでは今までどおり送れる）
  useEffect(() => {
    const el = target.current
    if (!el) return
    el.setAttribute('data-scroll-overview', '')
    return () => el.removeAttribute('data-scroll-overview')
  }, [target])

  // 目盛りや大きさが変わったら、窓と読み上げの値を合わせ直す
  useLayoutEffect(() => applyRef.current(), [marks, dims])

  const fits = dims.total <= dims.view + 1
  const scrollTo = (pos: number) => {
    const el = target.current
    if (!el) return
    if (axis === 'x') el.scrollLeft = pos
    else el.scrollTop = pos
    // jsdom や、すでに端にいて scroll が起きないときも窓を合わせる
    applyRef.current()
  }
  const ratioAt = (e: { clientX: number; clientY: number }) => {
    const r = area.current?.getBoundingClientRect()
    if (!r) return 0
    return axis === 'x' ? (r.width ? (e.clientX - r.left) / r.width : 0) : r.height ? (e.clientY - r.top) / r.height : 0
  }
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    const el = target.current
    if (!el || fits || e.isPrimary === false || (e.pointerType === 'mouse' && e.button !== 0)) return
    const { pos, view, total } = sizeOf(el, axis)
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
    grab.current = { id: e.pointerId, offset }
    root.current?.setAttribute('data-dragging', '')
    scrollTo(overviewSeek(f - offset, view, total))
  }
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const g = grab.current
    const el = target.current
    if (!g || g.id !== e.pointerId || !el) return
    const { view, total } = sizeOf(el, axis)
    scrollTo(overviewSeek(ratioAt(e) - g.offset, view, total))
  }
  const endDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (grab.current?.id !== e.pointerId) return
    grab.current = null
    root.current?.removeAttribute('data-dragging')
  }
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const el = target.current
    if (!el || fits) return
    const { pos, view, total } = sizeOf(el, axis)
    const next = overviewKeySeek(e.key, pos, view, total, marks.map((m) => m.at))
    if (next === null) return
    e.preventDefault()
    scrollTo(next)
  }

  // 量の棒: 目盛りから次の目盛り（最後は末尾）までの幅に、value の最大値に対する高さで描く
  const total = Math.max(1, dims.total)
  const ratios = marks.map((m) => clamp(m.at / total, 0, 1))
  const maxValue = Math.max(0, ...marks.map((m) => m.value ?? 0))
  const bars = maxValue > 0
    ? marks.map((m, i) => ({ i, from: ratios[i], to: i + 1 < marks.length ? ratios[i + 1] : 1, h: clamp((m.value ?? 0) / maxValue, 0, 1) })).filter((b) => b.h > 0 && b.to > b.from)
    : []
  const named = new Set(thinMarks(ratios, dims.band, minGap ?? (axis === 'x' ? 64 : 28)))
  // 名前のない目盛りも短い線で示す（4px より詰まるときは線も省く）
  const ruled = dims.band > 0 && marks.length > 1 && dims.band / marks.length >= 4
  // 名前は割合の分だけ自分の幅をずらす（先頭は左寄せ・末尾は右寄せで、端の名前が帯からはみ出さない）
  const place = (r: number) => ({ [axis === 'x' ? 'left' : 'top']: `${r * 100}%`, '--r': r }) as CSSProperties

  return (
    <div
      ref={root}
      className={`scroll-overview ${axis}`}
      role="slider"
      tabIndex={fits ? -1 : 0}
      aria-label={label}
      aria-orientation={axis === 'x' ? 'horizontal' : 'vertical'}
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
      <div ref={area} className="sov-area" style={size ? (axis === 'x' ? { height: size } : { width: size }) : undefined}>
        {bars.length > 0 && (
          <span className="sov-bars" aria-hidden="true">
            {bars.map((b) => (
              <i
                key={b.i}
                className={b.i === current ? 'on' : undefined}
                style={axis === 'x'
                  ? { left: `${b.from * 100}%`, width: `${(b.to - b.from) * 100}%`, height: `${b.h * 100}%` }
                  : { top: `${b.from * 100}%`, height: `${(b.to - b.from) * 100}%`, width: `${b.h * 100}%` }}
              />
            ))}
          </span>
        )}
        {children && <div className="sov-art" aria-hidden="true">{children}</div>}
        <span ref={win} className="sov-win" aria-hidden="true" />
      </div>
      {marks.length > 0 && (
        <div className="sov-ticks" aria-hidden="true">
          {/* 縦の帯: 名前は絶対配置で列の幅に数えられないので、見えない写しを積んで列をいちばん長い名前の幅にする（本文に重ねない） */}
          {axis === 'y' && <span className="sov-sizer">{marks.map((m, i) => <span key={i}>{m.label}</span>)}</span>}
          {ruled && marks.map((_, i) => !named.has(i) && <i key={`r${i}`} className="sov-rule" style={place(ratios[i])} />)}
          {marks.map((m, i) => named.has(i) && (
            <span key={i} className={`sov-tick${i === current ? ' on' : ''}`} data-mark-index={i} style={place(ratios[i])}>{m.label}</span>
          ))}
        </div>
      )}
    </div>
  )
}

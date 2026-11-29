// グラフ共通の吹き出し。SVG とスクロール枠の中でも同じ表示・操作にする。
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'

/** 読み取り用の図の確認口。選択ボタン・凡例・meter は呼び出し側で役割を上書きする */
export const chartTip = (text: string) => ({ role: 'img' as const, 'data-chart-tip': text, tabIndex: 0, 'aria-label': text })
/** 名前の元の要素の、読み上げと同じ文字（aria-hidden の中は除く。回る数字の 0〜9 の帯を拾わないため） */
const spokenText = (el: Element | null) => {
  if (!el) return ''
  const copy = el.cloneNode(true) as Element
  copy.querySelectorAll('[aria-hidden="true"]').forEach((n) => n.remove())
  return copy.textContent ?? ''
}
const targetOf = (node: EventTarget | null) => node instanceof Element ? node.closest<HTMLElement | SVGElement>('[data-chart-tip]') : null

let dismissCurrent: (() => void) | undefined

/**
 * nearest は、ポインタの下に吹き出しのある要素がないときに対象を選ぶ（散布図の近くの点、レーダーの面の中の項目など）。
 * 画面の座標を受け取り、data-chart-tip を持つ要素か null を返す。選ばれた要素には data-chart-on を付けてホバーと同じ強調にする。
 * onTarget は、現在の対象要素が変わったときに通知する（レーダーの頂点など、別の要素も連動して強調するときに使う）
 */
export function ChartTooltip({ children, inline = false, nearest, onTarget }: { children: ReactNode; inline?: boolean; nearest?: (x: number, y: number) => HTMLElement | SVGElement | null; onTarget?: (target: HTMLElement | SVGElement | null) => void }) {
  const Tag = inline ? 'span' : 'div'
  const [revision, setRevision] = useState(0)
  const [target, setTarget] = useState<HTMLElement | SVGElement | null>(null)
  const root = useRef<HTMLDivElement>(null)
  const tip = useRef<HTMLSpanElement>(null)
  const dismissedFocus = useRef<HTMLElement | SVGElement | null>(null)
  const leaving = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const onTargetRef = useRef(onTarget)
  onTargetRef.current = onTarget
  // nearest で選んだ対象（ポインタが要素の上にないので、mouseout ではなく移動で離脱を判断する）
  const near = useRef<HTMLElement | SVGElement | null>(null)
  const cancelLeave = () => clearTimeout(leaving.current)
  const localTarget = (node: EventTarget | null) => root.current?.contains(node as Node | null) ? targetOf(node) : null
  const focused = () => {
    const el = localTarget(document.activeElement)
    return el === dismissedFocus.current ? null : el
  }
  const leave = () => {
    cancelLeave()
    // 部品と吹き出しの間の 6px を通っても閉じない。長い値にポインタを載せて読める。
    leaving.current = setTimeout(() => setTarget(focused()), 100)
  }
  useLayoutEffect(() => cancelLeave, [])
  useLayoutEffect(() => {
    onTargetRef.current?.(target)
  }, [target])
  useLayoutEffect(() => {
    if (!target) return
    const close = () => {
      cancelLeave()
      setTarget(null)
    }
    dismissCurrent?.()
    dismissCurrent = close
    target.setAttribute('data-chart-on', '')
    const el = tip.current!
    // top layer で表示するため、dialog や overflow の背面に隠れない。
    if (!el.matches(':popover-open')) el.showPopover()
    const r = target.getBoundingClientRect(), t = el.getBoundingClientRect()
    const w = document.documentElement.clientWidth, h = document.documentElement.clientHeight
    el.style.left = `${Math.max(8, Math.min(w - t.width - 8, r.left + (r.width - t.width) / 2))}px`
    el.style.top = `${Math.max(8, Math.min(h - t.height - 8, r.bottom + 6 + t.height <= h - 8 ? r.bottom + 6 : r.top - t.height - 6))}px`
    const escape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (document.documentElement.dataset.tips === 'off') { close(); return }
      dismissedFocus.current = localTarget(document.activeElement)
      // 最初の Esc は吹き出しだけを閉じ、親の Dialog や選択操作には渡さない。
      e.preventDefault()
      e.stopPropagation()
      close()
    }
    const scroll = () => {
      const now = target.getBoundingClientRect()
      // focus() に伴う自動スクロールは、配置を測り終えた後に通知されることがある。
      if (!target.isConnected || Math.abs(now.top - r.top) > 0.5 || Math.abs(now.left - r.left) > 0.5) close()
    }
    // 値の更新にも追随する。CSS の attr() と同じく、古い値を出したままにしない。
    const updates = new MutationObserver(() => target.isConnected ? setRevision(v => v + 1) : close())
    updates.observe(root.current!, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['data-chart-tip', 'aria-labelledby'] })
    document.addEventListener('keydown', escape, true)
    document.addEventListener('scroll', scroll, true)
    window.addEventListener('resize', close)
    return () => {
      target.removeAttribute('data-chart-on')
      updates.disconnect()
      if (dismissCurrent === close) dismissCurrent = undefined
      document.removeEventListener('keydown', escape, true)
      document.removeEventListener('scroll', scroll, true)
      window.removeEventListener('resize', close)
    }
  }, [target, revision])
  return (
    <Tag ref={root} className="chart-tooltip-root"
      onMouseOver={(e) => {
        const next = targetOf(e.target)
        if (next || (e.target instanceof Element && e.target.closest('.chart-tip'))) cancelLeave()
        if (next && next !== targetOf(e.relatedTarget) && matchMedia('(hover:hover)').matches) {
          near.current = null
          if (dismissedFocus.current === next) dismissedFocus.current = null
          setTarget(next)
        }
      }}
      onMouseMove={nearest && ((e) => {
        if (targetOf(e.target) || (e.target instanceof Element && e.target.closest('.chart-tip')) || !matchMedia('(hover:hover)').matches) return
        const next = nearest(e.clientX, e.clientY)
        if (next) {
          cancelLeave()
          near.current = next
          if (dismissedFocus.current === next) dismissedFocus.current = null
          setTarget(next)
        } else if (near.current) {
          near.current = null
          leave()
        }
      })}
      onMouseOut={(e) => {
        if (e.relatedTarget instanceof Element && e.relatedTarget.closest('.chart-tip')) return
        // 近くの要素を選んでいる間は、図の中の線や面をまたいでも閉じない（外へ出たときだけ閉じる）
        if (near.current && root.current?.contains(e.relatedTarget as Node | null) && !targetOf(e.relatedTarget)) return
        const wasNear = !!near.current
        near.current = null
        if (wasNear || targetOf(e.target) !== targetOf(e.relatedTarget)) leave()
      }}
      onFocus={(e) => { dismissedFocus.current = null; setTarget(targetOf(e.target)) }}
      onBlur={(e) => setTarget(localTarget(e.relatedTarget))}>
      {children}
      {/* 元のランドマークと Dialog の中に保ち、切れ回避は popover の top layer に任せる。 */}
      {target && (
        <span ref={tip} className="chart-tip" role="tooltip" popover="manual" onMouseLeave={leave}>
          {target.getAttribute('aria-labelledby')?.split(/\s+/).map(id => spokenText(document.getElementById(id))).filter(Boolean).join('　') || target.getAttribute('data-chart-tip')}
        </span>
      )}
    </Tag>
  )
}

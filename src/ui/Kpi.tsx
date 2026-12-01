// KPI の 1 枠（アイコン・ラベル・数字）。見た目は styles/components/kpi.css。

import { cloneElement, useEffect, useId, useLayoutEffect, useRef, useState, type ReactElement, type ReactNode } from 'react'

import { useReturnFocus } from './A11y'
import { RollingNumber } from './Motion'

/**
 * アイコン・ラベル・数字の 1 枠。onClick を渡すと押せる枠になり（その値で絞り込む・強調する）、active で押し込まれた状態。
 * hidden（true / false）を渡すと、帯を畳むときに幅を 0 にして隠せる枠になる。sub は数字の下の比較（前の期間との差など。Delta）。
 * expanded（true / false）は、押すと一覧を開く枠（KpiBand がまとめた枠に付ける）
 */
export interface KpiProps {
  icon: ReactNode
  label: string
  value: number | null
  decimals?: number
  unit?: string
  sub?: ReactNode
  hidden?: boolean
  active?: boolean
  expanded?: boolean
  onClick?: () => void
}

export function Kpi({ icon, label, value, decimals = 0, unit, sub, hidden, active = false, expanded, onClick }: KpiProps) {
  const subId = useId()
  const number = value === null ? '—' : Math.max(0, value).toFixed(decimals)
  const cls = `kpi ${onClick ? 'press' : ''} ${active ? 'on' : ''} ${hidden != null ? 'fold' : ''} ${hidden ? 'hide' : ''}`
  const body = (
    <>
      <span className="kpi-ic" aria-hidden="true">{icon}</span>
      <span className="kpi-b" aria-hidden={onClick ? true : undefined}>
        <span className="kpi-l">{label}</span>
        <span className="kpi-v num">
          {value === null ? '—' : <RollingNumber value={value} decimals={decimals} />}
          {unit && <small>{unit}</small>}
        </span>
        {sub && <span className="kpi-s" id={subId}>{sub}</span>}
        {/* 一覧を開くボタンでもある押し込まれた枠は、押した状態を aria-pressed で言えないので文字で添える */}
        {active && expanded !== undefined && <span className="sr-only">（選択中）</span>}
      </span>
    </>
  )
  // 数字の表示を固定し、押せるときだけ透明なネイティブボタンを重ねる（数字を作り直すと回転しない）
  return (
    <div className={cls} aria-hidden={hidden || undefined} data-expanded={expanded}>
      {body}
      {onClick && (
        // 一覧を開く枠は開閉のボタン。選択中と開閉を同時に言わない
        <button type="button" className="kpi-action" aria-label={`${label} ${number}${unit || ''}${active && expanded !== undefined ? '（選択中）' : ''}`} aria-describedby={sub ? subId : undefined} aria-pressed={expanded === undefined ? active : undefined} aria-expanded={expanded} tabIndex={hidden ? -1 : undefined} onClick={onClick} />
      )}
    </div>
  )
}

/** KPI の帯のまとまり。summary（まとめた 1 枠。「拠点 3」など）を渡すと、入らないときに items（1 つずつの枠）をまとめられる */
export interface KpiGroup {
  key: string
  summary?: ReactElement<KpiProps>
  items: ReactElement<KpiProps>[]
}

/** まとめられるまとまりが n 個のときの、開く（true）・まとめる（false）の組み合わせ。先のまとまりを開くほうを先に並べる */
export function kpiVariants(n: number): boolean[][] {
  return Array.from({ length: 2 ** n }, (_, i) => Array.from({ length: n }, (_, j) => !((i >> (n - 1 - j)) & 1)))
}

/** 組み合わせごとの帯の幅から、入るもののうち幅をいちばん使うもの（同じ幅なら先のもの）を選ぶ。どれも入らなければいちばん狭いもの */
export function pickWidestFit(widths: number[], available: number): number {
  let best = -1
  widths.forEach((w, i) => {
    if (w <= available && (best < 0 || w > widths[best])) best = i
  })
  return best >= 0 ? best : widths.indexOf(widths.reduce((min, w) => Math.min(min, w), Infinity))
}

/** 各組の自然幅から帯に入る組み合わせを選ぶ。結果の各桁は開くなら 1、まとめるなら 0。 */
export function fitKpiGroups(widths: [number, number][], fixed: number, available: number): string {
  const min = widths.reduce((sum, [open, closed]) => sum + Math.min(open, closed), fixed)
  const max = widths.reduce((sum, [open, closed]) => sum + Math.max(open, closed), fixed)
  // offsetWidth は行全体を整数に丸める。同じ整数幅なら先の組を開く方を優先する。
  // 全候補が入る（または全候補が溢れる）ときは、後続の組を最大（最小）幅にした値だけで決まる。
  const widest = Math.round(max) <= available
  if (widest || Math.round(min) > available) {
    let total = widest ? max : min
    const target = Math.round(total)
    return widths.map(([open, closed]) => {
      const bound = widest ? Math.max(open, closed) : Math.min(open, closed)
      const openFirst = Math.round(total + open - bound) === target
      total += (openFirst ? open : closed) - bound
      return openFirst ? '1' : '0'
    }).join('')
  }
  // 残りの組を最小幅にした合計を持つ。同じ合計に至る選択は先の1通りで十分。
  let states = new Map<number, string>([[min, '']])
  for (const [open, closed] of widths) {
    const narrow = Math.min(open, closed)
    const next = new Map<number, string>()
    for (const [total, prefix] of states) {
      for (const [width, bit] of [[open, '1'], [closed, '0']] as const) {
        const sum = total + (width - narrow)
        if (Math.round(sum) <= available && !next.has(sum)) next.set(sum, prefix + bit)
      }
    }
    states = next
  }
  let best = -Infinity, mode = ''
  for (const [width, bits] of states) {
    if (Math.round(width) > best) { best = Math.round(width); mode = bits }
  }
  return mode
}

/**
 * 幅に合わせて畳む KPI の帯（DESIGN.md 5 章「落とす順番」の 6 まとめる）。入らないまとまりは 1 つずつの枠を summary の 1 枠にまとめ、
 * 組み合わせは入るもののうち幅をいちばん使うもの。枠は幅と透明度でなめらかに出し入れする（本来の幅は見えない写しで測る）。
 * resetKey が変わったとき（画面を切り替えたとき）と初めて出すときは、動かさずにすぐ出す。
 * まとめた枠は押すと下に一覧（1 つずつの枠）を開き、そこで枠を押せる。押し込まれた枠（active）のあるまとまりは、まとめた枠の代わりに
 * その枠を帯に残す（押すと同じ一覧を開く）
 */
export function KpiBand({ groups, resetKey }: { groups: KpiGroup[]; resetKey?: string }) {
  const foldable = groups.filter((g) => g.summary)
  const measureWidths = foldable.length > 0 || groups.some(g => g.items.some(el => el.props.hidden != null))
  // 一覧を開いているまとまり（key）。初めて測るまでは全部を開く。
  const [mode, setMode] = useState('')
  const [pop, setPop] = useState<string | null>(null)
  const popRef = useRef<HTMLDivElement>(null)
  let foldedIndex = 0
  const realItems = groups.flatMap((g) => {
    if (!g.summary) return g.items
    const open = mode[foldedIndex++] !== '0'
    const kept = g.items.find((el) => el.props.active)
    const menu = { expanded: pop === g.key, onClick: () => setPop((p) => p === g.key ? null : g.key) }
    return [cloneElement(g.summary, { hidden: open || !!kept, ...menu }), ...g.items.map((el) =>
      el === kept && !open ? cloneElement(el, { hidden: false, ...menu }) : cloneElement(el, { hidden: !open }))]
  })
  const wrapRef = useRef<HTMLDivElement>(null)
  const measureRef = useRef<HTMLDivElement>(null)
  // 初めて出すときと resetKey が変わったときは、枠の出し入れや数字を動かさずにすぐ出す（幅を測って畳むより先に付け、2 フレーム後に外す）
  useLayoutEffect(() => {
    const wrap = wrapRef.current
    if (!wrap) return
    wrap.classList.add('instant')
    let f2 = 0
    const f1 = requestAnimationFrame(() => (f2 = requestAnimationFrame(() => wrap.classList.remove('instant'))))
    return () => (cancelAnimationFrame(f1), cancelAnimationFrame(f2), wrap.classList.remove('instant'))
  }, [resetKey])
  useLayoutEffect(() => {
    const wrap = wrapRef.current
    const row = measureRef.current
    if (!wrap || !row) return
    // ResizeObserver の寸法は親の transform の影響を受けない（offsetWidth と同じ座標）。
    const sizes = new WeakMap<Element, number>()
    const widthOf = (cell: Element) => sizes.get(cell) ?? cell.getBoundingClientRect().width
    const pick = () => {
      const widths = Array.from(row.children, widthOf)
      const style = getComputedStyle(row)
      const gap = parseFloat(style.columnGap) || 0
      const frame = widthOf(row) - widths.reduce((sum, w) => sum + w, 0) - gap * Math.max(0, widths.length - 1)
      let fixed = frame - gap, index = 0
      const choices: [number, number][] = []
      for (const g of groups) {
        const summary = g.summary ? widths[index++] + gap : 0
        let open = 0, kept: number | undefined
        for (const el of g.items) {
          const width = widths[index++] + gap
          if (g.summary || !el.props.hidden) open += width
          if (kept === undefined && el.props.active) kept = width
        }
        if (g.summary) choices.push([open, kept ?? summary])
        else fixed += open
      }
      setMode(fitKpiGroups(choices, fixed, wrap.clientWidth))
      const real = wrap.querySelector(':scope > .kpis')!.children
      widths.forEach((width, i) => {
        if (width) (real[i] as HTMLElement).style.setProperty('--kpi-w', `${Math.ceil(width)}px`)
      })
    }
    pick()
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries ?? []) {
        const box = entry.borderBoxSize?.[0]
        if (box) sizes.set(entry.target, box.inlineSize)
      }
      pick()
    })
    ro.observe(wrap)
    ro.observe(row, { box: 'border-box' })
    // ある枠が広がると同時に別の枠が狭くなり、行全体は同じ幅の場合もある。
    for (const cell of row.children) ro.observe(cell, { box: 'border-box' })
    return () => ro.disconnect()
  }, [groups])
  const popGroup = foldable.find((g, i) => g.key === pop && mode[i] === '0')
  // 一覧は開いた枠の下に、帯の右端からはみ出さない位置で出す
  useLayoutEffect(() => {
    const wrap = wrapRef.current
    const el = popRef.current
    const anchor = wrap?.querySelector<HTMLElement>(':scope > .kpis > [data-expanded="true"]')
    if (wrap && el && anchor) el.style.left = `${Math.max(0, Math.min(anchor.offsetLeft, wrap.clientWidth - el.offsetWidth))}px`
  })
  // 外側を押す・Esc で閉じる（開いた枠そのものは、枠の onClick が閉じる）
  const isOpen = !!popGroup
  useEffect(() => {
    if (!isOpen) return
    const onDown = (e: PointerEvent) => {
      const t = e.target as Element
      if (!popRef.current?.contains(t) && !t.closest?.('.kpi[data-expanded="true"]')) setPop(null)
    }
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setPop(null)
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [isOpen])
  // 一覧を開いたら最初の枠へ、閉じたら（選んで一覧が消えたときも）開いた枠へフォーカスを移す
  useReturnFocus(!!popGroup)
  useEffect(() => {
    if (popGroup) popRef.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true })
  }, [popGroup])
  return (
    <div className="kpis-wrap" ref={wrapRef}>
      <div className="kpis">{realItems}</div>
      {popGroup && (
        <div className="kpi-pop" ref={popRef} role="group" aria-label={popGroup.summary!.props.label}>
          {popGroup.items.map((el) => cloneElement(el, { hidden: undefined, onClick: el.props.onClick && (() => (el.props.onClick!(), setPop(null))) }))}
        </div>
      )}
      {measureWidths && <div className="kpis-measure" aria-hidden="true">
        <div className="kpis" ref={measureRef}>
          {realItems.map((el) => cloneElement(el, { hidden: false }))}
        </div>
      </div>}
    </div>
  )
}

/**
 * 前の期間との差（「＋15名」）。better は増えて良い指標か減って良い指標か（良くなった差を緑、悪くなった差を茶で示す。0 は薄い文字）。
 * 良し悪しを色だけで伝えないよう、読み上げには「（改善）」「（悪化）」を添える（1.4.1）。value が null（比べる相手がない）ときは何も出さない。
 * 差が変わると、数字の桁は RollingNumber で回す（符号は文字のまま）
 */
export function Delta({ value, unit = '', decimals = 0, better = 'up' }: { value: number | null; unit?: string; decimals?: number; better?: 'up' | 'down' }) {
  if (value === null || !Number.isFinite(value)) return null
  const v = Number(value.toFixed(decimals))
  const tone = v === 0 ? 'flat' : (v > 0) === (better === 'up') ? 'good' : 'bad'
  return <span className={`delta ${tone} num`}>{v > 0 ? '＋' : v < 0 ? '−' : '±'}<RollingNumber value={Math.abs(v)} decimals={decimals} />{unit}{tone !== 'flat' && <span className="sr-only">{tone === 'good' ? '（改善）' : '（悪化）'}</span>}</span>
}

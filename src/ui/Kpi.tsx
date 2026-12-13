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

// 最小幅に対する差が正確に表せるときは、到達できる幅をビットで持つ。
// 1px または 1/64px 刻みの整数。途中の丸めを避け、端数がこの刻みに合わない入力は元の小数で比較する。
function fitGrid(widths: [number, number][], min: number, max: number, available: number): string | null {
  // 少数の組は合計を直接列挙する方が軽い。大きな帯でもビットの領域は合計 1 MiB まで。
  if (widths.length < 12 || !Number.isSafeInteger(min * 64) || !Number.isSafeInteger(max * 64)) return null
  const unit = Number.isInteger(min) && widths.every(([a, b]) => Number.isInteger(a - b)) ? 1 : 64
  // 最終的な行幅を丸めて収まる上限。1/64px 刻みなら整数の上限より 31/64px 広い幅まで入る。
  const last = (Math.floor(available) - min) * unit + Math.floor((unit - 1) / 2)
  if (!Number.isSafeInteger(last) || last < 0 || Math.max(64, last + 1) * widths.length > 8 * 1024 * 1024) return null

  // suffix[i] の k ビット目が 1 なら、i 組目以降で k だけ幅を増やせる。収まらない合計は残さない。
  const suffix = new Array<bigint>(widths.length + 1)
  suffix[widths.length] = 1n
  for (let i = widths.length - 1; i >= 0; i--) {
    const tail = suffix[i + 1]
    const extra = Math.abs(widths[i][0] - widths[i][1]) * unit
    if (!Number.isSafeInteger(extra)) return null
    suffix[i] = extra > last ? tail : BigInt.asUintN(last + 1, tail | (tail << BigInt(extra)))
  }

  // 最大の合計と同じ整数幅になる範囲を求め、先の組から順に、開いてもその幅に届くか調べる。
  const best = suffix[0].toString(2).length - 1
  const low = (Math.round(min + best / unit) - min) * unit - Math.floor(unit / 2)
  // low が負のときは右シフトになり、最小幅より小さい候補を除ける。
  let targets = ((1n << BigInt(unit)) - 1n) << BigInt(low)
  let result = ''
  for (let i = 0; i < widths.length; i++) {
    const diff = (widths[i][0] - widths[i][1]) * unit
    const open = targets >> BigInt(Math.max(0, diff))
    if (open & suffix[i + 1]) {
      result += '1'
      targets = open
    } else {
      result += '0'
      targets >>= BigInt(Math.max(0, -diff))
    }
  }
  return result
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
  const grid = fitGrid(widths, min, max, available)
  if (grid !== null) return grid

  // 刻みに合わず組が多いとき、部分和を列挙する前に、幅を使い切る候補を先の組から試す。
  // 最初に上限へ届いたものは同点でも優先される。探索回数と再帰の深さを制限し、見つからなければ下で厳密に選ぶ。
  if (widths.length >= 14 && widths.length <= 64) {
    let budget = 8192
    const target = Math.floor(available)
    const tryFit = (i: number, total: number): string | null => {
      if (--budget < 0 || Math.round(total) > target) return null
      if (i === widths.length) return Math.round(total) === target ? '' : null
      const [open, closed] = widths[i]
      const expanded = tryFit(i + 1, total + Math.max(0, open - closed))
      if (expanded !== null) return '1' + expanded
      if (open === closed) return null
      const folded = tryFit(i + 1, total + Math.max(0, closed - open))
      return folded === null ? null : '0' + folded
    }
    const first = tryFit(0, min)
    if (first !== null) return first
  }

  // 残りの組を最小幅にした合計を持つ。同じ合計に至る選択は先の1通りで十分。
  let states = new Map<number, string>([[min, '']])
  for (const [open, closed] of widths) {
    const narrow = Math.min(open, closed)
    const next = new Map<number, string>()
    // 全候補で共通の差分を使い、合計の小数は残す。同じ合計なら先に試す「開く」を優先。
    const more = open - narrow, less = closed - narrow
    states.forEach((prefix, total) => {
      const a = total + more, b = total + less
      if (Math.round(a) <= available && !next.has(a)) next.set(a, prefix + '1')
      if (Math.round(b) <= available && !next.has(b)) next.set(b, prefix + '0')
    })
    states = next
  }
  let best = -Infinity, mode = ''
  states.forEach((bits, width) => {
    if (Math.round(width) > best) { best = Math.round(width); mode = bits }
  })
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

// 素の値を受け取る表。割合の濃淡は主要色（--chart-1）の濃さで示す。dense はカードの中に並べる狭い表（セルの余白を詰める）。
// 並べ替えと選択は状態を持たない: 今の状態を受け取り、押されたことを返す（並べ替えた行を渡すのはアプリ）。
// stickyHead は表の枠を親の高さいっぱいの縦スクロールにし、列見出しを上に残す。depths（各行の深さ）は先頭の列を字下げし、
// stickyHead と一緒に渡すと、スクロールで見ている行の上位の行を見出しの下に積み、配下が流れ切ったら次の上位の行と入れ替える（tableSticky.ts）。
import IconChevronDown from '@tabler/icons-react/dist/esm/icons/IconChevronDown.mjs'
import IconChevronUp from '@tabler/icons-react/dist/esm/icons/IconChevronUp.mjs'
import IconSelector from '@tabler/icons-react/dist/esm/icons/IconSelector.mjs'
import { memo, useCallback, useLayoutEffect, useRef, type CSSProperties, type MouseEvent, type ReactNode, type RefObject } from 'react'

import { useScrollFocus } from './A11y'
import { Checkbox } from './Form'
import { Skeleton } from './Motion'
import { stickyBranches, stickyRows } from './tableSticky'

export interface TableCell { content: ReactNode; ratio?: number }
export type TableColumn = string | { label: string; sortable?: boolean }
export interface TableSort { column: number; dir: 'asc' | 'desc' }
const colLabel = (c: TableColumn) => (typeof c === 'string' ? c : c.label)
const SORT_NAME = { asc: 'ascending', desc: 'descending' } as const

type StuckRow = { top: number; z: number; last: boolean }

/** 積んだ行に付けていた固定用のクラスと CSS 変数を外す */
function clearStuck(row: HTMLTableRowElement) {
  row.classList.remove('stuck', 'stuck-last')
  row.style.removeProperty('--stuck-top')
  row.style.removeProperty('--stuck-z')
}

/** 積んだ行に固定用のクラスと CSS 変数を反映する（変化がない行は DOM を書き換えない） */
function syncStuck(row: HTMLTableRowElement, st: StuckRow, old: StuckRow | undefined, force: boolean) {
  if (force || !old) row.classList.add('stuck')
  if (force || !old || old.last !== st.last) row.classList.toggle('stuck-last', st.last)
  if (force || !old || old.top !== st.top) row.style.setProperty('--stuck-top', `${st.top}px`)
  if (force || !old || old.z !== st.z) row.style.setProperty('--stuck-z', String(st.z))
}

// 行の中身（row）・選択・階層が同じなら描き直さない。表に渡す rows の各行を作り直さないアプリでは、選択や並べ替えの印の更新が行数に比例しなくなる。
const Row = /* @__PURE__ */ memo(function Row({ row, index, rowKey: key, depth: d, selecting, on, onToggle }: { row: TableCell[]; index: number; rowKey?: string; depth?: number; selecting: boolean; on: boolean; onToggle: (key: string) => void }) {
  const name = typeof row[0]?.content === 'string' ? row[0].content : `${index + 1}行目`
  const style = d != null ? ({ '--depth': d } as CSSProperties) : undefined
  const canPick = selecting && key != null
  const cls = [canPick ? 'pick' : '', on ? 'sel' : ''].filter(Boolean).join(' ')
  const onClick = (e: MouseEvent<HTMLTableRowElement>) => {
    if (e.defaultPrevented || e.button) return
    const target = e.target instanceof Element ? e.target : (e.target as Node | null)?.parentElement
    // ポータル（Dialog など）からの React バブルは DOM 上この行の外なので無視する
    if (!target || !e.currentTarget.contains(target)) return
    const hit = target.closest(ROW_INTERACTIVE)
    if (hit && e.currentTarget.contains(hit)) return
    // 行内の文字をドラッグで選んだ直後のクリックでは切り替えない
    const sel = window.getSelection()
    if (sel && !sel.isCollapsed && sel.toString().length > 0 && (e.currentTarget.contains(sel.anchorNode) || e.currentTarget.contains(sel.focusNode))) return
    onToggle(key!)
  }
  return <tr className={cls || undefined} style={style} onClick={canPick ? onClick : undefined}>
    {selecting && <td className="sel-cell"><Checkbox hideLabel label={`${name}を選ぶ`} checked={on} onChange={() => onToggle(key!)} /></td>}
    {row.map((cell, j) => j === 0 ? <th key={j} scope="row">{cell.content}{d != null && <span className="sr-only">（第{d + 1}階層）</span>}</th> : <td key={j} className={cell.ratio == null ? '' : `heat-${Math.min(4, Math.max(0, Math.ceil(cell.ratio * 4)))}`}><span className="num">{cell.content}</span></td>)}
  </tr>
})

/** 階層の表で、見出しの下に積む行をスクロールに同期して DOM へ直接反映する（再描画待ちの 1 フレーム遅れを防ぐ）。depthKey が空なら積まない */
function useStuckRows(ref: RefObject<HTMLDivElement | null>, depthKey: string) {
  const applyRef = useRef<((remeasure: boolean) => void) | null>(null)
  const justMeasured = useRef(false)
  useLayoutEffect(() => {
    const sc = ref.current
    const table = sc?.querySelector('table')
    if (!sc || !table || !depthKey) {
      applyRef.current = null
      return
    }
    const depths = depthKey.split(',').map(Number)
    const branches = stickyBranches(depths)
    // 固定するのはセル。行自体は動かないので、上位の行とその範囲の末尾を直接測れば途中の行高も反映できる。
    const edges: number[] = []
    for (let i = 0; i < depths.length; i++) {
      // 次で深くなる行が親。浅くなる直前か表の最終行が配下の末尾。
      if (depths[i] !== depths[i + 1]) edges.push(i)
    }
    const tops = new Float64Array(depths.length)
    const heights = new Float64Array(depths.length)
    let headHeight: number | undefined
    let prev = new Map<HTMLTableRowElement, StuckRow>()

    const clearAll = () => {
      for (const row of prev.keys()) clearStuck(row)
      prev = new Map()
    }

    const update = (remeasure = false) => {
      const body = table.tBodies[0]
      const head = table.tHead
      if (!body || !head || body.rows.length !== depths.length) {
        clearAll()
        return
      }
      const scrollTop = sc.scrollTop
      if (headHeight === undefined || remeasure) {
        const offset = scrollTop - sc.getBoundingClientRect().top
        for (const i of edges) {
          const rect = body.rows[i].getBoundingClientRect()
          tops[i] = rect.top + offset
          heights[i] = rect.height
        }
        headHeight = head.getBoundingClientRect().height
      }
      const list = stickyRows(branches, tops, heights, scrollTop + headHeight, scrollTop)
      const last = list.length ? list[list.length - 1].i : -1
      const next = new Map<HTMLTableRowElement, StuckRow>()
      for (const r of list) {
        const row = body.rows[r.i]
        if (row) next.set(row, { top: r.top, z: Math.max(1, 10 - (depths[r.i] ?? 0)), last: r.i === last })
      }
      for (const row of prev.keys()) {
        if (!next.has(row)) clearStuck(row)
      }
      for (const [row, st] of next) syncStuck(row, st, prev.get(row), remeasure)
      prev = next
    }

    const onScroll = () => update(false)
    const onResize = () => update(true)
    applyRef.current = update
    update(true)
    justMeasured.current = true
    sc.addEventListener('scroll', onScroll, { passive: true })
    const ro = new ResizeObserver(onResize)
    ro.observe(sc)
    ro.observe(table)
    return () => {
      applyRef.current = null
      sc.removeEventListener('scroll', onScroll)
      ro.disconnect()
      clearAll()
    }
  }, [ref, depthKey])

  // 並べ替えや選択の切り替えで React が描き直した直後は、行のクラス・高さを描画前に反映し直す
  useLayoutEffect(() => {
    if (justMeasured.current) {
      justMeasured.current = false
      return
    }
    applyRef.current?.(true)
  })
}

// 行内の独立した操作（チェックボックス自身・ボタン・リンク・入力欄・開いたポップオーバーなど）では、行クリックで二重・誤って切り替えない
const ROW_INTERACTIVE = 'a[href], button, input, textarea, select, summary, label, [role="button"], [role="link"], [role="checkbox"], [role="radio"], [role="switch"], [role="menuitem"], [role="option"], [role="tab"], [role="slider"], [role="combobox"], [role="menu"], [role="listbox"], [role="dialog"], [contenteditable=""], [contenteditable="true"], .popover-body'

export function DataTable({ label, columns, rows, dense = false, sort, onSort, rowKeys, selected, onSelect, empty, loading = false, stickyHead = false, depths }: { label: string; columns: TableColumn[]; rows: TableCell[][]; dense?: boolean; sort?: TableSort; onSort?: (column: number) => void; rowKeys?: string[]; selected?: string[]; onSelect?: (keys: string[]) => void; empty?: ReactNode; loading?: boolean; stickyHead?: boolean; depths?: number[] }) {
  // 狭い幅で横にスクロールするときは、キーボードでも送れるようにする
  const ref = useRef<HTMLDivElement>(null)
  useScrollFocus(ref, label)
  const selecting = !!(rowKeys && selected && onSelect)
  const picked = new Set(selected)
  const allOn = !!rowKeys?.length && rowKeys.every((k) => picked.has(k))
  const toggle = (key: string) => onSelect?.(picked.has(key) ? selected!.filter((k) => k !== key) : [...selected!, key])
  // 行へは中身の変わらない関数を渡す（選んだ 1 行のために全部の行を描き直さない）
  const latest = useRef(toggle)
  useLayoutEffect(() => { latest.current = toggle })
  const onToggle = useCallback((key: string) => latest.current(key), [])
  const span = columns.length + (selecting ? 1 : 0)
  const stack = stickyHead && !loading && !!depths && depths.length === rows.length
  useStuckRows(ref, stack ? depths.join(',') : '')
  return <div ref={ref} className={`data-table-scroll${stickyHead ? ' sticky' : ''}`}><table className={`data-table${dense ? ' dense' : ''}${selecting ? ' has-select' : ''}`} aria-label={label} aria-busy={loading || undefined}>
    <thead><tr>
      {selecting && <th scope="col" className="sel-cell"><Checkbox hideLabel label="すべて選ぶ" checked={allOn} indeterminate={!allOn && rowKeys!.some((k) => picked.has(k))} onChange={(on) => onSelect!(on ? rowKeys! : [])} /></th>}
      {columns.map((c, i) => {
        const on = sort?.column === i
        if (typeof c === 'string' || !c.sortable || !onSort) return <th key={i} scope="col">{colLabel(c)}</th>
        return <th key={i} scope="col" aria-sort={on ? SORT_NAME[sort!.dir] : 'none'}><button type="button" className={`th-sort${on ? ' on' : ''}`} onClick={() => onSort(i)}>{c.label}{on ? (sort!.dir === 'asc' ? <IconChevronUp size={14} stroke={1.8} aria-hidden="true" /> : <IconChevronDown size={14} stroke={1.8} aria-hidden="true" />) : <IconSelector size={14} stroke={1.8} aria-hidden="true" />}</button></th>
      })}
    </tr></thead>
    <tbody>
      {loading ? <tr><td colSpan={span} className="table-note"><Skeleton variant="compact" /></td></tr>
        : !rows.length && empty ? <tr><td colSpan={span} className="table-note">{empty}</td></tr>
        : rows.map((row, i) => {
          const key = rowKeys?.[i]
          return <Row key={key ?? i} row={row} index={i} rowKey={key} depth={depths?.[i]} selecting={selecting} on={key != null && picked.has(key)} onToggle={onToggle} />
        })}
    </tbody>
  </table></div>
}

// 日付を選ぶ（ボタン ＋ カレンダー）。見た目は styles/components/form.css。値は「2026-09-27」の文字列。
// キーボードは WAI-ARIA の date picker の型: ←→↑↓ で日、Home・End で週の端、PageUp・PageDown で月（Shift で年）、Enter で選ぶ、Esc で閉じる

import { IconCalendar, IconChevronLeft, IconChevronRight } from '@tabler/icons-react'
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { fmtDate, fmtMonth, jstDate } from '../format/date'
import { IconButton, LinkButton } from './Button'
import { Popover } from './Controls'
import { useField } from './Field'
import { reducedMotion, RollingText } from './Motion'
import { addDays, addMonths, clampDate, monthGrid, weekday } from './calendar'

const WEEK = ['日', '月', '火', '水', '木', '金', '土']
const longDate = (iso: string) => `${Number(iso.slice(0, 4))}年${Number(iso.slice(5, 7))}月${Number(iso.slice(8))}日 ${WEEK[weekday(iso)]}曜日`

// 月を送ったときの動き: 前の月の日付を写して重ね、前の月は送った向きと逆へ、新しい月は送った向きから表の幅いっぱいにスライドさせる
// （DESIGN.md 6 章の表示位置の移動）。見出しの数字は RollingText で回す。
// 本物の表は作り直さずに動かす（キーで月をまたいだときのフォーカスを保つ）。動きを減らす設定と、animate の無い環境では動かさない
const SLIDE = { duration: 300, easing: 'cubic-bezier(.4,0,.2,1)' }
function slideMonth(wrap: HTMLElement, table: HTMLTableElement, old: HTMLElement, dir: 1 | -1) {
  const body = table.tBodies[0]
  if (reducedMotion() || typeof body?.animate !== 'function') return
  // 送っている途中に次を押したら、前の写しと動きを片づけて、今の月から始め直す（写しを重ねない）
  wrap.querySelectorAll(':scope > .cal-ghost').forEach((e) => e.remove())
  body.getAnimations().forEach((a) => a.cancel())
  old.classList.add('cal-ghost')
  old.setAttribute('aria-hidden', 'true')
  old.setAttribute('inert', '')
  old.removeAttribute('role')
  old.querySelectorAll('[tabindex],[id]').forEach((e) => (e.removeAttribute('tabindex'), e.removeAttribute('id')))
  wrap.classList.add('sliding')
  wrap.append(old)
  const ghost = old.querySelector('tbody')
  body.animate([{ transform: `translateX(${dir * 100}%)` }, { transform: 'none' }], SLIDE)
  const end = () => {
    old.remove()
    if (!wrap.querySelector(':scope > .cal-ghost')) wrap.classList.remove('sliding')
  }
  if (!ghost) return end()
  ghost.animate([{ transform: 'none' }, { transform: `translateX(${-dir * 100}%)` }], { ...SLIDE, fill: 'forwards' }).finished.then(end, end)
}

function Calendar({ value, today: fixedToday, min, max, weekStart, onPick, onClear }: { value: string | null; today?: string; min?: string; max?: string; weekStart: number; onPick: (iso: string) => void; onClear?: () => void }) {
  const today = fixedToday ?? jstDate(new Date())
  const [focus, setFocus] = useState(() => clampDate(value ?? today, min, max))
  const grid = useRef<HTMLTableElement>(null)
  const moved = useRef(false)
  // 開いたときと、キーで日を動かしたときに、その日へフォーカスを移す（前後の月のボタンを押したときは動かさない）
  useEffect(() => {
    if (moved.current) grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus()
  }, [focus])
  useEffect(() => void grid.current?.querySelector<HTMLElement>('[tabindex="0"]')?.focus(), [])
  const out = (iso: string) => (min != null && iso < min) || (max != null && iso > max)
  const pickToday = () => {
    const current = fixedToday ?? jstDate(new Date())
    if (!out(current)) onPick(current)
  }
  const move = (iso: string) => {
    moved.current = true
    setFocus(clampDate(iso, min, max))
  }
  const onKey = (e: KeyboardEvent) => {
    const dow = (weekday(focus) - weekStart + 7) % 7
    const to = e.key === 'ArrowRight' ? addDays(focus, 1) : e.key === 'ArrowLeft' ? addDays(focus, -1) : e.key === 'ArrowDown' ? addDays(focus, 7) : e.key === 'ArrowUp' ? addDays(focus, -7) : e.key === 'Home' ? addDays(focus, -dow) : e.key === 'End' ? addDays(focus, 6 - dow) : e.key === 'PageDown' ? addMonths(focus, e.shiftKey ? 12 : 1) : e.key === 'PageUp' ? addMonths(focus, e.shiftKey ? -12 : -1) : null
    if (to === null) return
    e.preventDefault()
    move(to)
  }
  const ym = focus.slice(0, 7)
  const wrap = useRef<HTMLDivElement>(null)
  const shownYm = useRef(ym)
  // 描いたあとの表の写し。次に月が変わったとき、前の月として重ねる
  const shot = useRef<HTMLElement | null>(null)
  // 描く前に動きを当て、新しい月が一瞬そのまま見えるのを防ぐ
  useLayoutEffect(() => {
    if (shownYm.current !== ym && wrap.current && grid.current && shot.current) slideMonth(wrap.current, grid.current, shot.current, ym > shownYm.current ? 1 : -1)
    shownYm.current = ym
    shot.current = (grid.current?.cloneNode(true) as HTMLElement | undefined) ?? null
  })
  return (
    <div className="cal" role="dialog" aria-label={fmtMonth(ym)}>
      <div className="cal-head">
        <IconButton label="前の月" tip={false} onClick={() => ((moved.current = false), setFocus(clampDate(addMonths(focus, -1), min, max)))}><IconChevronLeft size={16} stroke={1.8} /></IconButton>
        <b className="num" aria-live="polite"><RollingText>{fmtMonth(ym)}</RollingText></b>
        <IconButton label="次の月" tip={false} onClick={() => ((moved.current = false), setFocus(clampDate(addMonths(focus, 1), min, max)))}><IconChevronRight size={16} stroke={1.8} /></IconButton>
      </div>
      <div ref={wrap} className="cal-grid">
      <table ref={grid} role="grid" aria-label={fmtMonth(ym)} onKeyDown={onKey}>
        <thead><tr>{Array.from({ length: 7 }, (_, i) => <th key={i} scope="col" abbr={`${WEEK[(i + weekStart) % 7]}曜日`}>{WEEK[(i + weekStart) % 7]}</th>)}</tr></thead>
        <tbody>
          {Array.from({ length: 6 }, (_, w) => (
            <tr key={w}>
              {monthGrid(ym, weekStart).slice(w * 7, w * 7 + 7).map((iso) => (
                <td key={iso} aria-selected={iso === value}>
                  <button type="button" className={`cal-d num${iso.slice(0, 7) === ym ? '' : ' other'}${iso === value ? ' on' : ''}`} tabIndex={iso === focus ? 0 : -1} disabled={out(iso)} aria-label={longDate(iso)} aria-current={iso === today ? 'date' : undefined} onClick={() => onPick(iso)}>
                    {Number(iso.slice(8))}
                  </button>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      <div className="cal-foot">
        {!out(today) && <LinkButton onClick={pickToday}>今日</LinkButton>}
        {onClear && <LinkButton onClick={onClear}>選択を外す</LinkButton>}
      </div>
    </div>
  )
}

// 日付を確定したときの、日めくりのような動き（見た目と長さは form.css の .cal-sheet）。
// IconCalendar の見出しの線（y=11）より下の紙を写して重ね、その線をとじ目に上へめくって裏返し、薄れて消える。
// 表は塗らず（ボタンの地の色に左右されない）、裏返ったあとだけ薄く塗ってとじ目の上の金具を隠す
function PageFlip({ onEnd }: { onEnd: () => void }) {
  return <path className="cal-sheet" d="M4 11h16v8a2 2 0 0 1 -2 2h-12a2 2 0 0 1 -2 -2z" onAnimationEnd={onEnd} />
}

/** 1 日を選ぶ。min・max で選べる範囲を絞る。clearable で「選択を外す」を出す。weekStart は週の始まり（既定は日曜） */
export function DatePicker({ value, onChange, label, min, max, placeholder = '日付を選ぶ', clearable = false, weekStart = 0, today, disabled = false }: { value: string | null; onChange: (v: string | null) => void; label?: string; min?: string; max?: string; placeholder?: string; clearable?: boolean; weekStart?: number; today?: string; disabled?: boolean }) {
  const f = useField(label)
  const btn = useRef<HTMLButtonElement>(null)
  // 日付を確定するたびに増やし、アイコンの紙を 1 枚めくる（0 はめくっていない）
  const [flip, setFlip] = useState(0)
  const shown = value ? fmtDate(value) : placeholder
  return (
    <Popover
      className="select datepicker"
      trigger={(open, toggle) => (
        <button ref={btn} id={f.id} type="button" disabled={disabled} className={`btn select-btn ${open ? 'on' : ''}`} aria-invalid={f.invalid || undefined} aria-haspopup="dialog" aria-expanded={open} aria-label={`${f.label ?? ''}: ${shown}`} aria-describedby={f.describedBy} onClick={toggle}>
          <IconCalendar className="sel-ico cal-ico" size={15} stroke={1.8} aria-hidden="true">
            {flip > 0 && <PageFlip key={flip} onEnd={() => setFlip(0)} />}
          </IconCalendar>
          <span className="sel-label num">{shown}</span>
        </button>
      )}
    >
      {(close) => {
        const done = (v: string | null) => {
          close()
          btn.current?.focus()
          if (v !== null && !reducedMotion()) setFlip((n) => n + 1)
          if (v !== value) onChange(v)
        }
        return <Calendar value={value} today={today} min={min} max={max} weekStart={weekStart} onPick={done} onClear={clearable && value ? () => done(null) : undefined} />
      }}
    </Popover>
  )
}

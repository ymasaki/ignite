// 日付を選ぶ（ボタン ＋ カレンダー）。見た目は styles/components/form.css。値は「2026-09-27」の文字列。
// キーボードは WAI-ARIA の date picker の型: ←→↑↓ で日、Home・End で週の端、PageUp・PageDown で月（Shift で年）、Enter で選ぶ、Esc で閉じる

import IconCalendar from '@tabler/icons-react/dist/esm/icons/IconCalendar.mjs'
import IconChevronLeft from '@tabler/icons-react/dist/esm/icons/IconChevronLeft.mjs'
import IconChevronRight from '@tabler/icons-react/dist/esm/icons/IconChevronRight.mjs'
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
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
  const ym = focus.slice(0, 7)
  const days = useMemo(() => monthGrid(ym, weekStart).map(iso => ({ iso, label: longDate(iso) })), [ym, weekStart])
  const wrap = useRef<HTMLDivElement>(null)
  const shot = useRef<{ table: HTMLElement; dir: 1 | -1 } | null>(null)
  const move = (iso: string, byKey = true) => {
    const next = clampDate(iso, min, max)
    const month = next.slice(0, 7)
    const table = grid.current
    // 月をまたいで動かす直前だけ写す。開いたときや同じ月のキー操作では別の表を作らない。
    shot.current = month !== ym && table && typeof table.tBodies[0]?.animate === 'function' && !reducedMotion()
      ? { table: table.cloneNode(true) as HTMLElement, dir: month > ym ? 1 : -1 }
      : null
    moved.current = byKey
    setFocus(next)
  }
  const onKey = (e: KeyboardEvent) => {
    const dow = (weekday(focus) - weekStart + 7) % 7
    const to = e.key === 'ArrowRight' ? addDays(focus, 1) : e.key === 'ArrowLeft' ? addDays(focus, -1) : e.key === 'ArrowDown' ? addDays(focus, 7) : e.key === 'ArrowUp' ? addDays(focus, -7) : e.key === 'Home' ? addDays(focus, -dow) : e.key === 'End' ? addDays(focus, 6 - dow) : e.key === 'PageDown' ? addMonths(focus, e.shiftKey ? 12 : 1) : e.key === 'PageUp' ? addMonths(focus, e.shiftKey ? -12 : -1) : null
    if (to === null) return
    e.preventDefault()
    move(to)
  }
  // 新しい月が一瞬静止して見えないように、描画の前に動きを当てる。
  useLayoutEffect(() => {
    const prev = shot.current
    shot.current = null
    if (wrap.current && grid.current && prev) slideMonth(wrap.current, grid.current, prev.table, prev.dir)
  }, [ym])
  return (
    <div className="cal" role="dialog" aria-label={fmtMonth(ym)}>
      <div className="cal-head">
        <IconButton label="前の月" tip={false} onClick={() => move(addMonths(focus, -1), false)}><IconChevronLeft size={16} stroke={1.8} /></IconButton>
        <b className="num" aria-live="polite"><RollingText>{fmtMonth(ym)}</RollingText></b>
        <IconButton label="次の月" tip={false} onClick={() => move(addMonths(focus, 1), false)}><IconChevronRight size={16} stroke={1.8} /></IconButton>
      </div>
      <div ref={wrap} className="cal-grid">
      <table ref={grid} role="grid" aria-label={fmtMonth(ym)} onKeyDown={onKey}>
        <thead><tr>{Array.from({ length: 7 }, (_, i) => <th key={i} scope="col" abbr={`${WEEK[(i + weekStart) % 7]}曜日`}>{WEEK[(i + weekStart) % 7]}</th>)}</tr></thead>
        <tbody>
          {Array.from({ length: 6 }, (_, w) => (
            <tr key={w}>
              {days.slice(w * 7, w * 7 + 7).map(({ iso, label }) => (
                <td key={iso} aria-selected={iso === value}>
                  <button type="button" className={`cal-d num${iso.slice(0, 7) === ym ? '' : ' other'}${iso === value ? ' on' : ''}`} tabIndex={iso === focus ? 0 : -1} disabled={out(iso)} aria-label={label} aria-current={iso === today ? 'date' : undefined} onClick={() => onPick(iso)}>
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

// 日付を確定したときの、日めくりのような動き（DESIGN.md 6 章）。IconCalendar の見出しの線（y=11）をとじ目にして、下の紙を 1 枚めくる。
// 右下の角から反り上がり（ペラリ）、手前に起き上がって幅が広がり、とじ具を越えると奥へ倒れて狭く低くなりながら薄れて消える。
// 遠近と反りは紙の形そのものを変えないと出ないので、SVG の <animate> で形（d）を移す（CSS の d の動きは Safari が動かさない）。
// 紙は上が薄く下が濃い塗りで、反った下端に陰を付ける（色は文字色。ボタンの地の色に左右されない）
const FLIP_S = 0.6
const FLIP_TIMES = '0;.24;.46;.6;.78;1'
const FLIP_SHAPES = /* @__PURE__ */ [
  'M4 11L20 11L20 21C15 21 9 21 4 21Z', // 置いたまま
  'M4 11L20 11L18.6 17.2C15 19.6 9.5 21 4 21Z', // 右下の角が反り上がる
  'M4 11L20 11L20.6 14.2C15.5 14.8 9 16.6 3.6 17.2Z', // 手前へ起き上がり、近づいた下端が広がる
  'M4 11L20 11L21.6 11.6C16 11 8 11.9 2.4 12.3Z', // 真横から見る（いちばん手前）
  'M4 11L20 11L20.2 7C15 6.5 9 7.2 3.9 7.5Z', // とじ具を越えて奥へ倒れる
  'M4 11L20 11L18.8 4.6C14.5 4.3 9.5 4.4 5.2 4.6Z', // 奥で狭く低くなる
].join(';')
function PageFlip({ onEnd }: { onEnd: () => void }) {
  const ref = useRef<SVGPathElement>(null)
  const shade = `cal-shade-${useId().replace(/[^\w-]/g, '')}`
  useEffect(() => {
    const path = ref.current
    if (!path) return
    const anims = [...path.querySelectorAll('animate')]
    // <animate> がない環境（テストの DOM など）では、紙を残さずすぐ片づける
    if (anims.some((a) => typeof a.beginElement !== 'function')) return onEnd()
    // 動き終えたら片づける（React は SVG の endEvent を受けないので直接聞く。届かなくても最後は透明で止まり、次にめくるときに入れ替わる）
    const last = anims[anims.length - 1]
    last.addEventListener('endEvent', onEnd)
    anims.forEach((a) => a.beginElement())
    return () => last.removeEventListener('endEvent', onEnd)
  }, [onEnd])
  const anim = { dur: `${FLIP_S}s`, begin: 'indefinite', fill: 'freeze' as const, keyTimes: FLIP_TIMES }
  return (
    <>
      <defs>
        <linearGradient id={shade} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="currentColor" stopOpacity=".2" />
          <stop offset="1" stopColor="currentColor" />
        </linearGradient>
      </defs>
      <path ref={ref} className="cal-sheet" fill={`url(#${shade})`} fillOpacity="0" d="M4 11L20 11L20 21C15 21 9 21 4 21Z">
        <animate attributeName="d" {...anim} calcMode="spline" keySplines=".45 0 .55 1;.5 0 .9 .6;.2 0 .8 1;.1 .5 .5 1;.2 0 .4 1" values={FLIP_SHAPES} />
        <animate attributeName="fill-opacity" {...anim} values="0;.22;.3;.45;.5;.5" />
        <animate attributeName="opacity" {...anim} keyTimes="0;.74;1" values="1;1;0" />
      </path>
    </>
  )
}

/** 1 日を選ぶ。min・max で選べる範囲を絞る。clearable で「選択を外す」を出す。weekStart は週の始まり（既定は日曜） */
export function DatePicker({ value, onChange, label, min, max, placeholder = '日付を選ぶ', clearable = false, weekStart = 0, today, disabled = false }: { value: string | null; onChange: (v: string | null) => void; label?: string; min?: string; max?: string; placeholder?: string; clearable?: boolean; weekStart?: number; today?: string; disabled?: boolean }) {
  const f = useField(label)
  const btn = useRef<HTMLButtonElement>(null)
  // 日付を確定するたびに増やし、アイコンの紙を 1 枚めくる（0 はめくっていない）
  const [flip, setFlip] = useState(0)
  const flipped = useCallback(() => setFlip(0), [])
  const shown = value ? fmtDate(value) : placeholder
  return (
    <Popover
      className="select datepicker"
      trigger={(open, toggle) => (
        <button ref={btn} id={f.id} type="button" disabled={disabled} className={`btn select-btn ${open ? 'on' : ''}`} aria-invalid={f.invalid || undefined} aria-haspopup="dialog" aria-expanded={open} aria-label={`${f.label ?? ''}: ${shown}`} aria-describedby={f.describedBy} onClick={toggle}>
          <IconCalendar className="sel-ico cal-ico" size={15} stroke={1.8} aria-hidden="true">
            {flip > 0 && <PageFlip key={flip} onEnd={flipped} />}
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

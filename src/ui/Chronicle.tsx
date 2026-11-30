// 年を横の長さに比例させた年表（帯と出来事を自由に置く）。見た目は styles/components/chronicle.css。
// 帯（時代・活動の期間）と出来事（ある年の点）を、年と行（row）で好きな位置に置く。行の割り当てはアプリが決める（重ならないように並べるのはアプリの仕事）。
// 背景には期間の網（eras）と、step 年ごとの目盛りの線を引き、下に年の目盛りを置く。横に長くなるので、スクロール枠に入れて ScrollOverview と組み合わせる。

import type { CSSProperties, ReactNode } from 'react'

/** 帯と出来事の色の段。pri は主要色のベタ、soft は主要色の淡い地、ink は濃い灰、muted は淡い灰 */
export type ChronicleTone = 'pri' | 'soft' | 'ink' | 'muted'

/** 帯（時代・活動の期間） */
export interface ChronicleSpan {
  key: string
  label: string
  /** 始まりと終わりの年（小数で月も表せる） */
  from: number
  to: number
  /** 上から何行目に置くか（0 始まり。小数も可） */
  row: number
  tone?: ChronicleTone
  /** 始まりの前を淡くぼかして伸ばす年（前触れの時期） */
  lead?: number
  /** 終わりの後を点線で伸ばす年（影響が続く時期） */
  tail?: number
  /** 始まりに重ねる丸い画像（URL）またはアイコン */
  image?: string
  icon?: ReactNode
  /** 帯の上に書く年（既定は両端。隣の帯と年が重なるときに片側だけにする）。年表の右端まで続く帯の終わりの年は書かない */
  years?: 'both' | 'from' | 'to' | 'none'
  /** 始まりの年の代わりに書く文字（「1888-」「この頃」など） */
  fromLabel?: string
}

/** 出来事（ある年の点） */
export interface ChronicleEvent {
  key: string
  at: number
  label: string
  row: number
  tone?: ChronicleTone
  /** 年の代わりに書く文字（「この頃」「1888-」など） */
  when?: string
  /** 文字の向き。既定は縦書き（狭い間隔に詰めて並べられる）。横書きは点の右に書く */
  direction?: 'vertical' | 'horizontal'
  /** 縦書きの 1 列の長さ（行の数。既定 6）。超えた分は左へ列を足す */
  length?: number
  /** 点を描かない（帯の上の小さな出来事など） */
  plain?: boolean
}

/** 背景の網（戦争・好景気など、全体に関わる期間） */
export interface ChronicleEra {
  key: string
  label: string
  from: number
  to: number
}

const ROW = 24

/** 年から左端からの位置（px） */
export function chronicleX(year: number, from: number, yearWidth: number): number {
  return Math.round((year - from) * yearWidth * 100) / 100
}

/** 目盛りの年（from 以上 to 以下で step の倍数） */
export function chronicleTicks(from: number, to: number, step: number): number[] {
  const out: number[] = []
  if (step <= 0) return out
  for (let y = Math.ceil(from / step) * step; y <= to; y += step) out.push(y)
  return out
}

/** 目盛りごとの量（その目盛りから次の目盛りの前までにある出来事と、そこで始まる帯の数） */
export function chronicleCounts(ticks: readonly number[], spans: readonly Pick<ChronicleSpan, 'from'>[], events: readonly Pick<ChronicleEvent, 'at'>[]): number[] {
  return ticks.map((t, i) => {
    const next = i + 1 < ticks.length ? ticks[i + 1] : Infinity
    const inside = (y: number) => y >= t && y < next
    return spans.filter((s) => inside(s.from)).length + events.filter((e) => inside(e.at)).length
  })
}

const yearText = (y: number) => String(Math.floor(y))

/**
 * 帯と出来事を年と行で置く年表。幅は (to - from) × yearWidth、高さは rows × 24px ＋目盛り。
 * 目盛りの線に data-scroll-mark（年）と data-scroll-value（その間の量）を付けるので、スクロール枠に入れて ScrollOverview を並べるとそのまま目盛りと棒になる。
 * 読み上げは帯と出来事を年の順に並べた一覧（「1919〜1933年 バウハウス」）
 */
export function Chronicle({ from, to, rows, spans = [], events = [], eras = [], yearWidth = 24, step = 10, label }: {
  from: number
  to: number
  /** 行の数（高さ） */
  rows: number
  spans?: ChronicleSpan[]
  events?: ChronicleEvent[]
  eras?: ChronicleEra[]
  /** 1 年の幅（px。既定 24） */
  yearWidth?: number
  /** 目盛りの間隔（年。既定 10） */
  step?: number
  /** 読み上げの名前（「デザイン史の年表」など） */
  label: string
}) {
  const x = (y: number) => chronicleX(y, from, yearWidth)
  const ticks = chronicleTicks(from, to, step)
  const counts = chronicleCounts(ticks, spans, events)
  const style = { width: x(to), '--chr-h': `${rows * ROW}px` } as CSSProperties
  const order = [
    ...spans.map((s) => ({ at: s.from, key: `s-${s.key}`, text: `${yearText(s.from)}〜${yearText(s.to)}年 ${s.label}` })),
    ...events.map((e) => ({ at: e.at, key: `e-${e.key}`, text: `${e.when ?? `${yearText(e.at)}年`} ${e.label}` })),
  ].sort((a, b) => a.at - b.at)

  return (
    <div className="chronicle" style={style} role="group" aria-label={label}>
      <ul className="sr-only">{order.map((o) => <li key={o.key}>{o.text}</li>)}</ul>
      <div className="chr-plot" aria-hidden="true">
        {eras.map((e) => (
          <div key={e.key} className="chr-era" style={{ left: x(e.from), width: x(e.to) - x(e.from) }}><span>{e.label}</span></div>
        ))}
        {ticks.map((t, i) => (
          <i key={t} className="chr-grid" style={{ left: x(t) }} data-scroll-mark={t} data-scroll-value={counts[i]} />
        ))}
        {spans.map((s) => {
          const tone = s.tone ?? 'pri'
          const top = s.row * ROW
          const years = s.years ?? 'both'
          const badge = !!(s.image || s.icon)
          return (
            <div key={s.key} className={`chr-span ${tone}`} style={{ top }}>
              {s.lead !== undefined && s.lead < s.from && <span className="chr-lead" style={{ left: x(s.lead), width: x(s.from) - x(s.lead) }} />}
              {s.tail !== undefined && s.tail > s.to && <span className="chr-tail" style={{ left: x(s.to), width: x(s.tail) - x(s.to) }} />}
              <span className="chr-bar" style={{ left: x(s.from), width: Math.max(4, x(s.to) - x(s.from)) }}><span>{s.label}</span></span>
              {(years === 'both' || years === 'from') && <span className={`chr-year${badge ? ' after-badge' : ''}`} style={{ left: x(s.from) }}>{s.fromLabel ?? yearText(s.from)}</span>}
              {(years === 'both' || years === 'to') && s.to < to && <span className="chr-year end" style={{ left: x(s.to) }}>{yearText(s.to)}</span>}
              {(s.image || s.icon) && (
                <span className="chr-badge" style={{ left: x(s.from) }}>
                  {s.image ? <img src={s.image} alt="" /> : s.icon}
                </span>
              )}
            </div>
          )
        })}
        {events.map((e) => (
          <div
            key={e.key}
            className={`chr-event ${e.tone ?? 'ink'}${e.direction === 'horizontal' ? ' h' : ''}${e.plain ? ' plain' : ''}`}
            style={{ left: x(e.at), top: e.row * ROW, '--chr-len': `${(e.length ?? 6) * ROW}px` } as CSSProperties}
          >
            <span className="chr-when">{e.when ?? yearText(e.at)}</span>
            {!e.plain && <i className="chr-dot" />}
            <span className="chr-text">{e.label}</span>
          </div>
        ))}
      </div>
      <div className="chr-axis" aria-hidden="true">
        {ticks.map((t) => <span key={t} style={{ left: x(t) }}>{t}</span>)}
      </div>
    </div>
  )
}

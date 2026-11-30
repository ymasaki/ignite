// 年を横の長さに比例させた年表（帯と出来事を自由に置く）。見た目は styles/components/chronicle.css。
// 帯（時代・活動の期間）と出来事（ある年の点）を、年と行（row）で好きな位置に置く。行の割り当てはアプリが決める（重ならないように並べるのはアプリの仕事）。
// 背景には期間の網（eras）と、step 年ごとの目盛りの線を引き、下に年の目盛りを置く。横に長くなるので、スクロール枠に入れて ScrollOverview と組み合わせ、帯の上に ChronicleMap（同じデータの縮図）を重ねる。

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
/** 年表の左右の余白（chronicle.css の .chronicle の padding と同じ） */
const PAD = 24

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

const yearText = (y: number) => String(Math.floor(y))

/**
 * 帯と出来事を年と行で置く年表。幅は (to - from) × yearWidth、高さは rows × 24px ＋目盛り。
 * 目盛りの線に data-scroll-mark（年）を付けるので、スクロール枠に入れて ScrollOverview を並べるとそのまま目盛りになる。帯の上の縮図は ChronicleMap を ScrollOverview の children に渡す。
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
        {ticks.map((t) => (
          <i key={t} className="chr-grid" style={{ left: x(t) }} data-scroll-mark={t} />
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

/**
 * Chronicle の縮図（ミニマップ）。ScrollOverview の children に渡すと、帯の上に同じ帯・出来事・期間の網を縮めて重ねる。
 * 位置は Chronicle の左右の余白まで含めた全体に対する割合なので、ScrollOverview の窓が囲む範囲と本文に見えている範囲が一致する。
 * from・to・rows・yearWidth と spans・events・eras は Chronicle に渡したものと同じにする
 */
export function ChronicleMap({ from, to, rows, spans = [], events = [], eras = [], yearWidth = 24 }: {
  from: number
  to: number
  rows: number
  spans?: ChronicleSpan[]
  events?: ChronicleEvent[]
  eras?: ChronicleEra[]
  yearWidth?: number
}) {
  const total = chronicleX(to, from, yearWidth) + PAD * 2
  const pct = (year: number) => `${((PAD + chronicleX(year, from, yearWidth)) / total) * 100}%`
  const len = (a: number, b: number) => `${(chronicleX(b, from, yearWidth) - chronicleX(a, from, yearWidth)) / total * 100}%`
  // 行は帯の高さに割り振る。帯は行の中ほど、出来事の点は点を描く位置（行の上端から 22px）に置く
  const rowTop = (row: number, offset: number) => `${((row * ROW + offset) / (rows * ROW)) * 100}%`
  return (
    <div className="chr-map">
      {eras.map((e) => <i key={e.key} className="chr-map-era" style={{ left: pct(e.from), width: len(e.from, e.to) }} />)}
      {spans.map((s) => {
        const tone = s.tone ?? 'pri'
        return (
          <span key={s.key} className={`chr-map-span ${tone}`} style={{ top: rowTop(s.row, 12) }}>
            {s.lead !== undefined && s.lead < s.from && <i className="lead" style={{ left: pct(s.lead), width: len(s.lead, s.from) }} />}
            {s.tail !== undefined && s.tail > s.to && <i className="tail" style={{ left: pct(s.to), width: len(s.to, s.tail) }} />}
            <i style={{ left: pct(s.from), width: len(s.from, s.to) }} />
          </span>
        )
      })}
      {events.map((e) => !e.plain && <i key={e.key} className={`chr-map-dot ${e.tone ?? 'ink'}`} style={{ left: pct(e.at), top: rowTop(e.row, 22) }} />)}
    </div>
  )
}

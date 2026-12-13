// 日付・時刻の表記（DESIGN.md 9 章「日付と時刻」）。画面に出す日付はすべてここを通す。
// 日本時間で表し、ゼロ埋めしない。今年の日付は年を省く。

const TZ = 'Asia/Tokyo'

type Parts = { y: number; m: number; d: number; h: number; min: number }

// 書式は作るのが重い（1 回で数十 µs）ので 1 つだけ作って使い回す（一覧で数百件の日付を出すため）
let fmt: Intl.DateTimeFormat | undefined

type MinuteCache = { min?: number; p?: Parts }
// 表示する日時と「今」を交互に読む一覧でも、それぞれ直前の 1 分を使い回す。
const targetMinute: MinuteCache = {}
const currentMinute: MinuteCache = {}

/** ISO 文字列（または Date）を日本時間の年・月・日・時・分に分ける。読めなければ null */
function parts(v: string | Date, cache = targetMinute): Parts | null {
  const date = typeof v === 'string' ? new Date(v) : v
  // 日付だけの「2026-09-27」は UTC の 0 時（日本時間の 9 時）なので、日本時間でも UTC と同じ日付。書式を通さずに分ける
  // （「2026-02-30」のようにあふれた日付も Date が繰り上げた日付になる。書式を通したときと同じ）
  if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && date.getUTCFullYear() >= 1)
    return { y: date.getUTCFullYear(), m: date.getUTCMonth() + 1, d: date.getUTCDate(), h: 9, min: 0 }
  const t = date.getTime()
  if (Number.isNaN(t)) return null
  // 日本時間は UTC との差が時間の単位なので、同じ分の中なら年・月・日・時・分は同じ
  const min = Math.floor(t / 60000)
  if (cache.min === min && cache.p) return cache.p
  fmt ??= new Intl.DateTimeFormat('en-US', { timeZone: TZ, year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' })
  const p = { y: NaN, m: NaN, d: NaN, h: NaN, min: NaN }
  for (const { type, value } of fmt.formatToParts(date)) {
    switch (type) {
      case 'year': p.y = Number(value); break
      case 'month': p.m = Number(value); break
      case 'day': p.d = Number(value); break
      case 'hour': p.h = Number(value); break
      case 'minute': p.min = Number(value); break
    }
  }
  cache.min = min
  cache.p = p
  return p
}

function dateLabel(p: Parts, now: Date): string {
  const thisYear = parts(now, currentMinute)?.y
  return `${p.y === thisYear ? '' : `${p.y}/`}${p.m}/${p.d}`
}

/** 日付: 今年なら「9/27」、それ以外は「2025/9/27」 */
export function fmtDate(v: string | Date, now: Date = new Date()): string {
  const p = parts(v)
  return p ? dateLabel(p, now) : ''
}

/** 日時: 今年なら「9/27 8:03」、それ以外は「2025/9/27 8:03」 */
export function fmtDateTime(v: string | Date, now: Date = new Date()): string {
  const p = parts(v)
  if (!p) return ''
  return `${dateLabel(p, now)} ${p.h}:${String(p.min).padStart(2, '0')}`
}

/** 月（「2026-09」）: 「2026年9月」。月は並べて選ぶことが多いので、年はいつも付ける */
export function fmtMonth(ym: string): string {
  const m = ym.match(/^(\d{4})-(\d{1,2})$/)
  return m ? `${m[1]}年${Number(m[2])}月` : ym
}

/** その時点の状態を表すラベル: 「9/27時点」 */
export const fmtAsOf = (v: string | Date, now: Date = new Date()) => `${fmtDate(v, now)}時点`

/** 日本時間の日付（「2026-09-27」）。同期した時刻（UTC の ISO 文字列）から日付を作るときに使う（先頭 10 文字は UTC の日付で、日本時間の 0〜9 時は前の日になる）。読めなければ空 */
export function jstDate(v: string | Date): string {
  const p = parts(v)
  return p ? `${p.y}-${String(p.m).padStart(2, '0')}-${String(p.d).padStart(2, '0')}` : ''
}

/** 日本時間の今月（「2026-09」） */
export function thisMonth(now: Date = new Date()): string {
  const p = parts(now)!
  return `${p.y}-${String(p.m).padStart(2, '0')}`
}

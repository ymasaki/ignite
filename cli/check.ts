// DESIGN.md の決まりのうち、ソースを読んで機械で確かめられるものを検査する（ignite check）。
// 描いた結果を測るのは監査（@ymasaki/ignite/audit）。ここはソースの書き方を見る。
// どうしても外れる行は、その行に `design-ok: 理由` を書くと検査から外れる（理由は必須。レビューで見る）。
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

export interface ForbiddenWords {
  /** 正規表現の文字列 */
  pattern: string
  flags?: string
  message: string
  /** 検査しないファイル・フォルダ（root からの相対） */
  allow?: string[]
}

/** ignite.config.json。パスはすべて root からの相対で、ファイルかフォルダを書く */
export interface CheckConfig {
  /** 検査するソースのフォルダ */
  source: string[]
  /** 画面（素の要素・インラインの style・長い文言を止める） */
  screens: string[]
  /** アプリの部品（長い文言を止める。素の要素は書いてよい） */
  parts: string[]
  /** 画面の配置と部品の CSS */
  styles: string[]
  /** トークンの定義（色を直接書いてよい） */
  themes: string[]
  /** テスト・ダミーデータなど、検査しないファイル・フォルダ */
  ignore: string[]
  /** アプリの語など、ソースに直書きしない語 */
  forbiddenWords: ForbiddenWords[]
  /** 1 つの文言の上限（全角の文字数） */
  maxText: number
  /** Ignite 自身を検査するとき true（部品の上書き・枠の検査を外す） */
  self: boolean
}

export const DEFAULT_CONFIG: CheckConfig = { source: ['src'], screens: ['src/app', 'src/screens', 'src/pages'], parts: ['src/ui', 'src/components'], styles: ['src/styles'], themes: ['src/styles/theme.css'], ignore: [], forbiddenWords: [], maxText: 32, self: false }

export interface Problem {
  path: string
  line: number
  message: string
}

const FONT_SIZES = [11, 12, 13, 14, 16, 20, 24, 32]
const FONT_WEIGHTS = new Set(['400', '600', '700', 'normal', 'bold', 'inherit'])
const RADII = new Set(['0', '3px', '6px', '8px', '10px', '12px', '14px', '99px', '50%', 'inherit'])
// 素のまま書かない要素と、代わりに使う部品
const RAW_TAGS: Record<string, string> = {
  button: 'Button / IconButton / LinkButton',
  input: 'SearchField / TextField / PasswordField / Checkbox / NumberField',
  select: 'Select / Combobox',
  textarea: 'TextArea',
  h1: 'AppShell / AuthScreen の title',
  h2: 'Section / SubHeading',
  h3: 'Section / SubHeading',
  h4: 'SubHeading',
  h5: 'SubHeading',
  h6: 'SubHeading',
  p: 'Notice / EmptyState / KeyValues / Prose',
  article: 'EntityRow',
  table: 'DataTable',
  a: 'ExternalLink / LinkButton',
}
// DESIGN.md 5 章「画面の骨組みの区切り」のうちメディアクエリに書く値（★ の幅は shellLayout が計算するので書かない）。min-width は区切りの 1px 上も同じ区切り
const BREAK_WIDTHS = new Set([860, 720, 600])
const BREAK_HEIGHTS = new Set([500])
const MEDIA_SIZE = /\((min|max)-(width|height)\s*:\s*(\d+)px\)/g
// Ignite の部品。アプリの CSS でこれらの見た目を上書きしない
const DS_PARTS = /\.(seg|tabs|stepper|select-btn|sel-[\w-]+|btn|icon-btn|chip|tag|badge|kpi(?:-[\w]+)?|erow|er-[\w]+|section-h|subhead|notice|drawer|popover-body|field|sfield|check|linkbtn|crumbs|kv|empty-state|av|section|section-[\w]+|skel|skel-[\w]+|side-foot)(?![\w-])/
// 1.1 以降に足した部品。アプリに同じ名前の独自のクラスがあるかもしれないので、次の major までは注意にとどめる
const NEW_PARTS = /\.(side-status(?:-[\w]+)?|side-account(?:-[\w]+)?|side-ic|collapse-x|check-[\w]+|switch|sw-[\w]+|numfield|nf-[\w]+|form-field|ff-[\w]+|fl-field|fl-[\w-]+|cal|cal-[\w]+|dialog|dlg-[\w]+|toast|toasts|pagination|pg-[\w]+|accordion|ac-[\w]+|steps|st-[\w]+|spinner|progress|cb|cb-[\w]+|code-inline|danger-zone|danger-stripe|danger-head|danger-t|danger-body|danger-row(?:-[\w]+)?|burst-btn|burst-[\w-]+|bell-btn|bell-icon|bell-count|bell-dot)(?![\w-])/
const LOOK_PROPS = /(?<![\w-])(padding(?:-\w+)?|font-size|font-weight|color|background(?:-color)?|border(?:-(?:top|right|bottom|left|color|width))?|width|height|border-radius|box-shadow|opacity)\s*:/g
// AppShell が持つ枠の部品。アプリの CSS はこれらを対象（セレクタの最後の要素）にしない（中身の状態に合わせた規則はよい）
const SHELL_CLASS = /\.(app|app-head|mainwrap|ghead|side|side-handle|side-scrim|pslot|panel)(?![\w-])/
const SHELL_PARTS = new RegExp(SHELL_CLASS.source + /[^\s>+~]*$/.source)
const SIZE_MEDIA_JS = /matchMedia\(\s*['"`][^'"`]*(?:width|height)/
const DATE_FMT = /\bIntl\.DateTimeFormat\b|\.toLocale(?:Date|Time)?String\(/
const OK = /design-ok:\s*[^\s*]/
const COLOR = /#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(/
const JP = /[\u3040-\u30ff\u3400-\u9fff\uff01-\uff5e]/g
const SPACING = /(?<![\w-])(padding(?:-\w+)?|margin(?:-\w+)?|gap|row-gap|column-gap)\s*:\s*([^;}]*)/g
const NARROW_MEDIA = /@media[^{]*\(max-(?:width|height)\s*:[^{]*\{/g

/** コメントを同じ数の改行に置き換える（行番号を保つ） */
const stripBlockComments = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, (m) => '\n'.repeat(m.split('\n').length - 1))
// 入れ子の @media では規則の位置が後戻りする。先頭から数え直さず、必要になったときだけ改行位置を記録する。
function lineNumbers(body: string) {
  let breaks: number[] | undefined
  return (offset: number) => {
    if (!breaks) {
      breaks = []
      for (let i = body.indexOf('\n'); i >= 0; i = body.indexOf('\n', i + 1)) breaks.push(i)
    }
    let lo = 0, hi = breaks.length
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2)
      if (breaks[mid] < offset) lo = mid + 1
      else hi = mid
    }
    return lo + 1
  }
}
const okAt = (raw: string[], line: number) => OK.test(raw[line - 1] ?? '')

// 1 ファイルを検査している間だけ前処理の結果を共有する。design-ok は原文で、
// CSS の位置はコメントを除いた本文で調べる。単独の検査には従来どおり文字列を渡せる。
class Source {
  readonly raw: string[]
  readonly body: string
  readonly lines: string[]
  readonly lineAt: (offset: number) => number
  private codeLines?: string[]

  constructor(text: string) {
    this.raw = text.split('\n')
    this.body = stripBlockComments(text)
    this.lines = this.body === text ? this.raw : this.body.split('\n')
    this.lineAt = lineNumbers(this.body)
  }

  get code() {
    return this.codeLines ??= this.body.includes('//') ? this.lines.map(line => line.replace(/(^|\s)\/\/.*$/, '')) : this.lines
  }
}

const source = (input: string | Source) => typeof input === 'string' ? new Source(input) : input

export function checkCss(file: string, text: string | Source): Problem[] {
  const out: Problem[] = []
  const { raw, lines } = source(text)
  lines.forEach((line, idx) => {
    const i = idx + 1
    if (okAt(raw, i)) return
    // アバター色（.c1〜.c6）だけは色を直接書いてよい（DESIGN.md 2 章）
    if (COLOR.test(line) && !/\.c[1-6]\b/.test(line)) out.push({ path: file, line: i, message: '色を直接書かない。tokens.css（アプリ固有はアプリのテーマ）の変数を使う' })
    // 宣言がない行に繰り返し用の正規表現や列挙子を作らない。
    if (line.includes('font-')) {
      for (const m of line.matchAll(/font-size:\s*([0-9.]+)px/g)) out.push({ path: file, line: i, message: `文字の大きさは px で書かず、目盛りのトークン var(--fs-${m[1]}) で書く（目盛り ${FONT_SIZES.join('/')}）` })
      for (const m of line.matchAll(/font-size:\s*var\(--fs-(\d+)\)/g)) {
        if (!FONT_SIZES.includes(Number(m[1]))) out.push({ path: file, line: i, message: `文字の大きさ --fs-${m[1]} は目盛り ${FONT_SIZES.join('/')} にない` })
      }
      for (const m of line.matchAll(/font-weight:\s*([^;}\s]+)/g)) {
        if (!FONT_WEIGHTS.has(m[1])) out.push({ path: file, line: i, message: `文字の太さ ${m[1]} は 400 / 600 / 700 だけ` })
      }
    }
    if (!line.includes('border-radius:')) return
    for (const m of line.matchAll(/border-radius:\s*([^;}]+)/g)) {
      const bad = m[1].trim().split(/\s+/).filter((v) => !RADII.has(v) && !v.startsWith('var('))
      if (bad.length) out.push({ path: file, line: i, message: `角丸 ${bad.join(' ')} は目盛り（0 / 3 / 6 / 8 / 10 / 12 / 14 / 99px / 50%）にない` })
    }
  })
  return out
}

/** 書体はトークンで選ぶ（DESIGN.md 3 章）。既存の書き方を止めないよう注意にとどめる */
export function checkFontFamily(file: string, text: string | Source): Problem[] {
  const out: Problem[] = []
  const { raw, lines } = source(text)
  lines.forEach((line, idx) => {
    if (okAt(raw, idx + 1)) return
    for (const m of line.matchAll(/(?<![\w-])font-family:\s*([^;}]+)/g)) {
      if (!/^(?:var\(--font(?:-num|-code)?\)|inherit)\s*(?:!important)?\s*$/.test(m[1].trim())) out.push({ path: file, line: idx + 1, message: '書体を直接書かない。var(--font)・var(--font-num)・var(--font-code) を使う' })
    }
  })
  return out
}

/** 書体を読む <link> が index.html にあるか（なくても端末の書体で動くので注意にとどめる。自前で配るときは design-ok: 理由 を書く） */
export function checkFontLink(file: string, text: string): Problem[] {
  return /family=[^"']*M\+PLUS\+1p/.test(text) || OK.test(text) ? [] : [{ path: file, line: 1, message: 'Google Fonts の書体を読んでいない。templates/app/index.html の <link> を <head> に置く（DESIGN.md 3 章）' }]
}

/** @media・matchMedia・useMedia の幅と高さは、区切りの表の値だけ */
export function checkMedia(file: string, text: string | Source): Problem[] {
  const out: Problem[] = []
  const { raw, lines } = source(text)
  const media = file.endsWith('.css') ? lines : raw
  media.forEach((line, idx) => {
    if (!/@media|matchMedia|useMedia/.test(line) || okAt(raw, idx + 1)) return
    for (const [, kind, axis, v] of line.replaceAll(': ', ':').matchAll(MEDIA_SIZE)) {
      const allowed = axis === 'width' ? BREAK_WIDTHS : BREAK_HEIGHTS
      const n = kind === 'min' && allowed.has(Number(v) - 1) ? Number(v) - 1 : Number(v)
      if (!allowed.has(n)) out.push({ path: file, line: idx + 1, message: `区切り ${kind}-${axis}:${v}px は DESIGN.md 5 章の表（${[...allowed].join(' / ')}）にない。部品の中はコンテナクエリで、骨組みなら先に表を直す` })
    }
  })
  return out
}

/** 窓の区切りで余白の値を段で変えていないか（DESIGN.md 5 章「外側の余白」）。区切りで変えてよいのは組み方だけ */
export function checkMediaSpacing(file: string, text: string | Source): Problem[] {
  const out: Problem[] = []
  const { raw, body, lineAt } = source(text)
  for (const m of body.matchAll(NARROW_MEDIA)) {
    const open = m.index + m[0].length
    let depth = 1
    let end = open
    while (depth && end < body.length) {
      if (body[end] === '{') depth++
      if (body[end] === '}') depth--
      end++
    }
    const inner = body.slice(open, end - 1)
    for (const r of inner.matchAll(/(?<![^{}])([^{}]+)\{([^{}]*)\}/g)) {
      const bad = [...r[2].matchAll(SPACING)].filter(([, , v]) => /(?<![\w.-])(?!0px)[0-9.]+px/.test(v) && !v.includes('clamp(')).map(([, p]) => p)
      if (!bad.length) continue
      const start = open + r.index + (r[1].length - r[1].trimStart().length)
      const line = lineAt(start)
      if (okAt(raw, line)) continue
      out.push({ path: file, line, message: `区切りで余白（${[...new Set(bad)].sort().join(' ')}）の値を段で変えない。clamp() でなめらかに変える（組み方が変わって現れる部品なら design-ok で理由を書く）` })
    }
  }
  return out
}

// 入れ子の外側は単純な規則として一致しない。長いセレクタの途中から一致を試し直さず、区切りの直後か先頭だけから読む。
const CSS_BLOCK = /(?<![^{}@;])([^{}@;]+)\{([^{}]*)\}/g

/** アプリの CSS が Ignite の部品の見た目（余白・文字・色・枠）を上書きしていないか。幅・位置（配置）はよい */
export function checkOverride(file: string, text: string | Source, parts: RegExp = DS_PARTS): Problem[] {
  const out: Problem[] = []
  const { raw, body, lineAt } = source(text)
  // 組み込みのクラス名は前後の文脈に依存しない。呼び出し元が渡した任意の正規表現はセレクタごとに判定する。
  if ((parts === DS_PARTS || parts === NEW_PARTS) && !parts.test(body)) return out
  for (const m of body.matchAll(CSS_BLOCK)) {
    const [, sel, decl] = m
    const part = sel.match(parts)
    if (!part) continue
    const props = [...decl.matchAll(LOOK_PROPS)].map((p) => p[1])
    if (!props.length) continue
    const line = lineAt(m.index + sel.length - sel.trimStart().length)
    if (okAt(raw, line)) continue
    out.push({ path: file, line, message: `Ignite の部品（${part[0]}）の見た目（${[...new Set(props)].sort().join(' ')}）を上書きしない。Ignite に修飾を足すかアプリの部品を作る` })
  }
  return out
}

/** アプリの CSS が枠の部品そのものの見た目・大きさを書いていないか */
export function checkShellCss(file: string, text: string | Source): Problem[] {
  const out: Problem[] = []
  const { raw, body, lineAt } = source(text)
  if (!SHELL_CLASS.test(body)) return out
  for (const m of body.matchAll(CSS_BLOCK)) {
    if (!SHELL_CLASS.test(m[1])) continue
    const sel = m[1].split(',').map((s) => s.trim()).find((s) => SHELL_PARTS.test(s))
    if (!sel) continue
    const line = lineAt(m.index + m[1].length - m[1].trimStart().length)
    if (!okAt(raw, line)) out.push({ path: file, line, message: `アプリの枠の部品（${sel}）を CSS で書かない。大きさへの対応は AppShell（sizes・shellLayout）で` })
  }
  return out
}

export function checkShellJs(file: string, text: string | Source): Problem[] {
  return source(text).raw.flatMap((line, i) => (SIZE_MEDIA_JS.test(line) && !OK.test(line) ? [{ path: file, line: i + 1, message: '窓の幅・高さを matchMedia で見ない。枠は AppShell、部品の中はコンテナクエリか useFitStep で決める' }] : []))
}

export function checkScreen(file: string, text: string | Source): Problem[] {
  const out: Problem[] = []
  const { raw, code } = source(text)
  code.forEach((line, idx) => {
    const i = idx + 1
    if (okAt(raw, i)) return
    for (const m of line.matchAll(/<([a-z][a-z0-9]*)[\s>/]/g)) {
      if (RAW_TAGS[m[1]]) out.push({ path: file, line: i, message: `<${m[1]}> を画面で直接書かない。${RAW_TAGS[m[1]]} を使う` })
    }
    if (line.includes('style={{')) out.push({ path: file, line: i, message: 'インラインの style を書かない。CSS か部品の props で表す' })
  })
  return out
}

/** 行の中の文言（文字列リテラルと JSX のテキスト） */
function texts(line: string): string[] {
  const found: string[] = []
  for (const m of line.matchAll(/'([^'\\]*(?:\\.[^'\\]*)*)'|"([^"\\]*(?:\\.[^"\\]*)*)"|`([^`]*)`/g)) {
    const value = m[1] || m[2] || m[3]
    if (value) found.push(value)
  }
  for (const m of line.matchAll(/>([^<>{}]+)</g)) found.push(m[1])
  const stripped = line.trim()
  if (stripped && !/[<>{}=;()]/.test(stripped) && stripped.match(JP)) found.push(stripped)
  return found
}

export function checkCopy(file: string, text: string | Source, maxText: number): Problem[] {
  const out: Problem[] = []
  const { raw, code } = source(text)
  code.forEach((line, idx) => {
    if (okAt(raw, idx + 1)) return
    for (const t of texts(line)) {
      const s = t.replace(/\$\{[^}]*\}/g, '')
      const jp = s.match(JP)?.length ?? 0
      const n = jp + Math.floor((s.match(/[A-Za-z0-9]/g)?.length ?? 0) / 2)
      if (jp && n > maxText) out.push({ path: file, line: idx + 1, message: `文言が長すぎる（${n} 字 > ${maxText}）。説明文を書かず、見出し・ラベル・件数・状態だけにする: ${s.trim().slice(0, 24)}…` })
    }
  })
  return out
}

export function checkDate(file: string, text: string | Source): Problem[] {
  const { raw, code } = source(text)
  return code.flatMap((line, i) => (!OK.test(raw[i] ?? '') && DATE_FMT.test(line) ? [{ path: file, line: i + 1, message: '日付を直接整形しない。fmtDate / fmtDateTime / fmtMonth / fmtAsOf を使う（DESIGN.md 9 章）' }] : []))
}

// 部品で置き換えられるブラウザ標準の UI。既存の書き方を止めないよう、次の major までは警告にとどめる（docs/coverage.md）
const NATIVE_UI: [RegExp, string][] = [
  [/(?<![\w.])(?:window\.)?(?:alert|confirm|prompt)\(/, 'alert / confirm / prompt を使わない。ConfirmDialog か toast を使う'],
  [/<dialog[\s>]/, '<dialog> を直接書かない。Dialog を使う'],
  [/<progress[\s>]/, '<progress> を直接書かない。ProgressBar を使う'],
  [/<input[^>]*type=["'](?:checkbox|radio|date|number|range)["']/, 'ブラウザ標準の入力を直接書かない。Checkbox / RadioGroup / DatePicker / NumberField を使う'],
]

/** 部品で置き換えられるブラウザ標準の UI（画面の .tsx） */
export function checkNativeUi(file: string, text: string | Source): Problem[] {
  const { raw, code } = source(text)
  return code.flatMap((line, i) => (OK.test(raw[i] ?? '') ? [] : NATIVE_UI.filter(([re]) => re.test(line)).map(([, message]) => ({ path: file, line: i + 1, message }))))
}

/** 設定のボタンは side の SideNav の直後に置く。foot は線が重なり、畳むと消え、引き出しも閉じない。既存の配置を止めないよう注意にとどめる */
export function checkSideFoot(file: string, text: string | Source): Problem[] {
  const { raw, code } = source(text)
  const out: Problem[] = []
  // 最初の SettingsButton をまだ見ていない foot の深さだけを持つ。
  // 入れ子でも本文を戻らず、同じボタンを含む外側の foot から順に診断する。
  const pending: number[] = []
  let depth = 0
  code.forEach((line, i) => {
    if (!pending.length && !line.includes('foot={')) return
    for (const [token] of line.matchAll(/\bfoot=\{|[{}]|<SettingsButton\b/g)) {
      if (token === 'foot={') pending.push(++depth)
      else if (token === '{') depth++
      else if (token === '}') {
        if (pending.at(-1) === depth) pending.pop()
        depth--
      } else if (pending.length) {
        if (!okAt(raw, i + 1)) {
          for (const _ of pending) out.push({ path: file, line: i + 1, message: 'SettingsButton は foot に入れない。side の SideNav の直後に置き、collapsed を渡して onClick で close() を呼ぶ' })
        }
        pending.length = 0
      }
    }
  })
  return out
}

export function checkWords(file: string, text: string | Source, rule: ForbiddenWords): Problem[] {
  // g・y 付きの RegExp は test のたびに lastIndex が進み、次の行の先頭側を見落とすので外す
  const re = new RegExp(rule.pattern, rule.flags?.replace(/[gy]/g, ''))
  return source(text).raw.flatMap((line, i) => (!OK.test(line) && re.test(line) ? [{ path: file, line: i + 1, message: rule.message }] : []))
}

const within = (file: string, roots: string[]) => roots.some((r) => file === r || file.startsWith(r.replace(/\/$/, '') + '/'))
const isTest = (file: string) => /\.(test|spec|audit|perf)\.tsx?$/.test(file) || file.endsWith('.d.ts')

const eligible = (file: string, config: CheckConfig) =>
  !within(file, config.ignore) && !isTest(file) && /\.(?:css|tsx?)$/.test(file)

export function run(files: Map<string, string>, config: CheckConfig, added?: (file: string) => Set<number>) {
  const names = [...files.keys()].filter((file) => eligible(file, config)).sort()
  return checkEntries(readFiles(names, (file) => files.get(file)!), config, added)
}

/** 入力はパス順。既存の上書きは警告、ステージに追加された行の上書きはエラーにする。 */
function checkEntries(entries: Iterable<[string, string]>, config: CheckConfig, added?: (file: string) => Set<number>) {
  const problems: Problem[] = []
  const warnings: Problem[] = []
  // 大量の診断でも関数の引数の上限に達しないよう順に追加する。
  const append = (to: Problem[], from: Problem[]) => { for (const p of from) to.push(p) }
  for (const [file, input] of entries) {
    const text = new Source(input)
    const css = file.endsWith('.css')
    const code = !css
    const theme = within(file, config.themes)
    append(problems, checkMedia(file, text))
    if (css) append(problems, checkMediaSpacing(file, text))
    if (css && !theme) append(problems, checkCss(file, text))
    if (css && !theme) append(warnings, checkFontFamily(file, text))
    if (css && !config.self) {
      append(problems, checkShellCss(file, text))
      const found = checkOverride(file, text)
      const lines = found.length ? added?.(file) : undefined
      for (const p of found) {
        if (!added || lines?.has(p.line)) problems.push(p)
        else warnings.push(p)
      }
      if (!theme) append(warnings, checkOverride(file, text, NEW_PARTS))
    }
    if (code) {
      if (!config.self) append(problems, checkShellJs(file, text))
      if (!file.endsWith('format/date.ts')) append(problems, checkDate(file, text))
    }
    if (file.endsWith('.tsx')) append(warnings, checkSideFoot(file, text))
    if (file.endsWith('.tsx') && within(file, config.screens)) {
      append(problems, checkScreen(file, text))
      append(problems, checkCopy(file, text, config.maxText))
      append(warnings, checkNativeUi(file, text))
    }
    if (file.endsWith('.tsx') && within(file, config.parts)) append(problems, checkCopy(file, text, config.maxText))
    for (const rule of config.forbiddenWords) {
      if (!within(file, rule.allow ?? [])) append(problems, checkWords(file, text, rule))
    }
  }
  return { problems, warnings }
}

export function loadConfig(root: string): CheckConfig {
  const file = path.join(root, 'ignite.config.json')
  const given = fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<CheckConfig>) : {}
  return { ...DEFAULT_CONFIG, ...given }
}

function walk(root: string, rel: string, out: Set<string>) {
  const full = path.join(root, rel)
  const stat = fs.statSync(full, { throwIfNoEntry: false })
  if (!stat) return
  if (stat.isFile()) { out.add(rel); return }
  for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist') continue
    const name = path.posix.join(rel, entry.name)
    if (entry.isFile()) out.add(name)
    else walk(root, name, out)
  }
}

const git = (root: string, args: string[]) => execFileSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })

function* readFiles(names: string[], read: (name: string) => string): Generator<[string, string]> {
  for (const name of names) yield [name, read(name)]
}

function stagedObjects(root: string, config: CheckConfig) {
  const objects = new Map<string, string>()
  for (const entry of git(root, ['ls-files', '--stage', '-z', '--', ...config.source]).split('\0')) {
    if (!entry) continue
    const tab = entry.indexOf('\t')
    const [, oid, stage] = entry.slice(0, tab).split(' ')
    const name = entry.slice(tab + 1)
    if (stage !== '0') throw new Error(`未解決のファイルがあります: ${name}`)
    objects.set(name, oid)
  }
  return objects
}

/** index のオブジェクトをパス順に読む。通常は1回4 MiBまで、大きなファイルは単独で従来の64 MiBまで読む。 */
function* stagedFiles(root: string, names: string[], objects: Map<string, string>): Generator<[string, string]> {
  if (!names.length) return
  const ids = names.map(name => objects.get(name)!)
  const sizes = execFileSync('git', ['cat-file', '--batch-check=%(objectsize)'], {
    cwd: root, input: ids.join('\n') + '\n', encoding: 'utf8', maxBuffer: 64 * 1024 * 1024,
  }).trimEnd().split('\n').map(Number)
  for (let start = 0; start < names.length;) {
    let end = start, bytes = 0
    do {
      const size = sizes[end]
      if (!Number.isSafeInteger(size) || size < 0 || size > 64 * 1024 * 1024) throw new Error(`ステージ内容を読み取れません: ${names[end]}`)
      bytes += size + ids[end].length + 32
      end++
    } while (end < names.length && bytes + sizes[end] + ids[end].length + 32 <= 4 * 1024 * 1024)
    const data = execFileSync('git', ['cat-file', '--batch'], { cwd: root, input: ids.slice(start, end).join('\n') + '\n', maxBuffer: bytes })
    let offset = 0
    for (let i = start; i < end; i++) {
      const newline = data.indexOf(10, offset)
      if (data.toString('ascii', offset, newline) !== `${ids[i]} blob ${sizes[i]}`) throw new Error(`ステージ内容が一致しません: ${names[i]}`)
      const next = newline + 1 + sizes[i]
      yield [names[i], data.toString('utf8', newline + 1, next)]
      offset = next + 1
    }
    start = end
  }
}

function addedLines(root: string, file: string): Set<number> {
  const lines = new Set<number>()
  for (const m of git(root, ['--literal-pathspecs', 'diff', '--cached', '-U0', '--', file]).matchAll(/^@@ -\S+ \+(\d+)(?:,(\d+))? @@/gm)) {
    const start = Number(m[1])
    for (let i = 0; i < Number(m[2] ?? 1); i++) lines.add(start + i)
  }
  return lines
}

export function main(root: string, argv: string[]): number {
  const staged = argv.includes('--staged')
  const config = loadConfig(root)
  const objects = staged ? stagedObjects(root, config) : undefined
  const paths = new Set<string>()
  if (!staged) config.source.forEach((source) => walk(root, source, paths))
  const files = objects ?? paths
  const names = [...files.keys()].filter((file) => eligible(file, config)).sort()
  const entries = objects ? stagedFiles(root, names, objects) : readFiles(names, (file) => fs.readFileSync(path.join(root, file), 'utf8'))
  const { problems, warnings } = checkEntries(entries, config, staged ? (f) => addedLines(root, f) : undefined)
  const html = path.join(root, 'index.html')
  if (!config.self && !staged && fs.existsSync(html)) warnings.push(...checkFontLink('index.html', fs.readFileSync(html, 'utf8')))
  if (warnings.length) {
    console.log(`[ignite] 注意 ${warnings.length} 件（止めないが直す）`)
    for (const w of warnings) console.log(`  ${w.path}:${w.line}: ${w.message}`)
  }
  for (const p of problems) console.log(`${p.path}:${p.line}: ${p.message}`)
  if (problems.length) {
    console.log(`\n[ignite] ${problems.length} 件。DESIGN.md に合わせて直す（やむを得ない行は \`design-ok: 理由\` を書く）`)
    return 1
  }
  console.log(`[ignite] OK（${files.size} ファイル）`)
  return 0
}

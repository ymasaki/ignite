// コードの字句分け（ui/Code.tsx が使う）。色分けのための軽い分け方で、構文は解釈しない。

export type CodeLanguage = 'plain' | 'ts' | 'json' | 'sql' | 'shell' | 'log'
export type CodeKind = 'comment' | 'string' | 'number' | 'keyword' | 'warn' | 'danger'
/** text と、色分けの種類（なければ地の文字）。wide は全角の字の並びで、半角 2 桁の幅にそろえる */
export interface CodeToken { text: string; kind?: CodeKind; wide?: boolean }

export const CODE_LANGUAGES: Record<CodeLanguage, string> = { plain: 'テキスト', ts: 'TypeScript', json: 'JSON', sql: 'SQL', shell: 'Shell', log: 'ログ' }

// 種類ごとの正規表現。上から順に試す
type Rule = [CodeKind, string]
const RULES = /* @__PURE__ */ tokenRules()
function tokenRules(): Partial<Record<CodeLanguage, { rules: Rule[]; flags?: string }>> {
  const words = (list: string) => list.trim().split(/\s+/).join('|')
  const TS_WORDS = words('as async await break case catch class const continue default else export extends false finally for from function if implements import in instanceof interface let new null of return switch this throw true try type typeof undefined var void while')
  const SQL_WORDS = words('all alter and as asc between by case create delete desc distinct drop else end exists false from group having in index inner insert into is join left like limit not null offset on or order outer primary right select set table then true union update values when where with')
  const STRING = /"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/.source
  const NUMBER = /\b\d[\d_]*(?:\.\d+)?\b/.source
  const C_COMMENT = /\/\*[\s\S]*?\*\//.source

  return {
    ts: { rules: [['comment', `//.*|${C_COMMENT}`], ['string', `${STRING}|\`(?:\\\\.|[^\`\\\\])*\``], ['keyword', `\\b(?:${TS_WORDS})\\b`], ['number', NUMBER]] },
    json: { rules: [['keyword', `"(?:\\\\.|[^"\\\\\\n])*"(?=\\s*:)|\\b(?:true|false|null)\\b`], ['string', STRING], ['number', `-?${NUMBER}`]] },
    sql: { rules: [['comment', `--.*|${C_COMMENT}`], ['string', /'(?:''|[^'\n])*'/.source], ['keyword', `\\b(?:${SQL_WORDS})\\b`], ['number', NUMBER]], flags: 'i' },
    shell: { rules: [['comment', /(?<!\S)#.*|^[$>](?= )/.source], ['string', STRING], ['keyword', /(?<!\S)--?[A-Za-z][\w-]*/.source]] },
    log: { rules: [['comment', /\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:?\d{2})?/.source], ['danger', /\b(?:FATAL|ERROR)\b/.source], ['warn', /\bWARN(?:ING)?\b/.source], ['keyword', /\b(?:INFO|DEBUG)\b/.source], ['string', STRING]] },
  }
}

/** 全角の字（かな・漢字・ハングル・全角の記号）の並び。半角カナ（U+FF61〜）は半角なので除く */
const WIDE_OR_BREAK = /(?:(?![｡-ﾟ])[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}　-ヿ！-｠￠-￦])+|\n/gu

/** コードを行ごとの字句に分ける。末尾の改行は行に数えない。字句をつなげると元の行に戻る */
export function codeLines(code: string, language: CodeLanguage = 'plain'): CodeToken[][] {
  code = code.replace(/\r\n?/g, '\n')
  let end = code.length
  while (end && code[end - 1] === '\n') end--
  code = code.slice(0, end)

  // 字句の中の改行と全角部分を拾って出力へ直接足す。長い1行でも引数や中間配列を増やさない。
  let line: CodeToken[] = []
  const lines = [line]
  const split = new RegExp(WIDE_OR_BREAK)
  const emit = (text: string, kind?: CodeKind) => {
    let start = 0
    let part
    while ((part = split.exec(text))) {
      if (part.index > start) {
        const plain = text.slice(start, part.index)
        line.push(kind ? { text: plain, kind } : { text: plain })
      }
      if (part[0] === '\n') {
        line = []
        lines.push(line)
      } else line.push(kind ? { text: part[0], kind, wide: true } : { text: part[0], wide: true })
      start = split.lastIndex
    }
    if (start < text.length) {
      const plain = text.slice(start)
      line.push(kind ? { text: plain, kind } : { text: plain })
    }
  }

  const set = RULES[language]
  let at = 0
  if (set) {
    // 各規則の内部は非捕捉グループ。選ばれた規則を外側の捕捉番号で判別する。
    const re = new RegExp(set.rules.map(([, src]) => `(${src})`).join('|'), `gm${set.flags ?? ''}`)
    for (const m of code.matchAll(re)) {
      if (!m[0]) continue
      if (m.index > at) emit(code.slice(at, m.index))
      let i = 1
      while (m[i] === undefined) i++
      emit(m[0], set.rules[i - 1][0])
      at = m.index + m[0].length
    }
  }
  if (at < code.length) emit(code.slice(at))
  return lines
}

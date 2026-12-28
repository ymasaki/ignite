// 性能の総合点（score-node.mjs）が新しい Node で 1 種類ずつ動かす処理。引数で種類を選ぶ。
// 測る対象は別名（#src・#cli）で渡されるので、比べる作業ツリーを替えても同じ処理になる。
import { renderToString } from 'react-dom/server'
import { main } from '#cli/check.ts'
import { queryTerms, matchTerms, searchKey } from '#src/format/search.ts'
import { codeLines } from '#src/ui/codeTokens.ts'
import { fitKpiGroups } from '#src/ui/Kpi.tsx'
import { pickSuggestions } from '#src/ui/Search.tsx'
import { squarify } from '#src/ui/squarify.ts'
import { MANY } from './parts/many'

const range = (n: number) => Array.from({ length: n }, (_, i) => i)
const must = (ok: boolean, what: string) => { if (!ok) throw new Error(`結果が違います: ${what}`) }

const JOBS: Record<string, (dir: string) => void> = {
  // 全部品をサーバーで描く
  ssr: () => {
    for (let round = 0; round < 12; round++) {
      for (const [name, part] of Object.entries(MANY)) must(renderToString(<div>{range(4).map((i) => <div key={i}>{part(i, round)}</div>)}</div>).length > 50, name)
    }
  },
  search: () => {
    const items = range(10_000).map((i) => ({ key: String(i), title: `山田太郎 ${i}`, reading: 'やまだたろう' }))
    for (let round = 0; round < 5; round++) {
      const terms = queryTerms('yamada 123')
      must(items.map((p) => searchKey(p.title, p.reading)).filter((key) => matchTerms(key, terms)).length === 20, '絞り込み')
      must(pickSuggestions([{ key: 'a', label: '人', items }], 'yama')[0].count === 10_000, '候補')
    }
  },
  code: () => {
    const code = range(4_000).map((i) => `const 名前${i} = format("表示 ${i}", ${i}); // 色分け`).join('\n')
    for (let round = 0; round < 5; round++) must(codeLines(code, 'ts').length === 4_000, '字句')
  },
  layout: () => {
    const tiles = range(20_000).map((i) => (i * 37 % 997) + 1)
    const groups = range(24).map((i): [number, number] => [135 + (i * 2417 % 7321) / 64, 64 + (i * 733 % 1949) / 64])
    for (let round = 0; round < 5; round++) {
      must(squarify(tiles, (v) => v, 1200, 800).length === tiles.length, 'タイル')
      must(fitKpiGroups(groups, 2, 135 * 24).length === 24, '帯')
    }
  },
  check: (dir) => must(main(dir, []) === 0, '静的検査'),
}
JOBS[process.argv[2]](process.argv[3])

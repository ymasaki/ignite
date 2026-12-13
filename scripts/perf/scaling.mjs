// NODE_ENV=production node --expose-gc scripts/perf/scaling.mjs cli|code|search|kpi|avatar [比較するソースの根]
// 同じスクリプトと依存で比較する。入力の生成・検算・明示GCは時間に含めない。
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { getHeapStatistics } from 'node:v8'
import { pathToFileURL } from 'node:url'
import path from 'node:path'
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'

const base = path.resolve(import.meta.dirname, '../..')
const [kind, src = base] = process.argv.slice(2)
const root = path.resolve(src)
const require = createRequire(import.meta.url)
const { build } = require('esbuild')
if (!global.gc) throw new Error('--expose-gc を指定してください')
const results = []
const median = list => Number(list.sort((a, b) => a - b)[Math.floor(list.length / 2)].toFixed(3))
function measure(label, run, check) {
  check(run())
  check(run())
  const samples = []
  for (let i = 0; i < 7; i++) {
    global.gc()
    const before = getHeapStatistics()
    const cpu = process.cpuUsage()
    const start = performance.now()
    const output = run()
    const elapsed = performance.now() - start
    const { user, system } = process.cpuUsage(cpu)
    const after = getHeapStatistics()
    const delta = after.used_heap_size - before.used_heap_size
    // 処理中の GC で直後のヒープが小さく見えることがある。取得できる環境では確保した総量も示す。
    const allocated = after.total_allocated_bytes - before.total_allocated_bytes
    check(output)
    samples.push({ ms: elapsed, cpuMs: (user + system) / 1000, heapDeltaKiB: delta / 1024,
      ...(Number.isFinite(allocated) && { allocatedKiB: allocated / 1024 }) })
  }
  results.push({ label, ...Object.fromEntries(Object.keys(samples[0]).map(k => [k, median(samples.map(s => s[k]))])) })
}

const dir = mkdtempSync(path.join(tmpdir(), 'ignite-scaling-'))
try {
  symlinkSync(path.join(base, 'node_modules'), path.join(dir, 'node_modules'), 'dir')
  // TSX も同じ依存を使ってビルドし、計測の種類ごとに別プロセスで測る。
  const modules = { cli: 'cli/check.ts', code: 'src/ui/codeTokens.ts', search: 'src/ui/Search.tsx', kpi: 'src/ui/Kpi.tsx', avatar: 'src/ui/Avatar.tsx' }
  if (!Object.hasOwn(modules, kind)) throw new Error(Object.keys(modules).join(' / ') + ' を指定してください')
  const outfile = path.join(dir, 'subject.mjs')
  await build({ stdin: { contents: "export * from './" + modules[kind] + "'; export * from './src/ui/avatarFit.ts'; export * from './src/format/search.ts'", resolveDir: root },
    outfile, bundle: true, format: 'esm', platform: 'node', target: 'node24', jsx: 'automatic', external: ['react', 'react-dom', '@tabler/icons-react'] })
  const api = await import(pathToFileURL(outfile))
  const range = n => Array.from({ length: n }, (_, i) => i)
  if (kind === 'cli') {
    for (const n of [128, 1024]) {
      const css = '@supports (display:grid) { ' + '.part'.repeat(n) + ' { .app {width:32px;} } }'
      measure('入れ子の CSS ' + n, () => api.checkShellCss('src/view.css', css), a => assert.equal(a.length, 1))
    }
    for (const n of [200, 2000]) {
      const foot = range(n).map(i => '<Layout foot={\n <SettingsButton title="項目' + i + '" />\n}/>').join('\n')
      measure('設定 ' + n, () => api.checkSideFoot('src/screens/View.tsx', foot), a => {
        assert.equal(a.length, n)
        assert.equal(a.at(-1).line, 3 * n - 1)
      })
      const screen = range(n).map(i => ' <Button label="表示' + i + '">保存する</Button> // 説明').join('\n')
      const css = range(n).map(i => '.x' + i + ' { padding: var(--gap); color: var(--ink); } /* 例 */').join('\n')
      for (const [file, data] of [['src/screens/View.tsx', screen], ['src/styles/app.css', css]]) {
        const files = new Map([[file, data]])
        measure(file + ' ' + n, () => api.run(files, api.DEFAULT_CONFIG), a => assert.deepEqual(a, { problems: [], warnings: [] }))
      }
    }
  } else if (kind === 'code') {
    for (const n of [40, 2000, 10000]) {
      const code = range(n).map(i => 'const 名前' + i + ' = format("表示 ' + i + '", ' + i + '); // 色分け').join('\n')
      measure('字句 ' + n, () => api.codeLines(code, 'ts'), a => assert.equal(a.length, n))
      console.log(n, createHash('sha256').update(JSON.stringify(api.codeLines(code, 'ts'))).digest('hex'))
    }
  } else if (kind === 'search') {
    for (const n of [100, 10000]) {
      const items = range(n).map(i => ({ key: String(i), title: '山田太郎 ' + i, reading: 'やまだたろう' }))
      const groups = [{ key: 'a', label: '人', items }]
      measure('よみなし ' + n, () => items.map(p => api.searchKey(p.title)), a => assert.equal(a[0], '山田太郎0|'))
      measure('よみあり ' + n, () => items.map(p => api.searchKey(p.title, p.reading)), a => assert.equal(a[0], '山田太郎0やまだたろう|yamadataro'))
      for (const query of ['yama', 'taro', 'sato']) {
        measure(query + ' ' + n, () => api.pickSuggestions(groups, query), a => assert.equal(a[0]?.count ?? 0, query === 'sato' ? 0 : n))
      }
    }
  } else if (kind === 'kpi') {
    for (const n of [4, 8, 16, 24]) {
      const groups = range(n).map(i => [135 + (i * 2417 % 7321) / 64, 64 + (i * 733 % 1949) / 64])
      const run = () => api.fitKpiGroups(groups, 2, 135 * n)
      console.log(n, run())
      measure('帯 ' + n, run, a => assert.equal(a.length, n))
    }
    const at60 = v => Math.round(v * 60) / 60
    const groups = range(18).map(i => [at60(135 + (i * 2417 % 7321) / 64), at60(64 + (i * 733 % 1949) / 64)])
    measure('帯 18（1/60px）', () => api.fitKpiGroups(groups, 2, 135 * 18), a => assert.equal(a, '111101000000100101'))
  } else if (kind === 'avatar') {
    for (const n of [50, 10000]) {
      const items = range(n).map(i => ({ id: String(i) }))
      let calls = 0
      const fit = () => api.fitAvatars(n, 180, 26, rest => { calls++; return 8 + 7 * (String(rest).length + 1) })
      const { shown } = fit()
      console.log({ n, shown, calls })
      measure('顔の幅 ' + n, fit, a => assert.equal(a.shown, shown))
      const { createElement } = require('react')
      const { renderToStaticMarkup } = require('react-dom/server')
      const props = { items, max: shown, activeId: String(n - 1), render: p => p.id, tip: p => p.id, onPick: () => {} }
      measure('選択中の顔 ' + n, () => renderToStaticMarkup(createElement(api.AvatarStack, props)), s => assert.ok(s.includes('aria-current="true"')))
    }
  }
  console.table(results)
  console.log('最大RSS KiB',process.resourceUsage().maxRSS)
} finally { rmSync(dir,{recursive:true,force:true}) }

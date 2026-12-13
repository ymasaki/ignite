// node scripts/perf/startup.mjs [ビルド済みのリポジトリの根]
// 毎回新しい Node で配布物を読み込む。時間は import のみ。RSS はプロセス全体の最大値。
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { gzipSync } from 'node:zlib'
import { build } from 'esbuild'

const cwd = path.resolve(process.argv[2] ?? path.join(import.meta.dirname, '../..'))
const samples = Array.from({ length: 5 }, () => JSON.parse(execFileSync(process.execPath, ['--expose-gc', '--input-type=module', '-e', `
  const start = performance.now(), cpu = process.cpuUsage()
  await import('./dist/index.js')
  const ms = performance.now() - start
  const { user, system } = process.cpuUsage(cpu)
  global.gc()
  console.log(JSON.stringify({ ms, cpuMs: (user + system) / 1000, peakKiB: process.resourceUsage().maxRSS, heapKiB: process.memoryUsage().heapUsed / 1024 }))
`], { cwd, encoding: 'utf8', env: { ...process.env, NODE_ENV: 'production' } })))
const median = key => samples.map(s => s[key]).sort((a, b) => a - b)[2]
console.table(samples)
console.log('中央値', Object.fromEntries(Object.keys(samples[0]).map(key => [key, median(key)])))

// 利用アプリが選んだ機能だけをまとめたときの大きさ。React はアプリと共用する。
const examples = {
  日付: ['fmtDate'],
  ボタン: ['Button'],
  カレンダーと設定: ['DatePicker', 'Accordion', 'SettingsButton'],
  複数の部品: ['Button', 'KpiBand', 'AppShell', 'TreeCard', 'AvatarStack', 'SettingsButton', 'DatePicker', 'LineChart', 'Select', 'TextField', 'ColumnChart', 'DataTable', 'FileDrop', 'Combobox', 'CodeBlock'],
}
for (const [label, names] of Object.entries(examples)) {
  const result = await build({
    stdin: { contents: `export { ${names.join(', ')} } from './dist/index.js'`, resolveDir: cwd },
    bundle: true, format: 'esm', target: 'es2022', external: ['react', 'react-dom'], minify: true, write: false,
  })
  const bytes = result.outputFiles[0].contents
  console.log(label, { bytes: bytes.length, gzip: gzipSync(bytes).length })
}

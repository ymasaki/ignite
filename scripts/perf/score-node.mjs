// 性能の総合点（score.mjs）のうち、ブラウザーを使わない分: 配布の大きさと、Node での読み込み・サーバー描画・データ処理・静的検査。
import { execFile } from 'node:child_process'
import { mkdir, symlink, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'
import { gzipSync } from 'node:zlib'
import { build, transform } from 'esbuild'

const root = path.resolve(import.meta.dirname, '../..')
const REACT = ['react', 'react/jsx-runtime', 'react-dom']
/** 利用アプリが選んだ機能だけをまとめたときの例。React はアプリと共用する */
const EXAMPLES = {
  日付: ['fmtDate'],
  ボタン: ['Button'],
  入力: ['TextField', 'Select', 'DatePicker', 'FormField', 'Checkbox'],
  グラフ: ['LineChart', 'ColumnChart', 'PieChart'],
  枠と表: ['AppShell', 'SideNav', 'DataTable', 'Dialog', 'Toaster'],
  全部: null,
}

export async function measureSize(src) {
  const out = {}
  const entry = path.join(src, 'src/index.ts')
  for (const [label, names] of Object.entries(EXAMPLES)) {
    const result = await build({
      stdin: { contents: names ? `export { ${names.join(', ')} } from ${JSON.stringify(entry)}` : `export * from ${JSON.stringify(entry)}`, resolveDir: src },
      bundle: true, format: 'esm', target: 'es2022', jsx: 'automatic', external: REACT, minify: true, write: false, legalComments: 'none',
    })
    out[`size/js/${label}`] = gzipSync(result.outputFiles[0].contents, { level: 9 }).length
  }
  const css = await build({ entryPoints: [path.join(src, 'src/styles/index.css')], bundle: true, minify: true, write: false })
  out['size/css/全部'] = gzipSync(css.outputFiles[0].contents, { level: 9 }).length
  out['size/css/展開後'] = css.outputFiles[0].contents.length
  return out
}

/** node を新しいプロセスで動かし、終わるまでの命令の数（百万）を読む。GC と最適化の時期がそろうよう、V8 の補助のスレッドは使わない */
async function run(args, cwd) {
  const { stdout: text } = await promisify(execFile)('/bin/sh', ['-c', '/usr/bin/time -l "$@" 2>&1 >/dev/null', 'sh', process.execPath, '--single-threaded', ...args], { cwd, encoding: 'utf8', env: { ...process.env, NODE_ENV: 'production' } })
  const instructions = Number(/(\d+)\s+instructions retired/.exec(text)?.[1]) / 1e6
  const peak = Number(/(\d+)\s+peak memory footprint/.exec(text)?.[1]) / 1024
  if (!Number.isFinite(instructions) || !Number.isFinite(peak)) throw new Error(`命令の数を読めませんでした:\n${text}`)
  return { instructions, peak }
}
/** GC と最適化の時期によるぶれを除くため、命令の数は 5 回の中央値、メモリは最も少ない回を使う */
async function settled(args, cwd) {
  const list = []
  for (let i = 0; i < 5; i++) list.push(await run(args, cwd))
  return { instructions: list.map((r) => r.instructions).sort((a, b) => a - b)[2], peak: Math.min(...list.map((r) => r.peak)) }
}

export async function measureNode(src, dir) {
  await symlink(path.join(root, 'node_modules'), path.join(dir, 'node_modules'), 'dir')
  const lib = path.join(dir, 'lib.mjs')
  const jobs = path.join(dir, 'jobs.mjs')
  const node = { bundle: true, format: 'esm', platform: 'node', target: 'node24', jsx: 'automatic' }
  await Promise.all([
    build({ ...node, entryPoints: [path.join(src, 'src/index.ts')], outfile: lib, external: REACT }),
    build({ ...node, entryPoints: [path.join(import.meta.dirname, 'node-jobs.tsx')], outfile: jobs, external: [...REACT, 'react-dom/server'],
      alias: { '@ymasaki/ignite': path.join(src, 'src/index.ts'), '#src': path.join(src, 'src'), '#cli': path.join(src, 'cli') } }),
  ])
  // 何もしない Node の分を引いて、この処理だけの仕事を比べる
  const idle = await settled(['-e', '0'], dir)
  const out = {}
  const add = async (label, args) => {
    const r = await settled(args, dir)
    out[`node/cpu/${label}`] = r.instructions - idle.instructions
    out[`node/heap/${label}`] = r.peak
  }
  // 検査の対象は固定の見本にする（作業ツリーの中身が変わっても点が動かないように）
  const sample = path.join(dir, 'sample/src')
  await mkdir(path.join(sample, 'styles'), { recursive: true })
  await mkdir(path.join(sample, 'screens'))
  await Promise.all(Array.from({ length: 150 }, (_, i) => i).flatMap((i) => [
    writeFile(path.join(sample, `styles/x${i}.css`), Array.from({ length: 60 }, (_, k) => `.x${i}-${k} { padding: var(--gap); color: var(--ink); } /* 例 */`).join('\n')),
    writeFile(path.join(sample, `screens/View${i}.tsx`), `export const View${i} = () => <>\n${Array.from({ length: 60 }, (_, k) => `  <Button label="表示${k}">保存する</Button>`).join('\n')}\n</>\n`),
  ]))
  await Promise.all([
    add('読み込み', [lib]),
    ...['ssr', 'search', 'code', 'layout'].map((job) => add(job, [jobs, job])),
    add('check', [jobs, 'check', path.join(dir, 'sample')]),
  ])
  return out
}

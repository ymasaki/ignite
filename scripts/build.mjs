// 配布物（dist/）を作る。部品は 1 つの ESM に、CSS は読む順のまま 1 つに、CLI と監査は Node 向けにまとめ、型は tsc で出す。
import { build } from 'esbuild'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { collectNotices, renderNotices, NOTICES_FILE } from './third-party-notices.mjs'

const root = path.resolve(import.meta.dirname, '..')
const dist = path.join(root, 'dist')
fs.rmSync(dist, { recursive: true, force: true })
fs.mkdirSync(dist, { recursive: true })

const builds = []
// 使用するアイコンだけを同梱する。全集の読み込みを避け、CommonJS に変換するアプリでも同じ SVG を描ける。
builds.push(await build({ absWorkingDir: root, metafile: true, entryPoints: [path.join(root, 'src/index.ts')], outfile: path.join(dist, 'index.js'), bundle: true, format: 'esm', jsx: 'automatic', target: 'es2022', external: ['react', 'react/jsx-runtime', 'react-dom'] }))
builds.push(await build({ absWorkingDir: root, metafile: true, entryPoints: [path.join(root, 'audit/index.ts')], outfile: path.join(dist, 'audit.js'), bundle: true, format: 'esm', platform: 'node', target: 'node24', external: ['@playwright/test', '@axe-core/playwright'] }))
builds.push(await build({ absWorkingDir: root, metafile: true, entryPoints: [path.join(root, 'cli/index.ts')], outfile: path.join(dist, 'cli.js'), bundle: true, format: 'esm', platform: 'node', target: 'node24', banner: { js: '#!/usr/bin/env node' } }))
fs.chmodSync(path.join(dist, 'cli.js'), 0o755)
// 外部パッケージのコードを同梱したときだけ、その権利表記を dist に添える。対象はビルドに使った入力から取り出す。
const bundled = builds.flatMap(result => Object.keys(result.metafile.inputs).map(input => path.resolve(root, input)))
const notices = collectNotices(bundled, root)
if (notices.length) fs.writeFileSync(path.join(dist, NOTICES_FILE), renderNotices(notices, '@ymasaki/ignite'))

/** @import の順に中身を展開する（読む順がカスケードの決まりなので、順番を変えない） */
function inline(file) {
  return fs.readFileSync(file, 'utf8').replace(/^@import '([^']+)';$/gm, (_, rel) => inline(path.resolve(path.dirname(file), rel)))
}
fs.writeFileSync(path.join(dist, 'styles.css'), inline(path.join(root, 'src/styles/index.css')))
fs.writeFileSync(path.join(dist, 'tokens.css'), inline(path.join(root, 'src/styles/tokens.css')))

const tsc = path.join(root, 'node_modules/typescript-native/bin/tsc')
execFileSync(process.execPath, [tsc, '-p', path.join(root, 'tsconfig.build.json')], { stdio: 'inherit', cwd: root })

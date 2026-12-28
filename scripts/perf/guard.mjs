// 性能の変更で見た目・読み上げ・操作が変わっていないかを、通信なしで確かめる。
// 使い方: node scripts/perf/guard.mjs [--base 比べるコミットか作業ツリー] [--only look,parts,heavy,e2e] [--variant]
//   look: カタログの全画面を 2 つの幅・配色で開き、画素と読み上げの内容を基準と比べる
//   parts: 部品の見本を並べ、画素と読み上げの内容を基準と比べる
//   heavy: 大量のデータの見本（parts/main.tsx）を開いて操作し、画素と読み上げの内容を基準と比べる（件数が多いときだけ中身を省く変更を見つける）
//   e2e: 部品の操作の確認（parts.e2e.ts）を、ビルド済みのカタログで動かす
// --variant は、別の幅・配色・テーマ・文字の大きさで同じ確認をする（普段の条件だけに合わせた変更を見つける）
// 基準（既定は guard-base.txt のコミット）は、その場でビルドして同じブラウザーで描くので、端末の書体や描画の差は混ざらない。
import { chromium } from '@playwright/test'
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, readdir, rm, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { ACTIONS } from './actions.mjs'
import { buildCatalog, buildParts, routeDist, wait } from './browser.mjs'

const root = path.resolve(import.meta.dirname, '../..')
const PAGES = ['overview', 'setup', 'color', 'type', 'shape', 'motion', 'actions', 'forms', 'navigate', 'marks', 'data', 'feedback', 'charts', 'maps', 'code', 'list', 'pinned', 'header', 'globalheader', 'dashboard', 'settings', 'login', 'responsive']
const NOW = '2026-11-08T12:00:00+09:00'
/** 同時に開くブラウザーの数 */
const LANES = 6
/** 違いが出たときに撮る回数の上限 */
const TAKES = 5
/** 色の成分の差がこれ以下の画素は、なめらかにする処理の誤差として同じとみなす */
const TOLERANCE = 4

function args() {
  const out = { only: ['look', 'parts', 'heavy', 'e2e'], variant: false }
  const list = process.argv.slice(2)
  for (let i = 0; i < list.length; i++) {
    if (list[i] === '--variant') out.variant = true
    else if (list[i] === '--base') out.base = list[++i]
    else if (list[i] === '--only') out.only = list[++i].split(',')
    else throw new Error(`不明な引数: ${list[i]}`)
  }
  return out
}

/** 基準のソースを取り出す。作業ツリーのパスならそのまま使う */
async function baseTree(dir, given) {
  if (given && existsSync(path.join(given, 'src/index.ts'))) return path.resolve(given)
  const ref = given ?? (await readFile(path.join(import.meta.dirname, 'guard-base.txt'), 'utf8')).trim()
  const target = path.join(dir, 'base')
  await mkdir(target)
  // 履歴を持たない場所で動かすときは、元の作業ツリー（with-deps.sh と同じ IGNITE_ORIGIN）から取り出す
  const has = (cwd) => spawnSync('git', ['cat-file', '-e', `${ref}^{commit}`], { cwd, stdio: 'ignore' }).status === 0
  const repo = [root, process.env.IGNITE_ORIGIN].find((cwd) => cwd && has(cwd))
  if (!repo) throw new Error(`基準のコミットがありません: ${ref}`)
  const tar = execFileSync('git', ['archive', ref, 'src', 'catalog', 'cli', 'audit', 'scripts', 'package.json', 'CHANGELOG.md', 'tsconfig.json', 'docs'], { cwd: repo, maxBuffer: 1 << 28 })
  execFileSync('tar', ['x', '-C', target], { input: tar })
  await symlink(path.join(root, 'node_modules'), path.join(target, 'node_modules'), 'dir')
  return target
}

/** 1 つの状態で、画像と読み上げの内容を取る */
async function snapshot(page) {
  await page.evaluate(() => document.fonts.ready)
  let last
  // 測ってから決まる大きさが落ち着くまで待つ
  for (let i = 0; i < 12; i++) {
    const image = await page.screenshot({ animations: 'disabled', caret: 'hide' })
    if (last && image.equals(last)) break
    last = image
    await wait(80)
  }
  return { image: last, aria: await page.locator('body').ariaSnapshot() }
}

async function openPage(browser, dist, options) {
  const context = await browser.newContext({ locale: 'ja-JP', timezoneId: 'Asia/Tokyo', reducedMotion: 'reduce', ...options })
  const base = await routeDist(context, dist)
  const page = await context.newPage()
  await page.clock.setFixedTime(NOW)
  return { context, page, base }
}

/** 版の表示だけは変更のたびに変わるので、比べる前にそろえる */
const plain = (text) => text.replace(/\d+\.\d+\.\d+/g, 'x.y.z')

/** 画像の違う画素の数。比較は計測用の空の画面で行う */
async function differ(tool, a, b) {
  if (a.equals(b)) return 0
  return tool.evaluate(async ([x, y, tolerance]) => {
    const pixels = async (data) => {
      const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob())
      const canvas = new OffscreenCanvas(image.width, image.height)
      const g = canvas.getContext('2d')
      g.drawImage(image, 0, 0)
      return g.getImageData(0, 0, image.width, image.height)
    }
    const [p, q] = [await pixels(x), await pixels(y)]
    if (p.width !== q.width || p.height !== q.height) return Infinity
    let count = 0
    for (let i = 0; i < p.data.length; i += 4) {
      if (Math.max(Math.abs(p.data[i] - q.data[i]), Math.abs(p.data[i + 1] - q.data[i + 1]), Math.abs(p.data[i + 2] - q.data[i + 2])) > tolerance) count++
    }
    return count
  }, [a.toString('base64'), b.toString('base64'), TOLERANCE])
}

/** 前後の撮影のうち、いちばん近い組の違い。一致する組があれば null */
async function closest(tool, before, after) {
  let best = { count: Infinity, detail: '撮れませんでした' }
  for (const want of before) {
    for (const got of after) {
      if (plain(want.aria) !== plain(got.aria)) {
        if (best.count === Infinity) best = { count: Infinity, detail: `読み上げの内容が違います\n${firstDifference(plain(want.aria), plain(got.aria))}` }
        continue
      }
      const count = await differ(tool, want.image, got.image)
      // 版の数字を出す画面では、数字の形の分だけ違ってよい
      if (count <= (/\d+\.\d+\.\d+/.test(want.aria) ? 400 : 12)) return null
      if (count < best.count) best = { count, detail: `${count} 画素が違います` }
    }
  }
  return best.detail
}

/** 前後を同じ手順で開いて比べる */
async function compare(jobs, dists, lanes) {
  const problems = []
  let next = 0
  await Promise.all(Array.from({ length: lanes }, async () => {
    const browser = await chromium.launch({ headless: true })
    try {
      const tool = await browser.newPage()
      while (next < jobs.length) {
        const job = jobs[next++]
        // 斜めの線などのなめらかさは、同じ画面でも描くたびに 2 通りほどに分かれることがある。
        // 違いが出た状態だけ撮り直しを重ね、前後のどの組み合わせも一致しなければ違いとする（本当に変わっていれば何回撮っても一致しない）
        const shots = [new Map(), new Map()]
        let open = null
        for (let take = 0; take < TAKES && (!open || open.size); take++) {
          const taken = await Promise.all(dists.map((dist) => job.run(browser, dist)))
          taken.forEach((result, side) => {
            for (const [name, shot] of Object.entries(result)) if (!open || open.has(name)) shots[side].set(name, [...shots[side].get(name) ?? [], shot])
          })
          const left = new Map()
          for (const name of open?.keys() ?? Object.keys(taken[0])) {
            const detail = await closest(tool, shots[0].get(name), shots[1].get(name) ?? [])
            if (detail) left.set(name, detail)
          }
          open = left
        }
        for (const [name, detail] of open) problems.push(`${job.name} ${name}: ${detail}`)
      }
    } finally {
      await browser.close()
    }
  }))
  return problems
}
function firstDifference(a, b) {
  const [x, y] = [a.split('\n'), b.split('\n')]
  const i = x.findIndex((line, k) => line !== y[k])
  return `  基準: ${x[i] ?? '(なし)'}\n  変更: ${y[i] ?? '(なし)'}`
}

const { base: given, only, variant } = args()
const LOOKS = variant
  ? [{ width: 900, mode: 'dark', extra: '&skin=blue' }, { width: 640, mode: 'light', extra: '&skin=green', text: 'larger' }]
  : [{ width: 1440, mode: 'light', extra: '' }, { width: 400, mode: 'dark', extra: '' }]
const lookJobs = PAGES.flatMap((nav) => LOOKS.map(({ width, mode, extra, text }) => ({
  name: `画面 ${nav}（幅 ${width}・${mode}${extra}）`,
  run: async (browser, dist) => {
    const { context, page, base } = await openPage(browser, dist, { viewport: { width, height: 900 } })
    if (text) await page.addInitScript((value) => localStorage.setItem('ds.assist', JSON.stringify({ text: value })), text)
    await page.goto(`${base}/?nav=${nav}&mode=${mode}${extra}`)
    await page.locator('h1').first().waitFor()
    await wait(300)
    const out = {}
    // 画面の中でいちばん長く送れる枠を、上端・中央・末尾で撮る
    for (const at of [0, 0.5, 1]) {
      await page.evaluate((ratio) => {
        const all = [document.scrollingElement, ...document.querySelectorAll('*')].filter((e) => e.scrollHeight > e.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(e).overflowY))
        const el = all.sort((a, b) => b.scrollHeight - a.scrollHeight)[0]
        if (el) el.scrollTop = (el.scrollHeight - el.clientHeight) * ratio
      }, at)
      await wait(120)
      out[`${at * 100}%`] = await snapshot(page)
    }
    await context.close()
    return out
  },
})))

const partJobs = (names) => Array.from({ length: LANES }, (_, lane) => ({
  name: '部品',
  run: async (browser, dist) => {
    const { context, page, base } = await openPage(browser, dist, { viewport: { width: 1000, height: 800 } })
    const out = {}
    for (const name of names.filter((_, i) => i % LANES === lane)) {
      await page.goto(`${base}/?many=${encodeURIComponent(name)}`)
      await page.waitForFunction(() => window.perfCount)
      await page.evaluate(() => window.perfCount(4))
      if (variant) await page.evaluate(() => { document.documentElement.dataset.mode = 'dark' })
      await wait(250)
      out[name] = await snapshot(page)
      await page.evaluate(() => window.perfStep())
      await page.setViewportSize({ width: 420, height: 800 })
      await wait(200)
      out[`${name}（描き直しと幅 420）`] = await snapshot(page)
      await page.setViewportSize({ width: 1000, height: 800 })
    }
    await context.close()
    return out
  },
}))

/** 大量のデータの見本。操作の終わりの状態まで比べる */
const heavyJobs = Object.keys(ACTIONS).filter((name) => !['live', 'toast', 'focus'].includes(name)).map((name) => ({
  name: '大量データ',
  run: async (browser, dist) => {
    const width = name === 'narrow' ? 400 : variant ? 1100 : 1440
    const { context, page, base } = await openPage(browser, dist, { viewport: { width, height: 900 } })
    await page.goto(`${base}/?case=${name}`)
    await wait(800)
    const out = { [name]: await snapshot(page) }
    for (const [label, action] of Object.entries(ACTIONS[name](page))) {
      if (/待機/.test(label)) continue
      await action()
      await wait(150)
      out[`${name} ${label}`] = await snapshot(page)
    }
    await context.close()
    return out
  },
}))

/** 操作の確認を、ビルド済みのカタログで動かす */
function runE2e(dist, output, extra) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(root, 'node_modules/@playwright/test/cli.js'), 'test', '-c', 'scripts/perf/e2e.config.ts'], {
      cwd: root, stdio: 'inherit', env: { ...process.env, IGNITE_E2E_DIST: dist, IGNITE_E2E_OUTPUT: output, IGNITE_E2E_EXTRA: JSON.stringify(extra) },
    })
    child.on('error', reject)
    child.on('exit', (code) => resolve(code === 0 ? [] : [`操作の確認が失敗しました（${code}）`]))
  })
}

const dir = await mkdtemp(path.join(tmpdir(), 'ignite-guard-'))
const problems = []
try {
  const dist = (name) => path.join(dir, name)
  const compares = only.some((name) => name !== 'e2e')
  const base = compares && await baseTree(dir, given)
  const fixtures = Object.fromEntries(['fixtures', 'sectionParts'].map((name) => [name, path.join(root, `catalog/e2e/${name}.tsx`)]))
  await Promise.all([
    only.includes('look') && buildCatalog(base, dist('look-base')),
    only.includes('look') && buildCatalog(root, dist('look')),
    (only.includes('parts') || only.includes('heavy')) && buildParts(base, dist('parts-base')),
    (only.includes('parts') || only.includes('heavy')) && buildParts(root, dist('parts')),
    only.includes('e2e') && buildCatalog(root, dist('e2e'), fixtures),
  ])
  if (only.includes('look')) problems.push(...await compare(lookJobs, [dist('look-base'), dist('look')], LANES))
  if (only.includes('parts')) {
    const many = await readFile(path.join(import.meta.dirname, 'parts/many.tsx'), 'utf8')
    const names = [...many.slice(many.indexOf('export const MANY')).matchAll(/^ {2}(?:'([^']+)'|(\w+)): \(/gm)].map((m) => m[1] ?? m[2])
    if (names.length < 90) throw new Error(`部品の見本を読めませんでした（${names.length} 件）`)
    problems.push(...await compare(partJobs(names), [dist('parts-base'), dist('parts')], LANES))
  }
  if (only.includes('heavy')) problems.push(...await compare(heavyJobs, [dist('parts-base'), dist('parts')], LANES))
  if (only.includes('e2e')) {
    const files = await readdir(path.join(dist('e2e'), 'assets'))
    // テストはソースのパスで見本を読み込むので、まとめたファイルへ読み替える
    const extra = Object.fromEntries(Object.keys(fixtures).map((name) => {
      if (!files.includes(`${name}.js`)) throw new Error(`見本がありません: ${name}`)
      return [`/e2e/${name}.tsx`, `export * from '/assets/${name}.js'`]
    }))
    problems.push(...await runE2e(dist('e2e'), dist('e2e-output'), extra))
  }
} finally {
  await rm(dir, { recursive: true, force: true })
}
for (const p of problems) console.error(`NG ${p}`)
if (problems.length) process.exitCode = 1
else console.log(`ok: 見た目・読み上げ・操作は基準と同じです（${only.join('・')}）`)

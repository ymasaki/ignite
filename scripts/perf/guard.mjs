// 性能の変更で見た目・読み上げ・操作が変わっていないかを、通信なしで確かめる。
// 使い方: node scripts/perf/guard.mjs [--base 比べるコミットか作業ツリー] [--only look,parts,heavy,e2e] [--variant]
//   look: カタログの全画面を 2 つの幅・配色で開き、画素と読み上げの内容を基準と比べる
//   parts: 部品の見本を並べ、画素と読み上げの内容を基準と比べる
//   heavy: 大量のデータの見本（parts/main.tsx）を開いて操作し、画素と読み上げの内容を基準と比べる（件数が多いときだけ中身を省く変更を見つける）
//   e2e: 部品の操作の確認（parts.e2e.ts）を、ビルド済みのカタログで動かす
// --variant は、別の幅・配色・テーマ・文字の大きさで同じ確認をする（普段の条件だけに合わせた変更を見つける）
// 基準（既定は guard-base.txt のコミット）は、その場でビルドして同じブラウザーで描くので、端末の書体や描画の差は混ざらない。
import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { existsSync, rmSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, readdir, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { ACTIONS } from './actions.mjs'
import { browserPool, buildCatalog, buildParts, routeDist, wait, warmInput } from './browser.mjs'
import { deadline, limit, retry, stopOnSignal } from './limit.mjs'

const root = path.resolve(import.meta.dirname, '../..')
const PAGES = ['overview', 'setup', 'color', 'type', 'shape', 'motion', 'actions', 'forms', 'navigate', 'marks', 'data', 'feedback', 'charts', 'maps', 'code', 'list', 'pinned', 'header', 'globalheader', 'dashboard', 'settings', 'login', 'responsive']
const NOW = '2026-11-08T12:00:00+09:00'
/** 同時に開くブラウザーの数 */
const LANES = 8
/** 部品の見本を分ける数。1 組が JOB_LIMIT に十分収まる大きさにする */
const GROUPS = 12
/** 1 つの仕事（前後を開いて比べる）と、全体の時間の上限。混んだ端末でも 1 つの仕事は 40 秒ほどで終わる */
const JOB_LIMIT = 180_000
const TOTAL_LIMIT = 15 * 60_000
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
  const tar = execFileSync('git', ['archive', ref, 'src', 'catalog', 'cli', 'audit', 'scripts', 'package.json', 'CHANGELOG.md', 'tsconfig.json', 'docs'], { cwd: repo, maxBuffer: 1 << 28, timeout: 60_000 })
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

/** 仕事ごとに新しい画面を開く。組（context）は take が使い回すので、閉じる前に保存データを消す */
async function openPage(take, dist, { viewport }) {
  const { context, base } = await take(dist)
  const page = await context.newPage()
  await page.setViewportSize(viewport)
  await page.clock.setFixedTime(NOW)
  return {
    page, base,
    close: async () => {
      await page.evaluate(() => { localStorage.clear(); sessionStorage.clear() })
      await page.close()
    },
  }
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

/** 1 つの仕事を前後で行い、違いを返す */
async function compareJob(take, tool, job, renew) {
  // 斜めの線などのなめらかさは、同じ画面でも 2 通りほどに分かれ、同じブラウザーでは同じ側に偏ることがある。撮り直しは新しいブラウザーで行う。
  // 違いが出た状態だけ撮り直しを重ね、前後のどの組み合わせも一致しなければ違いとする（本当に変わっていれば何回撮っても一致しない）
  const shots = [new Map(), new Map()]
  let open = null
  for (let round = 0; round < TAKES && (!open || open.size); round++) {
    if (round) renew()
    const taken = await Promise.all(job.dists.map((dist) => job.run(take, dist)))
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
  return [...open].map(([name, detail]) => `${job.name} ${name}: ${detail}`)
}

/** 全部の仕事を並べて進める。返らない仕事はブラウザーごと捨ててやり直す */
async function compare(jobs, running) {
  const problems = []
  const pool = browserPool(4)
  let next = 0
  await Promise.all(Array.from({ length: Math.min(LANES, jobs.length) }, async () => {
    // 1 つのブラウザーに組は 1 つなので、配る中身ごとに 1 つずつ持ち、違いのない間は次の仕事でも使う
    const opened = new Map()
    const drop = (keep = []) => {
      for (const [key, browser] of opened) {
        if (keep.includes(key)) continue
        browser.then((x) => x.browser.close()).catch(() => {})
        opened.delete(key)
      }
    }
    const take = (key) => {
      if (!opened.has(key)) {
        opened.set(key, pool.take().then(async (browser) => {
          const context = await browser.newContext({ locale: 'ja-JP', timezoneId: 'Asia/Tokyo', reducedMotion: 'reduce' })
          // 画素を比べる画面だけは、何も配らない
          const page = await context.newPage()
          if (key === 'tool') return { browser, page }
          await warmInput(page)
          return { browser, context, base: await routeDist(context, key) }
        }))
      }
      return opened.get(key)
    }
    while (next < jobs.length) {
      const job = jobs[next++]
      running.add(job.name)
      drop(['tool', ...job.dists])
      let again = false
      try {
        problems.push(...await retry(job.name, JOB_LIMIT, async () => {
          if (again) drop()
          again = true
          return compareJob(take, (await take('tool')).page, job, () => drop(['tool']))
        }))
      } catch (e) {
        problems.push(e.message.startsWith(job.name) ? e.message : `${job.name}: ${e.message}`)
        drop()
      }
      running.delete(job.name)
    }
    drop()
  }))
  await pool.close()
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
  run: async (take, dist) => {
    const { page, base, close } = await openPage(take, dist, { viewport: { width, height: 900 } })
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
    await close()
    return out
  },
})))

const partJobs = (names) => Array.from({ length: GROUPS }, (_, lane) => ({
  name: `部品 ${lane + 1} 組目`,
  run: async (take, dist) => {
    const { page, base, close } = await openPage(take, dist, { viewport: { width: 1000, height: 800 } })
    const out = {}
    for (const name of names.filter((_, i) => i % GROUPS === lane)) {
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
    await close()
    return out
  },
}))

/** 大量のデータの見本。操作の終わりの状態まで比べる */
const heavyJobs = Object.keys(ACTIONS).filter((name) => !['live', 'toast', 'focus'].includes(name)).map((name) => ({
  name: '大量データ',
  run: async (take, dist) => {
    const width = name === 'narrow' ? 400 : variant ? 1100 : 1440
    const { page, base, close } = await openPage(take, dist, { viewport: { width, height: 900 } })
    await page.goto(`${base}/?case=${name}`)
    await wait(800)
    const out = { [name]: await snapshot(page) }
    for (const [label, action] of Object.entries(ACTIONS[name](page))) {
      if (/待機/.test(label)) continue
      await action()
      await wait(150)
      out[`${name} ${label}`] = await snapshot(page)
    }
    await close()
    return out
  },
}))

/** 操作の確認を、ビルド済みのカタログで動かす */
function runE2e(dist, output, extra) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(root, 'node_modules/@playwright/test/cli.js'), 'test', '-c', 'scripts/perf/e2e.config.ts'], {
      cwd: root, stdio: 'inherit', timeout: TOTAL_LIMIT - 60_000, env: { ...process.env, IGNITE_E2E_DIST: dist, IGNITE_E2E_OUTPUT: output, IGNITE_E2E_EXTRA: JSON.stringify(extra) },
    })
    child.on('error', reject)
    child.on('exit', (code) => resolve(code === 0 ? [] : [`操作の確認が失敗しました（${code}）`]))
  })
}

stopOnSignal()
const dir = await mkdtemp(path.join(tmpdir(), 'ignite-guard-'))
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
const began = Date.now()
const running = new Set()
const report = (text) => console.log(`${((Date.now() - began) / 1000).toFixed(0).padStart(4)} 秒 ${text}`)
/** 工程の始まりと終わりを出す。止まったときに、どこまで進んだかを出力から読めるようにする */
async function stage(name, work) {
  running.add(name)
  const result = await work()
  running.delete(name)
  report(`${name}が終わりました`)
  return result
}
const release = deadline(TOTAL_LIMIT, () => `進行中 ${[...running].join('、')}`)
const dist = (name) => path.join(dir, name)
const compares = only.some((name) => name !== 'e2e')
const samples = only.includes('parts') || only.includes('heavy')
const fixtures = Object.fromEntries(['fixtures', 'sectionParts'].map((name) => [name, path.join(root, `catalog/e2e/${name}.tsx`)]))
await stage('ビルド', () => limit('ビルド', JOB_LIMIT, async () => {
  const base = compares && await baseTree(dir, given)
  await Promise.all([
    only.includes('look') && buildCatalog(base, dist('look-base')),
    only.includes('look') && buildCatalog(root, dist('look')),
    samples && buildParts(base, dist('parts-base')),
    samples && buildParts(root, dist('parts')),
    only.includes('e2e') && buildCatalog(root, dist('e2e'), fixtures),
  ])
}))
const jobs = []
const add = (list, name) => jobs.push(...list.map((job) => ({ ...job, dists: [dist(`${name}-base`), dist(name)] })))
if (only.includes('look')) add(lookJobs, 'look')
if (only.includes('parts')) {
  const many = await readFile(path.join(import.meta.dirname, 'parts/many.tsx'), 'utf8')
  const names = [...many.slice(many.indexOf('export const MANY')).matchAll(/^ {2}(?:'([^']+)'|(\w+)): \(/gm)].map((m) => m[1] ?? m[2])
  if (names.length < 90) throw new Error(`部品の見本を読めませんでした（${names.length} 件）`)
  add(partJobs(names), 'parts')
}
if (only.includes('heavy')) add(heavyJobs, 'parts')
const problems = (await Promise.all([
  jobs.length ? stage(`見た目と読み上げの比較（${jobs.length} 組）`, () => compare(jobs, running)) : [],
  only.includes('e2e') ? stage('操作の確認', async () => {
    const files = await readdir(path.join(dist('e2e'), 'assets'))
    // テストはソースのパスで見本を読み込むので、まとめたファイルへ読み替える
    const extra = Object.fromEntries(Object.keys(fixtures).map((name) => {
      if (!files.includes(`${name}.js`)) throw new Error(`見本がありません: ${name}`)
      return [`/e2e/${name}.tsx`, `export * from '/assets/${name}.js'`]
    }))
    return runE2e(dist('e2e'), dist('e2e-output'), extra)
  }) : [],
])).flat()
release()
for (const p of problems) console.error(`NG ${p}`)
if (!problems.length) console.log(`ok: 見た目・読み上げ・操作は基準と同じです（${only.join('・')}）`)
// 捨てたブラウザーの後始末を待たない
process.exit(problems.length ? 1 : 0)

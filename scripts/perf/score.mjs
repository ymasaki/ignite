// 性能の総合点。小さいほど良く、基準（baseline.json）と同じなら 100。最後の行に {"score": 数} を出す。
// 使い方: node scripts/perf/score.mjs [--suite parts,many,catalog,size,node] [--src 作業ツリー] [--jobs 6] [--out 結果.json] [--save]
// 時間ではなく命令の数・GC 後のヒープ・配布の大きさで比べるので、ほかの作業で端末が混んでいても 1% 前後の差を見分けられる。
// 画面は通信を使わずに渡す。--save はこの端末の値を基準として baseline.json に書く（全種類を測ったときだけ）。
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { ACTIONS, theme, widths } from './actions.mjs'
import { browserPool, buildCatalog, buildParts, openMetrics, routeDist, wait, warmInput } from './browser.mjs'
import { deadline, limit, retry, stopOnSignal } from './limit.mjs'
import { openCpu, browserInstructions } from './cpu.mjs'
import { measureNode, measureSize } from './score-node.mjs'
import { total } from './score-total.mjs'

const root = path.resolve(import.meta.dirname, '../..')
const BASELINE = path.join(import.meta.dirname, 'baseline.json')
const SUITES = ['parts', 'many', 'catalog', 'size', 'node']
/** 1 つの項目を測る回数。基準を書くときは、基準そのもののぶれを抑えるために増やす */
const RUNS = 3
const SAVE_RUNS = 9
/** 先に起動しておくブラウザーの数。隔離の中では起動に 5〜20 秒待つが、その間 CPU はほとんど使わない */
const SPARE = 16
/** 同じ部品を並べる数 */
const COUNT = 60
/** 残り方だけを見る見本は、点数ではなく回帰テストと parts.mjs で見る */
const SKIP = new Set(['live', 'toast', 'focus'])
/** 1 つの画面と、全体の時間の上限 */
const PAGE_LIMIT = 240_000
const TOTAL_LIMIT = 18 * 60_000
const PAGES = ['overview', 'charts', 'maps', 'data', 'forms', 'motion', 'dashboard', 'pinned']

function args() {
  const out = { suites: SUITES, src: root, jobs: 6, save: false }
  const list = process.argv.slice(2)
  for (let i = 0; i < list.length; i++) {
    const key = list[i]
    if (key === '--save') out.save = true
    else if (key === '--suite') out.suites = list[++i].split(',')
    else if (key === '--src') out.src = path.resolve(list[++i])
    else if (key === '--jobs') out.jobs = Number(list[++i])
    else if (key === '--out') out.out = path.resolve(list[++i])
    else throw new Error(`不明な引数: ${key}`)
  }
  if (out.suites.some((s) => !SUITES.includes(s))) throw new Error(`--suite は ${SUITES.join(' / ')} から選んでください`)
  if (!Number.isSafeInteger(out.jobs) || out.jobs < 1) throw new Error('--jobs は正の整数で指定してください')
  if (out.save && out.suites.length !== SUITES.length) throw new Error('基準は全種類を測って書いてください')
  return out
}

/** 1 つの画面を開き、区切りごとの命令の数を記録する道具を渡す */
const withPage = (cpu, dist, viewport, run) => retry('計測の画面', PAGE_LIMIT, () => openPage(cpu, dist, viewport, run))
async function openPage(cpu, dist, viewport, run) {
  const browser = await browsers.take()
  // 返らなくなった画面は、時間の上限を過ぎたところで閉じる（やり直しは新しいブラウザーで始まる）
  const stop = setTimeout(() => browser.close().catch(() => {}), PAGE_LIMIT)
  try {
    const instructions = await browserInstructions(browser, cpu)
    const context = await browser.newContext({ viewport, locale: 'ja-JP', timezoneId: 'Asia/Tokyo', reducedMotion: 'no-preference' })
    const base = await routeDist(context, dist, { '/blank': '' })
    const page = await context.newPage()
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    const { read } = await openMetrics(context, page)
    // 先に空の画面を開き、描画プロセスの起動の分を測る範囲から外す
    await page.goto(`${base}/blank`)
    await warmInput(page)
    let last = await instructions()
    /** 前の区切りからの命令の数（百万） */
    const lap = async () => {
      const now = await instructions()
      const value = (now - last) / 1e6
      last = now
      return value
    }
    const result = await run({ page, base, read, lap })
    if (errors.length) throw new Error(errors[0])
    return result
  } finally {
    clearTimeout(stop)
    await limit('ブラウザーの終了', 10_000, () => browser.close()).catch(() => {})
  }
}

/** 大量のデータを入れた見本: 開く・操作する・保持するメモリ */
const partJobs = (cpu, dist) => Object.keys(ACTIONS).filter((name) => !SKIP.has(name)).map((name) => () => {
  const viewport = name === 'narrow' ? { width: 400, height: 800 } : { width: 1440, height: 900 }
  return withPage(cpu, dist, viewport, async ({ page, base, read, lap }) => {
    const out = {}
    await page.goto(`${base}/?case=${name}`, { waitUntil: 'load' })
    await wait(1200)
    out[`parts/load/${name}`] = await lap()
    out[`parts/heap/${name}`] = (await read(true)).JSHeapUsedSize / 1024
    await lap()
    for (const [label, action] of Object.entries(ACTIONS[name](page))) {
      await action()
      out[`parts/act/${name}/${label}`] = await lap()
    }
    return out
  })
})

/** 部品ごとに同じ数だけ並べる: 取り付け・親の描き直し・幅の変更・1 個あたりのメモリ */
function manyJobs(cpu, dist, names, lanes) {
  return Array.from({ length: lanes }, (_, lane) => () => withPage(cpu, dist, { width: 1280, height: 900 }, async ({ page, base, read, lap }) => {
    const out = {}
    const set = async (n, ms) => { await page.evaluate((v) => window.perfCount(v), n); await wait(ms) }
    for (const name of names.filter((_, i) => i % lanes === lane)) {
      await page.goto(`${base}/?many=${encodeURIComponent(name)}`, { waitUntil: 'load' })
      await page.waitForFunction(() => window.perfCount)
      await set(1, 200)
      await set(0, 100)
      const empty = (await read(true)).JSHeapUsedSize
      await lap()
      await set(COUNT, 500)
      out[`many/mount/${name}`] = await lap()
      out[`many/heap/${name}`] = Math.max(0.5, ((await read(true)).JSHeapUsedSize - empty) / 1024 / COUNT)
      await lap()
      await page.evaluate(() => window.perfStep())
      await wait(150)
      out[`many/step/${name}`] = await lap()
      await page.setViewportSize({ width: 1100, height: 900 })
      await wait(250)
      out[`many/resize/${name}`] = await lap()
      await page.setViewportSize({ width: 1280, height: 900 })
    }
    return out
  }))
}

/** 実際の画面: 開く・待つ・幅・配色・検索・行き来したあとのメモリ */
const catalogJobs = (cpu, dist) => [...PAGES.map((nav) => () => withPage(cpu, dist, { width: 1440, height: 900 }, async ({ page, base, read, lap }) => {
  const out = {}
  await page.goto(`${base}/?nav=${nav}`, { waitUntil: 'load' })
  await wait(1500)
  out[`catalog/load/${nav}`] = await lap()
  await wait(1000)
  out[`catalog/idle/${nav}`] = await lap()
  out[`catalog/heap/${nav}`] = (await read(true)).JSHeapUsedSize / 1024
  await lap()
  await widths(page, [1180, 700, 420, 1440])()
  out[`catalog/act/${nav}/幅`] = await lap()
  await theme(page)()
  out[`catalog/act/${nav}/配色`] = await lap()
  const input = page.getByRole('combobox', { name: '部品を探す', exact: true })
  for (const query of ['c', 'cha', 'chart', '']) {
    await input.fill(query)
    await wait(120)
  }
  out[`catalog/act/${nav}/検索`] = await lap()
  return out
})), () => withPage(cpu, dist, { width: 1440, height: 900 }, async ({ page, base, read, lap }) => {
  await page.goto(`${base}/?nav=overview`, { waitUntil: 'load' })
  const cycle = async () => {
    for (const nav of [...PAGES, 'overview']) {
      await page.evaluate((n) => { history.pushState(null, '', `?nav=${n}`); dispatchEvent(new PopStateEvent('popstate')) }, nav)
      await wait(150)
    }
    await wait(1000)
  }
  await cycle()
  await lap()
  for (let i = 0; i < 4; i++) await cycle()
  return { 'catalog/act/行き来/4周': await lap(), 'catalog/heap/行き来のあと': (await read(true)).JSHeapUsedSize / 1024 }
})]

/**
 * 決まった数だけ並べて動かす。1 回だけの GC やフレームの偏りを除くため runs 回ずつ測り、
 * 命令の数は中央値、メモリは最も少ない回（GC が済んだ状態）を使う
 */
async function pool(jobs, size, runs) {
  const samples = {}
  const queue = Array.from({ length: runs }, () => jobs).flat()
  let next = 0
  await Promise.all(Array.from({ length: size }, async () => {
    while (next < queue.length) {
      for (const [key, value] of Object.entries(await queue[next++]())) (samples[key] ??= []).push(value)
      done++
    }
  }))
  return Object.fromEntries(Object.entries(samples).map(([key, list]) => {
    list.sort((x, y) => x - y)
    return [key, list[key.split('/')[1] === 'heap' ? 0 : Math.floor(list.length / 2)]]
  }))
}

const { suites, src, jobs, out, save } = args()
const has = (name) => suites.includes(name)
stopOnSignal()
const dir = await mkdtemp(path.join(tmpdir(), 'ignite-score-'))
const cpu = openCpu()
const browsers = browserPool(SPARE)
let done = 0
if (!save) deadline(TOTAL_LIMIT, () => `画面の計測 ${done} 件まで済み`)
try {
  const partsDist = path.join(dir, 'parts')
  const catalogDist = path.join(dir, 'catalog')
  await Promise.all([
    (has('parts') || has('many')) && buildParts(src, partsDist),
    has('catalog') && buildCatalog(src, catalogDist),
  ])
  const work = []
  if (has('many')) {
    const names = await withPage(cpu, partsDist, { width: 800, height: 600 }, async ({ page, base }) => {
      await page.goto(`${base}/?many=Tag`)
      await page.waitForFunction(() => window.perfParts)
      return page.evaluate(() => window.perfParts)
    })
    work.push(...manyJobs(cpu, partsDist, names, jobs * 2))
  }
  if (has('parts')) work.push(...partJobs(cpu, partsDist))
  if (has('catalog')) work.push(...catalogJobs(cpu, catalogDist))
  const [metrics, ...rest] = await Promise.all([pool(work, jobs, save ? SAVE_RUNS : RUNS), has('size') && measureSize(src), has('node') && measureNode(src, dir)])
  for (const extra of rest) Object.assign(metrics, extra)

  if (save) await writeFile(BASELINE, `${JSON.stringify(Object.fromEntries(Object.keys(metrics).sort().map((k) => [k, Number(metrics[k].toPrecision(6))])), null, 1)}\n`)
  const baseline = JSON.parse(await readFile(BASELINE, 'utf8').catch(() => '{}'))
  const result = total(metrics, baseline)
  if (out) await writeFile(out, `${JSON.stringify({ ...result, metrics }, null, 1)}\n`)
  for (const [group, value] of Object.entries(result.groups)) console.log(`${group.padEnd(14)} ${value.toFixed(2)}`)
  for (const { key, ratio } of result.worse.slice(0, 12)) console.log(`悪化 ${key} ×${ratio.toFixed(3)}`)
  console.log(JSON.stringify({ score: result.score }))
} finally {
  cpu.close()
  browsers.close()
  await rm(dir, { recursive: true, force: true })
}
// 捨てたブラウザーの後始末と、全体の上限のタイマーを待たない
process.exit(0)

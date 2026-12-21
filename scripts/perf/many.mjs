// 同じ部品を多数並べたときの費用を、部品ごとに総当たりで測る（見本は scripts/perf/parts/many.tsx）。
// 使い方: node scripts/perf/many.mjs [--parts Segmented,Tabs] [--count 100] [--jobs 4] [--out 結果.json] [--src 別の作業ツリー]
// 待ちが中心なので、既定では 4 画面を並べて測る（回数は変わらない。時間を比べるときは --jobs 1）。
// 見るのは回数。取り付け・親の描き直しのレイアウトが部品の数に比例していれば、測る処理と書く処理が交互に走っている。
import { chromium } from '@playwright/test'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { buildParts, cost, openMetrics, serve, wait } from './browser.mjs'

function args() {
  const out = { parts: null, count: 100, jobs: 4, src: path.resolve(import.meta.dirname, '../..') }
  const list = process.argv.slice(2)
  for (let i = 0; i < list.length; i += 2) {
    const [key, value] = [list[i], list[i + 1]]
    if (key === '--parts') out.parts = value.split(',')
    else if (key === '--count') out.count = Number(value)
    else if (key === '--jobs') out.jobs = Number(value)
    else if (key === '--out') out.out = path.resolve(value)
    else if (key === '--src') out.src = path.resolve(value)
    else throw new Error(`不明な引数: ${key}`)
  }
  if (![out.count, out.jobs].every((n) => Number.isSafeInteger(n) && n > 0)) throw new Error('個数と並行数は正の整数で指定してください')
  return out
}

async function measure(browser, base, name, count) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: 'ja-JP', timezoneId: 'Asia/Tokyo', reducedMotion: 'no-preference' })
  const page = await context.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const { read } = await openMetrics(context, page)
  const set = async (n, ms) => { await page.evaluate((v) => window.perfCount(v), n); await wait(ms) }
  await page.goto(`${base}/?many=${encodeURIComponent(name)}`, { waitUntil: 'load' })
  await page.waitForFunction(() => window.perfCount)
  // 1 個を出し入れして、最初の 1 回だけの費用（共有の監視・字形の用意）を外す
  await set(1, 400)
  await set(0, 200)
  const empty = await read(true)
  await set(count, 700)
  const mounted = await read()
  const kept = await read(true)
  const elements = await page.evaluate(() => document.querySelectorAll('[data-many] *').length)
  const beforeStep = await read()
  await page.evaluate(() => window.perfStep())
  await wait(300)
  const stepped = await read()
  await wait(500)
  const idle = cost(stepped, await read())
  const beforeResize = await read()
  await page.setViewportSize({ width: 1100, height: 900 })
  await wait(400)
  const resized = cost(beforeResize, await read())
  await set(0, 300)
  const gone = await read(true)
  await context.close()
  if (errors.length) throw new Error(`${name}: ${errors[0]}`)
  return {
    取り付け: cost(empty, mounted), 描き直し: cost(beforeStep, stepped), 待機: idle, 幅の変更: resized,
    要素: elements / count, リスナー: (kept.JSEventListeners - empty.JSEventListeners) / count,
    ヒープKB: (kept.JSHeapUsedSize - empty.JSHeapUsedSize) / 1024 / count,
    残りノード: gone.Nodes - empty.Nodes, 残りリスナー: gone.JSEventListeners - empty.JSEventListeners,
    残りヒープKB: (gone.JSHeapUsedSize - empty.JSHeapUsedSize) / 1024,
  }
}

const { parts, count, jobs, out, src } = args()
const dist = await mkdtemp(path.join(tmpdir(), 'ignite-perf-many-'))
const report = { node: process.version, count, parts: {} }
try {
  await buildParts(src, dist)
  const server = await serve(dist)
  const browser = await chromium.launch({ headless: true })
  try {
    report.chromium = browser.version()
    let names = parts
    if (!names) {
      const page = await browser.newPage()
      await page.goto(`${server.url}/?many=Tag`)
      await page.waitForFunction(() => window.perfParts)
      names = await page.evaluate(() => window.perfParts)
      await page.close()
    }
    const f = (n, w, d = 0) => n.toFixed(d).padStart(w)
    console.log(`${count} 個ずつ。L=レイアウト回数 S=スタイル計算回数 js=スクリプトms`)
    const show = (name, r) => {
      const [a, b, c, d] = [r.取り付け, r.描き直し, r.待機, r.幅の変更]
      console.log(`${name.padEnd(20)} 取付 L${f(a.layouts, 5)} S${f(a.styles, 5)} js${f(a.scriptMs, 5)} task${f(a.taskMs, 5)} | 描直 L${f(b.layouts, 4)} S${f(b.styles, 4)} js${f(b.scriptMs, 5, 1)} | 待機 S${f(c.styles, 4)} | 幅 L${f(d.layouts, 4)} S${f(d.styles, 4)} js${f(d.scriptMs, 3)} | 1個 要素${f(r.要素, 5)} 購読${f(r.リスナー, 5, 1)} ${f(r.ヒープKB, 5, 1)}KB | 残り 節${f(r.残りノード, 4)} 購読${f(r.残りリスナー, 3)} ${f(r.残りヒープKB, 4)}KB`)
    }
    // 並べて測っても、出力は見本の順にそろえる
    const results = []
    let next = 0
    let printed = 0
    await Promise.all(Array.from({ length: jobs }, async () => {
      while (next < names.length) {
        const i = next++
        results[i] = await measure(browser, server.url, names[i], count)
        while (results[printed]) show(names[printed], (report.parts[names[printed]] = results[printed++]))
      }
    }))
  } finally {
    await browser.close()
    await server.close()
  }
} finally {
  await rm(dist, { recursive: true, force: true })
}
if (out) await writeFile(out, `${JSON.stringify(report, null, 2)}\n`)

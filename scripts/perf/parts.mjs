// 部品を数百個並べた負荷の見本（scripts/perf/parts/）を、ウィンドウを開かない Chromium で測る。
// 使い方: node scripts/perf/parts.mjs [--cases rolling,tree] [--runs 3] [--out 結果.json] [--src 別の作業ツリー]
// 回数（レイアウト・スタイルの計算・描き直し）と要素数は負荷に左右されにくい。時間は同じ端末で前後を比べる目安にする。
import { chromium } from '@playwright/test'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { ACTIONS, step } from './actions.mjs'
import { buildParts, cost, median, openMetrics, serve, wait } from './browser.mjs'

const here = import.meta.dirname

function args() {
  const out = { runs: 3, cases: null, src: path.resolve(here, '../..') }
  const list = process.argv.slice(2)
  for (let i = 0; i < list.length; i += 2) {
    const [key, value] = [list[i], list[i + 1]]
    if (key === '--runs') out.runs = Number(value)
    else if (key === '--cases') out.cases = value.split(',')
    else if (key === '--out') out.out = path.resolve(value)
    else if (key === '--src') out.src = path.resolve(value)
    else throw new Error(`不明な引数: ${key}`)
  }
  return out
}

async function measureCase(browser, base, name) {
  const tree = name === 'branch' || name === 'narrow'
  const geometry = tree || ['scene', 'plain', 'grid', 'scatter'].includes(name)
  const viewport = tree ? { width: name === 'narrow' ? 400 : 1320, height: 800 }
    : geometry ? { width: 1280, height: 800 } : { width: 1440, height: 900 }
  const context = await browser.newContext({ viewport, locale: 'ja-JP', timezoneId: 'Asia/Tokyo', reducedMotion: 'no-preference' })
  const page = await context.newPage()
  // 計数のためのラッパーは専用の見本だけに設ける。
  if (geometry) await page.addInitScript(() => {
    window.reads = { rects: 0, transformReads: 0 }
    const rect = Element.prototype.getBoundingClientRect
    Element.prototype.getBoundingClientRect = function () {
      if (this.tagName === 'TR' || this.hasAttribute('data-node') || this.classList.contains('xy-pt')) window.reads.rects++
      return rect.call(this)
    }
    const style = window.getComputedStyle
    window.getComputedStyle = function (el, ...args) {
      if (el.classList.contains('canvas-stage')) window.reads.transformReads++
      return style.call(this, el, ...args)
    }
  })
  if (name === 'day') await page.addInitScript(() => {
    const clone = HTMLTableElement.prototype.cloneNode
    HTMLTableElement.prototype.cloneNode = function (...args) {
      window.perfRenders++
      return clone.apply(this, args)
    }
  })
  const { read } = await openMetrics(context, page)
  await page.goto(`${base}/?case=${name}`, { waitUntil: 'load' })
  await wait(1200)
  const loaded = await read()
  const result = { 初回: cost(Object.fromEntries(Object.keys(loaded).map((k) => [k, 0])), loaded) }
  if (geometry) Object.assign(result.初回, await page.evaluate(() => window.reads))
  const kept = await read(true)
  result.初回.renders = await page.evaluate(() => window.perfRenders)
  result.要素 = await page.evaluate(() => document.querySelectorAll('#root *').length)
  result.ヒープKB = Math.round(kept.JSHeapUsedSize / 1024)
  result.DOMノード = kept.Nodes
  for (const [label, run] of Object.entries(ACTIONS[name](page))) {
    const before = await read()
    const renders = await page.evaluate(() => {
      if (window.reads) window.reads = { rects: 0, transformReads: 0 }
      return window.perfRenders
    })
    await run()
    result[label] = { ...cost(before, await read()), renders: (await page.evaluate(() => window.perfRenders)) - renders }
    if (geometry) Object.assign(result[label], await page.evaluate(() => window.reads))
    if (label === '開く') {
      const snapshot = await read(true)
      result.開いたときのDOMノード = snapshot.Nodes
      result.開いたときのヒープKB = Math.round(snapshot.JSHeapUsedSize / 1024)
    }
  }
  if (['live', 'toast', 'select', 'menu', 'focus'].includes(name)) {
    const after = await read(true)
    result.解放後のDOMノード = after.Nodes
    result.解放後のヒープKB = Math.round(after.JSHeapUsedSize / 1024)
    result.残った子要素 = await page.evaluate(() => window.previousPanel.deref()?.childElementCount ?? 0)
  }
  if (name === 'kpi' || name === 'kpi8') {
    await step(page, 1)()
    await page.waitForFunction(() => document.querySelector('.kpis-wrap') === null)
    result.閉じた後のヒープKB = Math.round((await read(true)).JSHeapUsedSize / 1024)
  }
  await context.close()
  return result
}

function fold(samples) {
  const out = {}
  for (const key of Object.keys(samples[0])) {
    const values = samples.map((s) => s[key])
    out[key] = typeof values[0] === 'object' ? fold(values) : median(values)
  }
  return out
}

function show(c, name) {
  const ms = (value) => value.toFixed(0).padStart(4) + 'ms'
  const counts = (n) => String(n).padStart(4) + '回'
  const parts = [
    `layout ${counts(c.layouts)} ${ms(c.layoutMs)}`,
    `style ${counts(c.styles)} ${ms(c.styleMs)}`,
    `script ${ms(c.scriptMs)}`,
    `task ${ms(c.taskMs)}`,
  ]
  const what = { day: '表の複製', small: '候補名の参照', combo: '候補名の参照', series: '系列名の参照' }[name]
  if (what || c.renders) parts.push(`${what ?? '描き直し'} ${c.renders}回`)
  if (c.rects !== undefined) parts.push(`行・節・点の矩形 ${c.rects}回、変形 ${c.transformReads}回`)
  return parts.join(' / ')
}

const { runs, cases, out, src } = args()
const dist = await mkdtemp(path.join(tmpdir(), 'ignite-perf-parts-'))
const report = { node: process.version, runs, cases: {} }
try {
  await buildParts(src, dist)
  const server = await serve(dist)
  const browser = await chromium.launch({ headless: true })
  try {
    report.chromium = browser.version()
    for (const name of cases ?? Object.keys(ACTIONS)) {
      const samples = []
      for (let i = 0; i < runs; i++) samples.push(await measureCase(browser, server.url, name))
      const r = (report.cases[name] = fold(samples))
      console.log(`■ ${name}  要素 ${r.要素} / DOMノード ${r.DOMノード} / ヒープ ${r.ヒープKB}KB`)
      if ('開いたときのDOMノード' in r) console.log(`  開いたときのDOMノード ${r.開いたときのDOMノード} / ヒープ ${r.開いたときのヒープKB}KB`)
      if ('残った子要素' in r) console.log(`  GC 後の DOMノード ${r.解放後のDOMノード} / 取り外した枠に残った子要素 ${r.残った子要素}`)
      for (const [label, value] of Object.entries(r)) if (typeof value === 'object') console.log(`  ${label.padEnd(8, '　')} ${show(value, name)}`)
    }
  } finally {
    await browser.close()
    await server.close()
  }
} finally {
  await rm(dist, { recursive: true, force: true })
}
if (out) await writeFile(out, `${JSON.stringify(report, null, 2)}\n`)

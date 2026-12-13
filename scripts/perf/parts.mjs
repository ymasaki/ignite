// 部品を数百個並べた負荷の見本（scripts/perf/parts/）を、ウィンドウを開かない Chromium で測る。
// 使い方: node scripts/perf/parts.mjs [--cases rolling,tree] [--runs 3] [--out 結果.json] [--src 別の作業ツリー]
// 回数（レイアウト・スタイルの計算・描き直し）と要素数は負荷に左右されにくい。時間は同じ端末で前後を比べる目安にする。
import { chromium } from '@playwright/test'
import react from '@vitejs/plugin-react'
import { createServer } from 'node:http'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { build } from 'vite'

const here = import.meta.dirname
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' }
const wait = (ms) => new Promise((done) => setTimeout(done, ms))
const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]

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

/** 見本を、測る対象の作業ツリー（--src）の部品でビルドする。見本そのものはいつもこの作業ツリーのものを使う */
async function buildParts(src, outDir) {
  await build({
    root: path.join(here, 'parts'),
    configFile: false,
    logLevel: 'error',
    plugins: [react()],
    resolve: {
      alias: [
        { find: '@ymasaki/ignite/styles.css', replacement: path.join(src, 'src/styles/index.css') },
        { find: '@ymasaki/ignite', replacement: path.join(src, 'src/index.ts') },
      ],
    },
    build: { outDir, emptyOutDir: true },
  })
}

async function serve(dist) {
  const server = createServer(async (req, res) => {
    const name = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    const file = path.join(dist, path.normalize(name))
    const target = file.startsWith(dist) && path.extname(file) ? file : path.join(dist, 'index.html')
    try {
      res.writeHead(200, { 'content-type': TYPES[path.extname(target)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(await readFile(target))
    } catch {
      res.writeHead(404).end()
    }
  })
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((done) => server.close(done)) }
}

const cost = (a, b) => ({
  layouts: b.LayoutCount - a.LayoutCount,
  styles: b.RecalcStyleCount - a.RecalcStyleCount,
  scriptMs: (b.ScriptDuration - a.ScriptDuration) * 1000,
  layoutMs: (b.LayoutDuration - a.LayoutDuration) * 1000,
  styleMs: (b.RecalcStyleDuration - a.RecalcStyleDuration) * 1000,
  taskMs: (b.TaskDuration - a.TaskDuration) * 1000,
})

const step = (page, times, pause = 120) => async () => {
  for (let i = 0; i < times; i++) {
    await page.evaluate(() => window.perfStep?.())
    await wait(pause)
  }
}
const widths = (page, list, pause = 200) => async () => {
  for (const width of list) {
    await page.setViewportSize({ width, height: 900 })
    await wait(pause)
  }
}
const idle = (ms) => () => wait(ms)
const theme = (page) => async () => {
  for (const mode of ['dark', 'light', 'dark', 'light']) {
    await page.evaluate((m) => { document.documentElement.dataset.mode = m }, mode)
    await wait(200)
  }
}

// 読み上げ先と、通知やパネルを閉じた後の戻り先。取り外した要素を計測側で保持しない。
async function releasePanel(page, kind) {
  await page.evaluate(name => {
    const panel = document.createElement(name === 'live' ? 'dialog' : 'div')
    panel.setAttribute('open', '')
    panel.id = 'sample'
    panel.innerHTML = '<button>戻り先</button>' + '<span>項目</span>'.repeat(500)
    document.body.append(panel)
    window.previousPanel = new WeakRef(panel)
    if (name === 'focus') panel.querySelector('button').focus()
    window.perfStep()
  }, kind)
  if (kind === 'live') await page.waitForFunction(() => document.querySelector('#sample [aria-live]')?.textContent === '保存しました')
  else if (kind === 'focus') {
    await page.waitForFunction(() => document.activeElement?.matches('[data-active]'))
    await page.evaluate(() => window.perfStep())
    await page.waitForFunction(() => !document.querySelector('[data-active]') && document.activeElement === document.querySelector('#sample button'))
  } else {
    const close = page.locator('[data-toast-close]')
    await page.locator('#sample button').focus()
    await close.focus()
    await close.evaluate(button => button.click())
    await page.waitForFunction(() => document.activeElement === document.querySelector('#sample button'))
    await close.waitFor({ state: 'detached' })
  }
  await page.evaluate(() => {
    document.body.tabIndex = -1
    document.body.focus()
    document.getElementById('sample').remove()
  })
  await wait(250)
}

const boundsCheck = page => widths(page, [1120, 1080, 1240, 1280], 120)
const scene = page => ({
  幅の変更: boundsCheck(page),
  移動: async () => {
    await page.mouse.move(600, 360)
    await page.mouse.down()
    await page.mouse.move(420, 270, { steps: 25 })
    await page.mouse.up()
    await wait(160)
  },
  強調: step(page, 3, 300),
})

const choices = page => ({
  開く: async () => {
    await page.locator('[aria-haspopup]').click()
    await page.waitForFunction(() => document.activeElement?.textContent === '項目0')
    await wait(300)
  },
  キー移動: async () => {
    for (let i = 0; i < 20; i++) await page.keyboard.press('ArrowDown')
    await page.waitForFunction(() => document.activeElement?.textContent === '項目20')
  },
  閉じる: async () => {
    await step(page, 1)()
    await page.evaluate(() => {
      if (document.activeElement?.textContent !== '項目20') throw new Error('一覧の更新でフォーカスが移りました')
      window.previousPanel = new WeakRef(document.querySelector('[role=listbox], [role=menu]'))
    })
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => document.activeElement?.matches('[aria-expanded="false"]') && !document.querySelector('.popover-body'))
    await wait(250)
  },
})

const combo = page => ({
  開く: async () => {
    await page.locator('[role=combobox]').click()
    await page.waitForSelector('[role=option]')
    await wait(300)
  },
  キー移動: async () => {
    for (let i = 0; i < 20; i++) await page.keyboard.press('ArrowDown')
    await page.waitForFunction(() => {
      const input = document.querySelector('[role=combobox]')
      const active = document.getElementById(input.getAttribute('aria-activedescendant'))
      return active?.classList.contains('on') && active.querySelector('.sel-label').textContent === 'プロジェクト20'
    })
  },
  絞り込み: async () => {
    await page.locator('[role=combobox]').fill('12')
    await page.waitForFunction(() => document.querySelector('[role=option].on .sel-label')?.textContent === 'プロジェクト12')
    await page.keyboard.press('Enter')
    await page.waitForFunction(() => document.querySelector('[role=combobox]').value === 'プロジェクト12' && !document.querySelector('[role=listbox]'))
  },
})
const day = page => ({
  開く: async () => {
    await page.locator('.select-btn').click()
    await page.waitForSelector('.cal-d:focus')
    await wait(300)
  },
  日の移動: async () => {
    for (let i = 0; i < 15; i++) await page.keyboard.press('ArrowRight')
    await page.waitForFunction(() => document.activeElement.textContent === '19')
  },
})

function branch(page) {
  return {
    開閉: async () => {
      for (const count of [856, 872]) {
        await page.locator('[data-node="c0g0"] .tc-toggle').evaluate(e => e.click())
        await wait(700)
        await page.waitForFunction(n => document.querySelectorAll('[data-node]').length === n, count)
      }
    },
    枠を広げる: async () => {
      await page.setViewportSize({ width: 1440, height: 800 })
      await page.waitForFunction(() => document.querySelectorAll('.canvas-map .n').length === 872)
      await wait(400)
    },
  }
}

/** 見本ごとの、開いたあとに測る操作 */
const ACTIONS = {
  day, small: combo, combo,
  select: choices, menu: choices,
  focus: page => ({ 復帰: () => releasePanel(page, 'focus') }),
  scene, plain: scene,
  branch, narrow: branch,
  grid: page => ({
    幅の変更: boundsCheck(page),
    スクロール: async () => {
      for (let i = 0; i < 30; i++) {
        await page.evaluate(top => { document.querySelector('.data-table-scroll').scrollTop = top }, i * 145)
        await wait(30)
      }
    },
    値の変更: step(page, 3, 300),
  }),
  live: (page) => ({ 読み上げ: () => releasePanel(page, 'live') }),
  toast: (page) => ({ 復帰: () => releasePanel(page, 'toast') }),
  series: (page) => ({ 幅の変更: widths(page, [1300, 1200, 1100, 1000, 1100, 1440]) }),
  faces: () => ({}),
  marks: (page) => ({
    スクロール: async () => {
      for (let i = 1; i <= 40; i++) {
        await page.evaluate(top => { document.querySelector('[data-scroll-overview]').scrollLeft = top }, i * 320)
        await wait(50)
      }
      await page.waitForFunction(() => document.querySelector('.sov-bars .on') && document.querySelector('.scroll-overview').getAttribute('aria-valuetext') === '1280')
    },
  }),
  code: (page) => ({ 見出しの更新: step(page, 12, 80) }),
  timeline: (page) => ({ 幅の変更: widths(page, [1200, 1000, 800, 1000, 1200, 1440]) }),
  scatter: page => ({
    近い点の選択: () => page.evaluate(async () => {
      const svg = document.querySelector('.plot svg')
      // 点に直接触れなかったときの判定を、同じ軌道と頻度で比べる。
      const labels = new Set()
      for (let i = 0; i < 40; i++) {
        svg.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 65 + 23 * i, clientY: 91 + (i * 109) % 470 }))
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        labels.add(document.querySelector('.xy-pt[data-chart-on]')?.getAttribute('data-chart-tip'))
      }
      if (labels.size < 10) throw new Error('散布図で点を切り替えられませんでした')
    }),
  }),
  columns: (page) => ({ 値の変更: step(page, 3, 800) }),
  kpi: (page) => ({ 幅の変更: widths(page, [640, 480, 360, 480, 640, 1440]), 再表示: step(page, 6, 300) }),
  kpi8: (page) => ({ 幅の変更: widths(page, [1360, 1180, 960, 1180, 1360, 1440]), 再表示: step(page, 6, 300) }),
  rolling: (page) => ({ 値の変更: step(page, 3, 900), 色の切り替え: theme(page) }),
  tree: (page) => ({
    幅の変更: widths(page, [1300, 1200, 1100, 1000, 1100, 1440], 350),
    選択の変更: step(page, 6),
    開閉: async () => {
      for (let i = 0; i < 4; i++) {
        await page.locator('[data-node="c0"] .tc-toggle').evaluate(e => e.click())
        await wait(650)
      }
    },
    移動: async () => {
      await page.mouse.move(720, 400)
      await page.mouse.down()
      await page.mouse.move(420, 250, { steps: 30 })
      await page.mouse.up()
      await wait(100)
    },
  }),
  collapse: (page) => ({ 幅の変更: widths(page, [1200, 1000, 1440]) }),
  table: (page) => ({
    スクロール: async () => {
      for (let i = 1; i <= 60; i++) {
        await page.evaluate((top) => { document.querySelector('.data-table-scroll').scrollTop = top }, i * 150)
        await wait(30)
      }
    },
  }),
  mutating: (page) => ({ 中身の差し替え: step(page, 40, 40) }),
  charts: (page) => ({ 幅の変更: widths(page, [1300, 1200, 1100, 1000, 1100, 1440]) }),
  skeleton: () => ({ 待機: idle(2000) }),
  wave: page => ({
    待機: idle(2000),
    画面外の待機: async () => {
      await page.evaluate(() => { document.querySelector('#root').style.transform = 'translateY(150vh)' })
      await wait(2000)
    },
  }),
  shell: (page) => ({ 幅の変更: widths(page, Array.from({ length: 40 }, (_, i) => 1439 - i), 40) }),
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
  const cdp = await context.newCDPSession(page)
  await cdp.send('Performance.enable')
  const read = async (gc = false) => {
    if (gc) for (let i = 0; i < 3; i++) await cdp.send('HeapProfiler.collectGarbage')
    return Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]))
  }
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

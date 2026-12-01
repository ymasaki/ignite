// 静的検査とブラウザ監査の比較。node --expose-gc scripts/perf/check.mjs shell|worktree|index|audit [ソースの根]
// 前後で同じ入力を使う。最大RSSはモードごとに新しいNodeプロセスで測る（KiB）。
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { build } from 'esbuild'

const [mode, source = path.resolve(import.meta.dirname, '../..')] = process.argv.slice(2)
if (!['shell', 'worktree', 'index', 'audit'].includes(mode)) throw new Error('shell / worktree / index / audit を指定してください')
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ignite-check-perf-'))
const times = async (fn, count) => {
  const milliseconds = []
  for (let i = 0; i < count; i++) {
    global.gc?.()
    const start = performance.now()
    await fn()
    milliseconds.push(performance.now() - start)
  }
  milliseconds.sort((a, b) => a - b)
  return Number(milliseconds[Math.floor(count / 2)].toFixed(2))
}
try {
  const outfile = path.join(dir, 'subject.mjs')
  await build({ entryPoints: [path.join(source, mode === 'audit' ? 'audit/measure.ts' : 'cli/check.ts')], outfile,
    bundle: true, format: 'esm', platform: 'node', target: 'node22' })
  const subject = await import(pathToFileURL(outfile))
  const css = n => Array.from({ length: n }, (_, i) => `.x${i} { color: var(--ink); }`).join('\n')
  if (mode === 'audit') {
    const { chromium } = await import('@playwright/test')
    const browser = await chromium.launch({ headless: true })
    try {
      const page = await browser.newPage({ viewport: { width: 1280, height: 900 } })
      const args = { FONT_SIZES: [12, 13, 16], FONT_WEIGHTS: ['400'], RADII: [0],
        SHELL: { overlayBelow: 720, sideMinBelow: 860, drawerSideAt: 600, minBoard: 360, rail: 40 },
        rows: '.row', overflow: '.overflow', bars: '.bar', frames: '.frame' }
      for (const controls of [10, 200, 1000]) {
        await page.setContent('<style>*{font:12px Arial;margin:0;padding:0}button{width:20px;height:16px;float:left;border:none}</style><div class="bar">' + '<button>U</button>'.repeat(controls) + '</div>')
        await page.evaluate(() => {
          window.rectCalls = 0
          if (window.originalRect) return
          window.originalRect = Element.prototype.getBoundingClientRect
          Element.prototype.getBoundingClientRect = function () { window.rectCalls++; return window.originalRect.call(this) }
        })
        const run = async () => assert.deepEqual(await subject.measure(page, args), [])
        await run()
        const ms = await times(run, 5)
        console.log({ controls, ms, rectCalls: await page.evaluate(() => window.rectCalls / 6) })
      }
    } finally { await browser.close() }
  } else if (mode === 'shell') {
    for (const rules of [1000, 4000, 8000]) {
      const input = css(rules)
      const ms = await times(() => assert.deepEqual(subject.checkShellCss('src/test.css', input), []), 5)
      console.log({ rules, ms })
    }
  } else {
    fs.mkdirSync(path.join(dir, 'src'))
    for (let i = 0; i < 240; i++) fs.writeFileSync(path.join(dir, 'src', i + '.css'), css(12))
    fs.writeFileSync(path.join(dir, 'src/image.bin'), Buffer.alloc(16 * 1024 * 1024, 33))
    execFileSync('git', ['init', '-q'], { cwd: dir })
    execFileSync('git', ['add', '--', 'src'], { cwd: dir })
    const ms = await times(() => assert.equal(subject.main(dir, mode === 'index' ? ['--staged'] : []), 0), mode === 'index' ? 3 : 5)
    console.log({ mode, ms, peakKiB: process.resourceUsage().maxRSS })
  }
} finally { fs.rmSync(dir, { recursive: true, force: true }) }

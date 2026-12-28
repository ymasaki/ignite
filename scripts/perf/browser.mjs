// 画面の計測（parts.mjs・many.mjs・catalog.mjs）で共通に使う、配信・ビルド・計数の処理。
import { chromium } from '@playwright/test'
import react from '@vitejs/plugin-react'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { build } from 'vite'

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' }

const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')

/**
 * 計測と確認に使うブラウザー。描画などを別のプロセスに分けない。分けるとプロセス間の接続に macOS の名前引きが要り、
 * それを拒む隔離（スウォームの採点）の中では画面が開かないまま止まる。基準と比べられるよう、隔離の外でも同じ形で動かす。
 * この形では 1 つのブラウザーで組（context）を 1 つしか作れないので、組ごとに browserPool から新しく受け取る。
 */
const launch = () => chromium.launch({ headless: true, args: ['--single-process'], timeout: 60_000 })

/**
 * ブラウザーを 1 つずつ渡す。隔離の中では起動のたびにネットワークの監視の再試行を 4 秒ほど待つ（CPU は使わない）ので、
 * spare 個を先に起動しておく。受け取った側が close する
 */
export function browserPool(spare) {
  const ready = []
  let closed = false
  const fill = () => {
    while (!closed && ready.length < spare) {
      const next = launch()
      // 失敗は受け取った側へ伝える
      next.catch(() => {})
      ready.push(next)
    }
  }
  fill()
  return {
    take() {
      const next = ready.shift() ?? launch()
      fill()
      return next
    },
    async close() {
      closed = true
      await Promise.all(ready.splice(0).map((b) => b.then((x) => x.close()).catch(() => {})))
    },
  }
}

/**
 * 空の画面で 1 度押しておく。隔離の中では、ブラウザーの最初の入力だけキー配列の読み込みで数秒待つことがあり、
 * 押した直後の短い動きを見逃す。開いた画面で何かを測る・確かめる前に呼ぶ
 */
export const warmInput = (page) => page.mouse.click(1, 1)

export const wait = (ms) => new Promise((done) => setTimeout(done, ms))
export const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)]

/** 部品の見本（parts/）を、測る対象の作業ツリー（src）の部品でビルドする。見本そのものはいつもこの作業ツリーのものを使う */
export async function buildParts(src, outDir) {
  await build({
    root: path.join(import.meta.dirname, 'parts'),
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

/** カタログをビルドする。extra は、テスト専用の見本など一緒にまとめる追加の入口（名前 → ファイル） */
export async function buildCatalog(src, outDir, extra = {}) {
  await build({
    root: path.join(src, 'catalog'),
    configFile: path.join(src, 'catalog/vite.config.ts'),
    logLevel: 'error',
    build: {
      outDir, emptyOutDir: true,
      rollupOptions: { input: { index: path.join(src, 'catalog/index.html'), ...extra }, preserveEntrySignatures: 'exports-only', output: { entryFileNames: 'assets/[name].js' } },
    },
  })
}

/** ビルド済みの画面だけを配る（ほかのパスは index.html） */
export async function serve(dist) {
  const server = createServer(async (req, res) => {
    const name = decodeURIComponent(new URL(req.url, 'http://x').pathname)
    const file = path.join(dist, path.normalize(name))
    const target = file.startsWith(dist) && path.extname(file) ? file : path.join(dist, 'index.html')
    try {
      const body = await readFile(target)
      res.writeHead(200, { 'content-type': TYPES[path.extname(target)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(body)
    } catch {
      res.writeHead(404).end()
    }
  })
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  return { url: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((done) => server.close(done)) }
}

/** 通信を使わずに、ビルド済みの画面をこの context へ直接渡す（通信できない場所でも測れる）。extra は追加で配るパスと中身 */
export async function routeDist(context, dist, extra = {}) {
  const cache = new Map()
  // 外の書体や画像は、取れるかどうかで結果が変わらないように決まった画像を返す
  await context.route((url) => url.hostname !== '127.0.0.1', (route) => route.fulfill({ contentType: 'image/png', body: PIXEL }))
  await context.route((url) => url.hostname === '127.0.0.1', async (route) => {
    const name = decodeURIComponent(new URL(route.request().url()).pathname)
    if (name in extra) return route.fulfill({ contentType: 'text/javascript', body: extra[name] })
    const file = path.join(dist, path.normalize(name))
    const target = file.startsWith(dist) && path.extname(file) ? file : path.join(dist, 'index.html')
    try {
      if (!cache.has(target)) cache.set(target, await readFile(target))
      await route.fulfill({ contentType: TYPES[path.extname(target)] ?? 'application/octet-stream', body: cache.get(target) })
    } catch {
      await route.fulfill({ status: 404, body: '' })
    }
  })
  return 'http://127.0.0.1'
}

/** Chromium の計数を読む。gc を true にすると、不要なメモリを回収してから読む */
export async function openMetrics(context, page) {
  const cdp = await context.newCDPSession(page)
  await cdp.send('Performance.enable')
  const read = async (gc = false) => {
    if (gc) for (let i = 0; i < 3; i++) await cdp.send('HeapProfiler.collectGarbage')
    return Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]))
  }
  return { cdp, read }
}

/** 2 回の計数の差（回数と時間） */
export const cost = (a, b) => ({
  layouts: b.LayoutCount - a.LayoutCount,
  styles: b.RecalcStyleCount - a.RecalcStyleCount,
  scriptMs: (b.ScriptDuration - a.ScriptDuration) * 1000,
  layoutMs: (b.LayoutDuration - a.LayoutDuration) * 1000,
  styleMs: (b.RecalcStyleDuration - a.RecalcStyleDuration) * 1000,
  taskMs: (b.TaskDuration - a.TaskDuration) * 1000,
})

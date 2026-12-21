// 画面の計測（parts.mjs・many.mjs・catalog.mjs）で共通に使う、配信・ビルド・計数の処理。
import react from '@vitejs/plugin-react'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { build } from 'vite'

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.woff2': 'font/woff2' }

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

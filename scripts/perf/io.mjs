// 監査入力とカタログ配信の負荷を、毎回一時ディレクトリで再現する。
// node scripts/perf/io.mjs hash|HEAD|GET|GET6 [比較対象のリポジトリ]
import assert from 'node:assert/strict'
import { fork } from 'node:child_process'
import { createHash } from 'node:crypto'
import { once } from 'node:events'
import fs from 'node:fs/promises'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const [kind, src = path.resolve(import.meta.dirname, '../..')] = process.argv.slice(2)
const source = path.resolve(src)
const mib = 1024 * 1024

async function hash(dir) {
  const { treeFiles } = await import(pathToFileURL(path.join(source, 'scripts/audit-cache.mjs')))
  for (let i = 0; i < 2000; i++) await fs.writeFile(path.join(dir, String(i)), Buffer.alloc(8192, i))
  await fs.writeFile(path.join(dir, 'big'), Buffer.alloc(16 * mib))
  for (let i = 0; i < 3; i++) {
    const start = performance.now(), cpu = process.cpuUsage()
    const files = await treeFiles(dir)
    const elapsedMs = performance.now() - start
    const { user, system } = process.cpuUsage(cpu)
    assert.equal(files.length, 2001)
    const checksum = createHash('sha256').update(JSON.stringify(files)).digest('hex')
    console.log({ elapsedMs, cpuMs: (user + system) / 1000, maxRssKiB: process.resourceUsage().maxRSS, checksum })
  }
}

async function serve(dir) {
  const assets = path.join(dir, 'catalog-dist')
  const scripts = path.join(dir, 'scripts')
  await fs.mkdir(scripts)
  await fs.mkdir(assets)
  const size = kind === 'HEAD' ? 4 * mib : 640 * 1024
  const concurrency = kind === 'HEAD' ? 16 : kind === 'GET6' ? 6 : 1
  const method = kind === 'GET6' ? 'GET' : kind
  await fs.writeFile(path.join(assets, 'app.js'), Buffer.alloc(size))
  await fs.copyFile(path.join(source, 'scripts/serve-catalog.mjs'), path.join(scripts, 'serve-catalog.mjs'))
  // 計測値はサーバーのプロセスから受け取る。配信用スクリプトに計測機構を入れない。
  const probe = path.join(dir, 'probe.mjs')
  await fs.writeFile(probe, "process.on('message', () => process.send(process.resourceUsage()))")
  const child = fork(path.join(scripts, 'serve-catalog.mjs'), ['0'], {
    silent: true, env: { ...process.env, HOST: '127.0.0.1' }, execArgv: ['--import', pathToFileURL(probe).href],
  })
  child.stderr.pipe(process.stderr)
  const exited = once(child, 'exit')
  const usage = async () => {
    const result = once(child, 'message')
    child.send('usage')
    return (await result)[0]
  }
  try {
    const [line] = await Promise.race([once(child.stdout, 'data'), exited.then(() => { throw new Error('配信を開始できません') })])
    const port = Number(String(line).match(/127\.0\.0\.1:(\d+)/)[1])
    const request = () => new Promise((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, path: '/app.js', method }, res => {
        let bytes = 0
        res.on('data', chunk => { bytes += chunk.length })
        res.on('error', reject)
        res.on('end', () => {
          if (res.statusCode !== 200 || Number(res.headers['content-length']) !== size || bytes !== (kind === 'HEAD' ? 0 : size))
            reject(new Error('配信結果が一致しません'))
          else resolve()
        })
      })
      req.on('error', reject).end()
    })
    await request()
    const cpu = await usage(), start = performance.now()
    for (let i = 0; i < 5; i++) await Promise.all(Array.from({ length: concurrency }, request))
    const elapsedMs = performance.now() - start, end = await usage()
    console.log({ kind, concurrency, elapsedMs, cpuMs: (end.userCPUTime + end.systemCPUTime - cpu.userCPUTime - cpu.systemCPUTime) / 1000, maxRssKiB: end.maxRSS })
  } finally { child.kill(); await exited }
}

if (!['hash', 'GET', 'GET6', 'HEAD'].includes(kind)) throw new Error('hash / GET / GET6 / HEAD を指定してください')
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ignite-perf-io-'))
try { await (kind === 'hash' ? hash(dir) : serve(dir)) }
finally { await fs.rm(dir, { recursive: true, force: true }) }

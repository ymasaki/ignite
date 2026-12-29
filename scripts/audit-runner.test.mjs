// 実プロセスでロック・失敗・中断を確認する。実際の監査サーバーは立てない。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, writeFile, access, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import path from 'node:path'

const running = child => child.exitCode === null && child.signalCode === null
// SIGKILLだけではラッパーの子の群が残り、出力のパイプを握ってテストのファイルが終われなくなる。
// 先にSIGTERMでラッパー自身に子の群の停止とロックの解放をさせ、止まらないときだけSIGKILLする。
async function terminate(child) {
  if (!running(child)) return
  child.kill('SIGTERM')
  let timer
  await Promise.race([child.done, new Promise(resolve => { timer = setTimeout(resolve, 15000) })])
  clearTimeout(timer)
  if (running(child)) child.kill('SIGKILL')
}
async function finishWithin(child) {
  let timer
  try {
    return await Promise.race([child.done, new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('監査ラッパーが30秒以内に終了しません')), 30000)
    })])
  } finally {
    clearTimeout(timer)
    await terminate(child)
  }
}
// 混んだマシンでは起動に数秒かかる。待ちを打ち切っても、ラッパーは後始末で止める。
async function waitForFile(file) {
  for (let i = 0; i < 300; i++) { try { await access(file); return } catch { await delay(100) } }
}

/** 場面ごとに専用の場所とロックを作る。ほかの場面と同時に動いても、ロックや後始末が混ざらない */
async function workspace() {
  const dir = await mkdtemp(path.join(tmpdir(), 'ignite-runner-'))
  const lock = path.join(dir, 'lock')
  const source = (await readFile(new URL('./audit-design.mjs', import.meta.url), 'utf8'))
    .replace("'/tmp/ignite-catalog-audit-5198.lock'", JSON.stringify(lock))
    .replace('60 * 1000', '1000') // 待機中の知らせの間隔
  // 正常起動には本来の期限を使い、期限切れを検査するケースだけ短縮する。
  const shortWaitSource = source.replace('1800000', '3000').replace('10800000', '8000')
  const shortStartupSource = source.replace('60000', '5000')
  async function fixture(name, body, fixtureSource = source) {
    const root = path.join(dir, name)
    await mkdir(path.join(root, 'scripts'), { recursive: true })
    await mkdir(path.join(root, 'node_modules/@playwright/test'), { recursive: true })
    await writeFile(path.join(root, 'scripts/audit-design.mjs'), fixtureSource)
    await writeFile(path.join(root, 'scripts/audit-cache.mjs'), await readFile(new URL('./audit-cache.mjs', import.meta.url), 'utf8'))
    await writeFile(path.join(root, 'scripts/audit-server.mjs'), "process.send({ready:true,port:41234}); setInterval(()=>{},1000)")
    await writeFile(path.join(root, 'node_modules/@playwright/test/cli.js'), body)
    return root
  }
  let lastOutput = ''
  const wrappers = []
  function run(root) {
    const child = spawn(process.execPath, ['scripts/audit-design.mjs'], { cwd: root })
    let output = ''
    child.stdout.on('data', x => { output += x })
    child.stderr.on('data', x => { output += x })
    child.output = () => output
    child.done = new Promise(resolve => child.on('exit', code => { lastOutput = output; resolve({code, output}) }))
    wrappers.push(child)
    return child
  }
  async function gone() { await assert.rejects(access(lock), undefined, lastOutput) }
  // 所有者を順に入れ替えて、複数の監査が並んだ状態を再現する。
  // 間隔は保持の上限（試験では3秒）より十分短い1秒にする。2秒だと余裕が1秒しかなく、負荷で書き換えが遅れると上限を超えたと判定されて揺らぐ。
  async function rotateOwners(until) {
    await mkdir(lock)
    for (let i = 0; !until(i); i++) {
      await writeFile(path.join(lock, 'owner.json'), JSON.stringify({pid: process.pid, root: `queued-${i}`}))
      await delay(1000)
    }
  }
  // 途中で失敗した場面のラッパーを残すと、出力のパイプを握ってこのファイルが終われない
  async function close() {
    for (const child of wrappers.splice(0)) await terminate(child)
    await rm(dir, { recursive: true, force: true })
  }
  return { dir, lock, source, shortWaitSource, shortStartupSource, fixture, run, gone, rotateOwners, close }
}

// どの場面も期限や終了を待つ時間がほとんどで CPU を使わないので、4 つずつ同時に動かす
test('監査の排他と終了処理', { concurrency: 4 }, async t => {
  const scenes = []
  const scene = (name, body) => scenes.push(t.test(name, async () => {
    const place = await workspace()
    try { await body(place) } finally { await place.close() }
  }))
  // いちばん長い場面を先に始める（最後に 1 つだけ残ると、そのぶん全体が延びる）
  scene('所有者が入れ替わる間は保持の上限を超えても待ち続ける', async ({ lock, shortWaitSource, fixture, run, gone, rotateOwners }) => {
    const root = await fixture('queued', 'console.log("順番が来た")', shortWaitSource)
    // 待機の検査に短い起動期限が混ざらないことも確認する（旧設定の5秒を超えて通知する）。
    await writeFile(path.join(root, 'scripts/audit-server.mjs'), "setTimeout(()=>process.send({ready:true,port:41234}),6000); setInterval(()=>{},1000)")
    const child = run(root)
    await rotateOwners(i => i === 5) // 約5秒。保持の上限（試験では3秒）より長く、全体の上限（試験では8秒）より短い
    await rm(lock, {recursive:true})
    const result = await finishWithin(child)
    assert.equal(result.code, 0, result.output)
    assert.match(result.output, /順番が来た/)
    // 待っている間も出力が続く（出力が止まると呼び出し元に固まったと見なされる）
    assert.match(result.output, /\[audit\] 待機中: \d+秒（ロックの所有: queued-\d+）/)
    await gone()
  })
  for (const persistent of [true, false]) scene(`生存照会EPERMが${persistent ? '継続したら保持して有限終了' : '一時的なら消滅確認後に解放'}`, async ({ dir, lock, source, fixture, run, gone }) => {
    const marker = path.join(dir, `probe-${persistent}.pid`)
    const root = await fixture(`probe-${persistent}`, '')
    await writeFile(path.join(root, 'scripts/audit-server.mjs'), `
import {writeFileSync} from 'node:fs'
writeFileSync(${JSON.stringify(marker)}, String(process.pid))
process.send({ready:true,port:41234});setInterval(()=>{},1000)
`)
    const inject = `
import {readFileSync} from 'node:fs'
const realKill = process.kill.bind(process)
let probes = 0
process.kill = (pid, signal) => {
if (pid < 0 && signal === 0 && pid === -Number(readFileSync(${JSON.stringify(marker)}, 'utf8'))) {
  probes++
  if (${persistent} || probes <= 3) {
    console.log('生存照会EPERMを注入')
    throw Object.assign(new Error('生存照会不能'), {code:'EPERM'})
  }
}
return realKill(pid, signal)
}
`
    await writeFile(path.join(root, 'scripts/audit-design.mjs'), inject + source)
    try {
      const result = await finishWithin(run(root))
      assert.match(result.output, /生存照会EPERMを注入/)
      assert.equal(result.code, persistent ? 1 : 0, result.output)
      if (persistent) {
        assert.match(result.output, /停止を確認できません/)
        await access(lock)
      } else {
        assert.equal(result.output.match(/生存照会EPERMを注入/g).length, 3)
        await gone()
      }
    } finally {
      const group = -Number(await readFile(marker, 'utf8'))
      try { process.kill(group, 'SIGKILL') } catch (error) { if (error.code !== 'ESRCH') throw error }
      await rm(lock, {recursive:true, force:true})
    }
  })
  scene('異なる版が同時開始しても順番に自分の版を実行', async ({ dir, lock, fixture, run, gone }) => {
    // 先にロックを取った側は、もう一方が待ち始めるまで監査を終えない。固定の時間だけ持つと、混んだマシンで片方の起動が遅れたときに待ちが起きない
    const release = path.join(dir, 'release')
    const body = name => `console.log("版${name}"); const t = setInterval(() => { if (require('fs').existsSync(${JSON.stringify(release)})) clearInterval(t) }, 50)`
    const roots = [await fixture('a', body('A')), await fixture('b', body('B'))]
    const children = roots.map(x => run(x))
    const finished = Promise.all(children.map(x => finishWithin(x)))
    const watch = setInterval(() => { if (children.some(x => x.output().includes('他の監査を待機'))) writeFile(release, '').catch(() => {}) }, 50)
    const results = await finished.finally(() => clearInterval(watch))
    assert.equal(results[0].code, 0, results[0].output); assert.equal(results[1].code, 0, results[1].output)
    for (const result of results) assert.match(result.output, /harness-metric: stage=audit-lock seconds=\d+\.\d{3}/)
    assert.match(results[0].output, /版A/); assert.match(results[1].output, /版B/)
    assert.ok(results.some(x => x.output.includes('他の監査を待機')))
    await gone()
  })
  scene('監査サーバーが知らせたポートを監査へ渡す', async ({ fixture, run, gone }) => {
    const result = await run(await fixture('port', 'console.log("port=" + process.env.IGNITE_AUDIT_PORT)')).done
    assert.equal(result.code, 0, result.output)
    assert.match(result.output, /port=41234/)
    await gone()
  })
  scene('ポートを知らせないサーバーでは監査を始めない', async ({ shortStartupSource, fixture, run, gone }) => {
    const root = await fixture('noport', 'console.log("監査を実行")', shortStartupSource)
    await writeFile(path.join(root, 'scripts/audit-server.mjs'), "process.send({ready:true}); setInterval(()=>{},1000)")
    const result = await run(root).done
    assert.notEqual(result.code, 0)
    assert.doesNotMatch(result.output, /監査を実行/)
    await gone()
  })
  scene('監査失敗でも解放', async ({ fixture, run, gone }) => {
    assert.equal((await run(await fixture('fail', 'process.exit(7)')).done).code, 7)
    await gone()
  })
  for (const signal of ['SIGTERM', 'SIGINT']) scene(`${signal}で子群終了と解放`, async ({ dir, fixture, run, gone }) => {
    const marker = path.join(dir, `${signal}.pid`)
    const child = run(await fixture(signal, `require('fs').writeFileSync(${JSON.stringify(marker)}, String(process.pid));setInterval(()=>{},1000)`))
    await waitForFile(marker)
    const pid = Number(await readFile(marker, 'utf8'))
    child.kill(signal)
    const result = await child.done
    assert.equal(result.code, signal === 'SIGTERM' ? 143 : 130, result.output)
    assert.ok(!result.output.includes('停止を確認できません'), result.output)
    assert.throws(() => process.kill(pid, 0))
    await gone()
  })
  scene('起動失敗・起動期限でも解放', async ({ shortStartupSource, fixture, run, gone }) => {
    const root = await fixture('startup', '', shortStartupSource)
    await writeFile(path.join(root, 'scripts/audit-server.mjs'), 'process.exit(1)')
    assert.equal((await run(root).done).code, 1); await gone()
    await writeFile(path.join(root, 'scripts/audit-server.mjs'), 'setInterval(()=>{},1000)')
    assert.equal((await run(root).done).code, 1); await gone()
  })
  scene('待受を知らせたサーバーは、依存の準備が起動期限を超えても準備完了まで待つ', async ({ shortStartupSource, fixture, run, gone }) => {
    // キャッシュのない環境では依存の事前バンドルに1分を超える。起動期限（試験では5秒）を超えて準備完了を知らせる
    const root = await fixture('preparing', 'console.log("監査を実行")', shortStartupSource)
    await writeFile(path.join(root, 'scripts/audit-server.mjs'), "process.send({listening:true}); setTimeout(()=>process.send({ready:true,port:41234}),7000); setInterval(()=>{},1000)")
    const result = await finishWithin(run(root))
    assert.equal(result.code, 0, result.output)
    assert.match(result.output, /依存を準備しています/)
    assert.match(result.output, /監査を実行/)
    await gone()
  })
  scene('監査中のサーバー終了は監査も失敗・停止する', async ({ dir, fixture, run, gone }) => {
    const marker = path.join(dir, 'server-death.pid')
    const root = await fixture('server-death', `require('fs').writeFileSync(${JSON.stringify(marker)}, String(process.pid));setInterval(()=>{},1000)`)
    // 監査が起動して目印を書いてから落ちる。固定の待ち時間では、混んだマシンで監査の起動より先に落ちて目印が残らない
    await writeFile(path.join(root, 'scripts/audit-server.mjs'), `import {existsSync} from 'node:fs';process.send({ready:true,port:41234});setInterval(()=>{if(existsSync(${JSON.stringify(marker)}))process.exit(0)},50)`)
    assert.equal((await run(root).done).code, 1)
    const pid = Number(await readFile(marker, 'utf8'))
    assert.throws(() => process.kill(pid, 0))
    await gone()
  })
  scene('同じ待機区間でサーバー終了と監査成功が届いても失敗', async ({ source, fixture, run, gone }) => {
    const root = await fixture('both-exit', 'setInterval(()=>{},1000)')
    // イベントがポーリング再開前に両方届いた状態を固定する。
    await writeFile(path.join(root, 'scripts/audit-design.mjs'), source.replace(
      '  while (audit.result === undefined) {',
      '  server.result = 0; audit.result = 0;\n  while (audit.result === undefined) {'))
    assert.equal((await run(root).done).code, 1)
    await gone()
  })
  for (const errorCode of ['ESRCH', 'EPERM']) scene(`停止要求直前に群が消えて${errorCode}になっても解放`, async ({ source, fixture, run, gone }) => {
    const root = await fixture(`kill-race-${errorCode}`, '')
    const inject = `
const realKill = process.kill.bind(process)
process.kill = (pid, signal) => {
if (pid < 0 && signal === 'SIGTERM') {
  realKill(pid, 'SIGKILL')
  console.log('停止直前終了を注入')
  throw Object.assign(new Error('終了済み'), {code:'${errorCode}'})
}
return realKill(pid, signal)
}
`
    await writeFile(path.join(root, 'scripts/audit-design.mjs'), inject + source)
    const result = await run(root).done
    assert.match(result.output, /停止直前終了を注入/)
    assert.equal(result.code, 0, result.output)
    await gone()
  })
  scene('送信エラーで群が生存している場合はロックを保持', async ({ dir, lock, source, fixture, run }) => {
    const marker = path.join(dir, 'denied-groups')
    const root = await fixture('denied', '')
    const inject = `
import {appendFileSync} from 'node:fs'
const realKill = process.kill.bind(process)
process.kill = (pid, signal) => {
if (pid < 0 && signal === 'SIGTERM') {
  appendFileSync(${JSON.stringify(marker)}, String(pid)+'\\n')
  throw Object.assign(new Error('停止権限なし'), {code:'EPERM'})
}
return realKill(pid, signal)
}
`
    await writeFile(path.join(root, 'scripts/audit-design.mjs'), inject + source)
    try {
      const result = await finishWithin(run(root))
      assert.equal(result.code, 1, result.output)
      assert.match(result.output, /停止権限なし/)
      await access(lock)
    } finally {
      for (const group of (await readFile(marker, 'utf8')).trim().split('\n').map(Number)) {
        try { process.kill(group, 'SIGKILL') } catch (error) { if (error.code !== 'ESRCH') throw error }
      }
      await rm(lock, {recursive:true})
    }
  })
  scene('所有情報読取直後に先行が解放したら取得を再試行', async ({ lock, source, fixture, run, gone }) => {
    const root = await fixture('release-race', '')
    await mkdir(lock)
    await writeFile(path.join(lock, 'owner.json'), JSON.stringify({pid:2147483647}))
    // EEXISTと所有情報読取の後、先行監査の解放と終了を固定する。
    await writeFile(path.join(root, 'scripts/audit-design.mjs'), source.replace(
      '    if (owner && Number.isInteger(owner.pid)',
      "    await rm(lock, {recursive:true, force:true})\n    if (owner && Number.isInteger(owner.pid)"))
    assert.equal((await run(root).done).code, 0)
    await gone()
  })
  scene('残骸と待機期限は削除せず明示', async ({ lock, shortWaitSource, fixture, run }) => {
    await mkdir(lock)
    const root = await fixture('locked', '', shortWaitSource)
    await writeFile(path.join(lock, 'owner.json'), JSON.stringify({pid: 2147483647}))
    const stale = await run(root).done
    assert.match(stale.output, /ロックが残っています/)
    assert.notEqual(stale.code, 0)
    assert.match(stale.output, /harness-metric: stage=audit-lock seconds=\d+\.\d{3}/)
    await access(lock)
    await writeFile(path.join(lock, 'owner.json'), JSON.stringify({pid: process.pid}))
    assert.match((await run(root).done).output, /30分を超えて保持/)
    await access(lock)
    await rm(lock, {recursive:true})
  })
  scene('所有者が入れ替わり続けても全体の上限で打ち切る', async ({ lock, shortWaitSource, fixture, run }) => {
    // 実時間と別プロセスの書き込み間隔に依存せず、所有者交代と経過時間を固定する。
    // 同一所有者の期限より短い間隔で交代しても、全体の期限は延長されない。
    const start = shortWaitSource.indexOf('async function acquire()')
    const end = shortWaitSource.indexOf('async function signalGroup')
    const acquire = shortWaitSource.slice(start, end)
      .replace('  const holdLimit', '  let testNow = 0\n  const holdLimit')
      .replaceAll('Date.now()', 'testNow')
      .replace("owner = JSON.parse(await readFile(`${lock}/owner.json`, 'utf8'))",
        'owner = {pid: process.pid, root: `queued-${testNow}`}')
      .replace('await delay(200)', 'testNow += 1000')
    const fixtureSource = shortWaitSource.slice(0, start) + acquire + shortWaitSource.slice(end)
    await mkdir(lock)
    const owner = JSON.stringify({pid: process.pid, root: '先行監査'})
    await writeFile(path.join(lock, 'owner.json'), owner)
    const result = await finishWithin(run(await fixture('starved', '', fixtureSource)))
    assert.notEqual(result.code, 0)
    assert.match(result.output, /全体で3時間を超えました/)
    assert.doesNotMatch(result.output, /30分を超えて保持/)
    assert.match(result.output, /queued-8000/)
    assert.equal(await readFile(path.join(lock, 'owner.json'), 'utf8'), owner)
    await rm(lock, {recursive:true})
  })
  await Promise.all(scenes)
})

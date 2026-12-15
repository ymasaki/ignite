// 実際の入口を偽コマンドで通し、計測で失敗が隠れず後続工程が止まることを確かめる。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const commands = [
  'node --test --test-concurrency=2 scripts/hooks.test.mjs scripts/test-entry.test.mjs scripts/health.test.mjs scripts/audit-cache.test.mjs scripts/audit-runner.test.mjs scripts/serve-catalog.test.mjs scripts/release.test.mjs scripts/third-party-notices.test.mjs scripts/docs.test.mjs',
  'node scripts/docs.mjs',
  'node node_modules/typescript-native/bin/tsc --noEmit',
  'node node_modules/vitest/vitest.mjs run --dir tests --maxWorkers=2',
  'node scripts/build.mjs',
  'node dist/cli.js check',
  'npx playwright install chromium',
  'npm run audit:design',
  'node scripts/smoke.mjs',
]
const stages = ['harness', 'docs', 'types', 'unit', 'build', 'check', 'browser', 'catalog', 'smoke']

test('検査入口は全件を順番に実行し、どの工程の失敗でも終了値を保持して後続を止める', () => {
  const work = mkdtempSync(path.join(tmpdir(), 'ignite-test-entry-'))
  try {
    mkdirSync(path.join(work, 'scripts'))
    mkdirSync(path.join(work, 'bin'))
    copyFileSync(new URL('./test.sh', import.meta.url), path.join(work, 'scripts/test.sh'))
    for (const name of ['node', 'npx', 'npm']) writeFileSync(path.join(work, 'bin', name), `#!/bin/bash
command="$(basename "$0") $*"
printf '%s\\n' "$command" >> "$IGNITE_TEST_CALLS"
if [[ "$command" = "$IGNITE_TEST_FAIL" ]]; then exit 17; fi
`, { mode: 0o755 })
    const calls = path.join(work, 'calls')
    for (const failure of [-1, ...commands.keys()]) {
      writeFileSync(calls, '')
      // 進み具合の行の頭は既定と呼び出し元の指定を交互に確かめる。
      const prefix = failure % 2 ? 'progress:' : 'runner-progress:'
      const result = spawnSync('/bin/bash', ['scripts/test.sh'], {
        cwd: work, encoding: 'utf8',
        env: { ...process.env, PATH: `${path.join(work, 'bin')}:${process.env.PATH}`, IGNITE_TEST_CALLS: calls, IGNITE_TEST_FAIL: commands[failure] ?? '',
          IGNITE_PROGRESS_PREFIX: prefix === 'progress:' ? '' : prefix,
          DEVBOARD_FARM_CHECKS: '', DEVBOARD_RESOURCE_FARM: '', DEVBOARD_FARM_JOB: '' },
      })
      assert.equal(result.error, undefined)
      assert.equal(result.status, failure < 0 ? 0 : 17, result.stdout + result.stderr)
      const count = failure < 0 ? commands.length : failure + 1
      assert.deepEqual(readFileSync(calls, 'utf8').trim().split('\n'), commands.slice(0, count))
      assert.equal(result.stdout.split('\n').filter(line => line.startsWith(`${prefix} `)).length, count)
      assert.equal((result.stdout.match(/^harness-metric: /gm) ?? []).length, count)
      for (let i = 0; i < count; i++) assert.match(result.stdout,
        new RegExp(`harness-metric: stage=${stages[i]} seconds=\\d+ status=${i === failure ? 17 : 0}\\n`))
    }
  } finally { rmSync(work, { recursive: true, force: true }) }
})

test('不明な軽量モードを空の成功にしない', () => {
  for (const args of [['--unknown'], ['--commit', 'extra']]) {
    const result = spawnSync('bash', [fileURLToPath(new URL('./test.sh', import.meta.url)), ...args], { encoding: 'utf8' })
    assert.equal(result.status, 2)
    assert.match(result.stderr, /使い方/)
  }
})

test('合図と接続があるときだけ登録済みの重い工程を devboard-farm run へ送り、送れないときはローカルへ戻す', () => {
  const work = mkdtempSync(path.join(tmpdir(), 'ignite-test-farm-'))
  try {
    mkdirSync(path.join(work, 'scripts'))
    mkdirSync(path.join(work, 'bin'))
    copyFileSync(new URL('./test.sh', import.meta.url), path.join(work, 'scripts/test.sh'))
    for (const name of ['node', 'npx', 'npm', 'devboard-farm']) writeFileSync(path.join(work, 'bin', name), `#!/bin/bash
command="$(basename "$0") $*"
printf '%s\\n' "$command" >> "$IGNITE_TEST_CALLS"
if [[ "$command" = "$IGNITE_TEST_FAIL" ]]; then exit "\${IGNITE_TEST_FAIL_CODE:-17}"; fi
`, { mode: 0o755 })
    const calls = path.join(work, 'calls')
    const baseEnv = {
      ...process.env,
      PATH: `${path.join(work, 'bin')}:${process.env.PATH}`,
      IGNITE_TEST_CALLS: calls,
      IGNITE_TEST_FAIL: '',
      IGNITE_TEST_FAIL_CODE: '17',
      IGNITE_PROGRESS_PREFIX: '',
      DEVBOARD_FARM_CHECKS: '',
      DEVBOARD_RESOURCE_FARM: '',
      DEVBOARD_FARM_JOB: '',
    }

    // 1. 合図と接続があるとき、対象 4 工程が devboard-farm run へ送られる
    writeFileSync(calls, '')
    const delegated = spawnSync('/bin/bash', ['scripts/test.sh'], {
      cwd: work, encoding: 'utf8',
      env: { ...baseEnv, DEVBOARD_FARM_CHECKS: '1', DEVBOARD_RESOURCE_FARM: '/tmp/farm.sock' },
    })
    assert.equal(delegated.status, 0, delegated.stdout + delegated.stderr)
    assert.deepEqual(readFileSync(calls, 'utf8').trim().split('\n'), [
      commands[0],
      commands[1],
      'devboard-farm run typecheck',
      'devboard-farm run unit-test',
      commands[4],
      commands[5],
      commands[6],
      'devboard-farm run catalog-test',
      'devboard-farm run smoke-test',
    ])

    // 2. 接続資格だけで合図がなければ送らない
    writeFileSync(calls, '')
    const withoutSignal = spawnSync('/bin/bash', ['scripts/test.sh'], {
      cwd: work, encoding: 'utf8',
      env: { ...baseEnv, DEVBOARD_RESOURCE_FARM: '/tmp/farm.sock' },
    })
    assert.equal(withoutSignal.status, 0, withoutSignal.stdout + withoutSignal.stderr)
    assert.deepEqual(readFileSync(calls, 'utf8').trim().split('\n'), commands)

    // 3. 受け手ジョブ内（DEVBOARD_FARM_JOB=1）からは再送しない
    writeFileSync(calls, '')
    const insideFarm = spawnSync('/bin/bash', ['scripts/test.sh'], {
      cwd: work, encoding: 'utf8',
      env: { ...baseEnv, DEVBOARD_FARM_CHECKS: '1', DEVBOARD_RESOURCE_FARM: '/tmp/farm.sock', DEVBOARD_FARM_JOB: '1' },
    })
    assert.equal(insideFarm.status, 0, insideFarm.stdout + insideFarm.stderr)
    assert.deepEqual(readFileSync(calls, 'utf8').trim().split('\n'), commands)

    // 4. 工程未登録・旧プロトコル（終了コード 64）のときはローカルへフォールバックする
    writeFileSync(calls, '')
    const fallback = spawnSync('/bin/bash', ['scripts/test.sh'], {
      cwd: work, encoding: 'utf8',
      env: {
        ...baseEnv,
        DEVBOARD_FARM_CHECKS: '1',
        DEVBOARD_RESOURCE_FARM: '/tmp/farm.sock',
        IGNITE_TEST_FAIL: 'devboard-farm run catalog-test',
        IGNITE_TEST_FAIL_CODE: '64',
      },
    })
    assert.equal(fallback.status, 0, fallback.stdout + fallback.stderr)
    assert.deepEqual(readFileSync(calls, 'utf8').trim().split('\n'), [
      commands[0],
      commands[1],
      'devboard-farm run typecheck',
      'devboard-farm run unit-test',
      commands[4],
      commands[5],
      commands[6],
      'devboard-farm run catalog-test',
      commands[7],
      'devboard-farm run smoke-test',
    ])

    // 5. ファーム側のテスト失敗はそのまま終了コードを返して後続を止める
    writeFileSync(calls, '')
    const failed = spawnSync('/bin/bash', ['scripts/test.sh'], {
      cwd: work, encoding: 'utf8',
      env: {
        ...baseEnv,
        DEVBOARD_FARM_CHECKS: '1',
        DEVBOARD_RESOURCE_FARM: '/tmp/farm.sock',
        IGNITE_TEST_FAIL: 'devboard-farm run unit-test',
        IGNITE_TEST_FAIL_CODE: '17',
      },
    })
    assert.equal(failed.status, 17, failed.stdout + failed.stderr)
    assert.deepEqual(readFileSync(calls, 'utf8').trim().split('\n'), [
      commands[0],
      commands[1],
      'devboard-farm run typecheck',
      'devboard-farm run unit-test',
    ])
  } finally { rmSync(work, { recursive: true, force: true }) }
})

// node --expose-gc scripts/perf/geometry.mjs [ソースのディレクトリ]
// Node.js 24.15.0 以降。入力作成・ウォームアップ2回・明示GCを計測から外し、7回の中央値を出す。
import assert from 'node:assert/strict'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const root = path.resolve(process.argv[2] ?? path.join(import.meta.dirname, '../..'))
const source = file => import(pathToFileURL(path.join(root, file)).href)
const { squarify } = await source('src/ui/squarify.ts')
const { stackSegmentAt, stackLayout, stackSegments } = await source('src/ui/stackGeometry.ts')
const { stickyRows, stickyBranches } = await source('src/ui/tableSticky.ts')
const { fmtDateTime } = await source('src/format/date.ts')

function measure(name, run) {
  run()
  run()
  const times = Array.from({ length: 7 }, () => {
    global.gc?.()
    const start = performance.now()
    run()
    return performance.now() - start
  })
  console.log(name, times.sort((a, b) => a - b)[3].toFixed(3), 'ms')
}

for (const n of [100, 2000, 20000]) {
  const values = Array.from({ length: n }, (_, i) => (i * 37 % 997) + 1)
  let calls = 0
  assert.equal(squarify(values, value => { calls++; return value }, 1200, 800).length, n)
  console.log(`タイル ${n} 件の重み取得 ${calls} 回`)
  measure(`タイル ${n} 件`, () => squarify(values, value => value, 1200, 800))
}

const n = 20000
const depths = Array.from({ length: n }, (_, i) => i === 0 ? 0 : 1)
const tops = depths.map((_, i) => i * 32)
const heights = depths.map(() => 32)
// 変更前のソースを渡した場合も同じ行を検索できるようにする。
const branches = stickyBranches ? stickyBranches(depths) : depths
measure('階層表の2万行から1000回検索', () => {
  for (let i = 0; i < 1000; i++) {
    const scroll = (i * 97 % n) * 32
    stickyRows(branches, tops, heights, scroll + 3, scroll)
  }
})
const segs = stackSegments(heights, stackLayout(24))
measure('年表の2万列から1000回検索', () => {
  for (let i = 0; i < 1000; i++) stackSegmentAt(segs, (i * 97 % n) * segs[1].x)
})

const now = new Date('2026-12-01T00:00:00Z')
const dates = Array.from({ length: 10000 }, (_, i) => new Date(Date.UTC(2026, 11, 1, 0, -i)).toISOString())
measure('日付・時刻1万件', () => dates.map(date => fmtDateTime(date, now)))

// 高負荷時にテストファイルごとの forks 起動で 60 秒の上限へ達しないよう、
// ワーカーを再利用しつつ各ファイルを独立した VM コンテキストで隔離する。
import path from 'node:path'

export default {
  // 計測の見本（scripts/perf/parts/many.tsx）を単体テストからも読む
  resolve: { alias: [{ find: /^@ymasaki\/ignite$/, replacement: path.resolve(import.meta.dirname, 'src/index.ts') }] },
  test: {
    pool: 'vmForks',
  },
}

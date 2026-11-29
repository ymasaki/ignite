// 高負荷時にテストファイルごとの forks 起動で 60 秒の上限へ達しないよう、
// ワーカーを再利用しつつ各ファイルを独立した VM コンテキストで隔離する。
export default {
  test: {
    pool: 'vmForks',
  },
}

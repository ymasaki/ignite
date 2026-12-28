// 性能の総合点の計算。種類ごとに基準との比の相乗平均を出し、重みを付けてまとめる。
// 一部を大きく悪くして平均だけを良くする変更が得をしないよう、許す幅を超えて悪化した項目は重く数える。

/** 種類（キーの先頭 2 つ）ごとの重み。使う場面の多さで決める。合計は 1 */
export const WEIGHTS = {
  'parts/load': 0.12, 'parts/act': 0.18, 'parts/heap': 0.08,
  'many/mount': 0.12, 'many/step': 0.05, 'many/resize': 0.05, 'many/heap': 0.08,
  'catalog/load': 0.08, 'catalog/act': 0.08, 'catalog/idle': 0.02, 'catalog/heap': 0.04,
  'size/js': 0.04, 'size/css': 0.02,
  'node/cpu': 0.03, 'node/heap': 0.01,
}
/** 測るたびのぶれとして見逃す悪化の幅と、超えた分に掛ける倍率 */
const SLACK = Math.log(1.1)
const PENALTY = 3
/** 命令の数（百万）に足す下駄。もともと小さい処理の比が、わずかな差で大きく動かないようにする */
const FLOOR = 50
const floor = (group) => (/^size|heap$/.test(group) ? 0 : FLOOR)

export function total(metrics, baseline) {
  const lists = {}
  const worse = []
  for (const [key, value] of Object.entries(metrics)) {
    if (!Number.isFinite(value) || value < 0) throw new Error(`測れなかった項目があります: ${key} = ${value}`)
    const group = key.split('/').slice(0, 2).join('/')
    if (!(group in WEIGHTS)) throw new Error(`重みのない種類です: ${group}`)
    if (!(key in baseline)) throw new Error(`基準にない項目です: ${key}`)
    const log = Math.log((value + floor(group)) / (baseline[key] + floor(group)))
    if (log > SLACK) worse.push({ key, ratio: Math.exp(log) })
    ;(lists[group] ??= []).push(log + Math.max(0, log - SLACK) * PENALTY)
  }
  // 測った種類の項目が欠けていたら、速くなったのではなく測れていない
  for (const key of Object.keys(baseline)) {
    if (key.split('/').slice(0, 2).join('/') in lists && !(key in metrics)) throw new Error(`測っていない項目があります: ${key}`)
  }
  const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length
  let sum = 0
  let weight = 0
  const groups = {}
  for (const [group, list] of Object.entries(lists)) {
    groups[group] = 100 * Math.exp(mean(list))
    sum += WEIGHTS[group] * mean(list)
    weight += WEIGHTS[group]
  }
  return { score: Number((100 * Math.exp(sum / weight)).toFixed(3)), groups, worse: worse.sort((a, b) => b.ratio - a.ratio) }
}

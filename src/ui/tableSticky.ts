// 階層の表で見出しの下に積む行を決める。深さが変わったときだけ、上位の行とその範囲を拾う。
type Branch = { first: number; last: number }

/** 深さごとに、配下のある行の範囲を表の順に並べる。同じ深さの範囲どうしは重ならない。 */
export function stickyBranches(depths: number[]) {
  const levels = new Map<number, Branch[]>()
  const open: Branch[] = []
  for (let i = 0; i < depths.length; i++) {
    while (open.length && !(depths[i] > depths[open[open.length - 1].first])) {
      open.pop()!.last = i - 1
    }
    if (depths[i + 1] > depths[i]) {
      const branch = { first: i, last: depths.length - 1 }
      const level = levels.get(depths[i])
      if (level) level.push(branch)
      else levels.set(depths[i], [branch])
      open.push(branch)
    }
  }
  return levels
}

/** 見出しの下端 y0 から、各階層の固定位置 top（スクロール枠の上端から）を決める。 */
export function stickyRows(levels: Map<number, Branch[]>, tops: ArrayLike<number>, hs: ArrayLike<number>, y0: number, scrollTop: number) {
  const out: { i: number; top: number }[] = []
  let y = y0
  for (let depth = 0; levels.has(depth); depth++) {
    const level = levels.get(depth)!
    // 末尾の行の下端がまだ通り過ぎていない最初の範囲。末端だけが続く区間や深さの飛びもここで区別できる。
    let lo = 0, hi = level.length
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2)
      const last = level[mid].last
      if (tops[last] + hs[last] > y) hi = mid
      else lo = mid + 1
    }
    const branch = level[lo]
    if (!branch || tops[branch.first] > y - 0.5) break
    const top = Math.min(y, tops[branch.last] + hs[branch.last] - hs[branch.first]) - scrollTop
    out.push({ i: branch.first, top })
    y = top + scrollTop + hs[branch.first]
  }
  return out
}

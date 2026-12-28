// 計測と確認が返らないまま止まらないようにする、時間の制限とやり直し。

/** ms を超えたら、返らない処理を待つのをやめて失敗にする */
export async function limit(label, ms, work) {
  let timer
  const over = new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${label}: ${ms / 1000} 秒たっても終わりません`)), ms) })
  try {
    return await Promise.race([work(), over])
  } finally {
    clearTimeout(timer)
  }
}

/** 失敗か時間切れなら 1 度だけやり直す。work は、前の回の状態（ブラウザーなど）を引き継がずに始めること */
export async function retry(label, ms, work) {
  try {
    return await limit(label, ms, work)
  } catch (e) {
    console.error(`やり直し ${label}: ${String(e?.message ?? e).split('\n')[0]}`)
    return limit(label, ms, work)
  }
}

/** 全体の時間の上限。過ぎたら、その時点の様子を出して終わる。返す関数で解除する */
export function deadline(ms, describe) {
  const timer = setTimeout(() => {
    console.error(`全体が ${ms / 1000} 秒で終わりませんでした: ${describe()}`)
    process.exit(1)
  }, ms)
  return () => clearTimeout(timer)
}

/**
 * 止める合図を受けたら、その場で終わる。Playwright は合図でブラウザーだけを閉じるので、
 * 何もしないとやり直しが新しいブラウザーを開き続け、時間切れのあとも残る
 */
export function stopOnSignal() {
  for (const [name, code] of [['SIGTERM', 143], ['SIGINT', 130], ['SIGHUP', 129]]) process.on(name, () => process.exit(code))
}

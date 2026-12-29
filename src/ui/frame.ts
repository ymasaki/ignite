// 大きさを測る処理の置きどころをそろえる。測る（読む）と書くを交互に行うと、読むたびにブラウザがレイアウトを計算し直すので、
// 部品が多い画面では部品の数だけ計算が走る。読むのをレイアウトが済んだあとに回す・読むのを先にまとめる、の 2 つで避ける。

/** ほかの部品の処理とまとめて動かすので、1 つの失敗で残りを止めない（失敗はブラウザーのエラーとして知らせる） */
const attempt = <T>(fn: () => T): T | undefined => {
  try {
    return fn()
  } catch (e) {
    queueMicrotask(() => { throw e })
  }
}

const reads: (() => (() => void) | void)[] = []
let batching = false
const flush = () => {
  // 先にすべて測ってから、まとめて書く
  const writes = reads.splice(0).map(attempt)
  for (const write of writes) if (write) attempt(write)
}
/** 続けて呼ぶ処理の中で頼まれた measureThenWrite を、最後に 1 回でまとめて行う。処理が途中で list から消えたら呼ばない */
const runTogether = (list: Set<() => void>) => {
  batching = true
  for (const cb of list) attempt(cb)
  batching = false
  if (reads.length) flush()
}

/**
 * 同じ描画の中で頼まれた read（測る処理）を先にすべて呼び、read が返した書き込みをそのあとでまとめて行う。
 * 描画の直後・画面に出る前に動く。多数の部品が一度に描かれても、レイアウトの計算は 1 回で済む
 */
export function measureThenWrite(read: () => (() => void) | void) {
  if (reads.push(read) === 1 && !batching) queueMicrotask(flush)
}

let waiting = new Set<() => void>()
let running = waiting
let afterFrame = 0
let afterTimer = 0

/**
 * このあと描かれるフレームのレイアウトが済んでから cb を呼ぶ（中身が変わった直後に測ると、その場でレイアウトの計算を強いるため）。
 * 同じフレームに頼まれた処理は 1 回でまとめて呼び、measureThenWrite の測る・書くも 1 回にする。
 * 返した関数で取り消す（まとめて呼んでいる途中でも、まだの分は呼ばない）。裏のタブでは描画が止まるので、表に戻ったときに呼ばれる
 */
export function afterLayout(cb: () => void): () => void {
  // 同じ関数を別々に頼まれても、片方の取り消しでもう片方を消さない
  const run = () => cb()
  waiting.add(run)
  if (!afterFrame && !afterTimer) {
    afterFrame = requestAnimationFrame(() => {
      afterFrame = 0
      afterTimer = window.setTimeout(() => {
        afterTimer = 0
        running = waiting
        waiting = new Set()
        runTogether(running)
      }, 0)
    })
  }
  return () => {
    running.delete(run)
    if (!waiting.delete(run) || waiting.size) return
    cancelAnimationFrame(afterFrame)
    window.clearTimeout(afterTimer)
    afterFrame = afterTimer = 0
  }
}

let resizeObserver: ResizeObserver | undefined
const resizeTargets = new Map<Element, Set<() => void>>()

/**
 * 要素の大きさが変わったら cb を呼ぶ。1 つの ResizeObserver を全部品で共有し、同じ通知で届いた分をまとめて呼ぶ
 * （measureThenWrite と組み合わせると、窓の幅を変えたときの測る・書くが 1 回のレイアウトで済む）。
 * ほかの部品がすでに見ている要素では最初の通知が届かないので、最初の配置は呼ぶ側で行う。返した関数でやめる
 */
export function observeResize(el: Element, cb: () => void): () => void {
  if (typeof ResizeObserver !== 'function') return () => {}
  resizeObserver ??= new ResizeObserver((entries) => {
    const list = new Set<() => void>()
    for (const { target } of entries) for (const fn of resizeTargets.get(target) ?? []) list.add(fn)
    runTogether(list)
  })
  let list = resizeTargets.get(el)
  if (!list) {
    resizeTargets.set(el, (list = new Set()))
    resizeObserver.observe(el)
  }
  list.add(cb)
  return () => {
    if (!list.delete(cb) || list.size) return
    resizeTargets.delete(el)
    resizeObserver?.unobserve(el)
    if (resizeTargets.size) return
    resizeObserver?.disconnect()
    resizeObserver = undefined
  }
}

/** 画面やスクロール枠から外れたときに装飾を休めるための ref。動きを繰り返す要素だけに付ける。 */
export function watchMotion(el: HTMLElement | null) {
  if (!el || typeof IntersectionObserver !== 'function') return
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) el.toggleAttribute('data-offscreen', !entry.isIntersecting)
  })
  observer.observe(el)
  return () => {
    observer.disconnect()
    observer.takeRecords()
    el.removeAttribute('data-offscreen')
  }
}

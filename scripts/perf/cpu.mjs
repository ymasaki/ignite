// プロセスが実行した命令の数を読む（macOS）。端末の混み具合で変わる経過時間の代わりに、仕事の量そのものを比べる。
import { spawn } from 'node:child_process'
import path from 'node:path'
import { createInterface } from 'node:readline'

/** 命令の数を読む補助プロセスを起動する。使い終わったら close を呼ぶ */
export function openCpu() {
  if (process.platform !== 'darwin') throw new Error('命令の数は macOS でだけ測れます')
  const child = spawn('/usr/bin/python3', [path.join(import.meta.dirname, 'cpu.py')], { stdio: ['pipe', 'pipe', 'inherit'] })
  const waiting = []
  let failure
  const fail = (error) => {
    failure ??= error
    for (const { reject } of waiting.splice(0)) reject(failure)
  }
  child.on('error', fail)
  child.on('exit', (code) => fail(new Error(`命令の数を読む補助が終了しました（${code}）`)))
  createInterface({ input: child.stdout }).on('line', (line) => waiting.shift()?.resolve(JSON.parse(line)))
  const read = (pids) => new Promise((resolve, reject) => {
    if (failure) return reject(failure)
    waiting.push({ resolve, reject })
    child.stdin.write(`${pids.join(' ')}\n`)
  })
  return { read, close: () => child.stdin.end() }
}

/** このブラウザー（1 つのプロセスで動かす。browser.mjs の LAUNCH）が実行した命令の合計を読む関数を作る */
export async function browserInstructions(browser, cpu) {
  const cdp = await browser.newBrowserCDPSession()
  const { processInfo } = await cdp.send('SystemInfo.getProcessInfo')
  const pids = processInfo.map((p) => p.id)
  return async () => {
    const values = await cpu.read(pids)
    if (!values.some((v) => v?.instructions)) throw new Error('ブラウザーの命令の数を読めませんでした')
    return values.reduce((sum, v) => sum + (v?.instructions ?? 0), 0)
  }
}

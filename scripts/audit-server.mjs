// listen の成功と実際のポートを親へ通知する。HTTP応答で他者のサーバーを準備完了と誤認しない。
// ポートは固定せず、OSが選んだ空きポートを使う（他の監査・開発サーバーとぶつからない）。
import { fileURLToPath } from 'node:url'
import { createServer } from 'vite'
const server = await createServer({
  configFile: fileURLToPath(new URL('../catalog/vite.config.ts', import.meta.url)),
  server: { host: '127.0.0.1', port: 0, strictPort: true },
})
await server.listen()
process.send({ listening: true })

// 依存の事前バンドルを済ませてから準備完了を知らせる。キャッシュ（node_modules/.vite）がないと
// バンドルに1分を超え、そのあいだに開いたページが監査のテストの期限を超えるため。
const client = server.environments.client
await client.warmupRequest('/src/main.tsx')
await client.waitForRequestsIdle()
for (;;) {
  const optimizer = client.depsOptimizer
  await optimizer?.scanProcessing
  const pending = Object.values(optimizer?.metadata.discovered ?? {})
  if (!pending.length) break
  await Promise.all(pending.map(dep => dep.processing))
}
process.send({ ready: true, port: server.httpServer.address().port })

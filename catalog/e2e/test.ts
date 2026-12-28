import { test as base, type Browser, type BrowserContextOptions } from '@playwright/test'
import { setCatalogTime } from './clock'
import { prepareOfflinePage } from '../../audit/network'

export { expect } from '@playwright/test'
// 部品の操作確認も画面監査と同じ外部通信の条件で実行する。
export const test = base.extend<object, { browser: Browser }>({
  // ビルド済みのカタログで動かすとき（scripts/perf/guard.mjs）は、1 つの組に 1 つのブラウザーを使う（理由は scripts/perf/browser.mjs）
  browser: [async ({ playwright }, use) => {
    if (!process.env.IGNITE_E2E_DIST) {
      const browser = await playwright.chromium.launch()
      await use(browser)
      await browser.close()
      return
    }
    const { browserPool } = await import('../../scripts/perf/browser.mjs')
    const pool = browserPool(3)
    const first = await pool.take()
    await use(new Proxy(first, {
      get(target, key) {
        if (key !== 'newContext') {
          const value = Reflect.get(target, key, target)
          return typeof value === 'function' ? value.bind(target) : value
        }
        return async (options?: BrowserContextOptions) => {
          const browser = await pool.take()
          const context = await browser.newContext(options)
          context.on('close', () => { void browser.close() })
          return context
        }
      },
    }))
    await Promise.all([first.close(), pool.close()])
  }, { scope: 'worker' }],
  page: async ({ page }, use) => {
    await setCatalogTime(page)
    await prepareOfflinePage(page)
    // 通信できない場所では、サーバーの代わりにビルド済みのカタログを直接渡す（scripts/perf/guard.mjs）
    if (process.env.IGNITE_E2E_DIST) {
      const { routeDist, warmInput } = await import('../../scripts/perf/browser.mjs')
      await warmInput(page)
      await routeDist(page.context(), process.env.IGNITE_E2E_DIST, JSON.parse(process.env.IGNITE_E2E_EXTRA ?? '{}'))
    }
    await use(page)
  },
})

import { test as base } from '@playwright/test'
import { setCatalogTime } from './clock'
import { prepareOfflinePage } from '../../audit/network'

export { expect } from '@playwright/test'
// 部品の操作確認も画面監査と同じ外部通信の条件で実行する。
export const test = base.extend({
  page: async ({ page }, use) => {
    await setCatalogTime(page)
    await prepareOfflinePage(page)
    // 通信できない場所では、サーバーの代わりにビルド済みのカタログを直接渡す（scripts/perf/guard.mjs）
    if (process.env.IGNITE_E2E_DIST) {
      const { routeDist } = await import('../../scripts/perf/browser.mjs')
      await routeDist(page.context(), process.env.IGNITE_E2E_DIST, JSON.parse(process.env.IGNITE_E2E_EXTRA ?? '{}'))
    }
    await use(page)
  },
})

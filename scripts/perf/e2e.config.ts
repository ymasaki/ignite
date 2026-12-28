import { defineConfig } from '@playwright/test'

// 部品の操作の確認（catalog/e2e/parts.e2e.ts）を、ビルド済みのカタログで通信なしに動かす設定。guard.mjs が使う。
// 取り込み前の確認は、開発用サーバーと共通ロックを使う npm run audit:design のまま。
export default defineConfig({
  testDir: '../../catalog/e2e',
  testMatch: 'parts.e2e.ts',
  fullyParallel: true,
  workers: Number(process.env.IGNITE_E2E_WORKERS) || 5,
  timeout: 60000,
  // ブラウザーの起動が混み合うと短い動きを見逃すことがある。本当の不具合なら何回でも落ちる
  retries: 2,
  reporter: [['dot']],
  outputDir: process.env.IGNITE_E2E_OUTPUT,
  globalTimeout: 10 * 60_000,
  use: { baseURL: 'http://127.0.0.1', locale: 'ja-JP', timezoneId: 'Asia/Tokyo' },
})

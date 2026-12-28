import type { BrowserContext } from '@playwright/test'
/** 通信を使わずに、ビルド済みの画面をこの context へ直接渡す。戻り値は画面の URL の頭 */
export function routeDist(context: BrowserContext, dist: string, extra?: Record<string, string>): Promise<string>

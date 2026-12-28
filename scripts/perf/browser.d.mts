import type { Browser, BrowserContext, Page } from '@playwright/test'
/** 通信を使わずに、ビルド済みの画面をこの context へ直接渡す。戻り値は画面の URL の頭 */
export function routeDist(context: BrowserContext, dist: string, extra?: Record<string, string>): Promise<string>
/** 1 つの組（context）につき 1 つずつ使うブラウザーを、先に spare 個起動しておいて渡す */
export function browserPool(spare: number): { take(): Promise<Browser>; close(): Promise<void> }
/** 最初の入力だけにかかる待ちを、空の画面で先に済ませる */
export function warmInput(page: Page): Promise<void>

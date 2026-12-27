import path from 'node:path'
import { expect } from '@playwright/test'
import { setCatalogTime } from './clock'
import { defineIgniteAudit } from '../../audit/index'


defineIgniteAudit({
  open: async (page, url) => {
    await setCatalogTime(page)
    await page.goto(url)
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 30000 })
    await expect(page.locator('#boot')).toHaveCount(0)
  },
  outDir: path.join(import.meta.dirname, '../test-results-audit'),
  // 7 章の例外: 部品を見せるための見本の枠（角丸の見本・端末の枠・面の中に並べた KPI とキャンバスの見本）
  nestOk: ['.cat-box', '.cat-phone', '.cat-demo-frame', '.cat-canvas', '.kpis'],
  // 1 章の例外: ログインの型は、アプリでは AppShell の外（測らない場所）に置く。カタログは見本として本体の中に出すので、面の下の補足（見本の形の切り替え）を除く
  bareOk: ['.auth-foot'],
  exceptions: [{ match: /^主ボタンは 1 つまで 画面 .*（登録する・送信する.*）$/, why: '7 章の例外: ボタンの見本の画面は、主ボタンの使い方を並べて見せる' }],
  screens: [
    { name: '概要', path: '/' },
    { name: 'セットアップ', path: '/?nav=setup' },
    { name: 'セットアップ（ダーク）', path: '/?nav=setup&mode=dark' },
    { name: '色', path: '/?nav=color' },
    { name: '文字', path: '/?nav=type' },
    { name: '形と余白', path: '/?nav=shape' },
    { name: '動き', path: '/?nav=motion' },
    { name: 'ボタン', path: '/?nav=actions' },
    { name: '切り替えと移動', path: '/?nav=navigate' },
    { name: 'フォーム', path: '/?nav=forms' },
    { name: 'フォーム（エラー）', path: '/?nav=forms', act: (page) => page.getByRole('button', { name: '保存する' }).click() },
    { name: '知らせと確認', path: '/?nav=feedback' },
    { name: '窓', path: '/?nav=feedback', act: (page) => page.getByRole('button', { name: '窓を開く' }).click() },
    { name: '削除の確認', path: '/?nav=feedback&mode=dark', act: (page) => page.getByRole('button', { name: '削除する' }).click() },
    { name: '入力つきの削除確認', path: '/?nav=feedback', act: (page) => page.getByRole('button', { name: '消去する' }).click() },
    { name: '知らせ', path: '/?nav=feedback', act: async (page) => { await page.getByRole('button', { name: '完了を知らせる' }).click(); await page.getByRole('button', { name: '失敗を知らせる' }).click() } },
    { name: 'カレンダー', path: '/?nav=forms', act: (page) => page.getByRole('button', { name: /^期限/ }).click() },
    { name: '候補の一覧', path: '/?nav=forms&skin=blue', act: (page) => page.getByRole('combobox', { name: '拠点' }).click() },
    { name: '操作の一覧', path: '/?nav=actions', act: (page) => page.getByRole('button', { name: '操作', exact: true }).click() },
    { name: '部品の検索', path: '/', act: (page) => page.getByRole('combobox', { name: '部品を探す' }).fill('ぼたん') },
    { name: '候補を出す検索', path: '/?nav=forms', act: (page) => page.getByRole('combobox', { name: '人やプロジェクトを探す' }).fill('sato') },
    { name: '候補を出す検索（該当なし）', path: '/?nav=forms&mode=dark', act: (page) => page.getByRole('combobox', { name: '人やプロジェクトを探す' }).fill('zzz') },
    { name: 'テーマ', path: '/?nav=color', act: (page) => page.getByRole('button', { name: 'テーマを変える' }).click() },
    { name: 'アイコンとタグ', path: '/?nav=marks' },
    { name: '一覧と表', path: '/?nav=data' },
    { name: 'グラフと数字', path: '/?nav=charts' },
    { name: '一覧の型', path: '/?nav=list' },
    { name: '検索欄のないヘッダー', path: '/?nav=header' },
    { name: '一覧の型（詳細）', path: '/?nav=list&open=p1' },
    { name: '常に出す詳細の型', path: '/?nav=pinned' },
    { name: 'グローバルヘッダーの型', path: '/?nav=globalheader' },
    { name: 'グローバルヘッダーの型（メニュー）', path: '/?nav=globalheader&view=projects&mode=dark', act: async (page) => { const menu = page.locator('.ghead-nav > .popover > button'); if (await menu.count()) { await menu.click(); await page.waitForTimeout(300) } } },
    { name: 'グローバルヘッダーの型（詳細）', path: '/?nav=globalheader&view=projects&open=p1' },
    { name: 'グローバルヘッダーの型（設定・ダーク）', path: '/?nav=globalheader&view=settings&mode=dark' },
    { name: 'グローバルヘッダーの型（文字 特大）', path: '/?nav=globalheader&view=members&skin=blue', assist: { text: 'larger' } },
    { name: 'ダッシュボードの型', path: '/?nav=dashboard' },
    { name: '設定の型', path: '/?nav=settings' },
    { name: '設定の型（バージョン履歴）', path: '/?nav=settings&open=releases', act: (page) => page.locator('.pwrap .section-t').first().waitFor({ state: 'attached' }) },
    { name: '設定の型（ライセンス）', path: '/?nav=settings&open=license-react&mode=dark' },
    { name: 'ログインの型', path: '/?nav=login' },
    { name: 'レスポンシブ表示', path: '/?nav=responsive' },
    { name: 'ログインの型（入力エラー）', path: '/?nav=login', act: async (page) => { await page.getByRole('button', { name: 'ログインする' }).click(); await page.waitForTimeout(350) } },
    { name: 'ログインの型（失敗）', path: '/?nav=login&skin=blue', act: async (page) => { await page.getByRole('textbox', { name: 'メールアドレス' }).fill('a@example.com'); await page.getByRole('textbox', { name: 'パスワード' }).fill('secret'); await page.keyboard.press('Enter'); await page.getByRole('status').filter({ hasText: '違います' }).waitFor() } },
    { name: 'ログインの型（外部認証）', path: '/?nav=login&mode=dark', act: async (page) => { await page.getByRole('button', { name: '外部認証あり' }).click(); await page.getByText('または').waitFor() } },
    { name: 'ログインの型（2 段階認証）', path: '/?nav=login', act: async (page) => { await page.getByRole('button', { name: '2 段階認証' }).click(); await page.getByRole('textbox', { name: '確認コード' }).waitFor() } },
    { name: 'ログインの型（2 段階認証の失敗）', path: '/?nav=login&mode=dark', act: async (page) => { await page.getByRole('button', { name: '2 段階認証' }).click(); await page.getByRole('textbox', { name: '確認コード' }).fill('111111'); await page.locator('.ff-error').filter({ hasText: 'コードが違います' }).waitFor(); await page.waitForTimeout(350) } },
    { name: '一覧の型（ダーク）', path: '/?nav=list&mode=dark' },
    { name: '概要（ダーク）', path: '/?mode=dark' },
    { name: 'ダッシュボードの型（ブルー）', path: '/?nav=dashboard&skin=blue' },
    { name: 'ボタン（グリーン）', path: '/?nav=actions&skin=green' },
    { name: '一覧の型（文字 特大）', path: '/?nav=list', assist: { text: 'larger' } },
    { name: '設定の型（コントラスト 強く）', path: '/?nav=settings&mode=dark', assist: { contrast: 'more', underline: true, focus: true } },
  ],
  states: [
    { name: '一覧: 状態を切り替える', path: '/?nav=list', before: '.lscreen-bar', act: (page) => page.getByRole('group', { name: '状態で絞り込む' }).getByRole('button', { name: '完了' }).click(), after: '.lscreen-bar' },
    { name: 'ファイル: 受け取って送信を始める', path: '/?nav=forms&spec=file', before: '.filedrop .fd-zone', act: (page) => page.locator('.filedrop input[type=file]').first().setInputFiles([{ name: 'brief.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(2_500_000) }]), after: '.filedrop .fd-zone' },
  ],
  reveals: [{ name: 'プロジェクトの詳細', path: '/?nav=list&open=p1' }, { name: 'グローバルヘッダーの詳細', path: '/?nav=globalheader&view=projects&open=p1' }],
  hoverScreens: [{ name: 'プルダウンの一覧', path: '/?nav=forms', act: async (page) => { await page.getByRole('button', { name: /^並び順/ }).click(); await page.waitForTimeout(300) } }],
})

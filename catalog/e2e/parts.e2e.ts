import { writeFile } from 'node:fs/promises'
import AxeBuilder from '@axe-core/playwright'
import { expect, test } from './test'

// axe に見えない動きのある操作（DESIGN.md 12 章）。キーボードだけで使えること、フォーカスの行き先、日本語の入力の確定

const open = async (page: import('@playwright/test').Page, nav: string) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto(`/?nav=${nav}`)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 30000 })
  await expect(page.locator('#boot')).toHaveCount(0)
}

test('Dialog: 開くと中へ移り、Tab は外へ出ず、Esc で閉じて元へ戻る', async ({ page }) => {
  await open(page, 'feedback')
  const opener = page.getByRole('button', { name: '窓を開く' })
  await opener.focus()
  await page.keyboard.press('Enter')
  const dialog = page.getByRole('dialog', { name: '名前を変える' })
  await expect(dialog).toBeVisible()
  await expect(page.getByRole('textbox', { name: '新しい名前' })).toBeFocused()
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press('Tab')
    const inside = await page.evaluate(() => !!document.activeElement?.closest('dialog') || document.activeElement === document.body)
    expect(inside).toBe(true)
  }
  await page.getByRole('textbox', { name: '新しい名前' }).focus()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(opener).toBeFocused()
})

test('CodeBlock: 全角は半角 2 桁にそろい、コピーは元のコードで、はみ出す欄はキーボードで送れる', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await open(page, 'code')
  const grid = page.locator('figure.cb', { hasText: '桁の確認' })
  const rights = await grid.locator('.cb-ln').evaluateAll((ls) => ls.map((l) => {
    const r = document.createRange()
    // 装飾のない末尾も含めて、行の文字が占める範囲を測る。
    r.selectNodeContents(l)
    return r.getBoundingClientRect().right
  }))
  for (const r of rights) expect(Math.abs(r - rights[0])).toBeLessThan(0.5)

  const numbered = page.locator('figure.cb', { hasText: 'retry.ts' })
  await numbered.getByRole('button', { name: 'retry.tsをコピー' }).click()
  await expect(numbered.getByRole('button', { name: 'コピーしました' })).toBeVisible()
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  expect(copied.startsWith('// 失敗したら')).toBe(true)
  expect(copied).toContain('\n  throw new Error')

  const log = page.getByRole('region', { name: 'sync.log' })
  await log.focus()
  await expect(log).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await expect.poll(() => log.evaluate((el) => el.scrollTop)).toBeGreaterThan(0)
})

test('Dialog: 中のプルダウンを Esc で閉じても、窓は閉じない', async ({ page }) => {
  await open(page, 'feedback')
  await page.getByRole('button', { name: '窓を開く' }).click()
  await page.getByRole('button', { name: /^権限/ }).click()
  await expect(page.getByRole('listbox')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('listbox')).toHaveCount(0)
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('ConfirmDialog: 危険な確定は、はじめのフォーカスが取り消しにあり、確定すると結果を知らせる', async ({ page }) => {
  await open(page, 'feedback')
  await page.getByRole('button', { name: '削除する' }).click()
  const box = page.getByRole('alertdialog')
  await expect(box.getByRole('button', { name: 'やめる' })).toBeFocused()
  await box.getByRole('button', { name: '削除する' }).click()
  await expect(box).toHaveCount(0)
  await expect(page.locator('.toast', { hasText: '1件削除しました' })).toBeVisible()
  await page.getByRole('button', { name: '元に戻す' }).click()
  await expect(page.locator('.toast', { hasText: '元に戻しました' })).toBeVisible()
})

test('DangerZone と確認入力つき ConfirmDialog: 確認文字が一致するまで確定できず、開き直すと入力が戻る', async ({ page }) => {
  await open(page, 'feedback')
  const zone = page.locator('.danger-zone')
  await expect(zone.getByRole('heading', { level: 3, name: '危険な操作' })).toBeVisible()
  await zone.getByRole('button', { name: '消去する' }).click()
  const box = page.getByRole('alertdialog', { name: 'このプロジェクトを削除しますか' })
  await expect(box).toHaveClass(/danger/)
  await expect(box.locator('.danger-stripe')).toBeVisible()
  await expect(box.locator('.dlg-danger-ic')).toBeVisible()
  await expect(box.getByRole('button', { name: 'やめる' })).toBeFocused()
  const confirmBtn = box.getByRole('button', { name: '削除する' })
  await expect(confirmBtn).toBeDisabled()
  const input = box.getByRole('textbox')
  await input.fill('ignite')
  await expect(confirmBtn).toBeDisabled()
  await input.fill('ignite-web')
  await expect(confirmBtn).toBeEnabled()
  await confirmBtn.click()
  await expect(box).toHaveCount(0)
  await expect(page.locator('.toast', { hasText: '削除しました' })).toBeVisible()
  await zone.getByRole('button', { name: '消去する' }).click()
  await expect(box.getByRole('textbox')).toHaveValue('')
  await expect(box.getByRole('button', { name: '削除する' })).toBeDisabled()
})

test('Toast: 失敗の知らせは自動で消えず、× で閉じる。完了の知らせは載せているあいだ消えない', async ({ page }) => {
  await page.clock.install()
  await open(page, 'feedback')
  await page.getByRole('button', { name: '失敗を知らせる' }).click()
  await page.getByRole('button', { name: '完了を知らせる' }).click()
  const ok = page.locator('.toast.ok')
  await ok.hover()
  await page.clock.runFor(10000)
  await expect(ok).toBeVisible()
  await page.mouse.move(10, 10)
  await page.clock.runFor(6000)
  await expect(ok).toHaveCount(0)
  const bad = page.locator('.toast.danger')
  await expect(bad).toBeVisible()
  await bad.getByRole('button', { name: '知らせを閉じる' }).click()
  await expect(bad).toHaveCount(0)
})

test('Menu: ↑↓ で移り、押せない項目を飛ばし、Enter で実行して元のボタンへ戻る', async ({ page }) => {
  await open(page, 'actions')
  const btn = page.getByRole('button', { name: '操作', exact: true })
  await btn.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menuitem', { name: '編集する' })).toBeFocused()
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('menuitem', { name: '削除する' })).toBeFocused()
  await page.keyboard.press('Home')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('menu')).toHaveCount(0)
  await expect(btn).toBeFocused()
  await expect(page.locator('.toast', { hasText: '複製しました' })).toBeVisible()
})

test('Combobox: 打って絞り、↓ と Enter で選ぶ。変換の確定の Enter では選ばない。空にすると選択を外す', async ({ page }) => {
  await open(page, 'forms')
  const box = page.getByRole('combobox', { name: '拠点' })
  await box.fill('京')
  await expect(page.getByRole('option')).toHaveText(['東京', '京都'])
  // 変換中の Enter（isComposing）では閉じない
  await box.evaluate((el) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, isComposing: true })))
  await expect(page.getByRole('listbox')).toBeVisible()
  // Safari は確定の Enter を isComposing なしの keyCode 229 で送る。これでも選ばない
  await box.evaluate((el) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, keyCode: 229 })))
  await expect(page.getByRole('listbox')).toBeVisible()
  await expect(box).toHaveValue('京')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('Enter')
  await expect(box).toHaveValue('京都')
  await box.fill('')
  await page.keyboard.press('Tab')
  await expect(box).toHaveValue('')
})

test('DatePicker: 矢印と PageDown で動かし、Enter で選んでボタンへ戻る', async ({ page }) => {
  await open(page, 'forms')
  const btn = page.getByRole('button', { name: /^期限/ })
  await btn.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('button', { name: '2026年10月15日 木曜日', exact: true })).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await page.keyboard.press('PageDown')
  await expect(page.getByRole('button', { name: '2026年11月16日 月曜日', exact: true })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(btn).toHaveAccessibleName(/^期限: (2026\/)?11\/16$/)
  await expect(btn).toBeFocused()
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('grid')).toHaveCount(0)
  await expect(btn).toBeFocused()
})

test('DatePicker: 日付を確定するとアイコンの紙を角から反らせて上へめくり、終わると片づける。選択を外すときと動きを減らす設定では動かさない', async ({ page }) => {
  await open(page, 'forms')
  const btn = page.getByRole('button', { name: /^期限/ })
  const sheet = btn.locator('.cal-sheet')
  await expect(sheet).toHaveCount(0)
  await btn.click()
  await page.getByRole('button', { name: '2026年10月20日 火曜日', exact: true }).click()
  await expect(btn).toBeFocused()
  // 時計を止めて、動きの途中の紙の形を測る（アイコンの座標。とじ目は y=11、紙は x 4〜20・y 11〜21）
  const at = (s: number) => sheet.evaluate((el: SVGPathElement, s) => {
    const svg = el.ownerSVGElement!
    svg.pauseAnimations()
    svg.setCurrentTime(el.querySelector('animate')!.getStartTime() + s)
    const b = el.getBBox()
    return { top: +b.y.toFixed(1), bottom: +(b.y + b.height).toFixed(1), left: +b.x.toFixed(1), right: +(b.x + b.width).toFixed(1), opacity: +getComputedStyle(el).opacity }
  }, s)
  // 角が反り上がる: 右下の角だけが持ち上がり、左下はまだ下端にある
  const peel = await at(0.144)
  expect(peel).toMatchObject({ top: 11, bottom: 21, right: 20 })
  // とじ具を越えると、紙はとじ目より上へ倒れて消えていく
  const over = await at(0.58)
  expect(over.bottom).toBe(11)
  expect(over.top).toBeLessThan(6)
  expect(over.opacity).toBeLessThan(0.2)
  await sheet.evaluate((el: SVGPathElement) => el.ownerSVGElement!.unpauseAnimations())
  await expect(sheet).toHaveCount(0)
  // 同じ日をもう一度確定してもめくる（確定の手応え）
  await btn.click()
  await page.getByRole('button', { name: '2026年10月20日 火曜日', exact: true }).click()
  await expect(sheet).toHaveCount(1)
  await expect(sheet).toHaveCount(0)
  await page.evaluate(() => (document.documentElement.dataset.motion = 'reduce'))
  await btn.click()
  await page.getByRole('button', { name: '2026年10月21日 水曜日', exact: true }).click()
  await expect(btn).toHaveAccessibleName(/^期限: (2026\/)?10\/21$/)
  expect(await sheet.count()).toBe(0)
  await page.evaluate(() => delete document.documentElement.dataset.motion)
  await btn.click()
  await page.getByRole('button', { name: '選択を外す' }).click()
  await expect(btn).toHaveAccessibleName(/^期限: 日付を選ぶ$/)
  expect(await sheet.count()).toBe(0)
})

test('DatePicker: 月を送ると日付を表の幅でスライドさせ、見出しの数字を回し、キーの移動ではフォーカスを保つ', async ({ page }) => {
  await open(page, 'forms')
  await page.getByRole('button', { name: /^期限/ }).click()
  const grid = page.getByRole('grid')
  const box = page.locator('.cal-grid')
  // 本物の日付（入ってくる側）と前の月の写し（出ていく側）の動きの始まりと終わり
  const moves = () => box.evaluate((el) => ({
    in: el.querySelector('table:not(.cal-ghost) tbody')!.getAnimations().map((a) => String(((a.effect as KeyframeEffect).getKeyframes()[0] as { transform?: string }).transform)),
    out: [...el.querySelectorAll('.cal-ghost tbody')].flatMap((b) => b.getAnimations().map((a) => String(((a.effect as KeyframeEffect).getKeyframes().at(-1) as { transform?: string }).transform))),
  }))
  const still = { in: [], out: [] }
  await expect.poll(moves).toEqual(still)
  // 開くときの動き（popIn）を終えてから測る
  await page.locator('.datepicker .popover-body').evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
  const before = await box.boundingBox()
  await page.getByRole('button', { name: '次の月' }).click()
  expect(await moves()).toEqual({ in: ['translateX(100%)'], out: ['translateX(-100%)'] })
  // 送っている間も外枠の大きさは変わらず、写しは読み上げ・キー操作の対象にならない
  expect(await box.boundingBox()).toEqual(before)
  await expect(grid).toHaveCount(1)
  await expect(page.locator('.cal-ghost')).toHaveAttribute('aria-hidden', 'true')
  await expect(page.locator('.cal-ghost [tabindex]')).toHaveCount(0)
  await expect(page.locator('.cal-head .roll-sr')).toHaveText(['2026', '11'])
  // 途中で押し直しても写しは 1 枚だけ。終われば消える
  await page.getByRole('button', { name: '前の月' }).click()
  expect(await moves()).toEqual({ in: ['translateX(-100%)'], out: ['translateX(100%)'] })
  await expect(page.locator('.cal-ghost')).toHaveCount(0)
  await expect(page.locator('.cal-head .roll-sr')).toHaveText(['2026', '10'])
  // 同じ月の中の移動は動かさず、月をまたいだキー操作でもフォーカスは日付に残る
  await page.getByRole('button', { name: '2026年10月15日 木曜日', exact: true }).focus()
  await page.keyboard.press('ArrowRight')
  expect(await moves()).toEqual(still)
  await page.keyboard.press('PageDown')
  expect((await moves()).in).toEqual(['translateX(100%)'])
  await expect(page.getByRole('button', { name: '2026年11月16日 月曜日', exact: true })).toBeFocused()
  // 動きを減らす設定では動かさない
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect.poll(moves).toEqual(still)
  await page.getByRole('button', { name: '次の月' }).click()
  expect(await moves()).toEqual(still)
  await expect(page.locator('.cal-ghost')).toHaveCount(0)
})

test('NumberField: 全角の数字を読み、離すと上限へ収め、↑↓ で増減する', async ({ page }) => {
  await open(page, 'forms')
  const box = page.getByRole('spinbutton', { name: '人数' })
  await box.fill('１２')
  await box.blur()
  await expect(box).toHaveValue('10')
  await box.focus()
  await page.keyboard.press('ArrowDown')
  await expect(box).toHaveValue('9')
  const rate = page.getByRole('spinbutton', { name: '割合' })
  await rate.focus()
  await page.keyboard.press('ArrowUp')
  await expect(rate).toHaveValue('0.6')
})

test('NumberField: − ＋・外からの変更で変えた直後だけ数字を回し、打ち込むと欄の文字に戻る', async ({ page }) => {
  await open(page, 'forms')
  const input = page.getByRole('spinbutton', { name: '人数' })
  const box = input.locator('..')
  const before = Number(await input.inputValue())
  await page.getByRole('button', { name: '人数を増やす' }).click()
  await expect(box).toHaveClass(/rolling/)
  await expect(input).toHaveAttribute('aria-valuenow', String(before + 1))
  // 回る数字は飾り（読み上げは欄の値）。欄の文字は透明にして重ねた数字を見せる
  await expect(box.locator('.nf-roll')).toHaveAttribute('aria-hidden', 'true')
  expect(await input.evaluate((el) => getComputedStyle(el).color)).toBe('rgba(0, 0, 0, 0)')
  // しばらくで欄の文字に戻る
  await expect(box).not.toHaveClass(/rolling/, { timeout: 2000 })
  await page.getByRole('button', { name: '人数を減らす' }).click()
  await expect(box).toHaveClass(/rolling/)
  // 欄の文字を選んで打ち替える（macOS では End で行末へ移らないので、選んでから打つ）
  await input.selectText()
  await input.pressSequentially('7')
  await expect(box).not.toHaveClass(/rolling/)
  await expect(input).toHaveValue('7')
  // 打ち込んで確定した値は回さない
  await input.blur()
  await expect(input).toHaveAttribute('aria-valuenow', '7')
  await expect(box).not.toHaveClass(/rolling/)
  // 外から値を変えても回す（部品の外のボタンなど）
  await page.getByRole('button', { name: '人数を 5 にする' }).click()
  await expect(box).toHaveClass(/rolling/)
  await expect(input).toHaveAttribute('aria-valuenow', '5')
})

test('FormField: エラーを出すと欄の補足として読まれ、見出しを押すと欄へ移る', async ({ page }) => {
  await open(page, 'forms')
  await page.getByRole('button', { name: '保存する' }).click()
  const box = page.getByRole('textbox', { name: '名前' })
  await expect(box).toHaveAttribute('aria-invalid', 'true')
  await expect(box).toHaveAccessibleDescription(/名前を入れてください/)
  await page.getByText('拠点', { exact: true }).click()
  await expect(page.getByRole('combobox', { name: '拠点' })).toBeFocused()
})

test('Checkbox・Switch・RadioGroup: キーボードで切り替わる', async ({ page }) => {
  await open(page, 'forms')
  const check = page.getByRole('checkbox', { name: 'お知らせを受け取る' })
  await check.focus()
  await page.keyboard.press('Space')
  await expect(check).toBeChecked()
  const sw = page.getByRole('switch', { name: 'すぐに通知する' })
  await sw.focus()
  await page.keyboard.press('Space')
  await expect(sw).toHaveAttribute('aria-checked', 'false')
  const std = page.getByRole('radio', { name: /標準/ })
  await std.focus()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('radio', { name: /大容量/ })).toBeChecked()
})

test('Popover: 下で切れる位置では上に開き、見える範囲に収まる', async ({ page }) => {
  await open(page, 'forms')
  const btn = page.getByRole('button', { name: /^期限/ })
  // ボタンを枠の下端へ寄せる
  await btn.evaluate((el) => el.scrollIntoView({ block: 'end' }))
  await btn.click()
  const r = await page.locator('.datepicker .popover-body').evaluate((el) => { const b = el.getBoundingClientRect(); const c = el.closest('.cat')!.getBoundingClientRect(); return { up: el.classList.contains('up'), top: b.top - c.top, bottom: c.bottom - b.bottom } })
  expect(r.up).toBe(true)
  expect(r.top).toBeGreaterThanOrEqual(0)
  expect(r.bottom).toBeGreaterThanOrEqual(0)
})

test('DataTable: 見出しを押すと並び順が読み上げに出て、すべて選ぶが効く', async ({ page }) => {
  await open(page, 'data')
  const table = page.getByRole('table', { name: '並べ替えと選択' })
  const head = table.getByRole('columnheader', { name: '名前' })
  await expect(head).toHaveAttribute('aria-sort', 'none')
  await head.getByRole('button').click()
  await expect(head).toHaveAttribute('aria-sort', 'ascending')
  const all = table.getByRole('checkbox', { name: 'すべて選ぶ' })
  await all.click()
  await expect(all).toBeChecked()
  await all.click()
  await expect(table.getByRole('checkbox', { checked: true })).toHaveCount(0)
})

test('DataTable: 階層の表は、スクロールしても見出しと上位の行を上に積み、系統が変わると入れ替える', async ({ page }) => {
  await open(page, 'data')
  const table = page.getByRole('table', { name: '作業の階層' })
  const sc = table.locator('xpath=..')
  await table.scrollIntoViewIfNeeded()
  // 行 name が、積んだ行の下（流れる行の先頭）に来るまで枠をスクロールし、積んだ行の名前・位置と見出しの位置を返す
  const scrollTo = (name: string) => sc.evaluate((el, name) => {
    const rows = [...el.querySelectorAll('tbody tr')] as HTMLElement[]
    const target = rows.find((r) => r.querySelector('th')!.textContent!.startsWith(name))!
    const head = el.querySelector('thead')!.getBoundingClientRect().height
    const box = el.getBoundingClientRect().top
    const at = () => target.getBoundingClientRect().top - box + el.scrollTop
    const n = (target.getAttribute('style')?.match(/--depth:\s*(\d+)/)?.[1] ?? '0') as string
    el.scrollTop = at() - head - Number(n) * target.getBoundingClientRect().height
  }, name)
  // 固定するのはセルなので、行の位置は行見出しのセルで測る（tr は元の位置に残る）
  const state = () => sc.evaluate((el) => {
    const box = el.getBoundingClientRect().top
    const stuck = [...el.querySelectorAll('tbody tr.stuck')].map((r) => ({ name: r.querySelector('th')!.textContent!.replace(/（.*$/, ''), top: Math.round(r.querySelector('th')!.getBoundingClientRect().top - box), h: Math.round(r.querySelector('th')!.getBoundingClientRect().height) }))
    return { scrolled: el.scrollTop, head: Math.round(el.querySelector('thead th')!.getBoundingClientRect().top - box), headH: Math.round(el.querySelector('thead th')!.getBoundingClientRect().height), stuck }
  })
  // スクロール前は何も積まない
  expect((await state()).stuck).toEqual([])
  await scrollTo('聞き取りの日程')
  await expect.poll(async () => (await state()).stuck.map((r) => r.name)).toEqual(['ウェブサイトの刷新', '調査', '利用者の聞き取り'])
  const s1 = await state()
  expect(s1.scrolled).toBeGreaterThan(0)
  // 見出しは枠の上端に残り、積んだ行は見出しの下に隙間なく並ぶ
  expect(s1.head).toBe(0)
  let y = s1.headH
  for (const r of s1.stuck) {
    expect(Math.abs(r.top - y)).toBeLessThanOrEqual(1)
    y = r.top + r.h
  }
  // 別の系統まで進むと、上位の行が入れ替わる
  await scrollTo('主な画面の下書き')
  await expect.poll(async () => (await state()).stuck.map((r) => r.name)).toEqual(['ウェブサイトの刷新', '設計', '画面の設計'])
  // 積んだ行の最後にだけ影を付ける
  await expect(table.locator('tr.stuck-last')).toHaveCount(1)
  await expect(table.locator('tr.stuck-last th')).toHaveText(/^画面の設計/)
})

test('DataTable: 階層の表を素早く上下にスクロールしても、固定行が透けず位置も遅れない', async ({ page }) => {
  await open(page, 'data')
  const table = page.getByRole('table', { name: '作業の階層' })
  const sc = table.locator('xpath=..')
  await table.scrollIntoViewIfNeeded()

  // 素早く上下へジャンプした直後でも背景が半透明（フェード残像）にならない
  for (const pos of [300, 600, 143, 500, 143]) {
    await sc.evaluate((el, y) => { el.scrollTop = y }, pos)
    await page.waitForTimeout(16)
    const stuckCells = await sc.evaluate((el) =>
      [...el.querySelectorAll('tbody tr.stuck > :is(th,td)')].map((cell) => {
        const cs = getComputedStyle(cell)
        return { bg: cs.backgroundColor, td: cs.transitionDuration }
      }),
    )
    expect(stuckCells.length).toBeGreaterThan(0)
    for (const c of stuckCells) {
      const translucent = c.bg === 'transparent' || /\/\s*0(?:\.\d+)?\s*\)/.test(c.bg) || /^rgba\([^)]+,\s*0(?:\.\d+)?\s*\)$/.test(c.bg)
      expect(translucent, `背景色が半透明: ${c.bg}`).toBe(false)
      expect(c.td).toBe('0s')
    }
  }

  // 連続的な上下ホイールスクロール中の全フレームで、背景透過・重複固定・1 フレーム遅れの位置ずれがない
  const monitor = await sc.evaluateHandle((el) => {
    const issues: { type: string; scrollTop: number; detail: string }[] = []
    let frames = 0
    let running = true
    const tick = () => {
      frames++
      const scRect = el.getBoundingClientRect()
      const stuck = [...el.querySelectorAll('tbody tr.stuck')]
      const depths = new Set<string>()
      for (const r of stuck) {
        const th = r.querySelector('th')!
        const cs = getComputedStyle(th)
        const d = (r as HTMLElement).style.getPropertyValue('--depth')
        if (cs.backgroundColor === 'transparent' || /\/\s*0(?:\.\d+)?\s*\)/.test(cs.backgroundColor) || /^rgba\([^)]+,\s*0(?:\.\d+)?\s*\)$/.test(cs.backgroundColor)) {
          issues.push({ type: 'translucent', scrollTop: el.scrollTop, detail: `${th.textContent}: ${cs.backgroundColor}` })
        }
        if (depths.has(d)) {
          issues.push({ type: 'dup-depth', scrollTop: el.scrollTop, detail: `${th.textContent}: depth=${d}` })
        }
        depths.add(d)
        const expected = parseFloat((r as HTMLElement).style.getPropertyValue('--stuck-top'))
        const actual = th.getBoundingClientRect().top - scRect.top
        if (Math.abs(actual - expected) > 1.5) {
          issues.push({ type: 'misaligned', scrollTop: el.scrollTop, detail: `${th.textContent}: actual=${actual} expected=${expected}` })
        }
      }
      if (running) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
    return { stop: () => { running = false; return { frames, issues } } }
  })

  const box = (await sc.boundingBox())!
  await page.mouse.move(box.x + 8, box.y + 8)
  for (let cycle = 0; cycle < 3; cycle++) {
    for (let i = 0; i < 8; i++) {
      await page.mouse.wheel(0, 150)
      await page.waitForTimeout(12)
    }
    for (let i = 0; i < 8; i++) {
      await page.mouse.wheel(0, -150)
      await page.waitForTimeout(12)
    }
  }
  await page.waitForTimeout(80)
  const audit = await monitor.evaluate((m) => m.stop())
  await monitor.dispose()
  expect(audit.frames).toBeGreaterThan(0)
  expect(audit.issues).toEqual([])
})

test('DataTable: ホバーは行見出しを含む行全体の地を変え、選んだ行は灰色にしない', async ({ page }) => {
  await open(page, 'data')
  const table = page.getByRole('table', { name: '並べ替えと選択' })
  const bgs = (row: import('@playwright/test').Locator) => row.locator(':scope > th, :scope > td').evaluateAll((els) => els.map((el) => `${getComputedStyle(el).backgroundColor} ${getComputedStyle(el).backgroundImage}`))
  // 選んでいない行: 行見出しも含めて同じ地になる
  const row = table.locator('tbody tr:not(.sel)').first()
  await page.mouse.move(0, 0)
  const idle = await bgs(row)
  await row.locator(':scope > th').hover()
  const hovered = await bgs(row)
  expect(new Set(hovered).size).toBe(1)
  expect(hovered[0]).not.toBe(idle[0])
  // 選んだ行: 灰色を重ねず、選択中のホバーの地に変える
  const sel = table.locator('tbody tr.sel').first()
  await expect(sel).toHaveCount(1)
  await page.mouse.move(0, 0)
  const selIdle = await bgs(sel)
  await sel.locator(':scope > th').hover()
  const selHover = await bgs(sel)
  expect(new Set(selHover).size).toBe(1)
  expect(selHover[0]).not.toContain('gradient')
  expect(selHover[0]).not.toBe(selIdle[0])
})

test('DataTable: 選択できる表は行全体のクリックでチェックが切り替わり、文字のドラッグ選択では切り替わらない', async ({ page }) => {
  await open(page, 'data')
  const plain = page.getByRole('table', { name: 'プロジェクトの進み具合' })
  await expect(plain.locator('tbody tr').first()).not.toHaveCSS('cursor', 'pointer')
  const table = page.getByRole('table', { name: '並べ替えと選択' })
  const row = table.locator('tbody tr', { hasText: 'データ基盤の移行' })
  const check = row.getByRole('checkbox', { name: 'データ基盤の移行を選ぶ' })
  const checkBox = row.locator('.sel-cell .check-box')
  await expect(row).toHaveCSS('cursor', 'pointer')
  await expect(check).not.toBeChecked()
  // 行の見出し・値セル・チェックボックス本体のどこを押しても 1 回だけ切り替わる
  await row.locator(':scope > th').click()
  await expect(check).toBeChecked()
  await expect(row).toHaveClass(/\bsel\b/)
  await row.locator(':scope > td').last().click()
  await expect(check).not.toBeChecked()
  await expect(row).not.toHaveClass(/\bsel\b/)
  await check.click()
  await expect(check).toBeChecked()
  await check.click()
  await expect(check).not.toBeChecked()
  // 未選択の行をホバーするとチェック枠も主要色に変わる
  await page.mouse.move(0, 0)
  const idleBorder = await checkBox.evaluate((el) => getComputedStyle(el).borderColor)
  await row.locator(':scope > td').last().hover()
  await expect.poll(() => checkBox.evaluate((el) => getComputedStyle(el).borderColor)).not.toBe(idleBorder)
  // 押している間（:active）は未選択行・選択行のどちらもホバーからもう一段見た目を進める
  const bgs = (r: import('@playwright/test').Locator) => r.locator(':scope > th, :scope > td').evaluateAll((els) => els.map((el) => `${getComputedStyle(el).backgroundColor} ${getComputedStyle(el).backgroundImage}`))
  const hoverBgs = await bgs(row)
  await page.mouse.down()
  const pressBgs = await bgs(row)
  expect(new Set(pressBgs).size).toBe(1)
  expect(pressBgs[0]).not.toBe(hoverBgs[0])
  await page.mouse.up()
  await expect(check).toBeChecked()
  await row.locator(':scope > td').last().hover()
  const selHoverBgs = await bgs(row)
  await page.mouse.down()
  const selPressBgs = await bgs(row)
  expect(new Set(selPressBgs).size).toBe(1)
  expect(selPressBgs[0]).not.toContain('gradient')
  expect(selPressBgs[0]).not.toBe(selHoverBgs[0])
  await page.mouse.up()
  await expect(check).not.toBeChecked()
  // 行内の文字をドラッグで選んだときはチェックを切り替えない
  const rangeBox = await row.locator(':scope > th').evaluate((el) => {
    const node = el.firstChild!
    const r = document.createRange()
    r.setStart(node, 0)
    r.setEnd(node, Math.min(4, node.textContent?.length ?? 0))
    const rect = r.getBoundingClientRect()
    return { x1: rect.left + 1, x2: rect.right - 1, y: rect.top + rect.height / 2 }
  })
  await page.mouse.move(rangeBox.x1, rangeBox.y)
  await page.mouse.down()
  await page.mouse.move(rangeBox.x2, rangeBox.y, { steps: 5 })
  await page.mouse.up()
  expect(await page.evaluate(() => window.getSelection()?.toString().length ?? 0)).toBeGreaterThan(0)
  await expect(check).not.toBeChecked()
  // キーボードの Space でそのまま切り替えられる
  await check.focus()
  await page.keyboard.press('Space')
  await expect(check).toBeChecked()
  await page.keyboard.press('Space')
  await expect(check).not.toBeChecked()
})

test('Menu: 開く矢印は文字の中央にそろい、開いている間は吹き出しを出さない', async ({ page }) => {
  await open(page, 'actions')
  const menu = page.getByRole('button', { name: '操作', exact: true })
  const mid = (r: { top: number; height: number }) => r.top + r.height / 2
  const [btn, chev] = await menu.evaluate((el) => [el.getBoundingClientRect().toJSON(), el.querySelector('svg')!.getBoundingClientRect().toJSON()])
  expect(Math.abs(mid(chev) - mid(btn))).toBeLessThanOrEqual(1)
  const more = page.getByRole('button', { name: 'その他の操作' })
  const tip = () => more.evaluate((el) => getComputedStyle(el, '::after').display)
  await more.hover()
  await expect.poll(tip).toBe('block')
  await more.click()
  await expect(page.getByRole('menu', { name: 'その他の操作' })).toBeVisible()
  await expect.poll(tip).toBe('none')
})

test('吹き出し: 窓の端ではみ出す分だけ寄せる（左メニューのつまみを広げても畳んでも、下に出て窓に収まる）', async ({ page }) => {
  await open(page, 'actions')
  const tipBox = (name: string) => page.getByRole('button', { name, exact: true }).evaluate((el) => {
    const s = getComputedStyle(el, '::after')
    const r = el.getBoundingClientRect()
    // ::after は測れないので、置き場所（left は親からの距離）・出る動き（transform）・寄せ（translate）と幅から窓の中の位置を出す
    const moved = s.transform.startsWith('matrix') ? new DOMMatrix(s.transform).m41 : 0
    const left = r.left + el.clientLeft + parseFloat(s.left) + moved + (parseFloat(s.translate) || 0)
    return { display: s.display, left, right: left + parseFloat(s.width) + parseFloat(s.paddingLeft) + parseFloat(s.paddingRight), top: r.top + parseFloat(s.top), handleBottom: r.bottom, vw: document.documentElement.clientWidth }
  })
  for (const name of ['メニューを折りたたむ', 'メニューを広げる']) {
    const handle = page.getByRole('button', { name, exact: true })
    await handle.hover()
    await expect.poll(async () => (await tipBox(name)).display).toBe('block')
    await page.waitForTimeout(500)
    const b = await tipBox(name)
    expect(b.left).toBeGreaterThanOrEqual(8 - 0.5)
    expect(b.right).toBeLessThanOrEqual(b.vw - 8 + 0.5)
    expect(b.top).toBeGreaterThan(b.handleBottom) // 向きは変えず、下に出す
    if (name === 'メニューを折りたたむ') {
      await handle.click()
      await expect(page.getByRole('button', { name: 'メニューを広げる', exact: true })).toBeVisible()
      await page.mouse.move(640, 600)
      await page.waitForTimeout(500)
    }
  }
})

test('AppShell: 左メニューを畳むつまみは、窓の大きさによらず画面名と縦の中央がそろう', async ({ page }) => {
  await open(page, 'overview')
  const center = (sel: string) => page.locator(sel).evaluate((el) => { const r = el.getBoundingClientRect(); return r.top + r.height / 2 })
  // ヘッダーの上の余白（--shell-head-top）は窓の幅と高さで変わる。広い・狭い・低い窓で確かめる
  for (const [width, height] of [[1280, 800], [1024, 700], [800, 520]]) {
    await page.setViewportSize({ width, height })
    await expect.poll(async () => Math.abs((await center('.side-handle')) - (await center('.ttl h1')))).toBeLessThanOrEqual(0.5)
  }
})

test('CopyText: 狭い入れ物でも値とコピーのアイコンが重ならない', async ({ page }) => {
  await open(page, 'actions')
  const ct = page.getByRole('button', { name: 'ignite 名前をコピー' })
  await ct.hover()
  const r = await ct.evaluate((el) => { const v = el.querySelector('.ct-v')!; return { textEnd: v.getBoundingClientRect().left + v.scrollWidth, icon: el.querySelector('.ct-i')!.getBoundingClientRect().left } })
  expect(r.textEnd).toBeLessThanOrEqual(r.icon + 0.5)
})

test('Pagination: 番号を押すと移り、端では前後のボタンが押せない', async ({ page }) => {
  await open(page, 'navigate')
  const nav = page.getByRole('navigation', { name: 'ページ送り' })
  await nav.getByRole('button', { name: '1ページ目' }).click()
  await expect(nav.getByRole('button', { name: '1ページ目' })).toHaveAttribute('aria-current', 'page')
  await expect(nav.getByRole('button', { name: '前のページ' })).toBeDisabled()
})

test('連続で押しても、確定と取り消しの操作は 1 回だけ実行する', async ({ page }) => {
  await open(page, 'feedback')
  await page.getByRole('button', { name: '確定を確かめる' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '公開する' }).dblclick()
  await expect(page.locator('.toast', { hasText: '公開しました' })).toHaveCount(1)
  await page.getByRole('button', { name: '削除する' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '削除する' }).click()
  await page.getByRole('button', { name: '元に戻す' }).dblclick()
  await expect(page.locator('.toast', { hasText: '元に戻しました' })).toHaveCount(1)
})

test('Dialog: 閉じる途中に開き直しても、開いたまま操作できる', async ({ page }) => {
  await open(page, 'feedback')
  await page.getByRole('button', { name: '窓を開く' }).click()
  await page.getByRole('button', { name: '閉じてすぐ開き直す' }).click()
  await page.waitForTimeout(500)
  await expect(page.locator('dialog.dialog:not(.closing)')).toBeVisible()
  // そのまま打ち続けられる（fill はフォーカスを移してしまうので、先に確かめて type で打つ）
  await expect(page.getByRole('textbox', { name: '新しい名前' })).toBeFocused()
  await page.keyboard.type('a')
  await expect(page.getByRole('textbox', { name: '新しい名前' })).toHaveValue('a')
})

test('動きを減らす設定: Dialog がすぐ閉じ、閉じると同時に出した知らせも読み上げに届く', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, 'feedback')
  const opener = page.getByRole('button', { name: '確定を確かめる' })
  await opener.click()
  await page.getByRole('alertdialog').getByRole('button', { name: '公開する' }).click()
  await expect(page.getByRole('alertdialog')).toHaveCount(0)
  await expect(opener).toBeFocused()
  await expect(page.locator('body > [aria-live]')).toHaveText('公開しました')
})

test('閉じる動きのあとでも、閉じると同時に出した知らせは読み上げに届く', async ({ page }) => {
  await open(page, 'feedback')
  await page.getByRole('button', { name: '確定を確かめる' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: '公開する' }).click()
  await expect(page.locator('body > [aria-live]')).toHaveText('公開しました')
})

test('Toast: 載せるのをやめてもフォーカスがあるあいだは消えない', async ({ page }) => {
  await page.clock.install()
  await open(page, 'feedback')
  await page.getByRole('button', { name: '完了を知らせる' }).click()
  const ok = page.locator('.toast.ok')
  await ok.hover()
  await ok.getByRole('button', { name: '知らせを閉じる' }).focus()
  await page.mouse.move(10, 10)
  await page.clock.runFor(10000)
  await expect(ok).toBeVisible()
  await page.getByRole('button', { name: '完了を知らせる' }).focus()
  await page.clock.runFor(6000)
  await expect(ok).toHaveCount(0)
})

test('Toaster: 重ねた左メニューと詳細のあいだは操作できず、詳細を閉じても左メニューの分は残る', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/?nav=list')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 30000 })
  const inert = () => page.locator('.toasts').evaluate((el) => (el as HTMLElement).inert)
  await expect.poll(inert).toBe(false)
  // 詳細を開く → 閉じる: 戻る
  await page.locator('.erow').first().click()
  await expect(page.locator('.drawer')).toBeVisible()
  await expect.poll(inert).toBe(true)
  await page.locator('.drawer .ph button[aria-label="詳細を閉じる"]').click()
  await expect(page.locator('.drawer')).toHaveCount(0)
  await expect.poll(inert).toBe(false)
  // 左メニューを開く → ブラウザの戻るで詳細が重なる → 詳細を閉じる: 左メニューの分は残る
  await page.locator('.ttl-menu').click()
  await expect.poll(inert).toBe(true)
  await page.goBack()
  await expect(page.locator('.drawer')).toBeVisible()
  await page.locator('.drawer .ph button[aria-label="詳細を閉じる"]').dispatchEvent('click')
  await expect(page.locator('.drawer')).toHaveCount(0)
  await expect.poll(inert).toBe(true)
})

test('知らせの置き場所を決めたあとで Dialog が閉じても、読み上げに届く', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, 'feedback')
  await page.getByRole('button', { name: '窓を開く' }).click()
  await page.getByRole('button', { name: '知らせてから閉じる' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.locator('body > [aria-live]')).toHaveText('名前を控えました')
})

test('Dialog: 閉じた状態から開いた長い本文も、キーボードで送れる', async ({ page }) => {
  await open(page, 'feedback')
  await page.getByRole('button', { name: '長い本文の窓' }).click()
  const body = page.locator('.dlg-body')
  await expect(body).toHaveAttribute('tabindex', '0')
  await expect(body).toHaveAttribute('role', 'region')
  await expect(body).toHaveAccessibleName('利用の条件')
})

test('Select: 開いているあいだに親が描き直しても、今の項目から動かない', async ({ page }) => {
  await page.clock.install()
  await open(page, 'forms')
  await page.getByRole('button', { name: /^並び順/ }).click()
  await page.keyboard.press('ArrowDown')
  const opt = page.getByRole('option', { name: /名前の順/ })
  await expect(opt).toBeFocused()
  await page.clock.runFor(2000)
  await expect(opt).toBeFocused()
})

test('Select: 顔アイコン付きでも名前は中身の文字から作り、見える文字とずれない', async ({ page }) => {
  await open(page, 'forms')
  const btn = page.getByRole('button', { name: /^責任者/ })
  await expect(btn).toHaveAccessibleName('責任者: 佐藤 葵')
  await expect(btn).not.toHaveAttribute('aria-label')
  await expect(btn).not.toHaveAttribute('id')
  const axe = () => new AxeBuilder({ page }).withRules(['label-content-name-mismatch']).analyze()
  expect((await axe()).violations).toEqual([])
  await btn.click()
  await page.getByRole('option', { name: '鈴木 陸' }).click()
  await expect(btn).toHaveAccessibleName('責任者: 鈴木 陸')
  expect((await axe()).violations).toEqual([])
  // 検出力の確認: 以前のように aria-label で名前を上書きすると、頭文字（鈴）が名前に含まれず同じ規則に外れる
  await btn.evaluate((el) => el.setAttribute('aria-label', '責任者: 鈴木 陸'))
  expect((await axe()).violations.map((v) => v.id)).toEqual(['label-content-name-mismatch'])
})

test('Select: FormField の見出しを押すと、ボタンへ移って一覧を開く', async ({ page }) => {
  await open(page, 'forms')
  await page.locator('label.ff-label', { hasText: /^責任者$/ }).click()
  // 開くと選択中の選択肢へ移る。Esc で閉じるとボタンへ戻る（見出しから開いてもボタンを押したときと同じ）
  await expect(page.getByRole('listbox', { name: '責任者' })).toBeVisible()
  await expect(page.getByRole('option', { name: '佐藤 葵' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('listbox')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^責任者/ })).toBeFocused()
})

test('DatePicker: トリガーの名前は見える日付を含み、label-content-name-mismatch に外れない', async ({ page }) => {
  await open(page, 'forms')
  // 枠のスクロールの外にある文字を axe は見えない文字として扱い、規則の対象から外すので、見える位置へ運んでから測る
  await page.getByRole('button', { name: /^期限/ }).scrollIntoViewIfNeeded()
  const r = await new AxeBuilder({ page }).include('.datepicker').withRules(['label-content-name-mismatch']).analyze()
  expect(r.violations).toEqual([])
  // aria-label を持つので規則の対象になっている（測られずに通ったのではない）
  expect(r.passes.find((p) => p.id === 'label-content-name-mismatch')?.nodes.length).toBeGreaterThan(0)
})

for (const [label, role, name, error] of [['スイッチ', 'switch', '同意', '同意してください'], ['プルダウン', 'button', /^担当/, '担当を選んでください'], ['日付', 'button', /^開始日/, '開始日を選んでください']] as const) {
  test(`focusFirstInvalid: ${label}のエラーが読み上げに伝わり、そこへ移る`, async ({ page }) => {
    await open(page, 'forms')
    const el = page.getByRole(role, { name })
    await expect(el).toHaveAttribute('aria-invalid', 'true')
    await expect(el).toHaveAccessibleDescription(new RegExp(error))
    await page.getByRole('button', { name: `${label}のエラーへ移る` }).click()
    await expect(el).toBeFocused()
  })
}

test('DatePicker: 範囲の端で止まり、フォーカスを見失わない', async ({ page }) => {
  await open(page, 'forms')
  await page.getByRole('button', { name: /^期限/ }).click()
  await page.keyboard.press('Shift+PageUp')
  await expect(page.getByRole('button', { name: '2026年1月1日 木曜日', exact: true })).toBeFocused()
  await page.keyboard.press('ArrowLeft')
  await expect(page.getByRole('button', { name: '2026年1月1日 木曜日', exact: true })).toBeFocused()
  await page.keyboard.press('ArrowUp')
  await expect(page.getByRole('grid')).toHaveAttribute('aria-label', '2026年1月')
  await expect(page.getByRole('button', { name: '2026年1月1日 木曜日', exact: true })).toBeFocused()
})

test('NumberField: 変換中の矢印では増減しない。打っている途中に外の値が変わると、外の値を優先する', async ({ page }) => {
  await open(page, 'forms')
  const box = page.getByRole('spinbutton', { name: '人数' })
  await box.evaluate((el) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, isComposing: true })))
  await expect(box).toHaveValue('3')
  await box.fill('8')
  await expect(box).toHaveAttribute('aria-valuenow', '8')
  // 欄を離れずに、外から値を変える
  await page.getByRole('button', { name: '人数を 5 にする' }).dispatchEvent('click')
  await expect(box).toHaveValue('5')
  await expect(box).toHaveAttribute('aria-valuenow', '5')
  await box.blur()
  await expect(box).toHaveValue('5')
})

test('focusFirstInvalid: ラジオのエラーへ移る', async ({ page }) => {
  await open(page, 'forms')
  await page.getByRole('textbox', { name: '名前' }).fill('佐藤')
  await page.getByRole('button', { name: '保存する' }).click()
  await expect(page.getByRole('radio', { name: 'メール' })).toBeFocused()
  await expect(page.getByRole('radiogroup', { name: '通知先' })).toHaveAttribute('aria-invalid', 'true')
  await expect(page.getByRole('radiogroup', { name: '通知先' })).toHaveAccessibleDescription(/通知先を選んでください/)
})

test('Combobox: 開いたまま候補が増えて下で切れるなら、上へ開き直す', async ({ page }) => {
  await open(page, 'forms')
  const box = page.getByRole('combobox', { name: '拠点' })
  await box.evaluate((el) => el.scrollIntoView({ block: 'end' }))
  await box.fill('那覇')
  await expect(page.getByRole('option')).toHaveCount(1)
  await box.fill('')
  await expect(page.getByRole('option')).toHaveCount(11)
  await expect(page.locator('.combo .popover-body')).toHaveClass(/up/)
})

test('Menu: 開いているあいだに親が描き直しても、今の項目から動かない', async ({ page }) => {
  await page.clock.install()
  await open(page, 'actions')
  await page.getByRole('button', { name: '操作', exact: true }).click()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('menuitem', { name: '複製する' })).toBeFocused()
  await page.clock.runFor(2000)
  await expect(page.getByRole('menuitem', { name: '複製する' })).toBeFocused()
})

test('Accordion: キーボードで開閉し、既定は 1 つだけ開く', async ({ page }) => {
  await open(page, 'navigate')
  const a = page.getByRole('button', { name: /^概要 3件/ })
  const b = page.getByRole('button', { name: /^履歴/ })
  await expect(a).toHaveAttribute('aria-expanded', 'true')
  await b.focus()
  await page.keyboard.press('Enter')
  await expect(b).toHaveAttribute('aria-expanded', 'true')
  await expect(a).toHaveAttribute('aria-expanded', 'false')
  await page.keyboard.press('Space')
  await expect(b).toHaveAttribute('aria-expanded', 'false')
})

test('RadioGroup: どれも選んでいないときは塗らない', async ({ page }) => {
  await open(page, 'forms')
  const box = page.getByRole('radiogroup', { name: '通知先' }).locator('.check-box').first()
  const panel = await page.locator('.board').evaluate((el) => getComputedStyle(el).backgroundColor)
  await expect(box).toHaveCSS('background-color', panel)
})

test('PasswordField: 打った文字を確かめられ、送ると伏せた形へ戻る', async ({ page }) => {
  await open(page, 'login')
  const field = page.getByRole('textbox', { name: 'パスワード' })
  const toggle = page.getByRole('button', { name: 'パスワードを表示' })
  await field.fill('secret')
  await expect(field).toHaveAttribute('type', 'password')
  await expect(field).toHaveAttribute('autocomplete', 'current-password')
  await toggle.click()
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  await expect(field).toHaveAttribute('type', 'text')
  await field.focus()
  await page.keyboard.press('Enter')
  await expect(field).toHaveAttribute('type', 'password')
  await expect(toggle).toHaveAttribute('aria-pressed', 'false')
})

test('LoginForm: 空で送ると最初の欄へ移り、直すとエラーが消える', async ({ page }) => {
  await open(page, 'login')
  await page.getByRole('button', { name: 'ログインする' }).click()
  const id = page.getByRole('textbox', { name: 'メールアドレス' })
  await expect(id).toBeFocused()
  await expect(page.getByText('メールアドレスを入れてください')).toBeVisible()
  await expect(page.getByText('パスワードを入れてください')).toBeVisible()
  await id.fill('abc')
  await expect(id).not.toHaveAttribute('aria-invalid', 'true')
  await page.keyboard.press('Enter')
  await expect(page.getByText('メールアドレスの形で入れてください')).toBeVisible()
})

test('LoginForm: 処理中は重ねて送らず、失敗するとパスワードの欄へ移って知らせる', async ({ page }) => {
  await open(page, 'login')
  await page.getByRole('textbox', { name: 'メールアドレス' }).fill('a@example.com')
  const password = page.getByRole('textbox', { name: 'パスワード' })
  await password.fill('secret')
  await page.keyboard.press('Enter')
  const submit = page.getByRole('button', { name: 'ログインする' })
  await expect(submit).toHaveAttribute('aria-busy', 'true')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('status').filter({ hasText: '違います' })).toBeVisible()
  await expect(password).toBeFocused()
  await expect(submit).not.toHaveAttribute('aria-busy', 'true')
  await expect(page.getByRole('textbox', { name: 'メールアドレス' })).toHaveValue('a@example.com')
})

test('LoginForm: キーボードの順は入力欄から再設定を通って送信へ進む', async ({ page }) => {
  await open(page, 'login')
  await page.getByRole('textbox', { name: 'メールアドレス' }).focus()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('textbox', { name: 'パスワード' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'パスワードを表示' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('checkbox', { name: 'ログインしたままにする' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'パスワードを再設定する' })).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'ログインする' })).toBeFocused()
})

test('AuthScreen: 低い窓では画面の中をスクロールして主ボタンまで届く', async ({ page }) => {
  await open(page, 'login')
  await page.setViewportSize({ width: 720, height: 300 })
  const screen = page.locator('.auth-screen')
  await expect(page.locator('.auth-name')).toBeInViewport()
  await page.getByRole('button', { name: 'ログインする' }).scrollIntoViewIfNeeded()
  await expect(page.getByRole('button', { name: 'ログインする' })).toBeInViewport()
  expect(await screen.evaluate((el) => el.scrollTop > 0 && document.documentElement.scrollWidth <= window.innerWidth)).toBe(true)
})

test('LoginForm: 外部認証のボタンは主ボタンの下に並び、Enter では送らない', async ({ page }) => {
  await open(page, 'login')
  await page.getByRole('button', { name: '外部認証あり' }).click()
  for (const name of ['Google', 'Apple', 'Okta']) await expect(page.getByRole('button', { name: `${name} でログインする` })).toBeVisible()
  await page.getByRole('button', { name: 'Google でログインする' }).focus()
  await page.keyboard.press('Enter')
  await expect(page.getByText('メールアドレスを入れてください')).toHaveCount(0)
})

test('TwoFactorForm: 見本を切り替えると確認コードへ移り、違うと空にして欄に戻り、正しいとログインして戻るで基本へ戻る', async ({ page }) => {
  await open(page, 'login')
  await page.getByRole('button', { name: '2 段階認証' }).click()
  await expect(page.getByRole('textbox', { name: 'メールアドレス' })).toHaveCount(0)
  const code = page.getByRole('textbox', { name: '確認コード' })
  await expect(code).toBeFocused()
  await expect(code).toHaveAttribute('autocomplete', 'one-time-code')
  await page.keyboard.type('111111')
  const err = page.locator('.ff-error').filter({ hasText: 'コードが違います' })
  await expect(err).toBeVisible()
  await expect(code).toHaveValue('')
  await expect(code).toBeFocused()
  await expect(code).toHaveAttribute('aria-invalid', 'true')
  // 確認コード欄のエラー文と操作リンクの間の余白（--space-4: 16px）が保たれる
  await expect.poll(async () => {
    const e = await err.boundingBox()
    const r = await page.locator('.login-row').boundingBox()
    return e && r ? Math.round(r.y - (e.y + e.height)) : 0
  }).toBeGreaterThanOrEqual(15)
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: 'ログインの入力へ戻る' })).toBeFocused()
  await page.keyboard.press('Tab')
  const resend = page.getByRole('button', { name: /コードを送り直す/ })
  await expect(resend).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(resend).toHaveAttribute('aria-disabled', 'true')
  await expect(resend).toBeFocused()
  await page.keyboard.press('Tab')
  await expect(page.getByRole('button', { name: '確かめる' })).toBeFocused()
  await code.fill('123456')
  await expect(page.locator('.toast-t').filter({ hasText: 'ログインしました' })).toBeVisible()
  await expect(page.getByRole('button', { name: '2 段階認証' })).toHaveAttribute('aria-pressed', 'true')
  await expect(code).toHaveValue('')
  await page.getByRole('button', { name: 'ログインの入力へ戻る' }).click()
  await expect(page.getByRole('textbox', { name: 'メールアドレス' })).toBeVisible()
  await expect(page.getByRole('button', { name: '基本' })).toHaveAttribute('aria-pressed', 'true')
})

test('SideNav: 押すと選択中の地がその場で次の項目に付き、項目の間を動かない', async ({ page }) => {
  await open(page, 'color')
  const nav = page.getByRole('navigation', { name: 'メインメニュー' })
  const color = nav.getByRole('button', { name: '色' })
  const dash = nav.getByRole('button', { name: 'ダッシュボード' })
  await expect(color).toHaveAttribute('aria-current', 'page')
  await expect(nav.locator('.thumb')).toHaveCount(0)
  const soft = await color.evaluate((el) => getComputedStyle(el).backgroundColor)
  await dash.click()
  await page.mouse.move(0, 0)
  await expect(dash).toHaveAttribute('aria-current', 'page')
  expect(await dash.evaluate((el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el).transitionProperty])).toEqual([soft, expect.not.stringMatching(/background|all/)])
  expect(await color.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe(soft)
})

test('SideNav: 畳んだ左メニューのアイコンにホバーすると、名前の吹き出しが右に切れずに出る', async ({ page }) => {
  await open(page, 'color')
  await page.getByRole('button', { name: 'メニューを折りたたむ' }).click()
  await expect(page.locator('.app.side-min-done')).toHaveCount(1)
  const nav = page.getByRole('navigation', { name: 'メインメニュー' })
  for (const item of [nav.getByRole('button', { name: '色' }), page.getByRole('button', { name: '設定', exact: true })]) {
    await item.hover()
    await expect.poll(() => item.evaluate((el) => getComputedStyle(el, '::after').content)).toBe(`"${await item.getAttribute('aria-label')}"`)
    // 吹き出しはボタンの右の外に描くので、ボタンから左メニューまでのどれもはみ出しを切り取らない
    const clipped = await item.evaluate((el) => {
      const side = el.closest('.side')!
      const out: string[] = []
      for (let n: Element | null = el; n && n !== side.parentElement; n = n.parentElement) {
        const s = getComputedStyle(n)
        if (s.overflowX !== 'visible' || s.overflowY !== 'visible') out.push(n.className || n.tagName)
      }
      return out
    })
    expect(clipped).toEqual([])
  }
})

test('部品の検索は検索欄のない画面を経由しても下書きを保ち、決定後は空になる', async ({ page }) => {
  await open(page, 'overview')
  const search = page.getByRole('combobox', { name: '部品を探す' })
  await search.fill('Pagination')
  await search.press('Escape')
  await page.evaluate(() => {
    history.pushState(null, '', '?nav=header')
    dispatchEvent(new PopStateEvent('popstate'))
  })
  await expect(search).toHaveCount(0)
  await page.goBack()
  await expect(search).toHaveValue('Pagination')
  await search.focus()
  await search.press('Enter')
  await expect(page.locator('[data-spec="pagination"]')).toBeInViewport()
  await expect(search).toHaveValue('')
})

test('部品の検索: 選ぶとそのページの標本へ移り、目次で別の標本へ移れる', async ({ page }) => {
  await open(page, 'overview')
  await page.getByRole('combobox', { name: '部品を探す' }).fill('Pagination')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { level: 1 })).toContainText('切り替えと移動')
  await expect(page.locator('[data-spec="pagination"]')).toBeInViewport()
  await page.getByRole('navigation', { name: 'このページの目次' }).getByRole('button', { name: '開閉の並び' }).click()
  await expect(page.locator('[data-spec="accordion"]')).toBeInViewport()
})

test('テーマ: ヘッダーから切り替えると、その場で色が変わる', async ({ page }) => {
  await open(page, 'actions')
  await page.getByRole('button', { name: 'テーマを変える' }).click()
  await page.getByRole('group', { name: 'テーマカラー' }).getByRole('button', { name: '青' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-skin', 'blue')
})

// 実際に動いた View Transition の長さを window.__fade に残す（走らなければ undefined のまま）
const recordFade = (page: import('@playwright/test').Page) => page.addInitScript(() => {
  const start = Document.prototype.startViewTransition
  Document.prototype.startViewTransition = function (this: Document, cb: () => void) {
    const t = start.call(this, cb)
    ;(window as unknown as { __fade: Promise<number[]> }).__fade = t.ready.then(() => document.getAnimations()
      .filter((a) => (a.effect as KeyframeEffect).pseudoElement?.startsWith('::view-transition'))
      .map((a) => Number(a.effect?.getTiming().duration)))
    return t
  } as typeof start
})
const fadeDurations = (page: import('@playwright/test').Page) => page.evaluate(() => (window as unknown as { __fade?: Promise<number[]> }).__fade ?? null)
const pickDark = async (page: import('@playwright/test').Page) => {
  await page.getByRole('button', { name: 'テーマを変える' }).click()
  await page.getByRole('group', { name: '表示モード' }).getByRole('button', { name: 'ダーク' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-mode', 'dark')
}

test('テーマ: ライトとダークの切り替えは 0.3s でフェードする', async ({ page }) => {
  await recordFade(page)
  await open(page, 'actions')
  await pickDark(page)
  expect(await fadeDurations(page)).toContain(300)
})

test('テーマ: 動きを減らす設定ではフェードせず、すぐ切り替わる', async ({ page }) => {
  await recordFade(page)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await open(page, 'actions')
  await pickDark(page)
  expect(await fadeDurations(page)).toBeNull()
})

test('KPI: 押すと絞り込みのタグが出て、× で外せる', async ({ page }) => {
  await open(page, 'dashboard')
  await page.getByRole('button', { name: /^進行中/ }).first().click()
  const chip = page.getByRole('button', { name: '絞り込みを外す' })
  await expect(chip).toBeVisible()
  await chip.click()
  await expect(chip).toHaveCount(0)
})

test('SearchSuggest: かな・カタカナ・ローマ字で絞り、見出しと件数を出す', async ({ page }) => {
  await open(page, 'forms')
  const box = page.getByRole('combobox', { name: '人やプロジェクトを探す' })
  for (const q of ['佐藤', 'さとう', 'サトウ', 'ｻﾄｳ', 'sato', 'SATOU']) {
    await box.fill(q)
    await expect(page.getByRole('option', { name: /佐藤 葵/ }), q).toBeVisible()
  }
  await expect(page.getByRole('group', { name: 'メンバー 1件' })).toBeVisible()
  await box.fill('たかはし')
  await expect(page.getByRole('option', { name: /高橋 結/ })).toBeVisible()
  await expect(page.getByRole('option', { name: /佐藤 葵/ })).toHaveCount(0)
  await box.fill('zzz')
  await expect(page.getByText('該当するものがありません')).toBeVisible()
})

test('SearchSuggest: ↑↓ と Enter で選び、変換の確定の Enter では選ばない。Esc は候補だけを閉じる', async ({ page }) => {
  await open(page, 'forms')
  const box = page.getByRole('combobox', { name: '人やプロジェクトを探す' })
  await box.fill('さ')
  const first = page.getByRole('option').first()
  await expect(first).toHaveAttribute('aria-selected', 'true')
  await expect(box).toHaveAttribute('aria-activedescendant', (await first.getAttribute('id'))!)
  await box.evaluate((el) => el.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, isComposing: true })))
  await expect(page.getByRole('listbox')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('listbox')).toHaveCount(0)
  await expect(box).toBeFocused()
  await expect(box).toHaveValue('さ')
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('listbox')).toBeVisible()
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('option').nth(1)).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('ArrowUp')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('listbox')).toHaveCount(0)
  await expect(page.locator('.toast').first()).toContainText('を開きました')
  await expect(box).toBeFocused()
})

test('SearchSuggest: 一覧の下の操作はキーボードでも押せて、範囲が広がる', async ({ page }) => {
  await open(page, 'forms')
  const box = page.getByRole('combobox', { name: '人やプロジェクトを探す' })
  await box.fill('たなか')
  await expect(page.getByRole('option', { name: /田中 蓮/ })).toHaveCount(0)
  await page.keyboard.press('ArrowUp')
  await expect(page.getByRole('option', { name: /完了も含めて探す/ })).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('option', { name: /田中 蓮/ })).toBeVisible()
  await expect(box).toBeFocused()
})

test('SearchSuggest: F で画面の主な検索欄へ移り、入力中の F は文字になる', async ({ page }) => {
  await open(page, 'list')
  const box = page.getByRole('combobox', { name: '部品を探す' })
  await page.keyboard.press('f')
  await expect(box).toBeFocused()
  await expect(box).toHaveValue('')
  await page.keyboard.press('f')
  await expect(box).toHaveValue('f')
})

test('PanelHeader: 任意のボタンを置け、タブは見出しの 16px 下で、スクロールすると固定ヘッダーからも押せる', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/?nav=list&open=p1')
  await expect(page.locator('.prof-n')).toBeVisible({ timeout: 30000 })
  const panel = page.locator('.pwrap')
  await expect(panel.locator('.ph').getByRole('button', { name: '編集する' })).toBeVisible()
  const [top, kicker] = await Promise.all([panel.locator('.ph').boundingBox(), panel.locator('.prof-k').boundingBox()])
  expect(top!.y + top!.height).toBeLessThanOrEqual(kicker!.y)
  const gap = await panel.evaluate((el) => el.querySelector(':scope > .tabs')!.getBoundingClientRect().top - el.querySelector('.prof')!.getBoundingClientRect().bottom)
  expect(gap).toBe(16)
  const stick = panel.locator('.pstick')
  await expect(stick).not.toHaveClass(/\bon\b/)
  await panel.evaluate((el) => { el.closest('.panel, .drawer')!.scrollTop = 400 })
  await expect(stick).toHaveClass(/\bon\b/)
  const name = stick.locator('.pstick-t b')
  expect(await name.evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight)).toBe(true)
  await expect(stick.getByRole('button', { name: '編集する' })).toHaveAttribute('data-tip', '編集する')
  await stick.getByRole('button', { name: '編集する' }).click()
  await expect(page.locator('.toast-t', { hasText: '編集を開きました' })).toBeVisible()
})

for (const { width, host } of [{ width: 1280, host: '.panel' }, { width: 760, host: '.drawer' }]) {
  test(`PanelHeader: ${host} のスクロールバーは固定ヘッダーより下に収まり、ドラッグで先頭に戻れる`, async ({ page }) => {
    await page.setViewportSize({ width, height: 540 })
    await page.goto('/?nav=list&open=p1')
    const panel = page.locator(host)
    const rail = panel.locator('.scroll-rail')
    const stick = panel.locator('.pstick')
    await expect(rail).toHaveAttribute('data-visible', '', { timeout: 30000 })
    await expect(panel).toHaveCSS('scrollbar-width', 'none')
    await panel.evaluate((el) => { el.scrollTop = el.scrollHeight })
    await expect(stick).toHaveClass(/\bon\b/)
    await expect(stick.locator('.pstick-bar')).toHaveCSS('opacity', '1')
    const track = (await rail.boundingBox())!
    const header = (await stick.locator('.pstick-bar').boundingBox())!
    expect(track.y).toBeGreaterThanOrEqual(header.y + header.height - 1)
    const thumb = (await rail.locator('.scroll-thumb').boundingBox())!
    const x = thumb.x + thumb.width / 2
    await page.mouse.move(x, thumb.y + thumb.height / 2)
    await page.mouse.down()
    await expect(rail).toHaveAttribute('data-dragging', '')
    await page.mouse.move(x, track.y, { steps: 8 })
    await page.mouse.up()
    await expect.poll(() => panel.evaluate((el) => el.scrollTop)).toBe(0)
    await expect(stick).not.toHaveClass(/\bon\b/)
  })
}

test('PanelHeader: copyTitle の名前はふだん文字のまま、ホバーでコピーの見た目になり、長くても重ならずはみ出さない', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 })
  await page.goto('/?nav=list&open=p1')
  const h2 = page.locator('.pwrap h2.prof-n')
  await expect(h2).toBeVisible({ timeout: 30000 })
  const name = (await h2.innerText()).trim()
  const b = h2.getByRole('button', { name: `${name} 案件名をコピー` })
  await expect(b).toHaveAttribute('data-tip', 'コピー')
  // ふだんは文字の見出しと同じ（1 行の高さのまま、地もアイコンも見せない）
  await page.mouse.move(0, 0)
  const rest = await b.evaluate((el) => ({ h: el.closest('h2')!.getBoundingClientRect().height, line: parseFloat(getComputedStyle(el.closest('h2')!).lineHeight), bg: getComputedStyle(el).backgroundColor, icon: getComputedStyle(el.querySelector('.ct-i')!).opacity }))
  expect(rest.h).toBeCloseTo(rest.line, 0)
  expect(rest.bg).toBe('rgba(0, 0, 0, 0)')
  expect(rest.icon).toBe('0')
  await b.hover()
  await expect(b.locator('.ct-i')).toHaveCSS('opacity', '1')
  expect(await b.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)')
  // 狭い幅で長い名前を折り返しても、文字とアイコンが重ならず、パネルからはみ出さない
  await page.setViewportSize({ width: 420, height: 800 })
  // 狭い幅では詳細を重ねて出し直すので、出し直した見出しで測る
  await expect(page.locator('.drawer h2.prof-n .copytext')).toBeVisible()
  await page.locator('.drawer h2.prof-n .copytext').evaluate((el) => { el.querySelector('.ct-v')!.textContent = 'とても長い名前の案件を折り返して表示するための見本の名前とても長い名前の案件' })
  const long = page.locator('.drawer h2.prof-n .copytext')
  await long.hover()
  const r = await long.evaluate((el) => {
    const v = el.querySelector('.ct-v')!.getBoundingClientRect(), i = el.querySelector('.ct-i')!.getBoundingClientRect(), box = el.getBoundingClientRect()
    const sc = el.closest('.panel, .drawer')!
    return { textEnd: v.right, icon: i.left, right: box.right, left: box.left, edge: sc.getBoundingClientRect(), lines: v.height / parseFloat(getComputedStyle(el).lineHeight), overflow: sc.scrollWidth - sc.clientWidth }
  })
  expect(r.lines).toBeGreaterThan(1.5)
  expect(r.textEnd).toBeLessThanOrEqual(r.icon + 0.5)
  expect(r.right).toBeLessThanOrEqual(r.edge.right)
  expect(r.left).toBeGreaterThanOrEqual(r.edge.left)
  expect(r.overflow).toBeLessThanOrEqual(0)
})

test('常時表示の詳細: ×を出さずに並べ続け、重ねる幅では下の 1 行に残して Esc で閉じずに戻る', async ({ page }) => {
  await open(page, 'pinned')
  const panel = page.locator('.pslot .panel')
  await expect(panel.locator('.prof-n')).toBeVisible()
  await expect(page.getByRole('button', { name: '詳細を閉じる' })).toHaveCount(0)
  // 任意のボタンは残り、×だけがない
  await expect(panel.locator('.ph').getByRole('button', { name: '編集する' })).toBeVisible()
  const second = page.locator('.board .erow').nth(1)
  const name = (await second.locator('.er-title').innerText()).trim()
  await second.click()
  await expect(panel.locator('.prof-n')).toHaveText(name)
  await page.setViewportSize({ width: 700, height: 800 })
  const drawer = page.locator('.drawer')
  await expect(drawer).toHaveClass(/\bpeek\b/)
  await expect(drawer.getByRole('button', { name: /閉じる/ })).toHaveCount(0)
  await drawer.locator('.drawer-peek-open').click()
  await expect(drawer).not.toHaveClass(/\bpeek\b/)
  await expect(drawer).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(drawer).toHaveClass(/\bpeek\b/)
  await expect(drawer.locator('.drawer-peek-open')).toBeVisible()
})

test('詳細の幅: ドラッグ中につまみが消えても・放したことが届かなくても、ドラッグ中の状態が残らない', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/?nav=list&open=p1')
  await expect(page.locator('.pslot .panel .prof-n')).toBeVisible({ timeout: 30000 })
  await page.waitForFunction(() => document.querySelector('.pslot')!.getAnimations({ subtree: true }).every((a) => a.playState === 'finished'))
  const app = page.locator('.app')
  const handle = page.getByRole('separator', { name: '詳細の幅' })
  const grab = async () => {
    const box = (await handle.boundingBox())!
    const x = box.x + box.width / 2, y = box.y + box.height / 2
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x - 40, y, { steps: 4 })
    await expect(app).toHaveClass(/panel-resizing/)
    return { x, y }
  }
  // 1) ドラッグ中に窓が狭まり、詳細が重ねる表示に変わってつまみが消える → 放して窓を戻しても残らない
  await grab()
  await page.setViewportSize({ width: 700, height: 900 })
  await expect(handle).toHaveCount(0)
  await expect(app).not.toHaveClass(/panel-resizing/)
  await page.mouse.up()
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(handle).toBeVisible()
  await expect(app).not.toHaveClass(/panel-resizing/)
  expect(await app.evaluate((el) => getComputedStyle(el).cursor)).not.toBe('col-resize')
  // 2) 窓の外で放して pointerup が届かず、ボタンを離した状態の移動だけが来る → そこで終わる
  await page.waitForFunction(() => document.querySelector('.pslot')!.getAnimations({ subtree: true }).every((a) => a.playState === 'finished'))
  const { x, y } = await grab()
  await handle.evaluate((el, [cx, cy]) => {
    for (const p of [...document.querySelectorAll('*')].filter((n) => n.hasPointerCapture?.(1))) p.releasePointerCapture(1)
    el.ownerDocument.body.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, isPrimary: true, pointerType: 'mouse', buttons: 0, clientX: cx - 60, clientY: cy, bubbles: true }))
  }, [x, y])
  await expect(app).not.toHaveClass(/panel-resizing/)
  await page.mouse.up()
  // 3) ドラッグ中に窓がフォーカスを失う → 終わる
  await grab()
  await page.evaluate(() => window.dispatchEvent(new Event('blur')))
  await expect(app).not.toHaveClass(/panel-resizing/)
  await page.mouse.up()
  // 終わった後の移動で幅は変わらない
  const w0 = await handle.getAttribute('aria-valuenow')
  await page.mouse.move(x - 200, y, { steps: 4 })
  await expect(handle).toHaveAttribute('aria-valuenow', w0!)
})

test('詳細の幅: 境目をドラッグすると広がり、最低幅より狭くならず、主役に 400px を残し、キー・吹き出し・非制御も動く', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto('/?nav=list&open=p1')
  const panel = page.locator('.pslot .panel')
  await expect(panel.locator('.prof-n')).toBeVisible({ timeout: 30000 })
  const handle = page.getByRole('separator', { name: '詳細の幅' })
  const width = () => panel.evaluate((el) => el.getBoundingClientRect().width)
  const boardWidth = () => page.locator('.content > .board').evaluate((el) => el.getBoundingClientRect().width)
  // パネルを開く動き（列の幅を広げる）が終わってから測る
  await page.waitForFunction(() => document.querySelector('.pslot')!.getAnimations({ subtree: true }).every((a) => a.playState === 'finished'))
  expect(await page.locator('.pslot').evaluate((el) => getComputedStyle(el).overflow)).toBe('visible')
  await expect(handle).toHaveAttribute('aria-valuemin', '320')
  const maxAttr = Number(await handle.getAttribute('aria-valuemax'))
  expect(maxAttr).toBeGreaterThan(700)
  const start = await width()
  const box = (await handle.boundingBox())!
  const x = box.x + box.width / 2, y = box.y + box.height / 2
  await page.mouse.move(x, y)
  // ホバー時の吹き出しが左側に切れずに出る（ドラッグ中は隠れる）
  await expect.poll(() => handle.evaluate((el) => {
    const cs = getComputedStyle(el, '::after')
    const r = el.getBoundingClientRect()
    const w = parseFloat(cs.width)
    const h = parseFloat(cs.height)
    const left = r.left + parseFloat(cs.left)
    const top = r.top + parseFloat(cs.top) - h / 2
    return {
      content: cs.content,
      display: cs.display,
      inView: w > 0 && h > 0 && left >= 0 && top >= 0 && left + w <= window.innerWidth && top + h <= window.innerHeight,
    }
  })).toEqual({ content: '"ドラッグで幅を変える"', display: 'block', inView: true })
  await page.mouse.down()
  await page.mouse.move(x - 120, y, { steps: 6 })
  await expect(page.locator('.app')).toHaveClass(/panel-resizing/)
  expect(await handle.evaluate((el) => getComputedStyle(el, '::after').display)).toBe('none')
  await page.mouse.up()
  await expect(page.locator('.app')).not.toHaveClass(/panel-resizing/)
  expect(Math.round(await width())).toBe(Math.round(start + 120))
  // 大きく左へドラッグしても途中で押し戻されず上限まで広がり、主役は 400px 以上残る
  const bBig = (await handle.boundingBox())!
  await page.mouse.move(bBig.x + bBig.width / 2, y)
  await page.mouse.down()
  await page.mouse.move(bBig.x - 500, y, { steps: 10 })
  await page.mouse.up()
  expect(Math.round(await width())).toBe(maxAttr)
  expect(await boardWidth()).toBeGreaterThanOrEqual(400)
  expect(await boardWidth()).toBeLessThan(410)
  // 右へ大きく動かしても最低幅（カタログは 320px）で止まる
  const b2 = (await handle.boundingBox())!
  await page.mouse.move(b2.x + b2.width / 2, y)
  await page.mouse.down()
  await page.mouse.move(b2.x + 600, y, { steps: 6 })
  await page.mouse.up()
  expect(Math.round(await width())).toBe(320)
  // End で上限まで広げても主役（内容の枠）は 400px 以上残り、窓を狭めても 400px を下回らない
  await handle.focus()
  await page.keyboard.press('End')
  await expect(handle).toHaveAttribute('aria-valuenow', String(maxAttr))
  expect(await boardWidth()).toBeGreaterThanOrEqual(400)
  for (const w of [1380, 1300, 1200]) {
    await page.setViewportSize({ width: w, height: 900 })
    await expect.poll(boardWidth).toBeGreaterThanOrEqual(400)
  }
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(1440)
  await page.keyboard.press('Home')
  await expect.poll(async () => Math.round(await width())).toBe(320)
  await page.keyboard.press('ArrowLeft')
  await expect.poll(async () => Math.round(await width())).toBe(336)

  // 非制御モード（「常に出す詳細」: width / onChange なし）でもドラッグ・キー調整と最低幅が効く
  await page.goto('/?nav=pinned')
  await expect(panel.locator('.prof-n')).toBeVisible({ timeout: 30000 })
  await page.waitForFunction(() => document.querySelector('.pslot')!.getAnimations({ subtree: true }).every((a) => a.playState === 'finished'))
  const pHandle = page.getByRole('separator', { name: '詳細の幅' })
  const pStart = await width()
  const pBox = (await pHandle.boundingBox())!
  const px = pBox.x + pBox.width / 2, py = pBox.y + pBox.height / 2
  await page.mouse.move(px, py)
  await page.mouse.down()
  await page.mouse.move(px - 80, py, { steps: 5 })
  await page.mouse.up()
  expect(Math.round(await width())).toBe(Math.round(pStart + 80))
  await pHandle.focus()
  await page.keyboard.press('Home')
  expect(Math.round(await width())).toBe(320)
  await page.keyboard.press('End')
  expect(await boardWidth()).toBeGreaterThanOrEqual(400)
})

test('CollapseInline: 閉じると幅が 0 になり、中の操作へ Tab で入らない', async ({ page }) => {
  await open(page, 'motion')
  const box = page.locator('.collapse-x')
  const toggle = page.locator('[data-spec="inline"]').getByRole('switch')
  await expect(box.getByRole('button', { name: '拡大' })).toBeVisible()
  await toggle.click()
  await expect.poll(() => box.evaluate((el) => el.getBoundingClientRect().width)).toBe(0)
  await expect(box).toHaveAttribute('inert', '')
  await toggle.focus()
  await page.keyboard.press('Tab')
  expect(await page.evaluate(() => !!document.activeElement?.closest('.collapse-x'))).toBe(false)
})

test('useFitCount: 枠が低くなると数え直し、入らない分を「+N」にまとめる', async ({ page }) => {
  await open(page, 'data')
  const rail = page.locator('.cat-rail')
  await expect(rail.getByRole('button')).toHaveCount(5)
  await page.locator('[data-spec="sideparts"] .seg').getByText('低い').click()
  await expect(rail.getByRole('button')).toHaveCount(3)
  await expect(rail.getByRole('button', { name: /^ほか 4 件$/ })).toBeVisible()
})

test('DatePicker: 幅の広いフォームでも外枠を日付の表に合わせる', async ({ page }, info) => {
  await open(page, 'forms')
  await page.setViewportSize({ width: 1600, height: 1000 })
  const opener = page.getByRole('button', { name: /^期限/ }).first()
  await opener.click()
  const body = page.locator('.datepicker .popover-body')
  await expect(body).toBeVisible()
  const sizes = await body.evaluate(el => {
    const css = getComputedStyle(el)
    return {
      host: el.parentElement!.getBoundingClientRect().width,
      panel: el.getBoundingClientRect().width,
      content: el.querySelector('table')!.getBoundingClientRect().width,
      edges: parseFloat(css.paddingLeft) + parseFloat(css.paddingRight) + parseFloat(css.borderLeftWidth) + parseFloat(css.borderRightWidth),
    }
  })
  await body.screenshot({ path: info.outputPath('datepicker-wide.png') })
  expect(sizes.host).toBeGreaterThan(400)
  expect(Math.abs(sizes.panel - sizes.content - sizes.edges)).toBeLessThan(1)
  await body.getByRole('button', { name: '選択を外す' }).click()
  await expect(opener).toBeFocused()
  await expect(opener).toContainText('日付を選ぶ')
  await opener.click()
  await body.getByRole('button', { name: '今日' }).click()
  await expect(opener).toBeFocused()
  await expect(opener).toContainText('11/8')
})

test('DatePicker: カタログの「今日」は現在の日付を選び、日付をまたいでも追従する', async ({ page }) => {
  await page.clock.setFixedTime('2026-11-29T12:00:00+09:00')
  await open(page, 'forms')
  const deadline = page.getByRole('button', { name: /^期限/ }).first()
  await deadline.click()
  await page.locator('.datepicker .popover-body').getByRole('button', { name: '今日' }).click()
  await expect(deadline).toContainText('11/29')
  await deadline.click()
  await expect(page.locator('.datepicker [aria-current="date"]')).toHaveAccessibleName('2026年11月29日 日曜日')

  await open(page, 'overview')
  const meeting = page.getByRole('button', { name: /^次の面談/ }).first()
  await meeting.click()
  await expect(page.locator('.datepicker [aria-current="date"]')).toHaveAccessibleName('2026年11月29日 日曜日')
  await page.locator('.datepicker .popover-body').getByRole('button', { name: '今日' }).click()
  await expect(meeting).toContainText('11/29')

  await page.clock.setFixedTime('2026-11-30T00:05:00+09:00')
  await meeting.click()
  await expect(page.locator('.datepicker [aria-current="date"]')).toHaveAccessibleName('2026年11月30日 月曜日')
  await page.locator('.datepicker .popover-body').getByRole('button', { name: '今日' }).click()
  await expect(meeting).toContainText('11/30')
})

for (const [width, height] of [[320, 568], [568, 320], [844, 390]]) {
  test(`DatePicker: ${width}×${height} でも月の見出しと下端の操作が窓の中に見える`, async ({ page }) => {
    await open(page, 'forms')
    await page.setViewportSize({ width, height })
    await page.getByRole('button', { name: /^期限/ }).first().click()
    const body = page.locator('.datepicker .popover-body')
    await expect(body).toBeVisible()
    await page.waitForTimeout(300)
    const box = (await body.boundingBox())!
    expect(box.y).toBeGreaterThanOrEqual(0)
    expect(box.y + box.height).toBeLessThanOrEqual(height)
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(width)
    await expect(body.getByRole('button', { name: /2026年10月15日/ })).toBeVisible()
    await expect(body.getByRole('button', { name: '前の月' })).toBeInViewport()
    await body.getByRole('button', { name: '今日' }).scrollIntoViewIfNeeded()
    await expect(body.getByRole('button', { name: '今日' })).toBeInViewport()
  })
}

for (const width of [320, 360, 600, 860]) {
  test(`AppShell: 検索欄なしの${width}pxでは範囲を詰めて絞り込みを1段目に保つ`, async ({ page }, info) => {
    await open(page, 'header')
    await page.setViewportSize({ width, height: 800 })
    await page.evaluate(() => document.fonts.ready)
    const title = page.locator('.ttl')
    const tools = page.locator('.sbar')
    await expect.poll(async () => Math.abs((await title.boundingBox())!.y - (await tools.boundingBox())!.y)).toBeLessThan(2)
    const company = page.locator('.ttl .select-btn')
    const filter = tools.getByRole('button', { name: '絞り込み' })
    await expect(company).toBeVisible()
    await expect(company).toHaveAccessibleName('対象: 対象 285名')
    await expect(filter).toBeVisible()
    const [choice, button] = await Promise.all([company.boundingBox(), filter.boundingBox()])
    expect(choice!.x + choice!.width).toBeLessThanOrEqual(button!.x)
    expect(button!.x + button!.width).toBeLessThanOrEqual(width)
    expect(await page.locator('.ttl .sel-label').innerText()).toBe('対象')
    await expect.poll(() => page.locator('.ttl .sel-label').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true)
    if (width === 320) await page.screenshot({ path: info.outputPath('header-320.png') })
    // 行数だけでなく選択・操作が使えることも保つ。
    await company.click()
    await page.getByRole('option', { name: /長い名前の対象/ }).click()
    await expect.poll(async () => Math.abs((await title.boundingBox())!.y - (await tools.boundingBox())!.y)).toBeLessThan(2)
    await filter.click()
    await expect(page.getByText('絞り込みを開きました')).toBeVisible()
  })
}

test('AppShell: 検索ありは狭い幅で2段・広い幅で1段を保ち、検索欄の左端が内容にそろう', async ({ page }) => {
  await open(page, 'list')
  await page.setViewportSize({ width: 320, height: 800 })
  const title = page.locator('.ttl')
  const search = page.locator('.sbar.has-search')
  await expect.poll(async () => (await search.boundingBox())!.y - (await title.boundingBox())!.y).toBeGreaterThan(30)
  const content = page.locator('.content').first()
  expect(Math.abs((await search.boundingBox())!.x - (await content.boundingBox())!.x - await content.evaluate(el => parseFloat(getComputedStyle(el).paddingLeft)))).toBeLessThan(2)
  await page.setViewportSize({ width: 860, height: 800 })
  await expect.poll(async () => {
    const a = (await search.boundingBox())!, b = (await title.boundingBox())!
    return Math.abs(a.y + a.height / 2 - b.y - b.height / 2)
  }).toBeLessThan(2)
})

test('レスポンシブ表示: つまみの ← → と区切りのボタンで幅が変わり、中の画面がその幅で組み直る', async ({ page }) => {
  await open(page, 'responsive')
  const grip = page.getByRole('separator', { name: '表示の幅' })
  const inner = () => page.frames().find((f) => f.url().includes('open=p1'))!
  await expect.poll(() => inner()?.evaluate(() => innerWidth)).toBe(1180)
  await grip.focus()
  await page.keyboard.press('ArrowLeft')
  await expect(grip).toHaveAttribute('aria-valuenow', '1170')
  await page.keyboard.press('Shift+ArrowLeft')
  await expect(grip).toHaveAttribute('aria-valuenow', '1070')
  await page.keyboard.press('Home')
  await expect(grip).toHaveAttribute('aria-valuenow', '320')
  await expect.poll(() => inner().evaluate(() => innerWidth)).toBe(320)
  await page.getByRole('button', { name: /^1440/ }).click()
  await expect(grip).toHaveAttribute('aria-valuenow', '1440')
  await expect.poll(() => inner().evaluate(() => innerWidth)).toBe(1440)
  await expect(page.getByText('広げて並べる')).toBeVisible()
  await page.getByRole('button', { name: /^600/ }).click()
  await expect(page.getByText('引き出し（メニューのボタンで開く）')).toBeVisible()
})

// グラフの確認口は実際に Tab で到達し、読み上げ名と同じ値を吹き出しに出す。
for (const [name, selector] of [
  ['横棒', '.bl'], ['折れ線', '.line-hits > span'], ['積み上げ', '.sc-col'],
  ['小さな推移線', '.spark'], ['ファネル', '.fn-step'], ['タイル', '.tm-tile'],
  ['縦棒', '[data-spec="column"] .plot-hits > span'], ['円の凡例', '.pie-legend li'],
  ['ゲージ', '.gauge'], ['滝', '[data-spec="waterfall"] .plot-hits > span'],
  ['散布図', '.xy-pt'], ['レーダー', '.radar-l'], ['ヒートマップ', '.hm-c'],
  ['箱ひげ', '[data-spec="box"] .plot-hits > span'],
  ['複合グラフ', '[data-spec="combo"] .plot-hits > span'],
  ['ヒストグラムのゼロ', '[data-spec="histogram"] .plot-hits > span'],
  ['複数系列の縦棒', '[data-spec="column"] .cat-case:nth-child(2) .plot-hits > span'],
  ['負の数の縦棒', '[data-spec="column"] .cat-case:nth-child(3) .plot-hits > span'],
  ['バブル', '[data-spec="scatter"] .cat-case:nth-child(2) .xy-pt'],
  ['カレンダーのヒートマップ', '[data-spec="heatmap"] .cat-case:nth-child(2) .hm-c'],
]) {
  test(`グラフ共通: ${name} のホバー・Tab・離脱・Esc`, async ({ page }) => {
    await open(page, 'charts')
    const item = page.locator(selector).first()
    await item.scrollIntoViewIfNeeded()
    // 読み上げと同じ文字（aria-hidden の中、回る数字の 0〜9 の帯は除く）
    const text = await item.evaluate(el => el.getAttribute('aria-labelledby')?.split(/\s+/).map(id => { const c = document.getElementById(id)?.cloneNode(true) as Element | undefined; c?.querySelectorAll('[aria-hidden="true"]').forEach(n => n.remove()); return c?.textContent }).join('　') || el.getAttribute('data-chart-tip'))
    expect(text).toBeTruthy()
    await item.hover()
    const tip = page.getByRole('tooltip')
    await expect(tip).toHaveText(text!)
    await expect(tip).toBeVisible()
    // 隠された祖先にフォーカスを置かない。
    expect(await item.evaluate(el => !!el.closest('[aria-hidden="true"]'))).toBe(false)
    await page.mouse.move(0, 0)
    await expect(tip).toHaveCount(0)
    // 一度対象へ移り、Shift+Tab→Tab で実際の順方向到達を確認する。
    await item.focus()
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Tab')
    await expect(item).toBeFocused()
    await expect(item).toHaveAccessibleName(name === '横棒' ? text! : (await item.getAttribute('aria-label'))!)
    await expect(tip).toHaveText(text!)
    await page.keyboard.press('Escape')
    await expect(tip).toHaveCount(0)
    await page.keyboard.press('Tab')
    await expect(item).not.toBeFocused()
  })
}

// 吹き出しが出ている状態を監査する。閉じた初期画面だけでは body portal の回帰を検出できない。
for (const width of [600, 375]) {
  test(`グラフ共通: ${width}px で表示中の吹き出しを元のランドマークに保つ`, async ({ page }) => {
    await open(page, 'charts')
    await page.setViewportSize({ width, height: 800 })
    for (const selector of ['.bl', '.spark']) {
      const item = page.locator(selector).first()
      await item.scrollIntoViewIfNeeded()
      const tip = page.getByRole('tooltip')
      for (const action of ['hover', 'focus'] as const) {
        await item[action]()
        await expect(tip).toBeVisible()
        expect(await tip.evaluate(el => el.closest('main') !== null)).toBe(true)
        await expect(item).toHaveAccessibleName((await tip.textContent())!)
        const result = await new AxeBuilder({ page }).withRules(['region']).analyze()
        expect(result.violations).toEqual([])
        expect(await tip.evaluate(el => el.matches(':popover-open'))).toBe(true)
        // top layer 上の本文へ移動しても読め、外へ離れると閉じる。
        if (action === 'hover') {
          await tip.hover()
          await page.waitForTimeout(200)
          await expect(tip).toBeVisible()
          await page.mouse.move(0, 0)
        } else {
          await page.keyboard.press('Escape')
        }
        await expect(tip).toHaveCount(0)
      }
    }
    // 旧配置を作ると region が検出されることも確認する（例外や aria-hidden で隠さない）。
    await page.keyboard.press('Tab')
    await page.locator('.spark').first().focus()
    const tip = page.getByRole('tooltip')
    await expect(tip).toBeVisible()
    await tip.evaluate(el => { document.body.append(el); (el as HTMLElement).showPopover() })
    const broken = await new AxeBuilder({ page }).withRules(['region']).analyze()
    expect(broken.violations.map(v => v.id)).toContain('region')
  })
}

test('グラフ共通: 通常画面の切り抜き枠からも吹き出しが切れずに出る', async ({ page }) => {
  await open(page, 'charts')
  const item = page.locator('.gauge').first()
  await item.scrollIntoViewIfNeeded()
  await item.evaluate(el => {
    const root = el.closest('.chart-tooltip-root')!
    const clip = document.createElement('div')
    clip.style.cssText = 'overflow:hidden;width:20px;height:20px;contain:paint'
    root.before(clip)
    clip.append(root)
  })
  await item.focus()
  const tip = page.getByRole('tooltip')
  await expect(tip).toBeVisible()
  expect(await tip.evaluate(el => {
    const r = el.getBoundingClientRect()
    return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
  })).toBe(true)
})

test('グラフ共通: 円の区分・ドーナツ・値なしゲージ・選択を保つ', async ({ page }, testInfo) => {
  await open(page, 'charts')
  await page.evaluate(() => document.fonts.ready)
  const pies = page.locator('.pie')
  for (let i = 0; i < 2; i++) {
    const pie = pies.nth(i), slice = pie.locator('.pie-s').first()
    await pie.scrollIntoViewIfNeeded()
    const fig = (await pie.locator('svg').boundingBox())!
    await page.mouse.move(fig.x + fig.width * 0.85, fig.y + fig.height * 0.45)
    await expect(page.getByRole('tooltip')).toContainText(i ? '完了' : '問い合わせ')
    await expect(slice).toHaveClass(/on/)
    if (i === 0) {
      await expect(page.getByRole('tooltip')).toHaveCSS('opacity', '1')
      await page.screenshot({ path: testInfo.outputPath('pie.png') })
    }
    await page.mouse.move(0, 0)
    await expect(page.getByRole('tooltip')).toHaveCount(0)
    await pie.locator('li').first().focus()
    await expect(slice).toHaveClass(/on/)
  }
  const none = page.locator('.gauge').last()
  await none.focus()
  await expect(page.getByRole('tooltip')).toContainText('値なし')
  await expect(none).toHaveAttribute('role', 'img')
  const tile = page.locator('.tm-tile').first()
  await tile.focus()
  await page.keyboard.press('Enter')
  await expect(tile).toHaveAttribute('aria-pressed', 'true')
})

test('グラフ共通: 窓の端とスクロール枠、Dialog の前面に出て Esc は吹き出しから閉じる', async ({ page }, testInfo) => {
  await open(page, 'charts')
  await page.getByRole('button', { name: '窓の中でグラフを確認' }).click()
  const dialog = page.getByRole('dialog', { name: 'グラフの値の確認' })
  const gauge = dialog.locator('.gauge')
  await gauge.hover()
  await expect(page.getByRole('tooltip')).toContainText('目標 80%')
  await expect(page.getByRole('tooltip')).toHaveCSS('opacity', '1')
  await page.screenshot({ path: testInfo.outputPath('gauge.png') })
  await page.mouse.move(0, 0)
  await gauge.focus()
  await expect(page.getByRole('tooltip')).toContainText('範囲 0〜100%')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('tooltip')).toHaveCount(0)
  await expect(dialog).toBeVisible()
  const cell = dialog.locator('.hm-c').last()
  await cell.focus()
  const tip = page.getByRole('tooltip')
  await expect(tip).toBeVisible()
  expect(await tip.evaluate(el => !!el.closest('dialog'))).toBe(true)
  expect((await new AxeBuilder({ page }).withRules(['region']).analyze()).violations).toEqual([])
  expect(await tip.evaluate(el => el.matches(':popover-open'))).toBe(true)
  const rect = await tip.boundingBox()
  expect(rect!.x).toBeGreaterThanOrEqual(8)
  expect(rect!.x + rect!.width).toBeLessThanOrEqual(1272)
  expect(rect!.y).toBeGreaterThanOrEqual(8)
  expect(rect!.y + rect!.height).toBeLessThanOrEqual(792)
  // top layer は実際の座標でも最前面にある。
  expect(await tip.evaluate(el => {
    const r = el.getBoundingClientRect()
    return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2))
  })).toBe(true)
  await dialog.locator('.hm-scroll').evaluate(el => { el.style.width = '180px' })
  await dialog.locator('.hm-scroll').evaluate(el => { el.scrollLeft = 30 })
  await expect(tip).toHaveCount(0)
  await dialog.locator('.pie-legend li').first().focus()
  await expect(tip).toContainText('完了')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
})

test('グラフ共通: 狭い窓の長い吹き出し・ダークモード・リサイズ・同時表示', async ({ page }) => {
  await open(page, 'charts')
  await page.setViewportSize({ width: 420, height: 700 })
  await page.evaluate(() => { document.documentElement.dataset.mode = 'dark' })
  const item = page.locator('.fn-step').last()
  await item.scrollIntoViewIfNeeded()
  // resize 通知とカタログの段組みの描き直しを済ませてからフォーカスする。
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  await item.focus()
  const tip = page.getByRole('tooltip')
  await expect(tip).toContainText('最初から')
  await expect(tip).toBeVisible()
  const r = await tip.boundingBox()
  expect(r!.x).toBeGreaterThanOrEqual(8)
  expect(r!.x + r!.width).toBeLessThanOrEqual(412)
  await page.setViewportSize({ width: 430, height: 700 })
  await expect(tip).toHaveCount(0)
  const gauge = page.locator('.gauge').first()
  await gauge.hover()
  await expect(tip).toHaveCount(1)
  await expect(tip).toContainText('目標')
  await page.evaluate(() => { document.documentElement.dataset.tips = 'off' })
  await expect(tip).not.toBeVisible()
})

test('グラフ共通: レーダーは面の中でもポインタの向きの項目の内訳を出す', async ({ page }) => {
  await open(page, 'charts')
  const fig = page.locator('[data-spec="radar"] .plot').first()
  await fig.scrollIntoViewIfNeeded()
  const labels = fig.locator('.radar-l')
  const n = await labels.count()
  const tip = page.getByRole('tooltip')
  // 図の中心から各項目の向きへ、輪の内側（半径の 4 割）にポインタを置く。頂点や線の上でなくても出る。
  const spot = (i: number, f: number) => fig.evaluate((el, [i, n, f]) => {
    const svg = el.querySelector('svg')!.getBoundingClientRect()
    const ring = [...el.querySelectorAll('.plot-ring')].at(-1)!.getBoundingClientRect()
    const r = Math.max(ring.width, ring.height) / 2, a = (i / n) * Math.PI * 2
    const cx = svg.left + svg.width / 2, cy = svg.top + svg.height / 2
    return { x: cx + r * f * Math.sin(a), y: cy - r * f * Math.cos(a) }
  }, [i, n, f] as const)
  for (let i = 0; i < n; i++) {
    const p = await spot(i, 0.4)
    await page.mouse.move(p.x, p.y, { steps: 3 })
    await expect(tip).toHaveText((await labels.nth(i).getAttribute('data-chart-tip'))!)
    await expect(labels.nth(i)).toHaveAttribute('data-chart-on', '')
    await expect(tip).toBeVisible()
  }
  // 面と線をまたいで別の項目へ動いても閉じずに移る
  const a = await spot(0, 0.7), b = await spot(1, 0.7)
  await page.mouse.move(a.x, a.y)
  await expect(tip).toContainText('速さ')
  await page.mouse.move(b.x, b.y, { steps: 8 })
  await expect(tip).toHaveText((await labels.nth(1).getAttribute('data-chart-tip'))!)
  await expect(labels.nth(0)).not.toHaveAttribute('data-chart-on', '')
  // 輪の外（図の隅）へ出ると閉じる
  const box = (await fig.locator('svg').boundingBox())!
  await page.mouse.move(box.x + 4, box.y + 4, { steps: 4 })
  await expect(tip).toHaveCount(0)
  await expect(fig.locator('[data-chart-on]')).toHaveCount(0)
  await labels.first().focus()
  await expect(tip).toContainText('今期 4')
})

test('レーダー: 点・面・項目名のホバーとフォーカスで該当軸の点と軸線が強調され、離脱・Escで戻る', async ({ page }) => {
  await open(page, 'charts')
  const fig = page.locator('[data-spec="radar"] .plot').first()
  await fig.scrollIntoViewIfNeeded()
  const labels = fig.locator('.radar-l')
  const mainPts = fig.locator('.radar-pt:not(.soft)')
  const softPts = fig.locator('.radar-pt.soft')
  const axes = fig.locator('.radar-axis')
  const tip = page.getByRole('tooltip')

  const normalStyle = await mainPts.nth(0).evaluate((el) => {
    const cs = getComputedStyle(el)
    return { width: cs.width, height: cs.height, zIndex: cs.zIndex, boxShadow: cs.boxShadow }
  })
  expect(normalStyle.width).toBe('6px')
  expect(normalStyle.height).toBe('6px')
  await expect(softPts.nth(0)).toHaveCSS('opacity', '0')
  await expect(softPts.nth(0)).toHaveCSS('width', '0px')

  // 主系列の点に直接ホバーすると、該当軸の主・soft点と軸線が強調され、吹き出しが出る
  await mainPts.nth(1).hover()
  await expect(tip).toBeVisible()
  await expect(tip).toHaveText((await labels.nth(1).getAttribute('data-chart-tip'))!)
  await expect(mainPts.nth(1)).toHaveClass(/\bon\b/)
  await expect(softPts.nth(1)).toHaveClass(/\bon\b/)
  await expect(axes.nth(1)).toHaveClass(/\bon\b/)
  await expect(mainPts.nth(0)).not.toHaveClass(/\bon\b/)
  await expect(softPts.nth(0)).toHaveCSS('opacity', '0')
  await expect(softPts.nth(0)).toHaveCSS('width', '0px')

  await expect(mainPts.nth(1)).toHaveCSS('width', '10px')
  await expect(mainPts.nth(1)).toHaveCSS('height', '10px')
  await expect(mainPts.nth(1)).toHaveCSS('z-index', '2')
  await expect(mainPts.nth(1)).not.toHaveCSS('box-shadow', normalStyle.boxShadow)
  await expect(softPts.nth(1)).toHaveCSS('width', '8px')
  await expect(softPts.nth(1)).toHaveCSS('opacity', '1')
  await expect(softPts.nth(1)).toHaveCSS('z-index', '1')

  // 項目名へホバーし、吹き出し上へ移動しても強調が維持される
  await labels.nth(2).hover()
  await expect(mainPts.nth(2)).toHaveClass(/\bon\b/)
  await expect(softPts.nth(2)).toHaveClass(/\bon\b/)
  await expect(axes.nth(2)).toHaveClass(/\bon\b/)
  await expect(mainPts.nth(1)).not.toHaveClass(/\bon\b/)
  await expect(tip).toBeVisible()
  await tip.hover()
  await page.waitForTimeout(150)
  await expect(mainPts.nth(2)).toHaveClass(/\bon\b/)
  await expect(softPts.nth(2)).toHaveClass(/\bon\b/)
  await expect(axes.nth(2)).toHaveClass(/\bon\b/)

  // 輪の内側をホバーしても該当軸の点と軸線が強調される
  const spot = await fig.evaluate((el) => {
    const svg = el.querySelector('svg')!.getBoundingClientRect()
    const ring = [...el.querySelectorAll('.plot-ring')].at(-1)!.getBoundingClientRect()
    const r = Math.max(ring.width, ring.height) / 2, a = (4 / 6) * Math.PI * 2
    return { x: svg.left + svg.width / 2 + r * 0.4 * Math.sin(a), y: svg.top + svg.height / 2 - r * 0.4 * Math.cos(a) }
  })
  await page.mouse.move(spot.x, spot.y, { steps: 3 })
  await expect(mainPts.nth(4)).toHaveClass(/\bon\b/)
  await expect(softPts.nth(4)).toHaveClass(/\bon\b/)
  await expect(axes.nth(4)).toHaveClass(/\bon\b/)

  // 輪の外へ離脱すると元に戻る
  const box = (await fig.locator('svg').boundingBox())!
  await page.mouse.move(box.x + 4, box.y + 4, { steps: 4 })
  await expect(tip).toHaveCount(0)
  await expect(fig.locator('.radar-pt.on, .radar-axis.on')).toHaveCount(0)
  await expect(mainPts.nth(4)).toHaveCSS('width', '6px')

  // キーボードフォーカスで強調され、Esc で戻る
  await labels.nth(0).focus()
  await expect(mainPts.nth(0)).toHaveClass(/\bon\b/)
  await expect(softPts.nth(0)).toHaveClass(/\bon\b/)
  await expect(axes.nth(0)).toHaveClass(/\bon\b/)
  await page.keyboard.press('Escape')
  await expect(tip).toHaveCount(0)
  await expect(fig.locator('.radar-pt.on, .radar-axis.on')).toHaveCount(0)

  // 動きを減らす設定ではトランジションを止める
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect.poll(() => mainPts.nth(0).evaluate((el) => getComputedStyle(el).transitionProperty)).toBe('none')
  await expect.poll(() => axes.nth(0).evaluate((el) => getComputedStyle(el).transitionProperty)).toBe('none')
})

for (const flip of [false, true]) test(`グラフ共通: 散布図${flip ? '（左右反転）' : ''}は点の近くでも一番近い点の値を出し、離れると閉じる`, async ({ page }) => {
  await open(page, 'charts')
  const fig = page.locator('[data-spec="scatter"] .plot').first()
  await fig.scrollIntoViewIfNeeded()
  // 反転しても外枠の位置と幅・高さは同じ。画面上の点の位置は変わる。
  if (flip) await fig.evaluate(el => { el.style.transform = 'scaleX(-1)' })
  const tip = page.getByRole('tooltip')
  // 点の縁から 12px 外の位置と、そこで一番近い点（縁からの距離）を求める
  const near = await fig.evaluate(el => {
    const pts = [...el.querySelectorAll<HTMLElement>('.xy-pt')].map(p => { const b = p.getBoundingClientRect(); return { p, x: b.left + b.width / 2, y: b.top + b.height / 2, r: b.width / 2 } })
    const dist = (x: number, y: number) => pts.map(q => ({ q, d: Math.hypot(x - q.x, y - q.y) - q.r })).sort((a, b) => a.d - b.d)[0]
    for (const q of pts) for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2, x = q.x + (q.r + 12) * Math.cos(a), y = q.y + (q.r + 12) * Math.sin(a)
      const best = dist(x, y)
      if (best.q === q && document.elementFromPoint(x, y)?.closest('.xy-pt') == null) return { x, y, text: q.p.getAttribute('data-chart-tip') }
    }
    return null
  })
  expect(near).not.toBeNull()
  await page.mouse.move(near!.x, near!.y, { steps: 3 })
  await expect(tip).toHaveText(near!.text!)
  await expect(tip).toBeVisible()
  await expect(fig.locator('.xy-pt[data-chart-on]')).toHaveCount(1)
  if (!flip) {
    // 等倍なら近い点だけを実測する。座標の変換を取得できる実際のブラウザーで数える。
    const { reads, count } = await fig.evaluate((el, { x, y }) => {
      const points = el.querySelectorAll('.xy-pt')
      const rect = Element.prototype.getBoundingClientRect
      let reads = 0
      try {
        Element.prototype.getBoundingClientRect = function () {
          if (this.classList.contains('xy-pt')) reads++
          return rect.call(this)
        }
        el.querySelector('svg')!.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: x, clientY: y }))
      } finally { Element.prototype.getBoundingClientRect = rect }
      return { reads, count: points.length }
    }, near!)
    expect(reads).toBeGreaterThan(0)
    expect(reads).toBeLessThan(count)
  }
  // どの点からも 32px より遠い場所では出さない
  const far = await fig.evaluate(el => {
    const svg = el.querySelector('svg')!.getBoundingClientRect()
    const pts = [...el.querySelectorAll<HTMLElement>('.xy-pt')].map(p => p.getBoundingClientRect())
    for (let y = svg.top + 30; y < svg.bottom - 40; y += 8) for (let x = svg.left + 50; x < svg.right - 20; x += 8)
      if (pts.every(b => Math.hypot(x - b.left - b.width / 2, y - b.top - b.height / 2) - b.width / 2 > 40)) return { x, y }
    return null
  })
  expect(far).not.toBeNull()
  await page.mouse.move(far!.x, far!.y, { steps: 4 })
  await expect(tip).toHaveCount(0)
  await expect(fig.locator('[data-chart-on]')).toHaveCount(0)
})

test('グラフ共通: 表示中の値の更新に追随し、対象の削除で閉じる', async ({ page }) => {
  await open(page, 'charts')
  const item = page.locator('.gauge').first()
  await item.focus()
  const tip = page.getByRole('tooltip')
  await expect(tip).toContainText('72%')
  await item.evaluate(el => el.setAttribute('data-chart-tip', '更新後 81%'))
  await expect(tip).toHaveText('更新後 81%')
  await item.evaluate(el => el.remove())
  await expect(tip).toHaveCount(0)
})

test('グラフ共通: 点から余白を経由して外へ移動しても吹き出しが残らない', async ({ page }) => {
  await open(page, 'charts')
  const plot = page.locator('[data-spec="scatter"] .plot').first()
  await plot.locator('.xy-pt').first().hover()
  await expect(page.getByRole('tooltip')).toBeVisible()
  const r = (await plot.boundingBox())!
  await page.mouse.move(r.x + 10, r.y + 10)
  await page.mouse.move(0, 0)
  await expect(page.getByRole('tooltip')).toHaveCount(0)
})

test('グラフ共通: Esc 後のポインタ離脱で復活せず、次の Esc で窓が閉じる', async ({ page }) => {
  await open(page, 'charts')
  await page.getByRole('button', { name: '窓の中でグラフを確認' }).click()
  const dialog = page.getByRole('dialog', { name: 'グラフの値の確認' })
  const item = dialog.locator('.gauge')
  await item.focus()
  await item.hover()
  await expect(page.getByRole('tooltip')).toBeVisible()
  await page.keyboard.press('Escape')
  await page.mouse.move(0, 0)
  // 離脱の猶予時間を越えて復活しないことを確認する。
  await page.waitForTimeout(200)
  await expect(page.getByRole('tooltip')).toHaveCount(0)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
})

test('グラフ共通: 吹き出しが無効なら見えない対象で Esc を消費しない', async ({ page }) => {
  await open(page, 'charts')
  await page.getByRole('button', { name: '窓の中でグラフを確認' }).click()
  const dialog = page.getByRole('dialog', { name: 'グラフの値の確認' })
  await dialog.locator('.gauge').focus()
  await page.evaluate(() => { document.documentElement.dataset.tips = 'off' })
  await expect(page.getByRole('tooltip')).not.toBeVisible()
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
})

test('グラフ共通: 円の別区分から離れるとフォーカス中の凡例と区分を再び強調する', async ({ page }) => {
  await open(page, 'charts')
  const pie = page.locator('.pie').first()
  const first = pie.locator('li').first(), second = pie.locator('li').nth(1)
  await first.focus()
  await second.hover()
  await expect(second).toHaveClass('on')
  await page.mouse.move(0, 0)
  await expect(first).toBeFocused()
  await expect(first).toHaveClass('on')
  await expect(pie.locator('.pie-s').first()).toHaveClass(/on/)
  await expect(page.getByRole('tooltip')).toContainText('問い合わせ')
})

for (const nav of ['charts', 'dashboard']) {
  test(`グラフ共通: ${nav} の値の確認口に適切な読み上げの役割がある`, async ({ page }) => {
    await open(page, nav)
    const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze()
    expect(result.violations).toEqual([])
    for (const el of await page.locator('[data-chart-tip][tabindex="0"]').all()) {
      const role = await el.getAttribute('role')
      expect(['img', 'meter', 'listitem', 'button']).toContain(role)
    }
    if (nav === 'charts') {
      await expect(page.locator('.tm-tile').first()).toHaveRole('button')
      // 図の役割を落とした場合は、今回の違反を確実に検出する。
      await page.locator('.line-hits > span').first().evaluate(el => el.removeAttribute('role'))
      const broken = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice']).analyze()
      expect(broken.violations.map(v => v.id)).toContain('aria-prohibited-attr')
    }
  })
}

for (const nav of ['navigate', 'motion']) {
  test(`MonthStepper: ${nav} で前後の月へ進み、一覧の両端で止まる`, async ({ page }, testInfo) => {
    await open(page, nav)
    const month = page.getByRole('group', { name: '対象月', exact: true })
    const prev = month.getByRole('button', { name: '前の月', exact: true })
    const next = month.getByRole('button', { name: '次の月', exact: true })
    const select = month.getByRole('button', { name: /^対象月/ })
    await expect(select).toHaveAccessibleName('対象月: 2026年10月')
    await expect(next).toBeDisabled()
    await prev.click()
    await expect(select).toHaveAccessibleName('対象月: 2026年9月')
    await next.click()
    await expect(select).toHaveAccessibleName('対象月: 2026年10月')
    await testInfo.attach('次の月で9月から10月へ移動', { body: await month.locator('..').screenshot({ animations: 'disabled' }), contentType: 'image/png' })
    await select.click()
    const options = page.getByRole('option')
    await expect(options).toHaveText(['2026年10月', '2026年9月', '2026年8月', '2026年7月', '2026年6月', '2026年5月'])
    await page.getByRole('option', { name: '2026年5月', exact: true }).click()
    await expect(prev).toBeDisabled()
    await expect(next).toBeEnabled()
    await next.focus()
    await page.keyboard.press('Enter')
    await expect(select).toHaveAccessibleName('対象月: 2026年6月')
    await expect(next).toBeFocused()
  })
}

test('Stepper: 週の数字が前後の移動と一覧選択で回り、桁が変わっても帯を保つ', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await open(page, 'navigate')
  const week = page.getByRole('group', { name: '対象の週', exact: true })
  const digit = week.locator('.roll-strip').last()
  const original = await digit.elementHandle()
  await week.getByRole('button', { name: '前の週', exact: true }).click()
  await expect(week.locator('.roll-sr')).toHaveText('1')
  await expect(week.getByRole('button', { name: '前の週', exact: true })).toBeDisabled()
  await digit.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)))
  await week.getByRole('button', { name: '次の週', exact: true }).click()
  await expect(week.locator('.roll-sr')).toHaveText('2')
  await expect.poll(() => digit.evaluate(el => el.getAnimations().some(a => a.playState === 'running'))).toBe(true)
  await week.getByRole('button', { name: /対象の週.*第 2 週/ }).click()
  await page.getByRole('option', { name: '第 9 週', exact: true }).click()
  await expect(week.locator('.roll-sr')).toHaveText('9')
  await digit.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)))
  await week.getByRole('button', { name: '次の週', exact: true }).click()
  await expect(week.locator('.roll-sr')).toHaveText('10')
  expect(await original!.evaluate(el => el.isConnected)).toBe(true)
  await expect(week.locator('.roll-col')).toHaveCount(2)
  await expect.poll(() => digit.evaluate(el => el.getAnimations().some(a => a.playState === 'running'))).toBe(true)
  await digit.evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)))
  await week.getByRole('button', { name: '前の週', exact: true }).click()
  await expect(week.locator('.roll-sr')).toHaveText('9')
  await expect(week.locator('.roll-col')).toHaveCount(1)
  if (process.env.IGNITE_STEPPER_SCREENSHOT) await week.screenshot({ path: process.env.IGNITE_STEPPER_SCREENSHOT })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await week.getByRole('button', { name: '前の週', exact: true }).click()
  await expect(week.locator('.roll-sr')).toHaveText('8')
  expect(await digit.evaluate(el => el.getAnimations().length)).toBe(0)
})

test('RollingNumber: 書体が差し替わった直後も桁が字の幅を切らない', async ({ page }) => {
  // Web 書体が遅れて届くと、数字は端末の書体から別の書体へ差し替わる。桁の窓が書体に依る長さ（1ch）を動きで追うと、
  // 追いつくまで（Chrome では止まったままになることもある）新しい書体の字を切る。監査は端末の書体だけで測るので、ここで差し替えを再現する
  await open(page, 'overview')
  const stats = page.locator('.cat-hero-s')
  await expect(stats.locator('.roll-col').first()).toBeVisible()
  const fits = () => stats.evaluate((el) => [...el.querySelectorAll<HTMLElement>('.roll-col:not(.gone)')].map((col) => {
    // 今の数字の文字は、帯の後ろに置かれている
    const range = document.createRange()
    range.selectNodeContents(col.lastChild!)
    return { col: col.getBoundingClientRect().width, glyph: range.getBoundingClientRect().width }
  }))
  // 候補の書体から、数字の幅がいちばん細いものと太いものを選び（端末にない書体は既定の書体で測られる）、細い書体から太い書体へ差し替える
  const [narrowFont, wideFont, gap] = await stats.evaluate((el) => {
    const v = el.querySelector('.stat-v')!
    const size = getComputedStyle(v).fontSize
    const ctx = document.createElement('canvas').getContext('2d')!
    const width = (f: string) => { ctx.font = `700 ${size} ${f}`; return ctx.measureText('8').width }
    const fonts = ['"Arial Narrow"', '"Liberation Sans Narrow"', '"Times New Roman"', 'serif', 'monospace', 'sans-serif', '"Hiragino Sans"', '"DejaVu Sans"', 'Verdana'].sort((a, b) => width(a) - width(b))
    return [fonts[0], fonts[fonts.length - 1], width(fonts[fonts.length - 1]) - width(fonts[0])] as const
  })
  expect(gap, '数字の幅が違う書体が 2 つないと差し替えを再現できない').toBeGreaterThan(2)
  await stats.evaluate((el, f) => { (el as HTMLElement).style.setProperty('--font-num', f) }, narrowFont)
  await stats.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)))
  await stats.evaluate((el, f) => { (el as HTMLElement).style.setProperty('--font-num', f) }, wideFont)
  for (const { col, glyph } of await fits()) expect(col).toBeGreaterThanOrEqual(glyph - 0.5)
})

test('Canvas: ドラッグで動き、ドラッグのあとのクリックは中身に届かず、ボタンで拡大縮小する', async ({ page }) => {
  await open(page, 'maps')
  const canvas = page.getByRole('region', { name: 'カタログの目録' })
  await canvas.scrollIntoViewIfNeeded()
  const stage = canvas.locator('.canvas-stage')
  const pos = () => stage.evaluate((el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).e)
  const card = canvas.getByRole('button', { name: 'Ignite カタログ', exact: true })
  const box = (await card.boundingBox())!
  const before = await pos()
  // 節の上から押してドラッグする（4px を超えたらドラッグ）
  await page.mouse.move(box.x + 20, box.y + 20)
  await page.mouse.down()
  await page.mouse.move(box.x + 60, box.y + 40, { steps: 5 })
  await page.mouse.move(box.x + 140, box.y + 60, { steps: 5 })
  await page.mouse.up()
  expect(await pos()).toBeCloseTo(before + 120, 0)
  // ドラッグのあとのクリックでは選ばない
  await expect(card).not.toHaveAttribute('aria-current', 'true')
  // 押すだけなら選ぶ
  await card.click()
  await expect(card).toHaveAttribute('aria-current', 'true')

  await canvas.getByRole('button', { name: '拡大' }).click()
  await expect(canvas.getByRole('button', { name: /^倍率 110%/ })).toBeVisible()
  await canvas.getByRole('button', { name: '縮小' }).click()
  await canvas.getByRole('button', { name: '縮小' }).click()
  await expect(canvas.getByRole('button', { name: /^倍率 90%/ })).toBeVisible()
  await canvas.getByRole('button', { name: /^倍率/ }).click()
  await expect(canvas.getByRole('button', { name: /^倍率 100%/ })).toBeVisible()
  // ⌘ / Ctrl ＋ホイールで縮小する
  const c = (await canvas.boundingBox())!
  await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2)
  await page.keyboard.down('Control')
  await page.mouse.wheel(0, 100)
  await page.keyboard.up('Control')
  await expect.poll(() => stage.evaluate((el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).a)).toBeLessThan(1)
})

test('縮図は狭い間は節を持たず、広げると開閉後の位置と数に戻る', async ({ page }) => {
  await open(page, 'maps')
  // open の初期幅では枠が 600px を下回るので、広げた後の縮図から始める。
  await page.setViewportSize({ width: 1440, height: 900 })
  const canvas = page.getByRole('region', { name: 'カタログの目録' })
  const map = canvas.locator('.canvas-map')
  await expect(map).toBeVisible()
  const rects = canvas.locator('.canvas-map .n')
  const nodes = canvas.locator('[data-node]')
  const count = await nodes.count()
  expect(count).toBeGreaterThan(0)
  await expect(rects).toHaveCount(count)
  await page.setViewportSize({ width: 400, height: 850 })
  await expect(map).toBeHidden()
  await expect(rects).toHaveCount(0)
  await canvas.getByRole('button', { name: 'コード、標本 7 件の下を開く', exact: true }).evaluate(e => (e as HTMLElement).click())
  await expect.poll(() => nodes.count()).toBeGreaterThan(count)
  await expect(rects).toHaveCount(0)
  await page.setViewportSize({ width: 1440, height: 900 })
  await expect(rects).toHaveCount(await nodes.count())
  await expect(canvas.locator('.canvas-map .edge')).toHaveAttribute('d', /^M/)
  await expect(canvas.locator('.canvas-map .vpr')).toBeVisible()
})

test('TreeChart: 開閉のボタンで縦に積んだ子を出し入れし、Tab で外の節へ移ると見える位置へ動く', async ({ page }) => {
  await open(page, 'maps')
  const canvas = page.getByRole('region', { name: 'カタログの目録' })
  await canvas.scrollIntoViewIfNeeded()
  const toggle = canvas.getByRole('button', { name: 'コード、標本 7 件の下を開く', exact: true })
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await toggle.click()
  const opened = canvas.getByRole('button', { name: 'コード、標本 7 件の下を閉じる', exact: true })
  await expect(opened).toHaveAttribute('aria-expanded', 'true')
  await expect(canvas.getByRole('button', { name: 'JSON', exact: true })).toBeVisible()
  await opened.click()
  await expect(canvas.getByRole('button', { name: 'JSON', exact: true })).toHaveCount(0)

  // 右端の外にある節へ Tab で移ると、表示領域の中まで動く
  const last = canvas.getByRole('button', { name: 'レスポンシブ表示、標本 2 件', exact: true })
  const view = (await canvas.boundingBox())!
  expect((await last.boundingBox())!.x).toBeGreaterThan(view.x + view.width)
  await last.focus()
  await page.keyboard.press('Shift+Tab')
  await page.keyboard.press('Tab')
  await expect(last).toBeFocused()
  await expect.poll(async () => { const b = (await last.boundingBox())!; return b.x + b.width <= view.x + view.width && b.x >= view.x }).toBe(true)
})

// カタログの実例では作れない条件は、テスト専用の見本（fixtures.tsx）をページへ読み込んで確かめる
const mount = async (page: import('@playwright/test').Page, name: string) => {
  await open(page, 'overview')
  await page.addScriptTag({ type: 'module', content: `import { mount } from '/e2e/fixtures.tsx'; mount(${JSON.stringify(name)})` })
  await page.waitForFunction(() => !!document.getElementById('fx'))
}
// window.fx は描いたあとの useEffect で入る。#fx が出た直後は未設定のことがあるので、入るまで待ってから呼ぶ
const setFx = async (page: import('@playwright/test').Page, v: string) => {
  await page.waitForFunction(() => typeof window.fx === 'function')
  await page.evaluate((x) => window.fx!(x), v)
}

test('SettingGroup・Section の余白: どの部品を先頭に置いても、見出しの線から中身までと左端がそろう', async ({ page }) => {
  await open(page, 'overview')
  await page.addScriptTag({ type: 'module', content: `import { mountSectionParts } from '/e2e/sectionParts.tsx'; mountSectionParts()` })
  await page.waitForSelector('[data-part=SettingRow]')
  // 端末によって使われる書体が違うので、字の枠の高さが違う書体に替えても同じ結果になることも見る
  for (const font of ['', 'Times New Roman', 'Hiragino Mincho ProN', 'Arial Unicode MS']) {
    if (font) await page.addStyleTag({ content: `#fx *{font-family:'${font}'!important}` })
    // 書体と、部品が測ってから決める大きさが落ち着くまで測り直す
    await expect(async () => {
      const rows = await page.evaluate(() => [...document.querySelectorAll('[data-part]:not([data-part=SettingRow])')].map((w) => {
        const line = w.querySelector('.section-h, .setting-h')!
        let top = Infinity
        let left = Infinity
        // 目に見えるもの（文字・地・枠・絵）だけの上端と左端。背景だけの余白は数えない
        const walk = (el: Element) => {
          const cs = getComputedStyle(el)
          if (cs.visibility === 'hidden' || cs.opacity === '0') return
          const add = (r: DOMRect) => { if (r.width >= 2 && r.height >= 2) { top = Math.min(top, r.top); left = Math.min(left, r.left) } }
          if (cs.backgroundColor !== 'rgba(0, 0, 0, 0)' || cs.backgroundImage !== 'none' || getComputedStyle(el, '::before').backgroundImage !== 'none' || (parseFloat(cs.borderTopWidth) && cs.borderTopStyle !== 'none') || el.tagName === 'svg') add(el.getBoundingClientRect())
          if (el.tagName === 'svg') return
          for (const n of el.childNodes) {
            if (n instanceof Element) walk(n)
            else if (n.textContent?.trim()) {
              // 字の枠の高さは書体（端末）で変わるので、行の高さの枠に直して比べる（行の中央は字の枠の中央と同じ）
              const range = document.createRange()
              range.selectNodeContents(n)
              const r = range.getClientRects()[0]
              if (!r) continue
              const lh = parseFloat(cs.lineHeight) || r.height
              const lineTop = r.top + r.height / 2 - lh / 2
              const y = cs.display === 'inline' ? lineTop : Math.max(lineTop, el.getBoundingClientRect().top)
              add(new DOMRect(r.left, y, r.width, lh))
            }
          }
        }
        for (let el = line.nextElementSibling; el; el = el.nextElementSibling) walk(el)
        const l = line.getBoundingClientRect()
        return { name: `${(w as HTMLElement).dataset.frame} ${(w as HTMLElement).dataset.part}`, top: top - l.bottom, left: left - l.left }
      }))
      expect(rows.length).toBeGreaterThan(100)
      // 上は 12px。文の中に並ぶ部品（LinkButton・Tag など）は、行の中の位置の分（〜3px）だけ下がる。Spinner は回る円の外接、Pagination は中央ぞろえなので左端を見ない
      const off = rows.filter((r) => !(r.top >= 11 && r.top <= 15.5) || (!/Pagination|Spinner/.test(r.name) && Math.abs(r.left) > 1))
      expect(off.filter((r) => !(/Spinner/.test(r.name) && r.top > 9))).toEqual([])
    }).toPass({ timeout: 10000 })
  }
})

test('AvatarStack: 内容で幅が決まる一覧の末尾でも全員を表示して選べる', async ({ page }) => {
  await mount(page, 'avatarRow')
  const row = page.locator('#fx .er-trail')
  await expect(row.getByRole('button')).toHaveCount(4)
  const last = row.getByRole('button', { name: '海' })
  await last.click()
  await expect(last).toHaveAttribute('aria-current', 'true')
  await expect(row.getByRole('button')).toHaveCount(4)
})

test('無効の入力欄: 枠内上段型の欄を押しても、フォーカスもキャレットも入らない', async ({ page }) => {
  await mount(page, 'disabledFloating')
  for (const name of ['利用 ID', '合言葉', 'メモ']) {
    const field = page.getByRole('textbox', { name })
    await expect(field).toBeDisabled()
    const r = (await field.boundingBox())!
    // 本文・右寄り・見出しの位置を押す（無効の欄は押しても素通りして外側の枠に届く）
    for (const [x, y] of [[r.x + 40, r.y + r.height - 12], [r.x + r.width - 60, r.y + r.height - 12], [r.x + 24, r.y + 8]]) {
      await page.evaluate(() => getSelection()!.removeAllRanges())
      await page.mouse.click(x, y)
      await expect(field).not.toBeFocused()
      expect(await page.evaluate(() => getSelection()!.type), `${name} (${Math.round(x)}, ${Math.round(y)})`).toBe('None')
    }
  }
})

test('Pagination: 件数があとから増えても、今のページの地が出る', async ({ page }) => {
  await mount(page, 'pagination')
  await setFx(page, '20')
  const row = page.locator('#fx .pg-row')
  await expect(row).toHaveClass(/ready/)
  expect(await row.locator('.thumb').evaluate((el) => el.getBoundingClientRect().width)).toBeGreaterThan(0)
})

test('NumberField: フォームの中で Enter を押すと、打った値で送信する', async ({ page }) => {
  await mount(page, 'number')
  const box = page.getByRole('spinbutton', { name: '数' })
  await box.fill('7')
  await box.press('Enter')
  await expect(page.locator('[data-sent]')).toHaveText('7')
})

test('Select: 幅が動いている途中で同じ幅の値に変えても、動きの印を残さない', async ({ page }) => {
  await mount(page, 'select')
  const btn = page.locator('#fx .select-btn')
  await setFx(page, 'b')
  await expect(btn).toHaveClass(/resizing/)
  await setFx(page, 'c')
  await expect(btn).not.toHaveClass(/resizing/)
})

test('Expandable: 開く途中に中の要素の動きが終わっても、高さの動きを止めない', async ({ page }) => {
  await mount(page, 'expand')
  await page.getByRole('button', { name: '続きを読む' }).click()
  const early = await page.locator('#fx .expand-body').evaluate((el) => {
    el.querySelector('[data-inner]')!.dispatchEvent(new TransitionEvent('transitionend', { bubbles: true, propertyName: 'color' }))
    return el.style.maxHeight
  })
  expect(early).not.toBe('none')
  await expect.poll(() => page.locator('#fx .expand-body').evaluate((el) => el.style.maxHeight)).toBe('none')
})

test('Expandable: 初めから開いた Accordion の中でも、最初から畳んだ高さで描き、枠の高さを動かさない', async ({ page }) => {
  await page.addInitScript(() => {
    const moves: string[] = []
    Object.assign(window, { moves })
    document.addEventListener('transitionrun', (e) => { if (e.propertyName === 'height' && (e.target as Element).matches('#fx .collapse')) moves.push(e.propertyName) }, true)
  })
  await mount(page, 'nestedExpand')
  await expect(page.getByRole('button', { name: '続きを読む' })).toBeVisible()
  // 遅れて届く大きさの通知と、高さの動き（0.28 秒）が終わるまで待つ
  await page.waitForTimeout(500)
  expect(await page.evaluate(() => (window as unknown as { moves: string[] }).moves)).toEqual([])
  const [outer, inner] = await page.locator('#fx .collapse').evaluate((el) => [el.getBoundingClientRect().height, el.firstElementChild!.getBoundingClientRect().height])
  expect(Math.abs(outer - inner)).toBeLessThan(1)
})

test('SearchSuggest: 選んでいた候補が減っても、Enter で残りの候補を選べる', async ({ page }) => {
  await mount(page, 'suggest')
  const box = page.getByRole('combobox', { name: '検索' })
  await box.fill('候補')
  await page.keyboard.press('ArrowDown')
  await page.keyboard.press('ArrowDown')
  await expect(page.getByRole('option', { name: '候補3' })).toHaveAttribute('aria-selected', 'true')
  await setFx(page, '1')
  await expect(page.getByRole('option')).toHaveCount(1)
  await expect(page.getByRole('option', { name: '候補1' })).toHaveAttribute('aria-selected', 'true')
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-picked]')).toHaveText('候補1')
})

test('AppShell: グローバルヘッダーは幅に合わせて名前だけ・メニューへ詰め、項目を押すと画面と現在地が変わる', async ({ page }) => {
  await open(page, 'globalheader')
  const nav = page.locator('nav.ghead-items')
  await expect(nav.locator('svg')).toHaveCount(3)
  // 目印は画面に 1 つずつ（画面の一番上の banner と本体の main）。左メニューは出さない
  await expect(page.getByRole('banner')).toHaveCount(1)
  await expect(page.locator('main h1')).toHaveText('ダッシュボード')
  await expect(page.locator('.side-handle')).toHaveCount(0)
  // 選ぶと太字になっても、ほかの項目を動かさない
  const members = nav.getByRole('button', { name: 'メンバー' })
  const before = await members.boundingBox()
  await nav.getByRole('button', { name: 'プロジェクト' }).focus()
  await page.keyboard.press('Enter')
  await expect(nav.getByRole('button', { name: 'プロジェクト' })).toHaveAttribute('aria-current', 'page')
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('プロジェクト')
  expect(await members.boundingBox()).toEqual(before)
  // 狭めるとアイコン → 名前の順に落とす
  await page.setViewportSize({ width: 620, height: 800 })
  await expect(nav.locator('svg')).toHaveCount(0)
  await expect(members).toBeVisible()
  await page.setViewportSize({ width: 500, height: 800 })
  await expect(nav).toHaveCount(0)
  await expect(page.locator('.ghead-nav > .popover > button')).toBeVisible()
})

test('AppShell: グローバルヘッダーのメニューはボタンの下に開き、Esc・外側・選ぶ・窓を広げると閉じ、低い画面では中で送れる', async ({ page }) => {
  await open(page, 'globalheader')
  await page.setViewportSize({ width: 375, height: 800 })
  const menu = page.locator('.ghead-nav > .popover > button')
  const body = page.locator('.ghead-nav .popover-body')
  await menu.focus()
  await page.keyboard.press('Enter')
  await expect(menu).toHaveAttribute('aria-expanded', 'true')
  await expect(body.getByRole('button', { name: 'ダッシュボード' })).toHaveAttribute('aria-current', 'page')
  // 引き出しと暗幕は使わない。ボタンのすぐ下に出て、画面に収まる
  await expect(page.locator('.side, .side-scrim')).toHaveCount(0)
  await body.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
  const b = (await menu.boundingBox())!, m = (await body.boundingBox())!
  expect(m.x).toBeCloseTo(b.x, 0)
  expect(m.y - (b.y + b.height)).toBeCloseTo(6, 0)
  expect(m.x + m.width).toBeLessThanOrEqual(375 - 8)
  await page.keyboard.press('Tab')
  await expect(body.getByRole('button', { name: 'ダッシュボード' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(body).toHaveCount(0)
  await expect(menu).toBeFocused()
  await menu.click()
  await page.mouse.click(300, 700)
  await expect(body).toHaveCount(0)
  await menu.click()
  await body.getByRole('button', { name: 'メンバー' }).click()
  await expect(body).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('メンバー')
  await expect(menu).toBeFocused()
  await page.setViewportSize({ width: 375, height: 180 })
  await menu.click()
  const low = (await body.boundingBox())!
  expect(low.y + low.height).toBeLessThanOrEqual(180)
  await body.getByRole('button', { name: 'メンバー' }).scrollIntoViewIfNeeded()
  await expect(body.getByRole('button', { name: 'メンバー' })).toBeInViewport()
  await page.setViewportSize({ width: 1280, height: 800 })
  await expect(body).toHaveCount(0)
})

// iPhone の Safari は、上端に固定された要素の地で時刻の並ぶ領域を塗る。Chromium では領域そのものを測れないので、塗られる条件（固定・上端・幅いっぱい・不透明な地）を守る
for (const width of [390, 1280]) test(`AppShell: グローバルヘッダーは上端に固定され、地が表示の切り替えに付いてくる（幅 ${width}）`, async ({ page }) => {
  await page.setViewportSize({ width, height: 800 })
  await page.goto('/?nav=globalheader&view=projects&mode=light')
  const head = page.locator('.ghead')
  await expect(head).toHaveCSS('position', 'sticky')
  expect(await head.boundingBox()).toMatchObject({ x: 0, y: 0, width })
  const colors = () => head.evaluate((el) => {
    const probe = document.body.appendChild(document.createElement('i'))
    probe.style.background = 'var(--panel)'
    const panel = getComputedStyle(probe).backgroundColor
    probe.remove()
    return { head: getComputedStyle(el).backgroundColor, panel }
  })
  const light = await colors()
  expect(light.head).toBe(light.panel)
  expect(light.head).toMatch(/^rgb\(/)
  await page.evaluate(() => { document.documentElement.dataset.mode = 'dark' })
  await expect.poll(async () => (await colors()).head).not.toBe(light.head)
  const dark = await colors()
  expect(dark.head).toBe(dark.panel)
})

for (const width of [390, 700]) test(`AppShell: グローバルヘッダーから開く窓は内容より前、引き出しと確認の窓より後ろに出る（幅 ${width}）`, async ({ page }) => {
  await mount(page, 'headerLayers')
  await page.setViewportSize({ width, height: 800 })
  await page.getByRole('button', { name: 'お知らせ' }).click()
  const notices = page.locator('#fx .ghead-end .popover-body')
  await expect(notices).toBeVisible()
  await notices.evaluate((el) => Promise.all(el.getAnimations().map((a) => a.finished)))
  // その位置で一番手前に出ているのが、その部品自身か（y は部品の高さに対する割合）
  const front = (sel: string, y: number) => page.locator(sel).evaluate((el, p) => {
    const r = el.getBoundingClientRect()
    return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height * p))
  }, y)
  const [box, content] = [(await notices.boundingBox())!, (await page.locator('[data-front]').boundingBox())!]
  expect(box.y + box.height * 0.9).toBeGreaterThan(content.y)
  expect(await front('#fx .ghead-end .popover-body', 0.9)).toBe(true)
  expect(await front('#fx .ghead', 0.5)).toBe(true)
  // 引き出し・確認の窓が開くと、フォーカスが移るのでお知らせの窓は閉じ、ヘッダーごと幕の後ろになる
  await setFx(page, 'drawer')
  await expect(page.locator('.drawer')).toBeVisible()
  await expect(notices).toHaveCount(0)
  // 背面は inert で当たり判定から外れ、幕より前に描かれていても見つからないので、外してから見る
  await page.locator('#fx [inert]').evaluateAll((els) => els.forEach((el) => el.removeAttribute('inert')))
  expect(await front('#fx .ghead', 0.5)).toBe(false)
  await setFx(page, 'dialog')
  await expect(page.locator('.drawer')).toHaveCount(0)
  await expect(page.getByRole('dialog', { name: '確認' })).toBeVisible()
  expect(await front('#fx .ghead', 0.5)).toBe(false)
})

test('AppShell: グローバルヘッダーの枠は左メニューの分だけ広く、900px でも詳細を横に並べ、700px で重ねる', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 800 })
  await page.goto('/?nav=globalheader&view=projects&open=p1')
  await expect(page.locator('.pslot > .panel')).toBeVisible()
  const board = (await page.locator('.content > .board').boundingBox())!
  expect(board.x).toBeCloseTo(8, 0)
  expect(board.width).toBeGreaterThanOrEqual(400)
  await page.setViewportSize({ width: 700, height: 800 })
  await expect(page.locator('.pslot')).toHaveCount(0)
  await expect(page.locator('.drawer')).toBeVisible()
})

test('AppShell: 引き出しの左メニューを開いたまま窓を広げたら、狭めても閉じている', async ({ page }) => {
  await open(page, 'overview')
  await page.setViewportSize({ width: 500, height: 800 })
  const menu = page.locator('.ttl-menu')
  await menu.click()
  await expect(menu).toHaveAttribute('aria-expanded', 'true')
  await page.setViewportSize({ width: 1280, height: 800 })
  // 広い幅を部品が認識する（引き出しの形でなくなる）まで待ってから狭める
  await expect(page.locator('aside.side')).not.toHaveAttribute('role', 'dialog')
  await page.setViewportSize({ width: 500, height: 800 })
  await expect(menu).toBeVisible()
  await expect(menu).toHaveAttribute('aria-expanded', 'false')
  await expect(page.locator('aside.side')).not.toHaveClass(/open/)
})

test('AppShell: 開いた引き出しの左メニューは左へ払うと閉じ、少し動かす・縦に動かすだけでは閉じない', async ({ page }) => {
  await open(page, 'overview')
  await page.setViewportSize({ width: 400, height: 800 })
  const menu = page.locator('.ttl-menu')
  const side = page.locator('aside.side')
  // ブラウザのタッチとして送る（CSS の touch-action とブラウザのジェスチャー判定も通す）
  const cdp = await page.context().newCDPSession(page)
  await cdp.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 })
  const swipe = async (from: [number, number], to: [number, number], steps = 8) => {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from[0], y: from[1] }] })
    for (let i = 1; i <= steps; i++) {
      const p = { x: from[0] + ((to[0] - from[0]) * i) / steps, y: from[1] + ((to[1] - from[1]) * i) / steps }
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [p] })
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  }
  const opened = async () => {
    await menu.click()
    await expect(menu).toHaveAttribute('aria-expanded', 'true')
    await expect.poll(() => side.evaluate((el) => el.getBoundingClientRect().left)).toBe(0)
  }
  await opened()
  // 少しだけ左へ動かして止めてから離すと、元の位置へ戻る
  await swipe([200, 300], [180, 300], 2)
  await page.waitForTimeout(300)
  await expect(menu).toHaveAttribute('aria-expanded', 'true')
  await expect(side).toHaveClass(/open/)
  // 縦に動かすだけ（中のスクロール）では閉じない
  await swipe([150, 500], [140, 250])
  await page.waitForTimeout(300)
  await expect(menu).toHaveAttribute('aria-expanded', 'true')
  // 項目の上から大きく左へ払うと閉じ、離した位置の項目は押したことにならない
  const before = await page.locator('h1 .ttl-t').textContent()
  await swipe([150, 300], [10, 300])
  await expect(menu).toHaveAttribute('aria-expanded', 'false')
  await expect(side).not.toHaveClass(/open/)
  await expect(page.locator('h1 .ttl-t')).toHaveText(before ?? '')
  // 払うあいだに付けた位置が残らず、メニューのボタンでまた開ける
  expect(await side.evaluate((el) => el.style.transform)).toBe('')
  // 払って閉じたときは、離した勢いのまま引っ込め、暗幕もメニューの位置に合わせて同じ動きで薄める。影も一緒に薄める
  const motion = () => page.evaluate(() => {
    const s = getComputedStyle(document.querySelector('aside.side')!), m = getComputedStyle(document.querySelector('.side-scrim')!)
    return { side: [s.transitionProperty, s.transitionTimingFunction], scrim: m.transitionTimingFunction }
  })
  expect(await side.getAttribute('data-swiped')).toBe('')
  expect(await motion()).toEqual({ side: ['transform, box-shadow', 'cubic-bezier(0.2, 0.7, 0.2, 1), cubic-bezier(0.2, 0.7, 0.2, 1)'], scrim: 'cubic-bezier(0.2, 0.7, 0.2, 1), linear' })
  await opened()
  // 次に開くと目印は外れ、ボタン・暗幕を押して閉じるときの動きは変えない
  expect(await side.getAttribute('data-swiped')).toBeNull()
  // 暗い背景の上から払っても閉じる
  await swipe([380, 400], [250, 400])
  await expect(menu).toHaveAttribute('aria-expanded', 'false')
})

test('暗幕: 左メニューの引き出し・詳細の引き出し・窓の背面は、パッと切り替えずに時間をかけて暗くなる', async ({ page }) => {
  // 入りは --dur-slow（0.32s）の ease-out、出はパネルと同じ長さの ease-out（DESIGN.md 6 章「暗幕」）
  await open(page, 'overview')
  await page.setViewportSize({ width: 400, height: 800 })
  const scrim = page.locator('.side-scrim')
  const style = () => scrim.evaluate((el) => { const c = getComputedStyle(el); return { display: c.display, visibility: c.visibility, opacity: c.opacity, duration: c.transitionDuration, ease: c.transitionTimingFunction } })
  // 閉じている間も表示の切り替え（display）ではなく、見えない状態で待っている
  await expect.poll(async () => (await style()).visibility).toBe('hidden')
  expect(await style()).toMatchObject({ display: 'block', opacity: '0' })
  await page.locator('.ttl-menu').click()
  expect(await style()).toMatchObject({ duration: '0.32s', ease: 'ease-out' })
  await expect.poll(async () => (await style()).opacity).toBe('1')
  // 暗幕を押すと閉じ、薄れてから見えなくなる（押せなくなる）
  await page.mouse.click(380, 400)
  await expect(page.locator('.ttl-menu')).toHaveAttribute('aria-expanded', 'false')
  expect((await style()).duration).toBe('0.2s, 0s')
  await expect.poll(async () => (await style()).visibility).toBe('hidden')
  expect((await style()).opacity).toBe('0')

  await page.setViewportSize({ width: 375, height: 812 })
  await page.goto('/?nav=list')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 30000 })
  await page.locator('.erow').first().click()
  expect(await page.locator('.drawer-scrim').evaluate((el) => { const c = getComputedStyle(el); return [c.animationName, c.animationDuration, c.animationTimingFunction] })).toEqual(['fadeIn', '0.32s', 'ease-out'])

  await open(page, 'feedback')
  await page.getByRole('button', { name: '窓を開く' }).click()
  const dialog = page.getByRole('dialog', { name: '名前を変える' })
  await expect(dialog).toBeVisible()
  expect(await dialog.evaluate((el) => { const c = getComputedStyle(el, '::backdrop'); return [c.animationName, c.animationDuration, c.animationTimingFunction] })).toEqual(['fadeIn', '0.32s', 'ease-out'])
})

test('CopyText: コピーの機能が無い環境では、できなかったと知らせる', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'clipboard', { get: () => undefined }))
  await open(page, 'actions')
  await page.getByRole('button', { name: 'ignite 名前をコピー' }).click()
  await expect(page.locator('[aria-live]', { hasText: 'コピーできませんでした' })).toBeAttached()
})

test('CopyText: 続けて押しても、あとに押した分の「コピーしました」が早く消えない', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write'])
  await open(page, 'actions')
  const ct = page.getByRole('button', { name: 'ignite 名前をコピー' })
  await ct.click()
  await expect(ct).toHaveClass(/copied/)
  await page.waitForTimeout(1000)
  await ct.click()
  // 1 回目から 1.5 秒が過ぎても、2 回目の分が残っている
  await page.waitForTimeout(800)
  await expect(ct).toHaveClass(/copied/)
})

test('SideStatus: 動きを減らす設定でも「更新しました」が出て、通常と同じころに消える', async ({ page }) => {
  await open(page, 'overview')
  // カタログに見本は置かない（8 秒の動きの終わりを監査が待たないように）。ここで行を置き、決めた時刻の見え方を測る
  const opacityAt = (ms: number) => page.evaluate((t) => {
    document.getElementById('t-status')?.remove()
    const row = document.createElement('div')
    row.id = 't-status'
    row.className = 'side-status updated'
    row.innerHTML = '<span class="side-status-l"><span class="side-status-note">更新しました</span></span>'
    document.body.append(row)
    const note = row.querySelector<HTMLElement>('.side-status-note')!
    const anim = note.getAnimations()[0]
    anim.pause()
    anim.currentTime = t
    return getComputedStyle(note).opacity
  }, ms)
  const expectShown = async () => {
    expect(await opacityAt(100)).toBe('1')
    expect(await opacityAt(3000)).toBe('1')
    expect(await opacityAt(7600)).toBe('0')
  }
  // 端末の「視差効果を減らす」
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expectShown()
  // 設定の画面の「動きを減らす」。表示の補助は端末の設定が変わるたびに、<html> に覚えた設定（data-assist）から data-motion を
  // 書き直す（知らせは遅れて届くことがある）。設定の画面と同じく覚えた設定も「減らす」にして、書き直されても外れないようにする
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.evaluate(() => {
    const root = document.documentElement
    root.dataset.assist = JSON.stringify({ ...JSON.parse(root.dataset.assist || '{}'), motion: 'reduce' })
    root.dataset.motion = 'reduce'
  })
  await expectShown()
})

test('Toast: × で閉じると、フォーカスは隣の知らせの × へ移り、最後は知らせに入る前の場所へ戻る', async ({ page }) => {
  await open(page, 'feedback')
  const opener = page.getByRole('button', { name: '失敗を知らせる' })
  await opener.click()
  await opener.click()
  const shown = page.locator('.toast.danger:not(.closing)')
  await expect(shown).toHaveCount(2)
  await opener.focus()
  await shown.nth(0).getByRole('button', { name: '知らせを閉じる' }).focus()
  await page.keyboard.press('Enter')
  await expect(shown).toHaveCount(1)
  await expect(shown.nth(0).getByRole('button', { name: '知らせを閉じる' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(shown).toHaveCount(0)
  await expect(opener).toBeFocused()
})

test('AppShell: 引き出しの左メニューは、中の部品が Esc を先に処理したら閉じない', async ({ page }) => {
  await open(page, 'overview')
  await page.setViewportSize({ width: 500, height: 800 })
  const menu = page.locator('.ttl-menu')
  await menu.click()
  await expect(menu).toHaveAttribute('aria-expanded', 'true')
  // 引き出しの中で開いた Popover・一覧と同じく、document で Esc を受けて処理済みにする
  await page.evaluate(() => {
    const w = window as unknown as { escTaken: (e: KeyboardEvent) => void }
    w.escTaken = (e) => { if (e.key === 'Escape') e.preventDefault() }
    document.addEventListener('keydown', w.escTaken)
  })
  await page.keyboard.press('Escape')
  await expect(menu).toHaveAttribute('aria-expanded', 'true')
  // 処理する部品がなければ、Esc で閉じる
  await page.evaluate(() => document.removeEventListener('keydown', (window as unknown as { escTaken: (e: KeyboardEvent) => void }).escTaken))
  await page.keyboard.press('Escape')
  await expect(menu).toHaveAttribute('aria-expanded', 'false')
})

test('Dialog: 処理中で閉じない窓は、Esc を続けて押しても開いたままで、処理が終わると閉じる', async ({ page }) => {
  await page.clock.install()
  await open(page, 'feedback')
  await page.getByRole('button', { name: '削除する' }).first().click()
  const box = page.getByRole('alertdialog')
  await box.getByRole('button', { name: '削除する' }).click()
  // ブラウザは 2 回目の Esc から取り消せない cancel を送り、窓を自分で閉じる
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await page.waitForTimeout(300)
  expect(await page.evaluate(() => document.querySelector('dialog')?.open)).toBe(true)
  expect(await page.evaluate(() => !!document.activeElement?.closest('dialog'))).toBe(true)
  await page.clock.runFor(1000)
  await expect(box).toHaveCount(0)
  await expect(page.locator('.toast', { hasText: '1件削除しました' })).toBeVisible()
})

test('Dialog: 中で文字を選んで外で離しても閉じず、外側を押すと閉じる', async ({ page }) => {
  await open(page, 'feedback')
  await page.getByRole('button', { name: '窓を開く' }).click()
  const dialog = page.getByRole('dialog', { name: '名前を変える' })
  const b = (await dialog.getByRole('heading', { name: '名前を変える' }).boundingBox())!
  await page.mouse.move(b.x + 2, b.y + b.height / 2)
  await page.mouse.down()
  await page.mouse.move(b.x + b.width - 2, b.y + b.height / 2, { steps: 5 })
  await page.mouse.move(20, 20, { steps: 5 })
  await page.mouse.up()
  await page.waitForTimeout(300)
  await expect(dialog).toBeVisible()
  await page.mouse.click(20, 20)
  await expect(dialog).toHaveCount(0)
})

test('強制カラー（Windows のハイコントラスト）でも、選んだ状態と入力欄のフォーカスが見える', async ({ page }) => {
  // 強制カラーでは作り手の地の色と影が端末の配色に置き換わる。選んだ状態は系統色の Highlight で塗り、フォーカスは線で出す
  await page.emulateMedia({ forcedColors: 'active' })
  await open(page, 'forms')
  const sys = (name: string) => page.evaluate((n) => {
    const probe = document.createElement('i')
    probe.style.color = n
    document.body.append(probe)
    const value = getComputedStyle(probe).color
    probe.remove()
    return value
  }, name)
  const highlight = await sys('Highlight')
  const highlightText = await sys('HighlightText')
  expect(highlight).not.toBe(await sys('Canvas'))
  const css = (l: import('@playwright/test').Locator, prop: string) => l.evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop)
  // スイッチ: 入は地を塗り、切もつまみと輪郭を描く（地と影だけでは丸ごと消える）
  const on = page.getByRole('switch', { name: 'すぐに通知する' })
  const off = page.getByRole('switch', { name: '週次の報告を送る' })
  await expect(on).toHaveAttribute('aria-checked', 'true')
  await expect(off).toHaveAttribute('aria-checked', 'false')
  expect(await css(on.locator('.sw-track'), 'background-color')).toBe(highlight)
  expect(await css(off.locator('.sw-thumb'), 'background-color')).toBe(await sys('ButtonText'))
  expect(await css(off.locator('.sw-track'), 'outline-style')).toBe('solid')
  // ラジオ: 選んだ丸を塗る
  const standard = page.getByRole('radio', { name: /^標準/ })
  await standard.check()
  expect(await css(page.locator('.check', { has: standard }).locator('.check-box'), 'background-color')).toBe(highlight)
  // 入力欄: フォーカス中は枠の外に線を出す
  const search = page.getByPlaceholder('名前・担当者').first()
  await search.focus()
  expect(await css(search, 'outline-style')).toBe('solid')
  expect(await css(search, 'outline-color')).toBe(highlight)
  // 切り替え・タブ・ページ送り: 選択中の地を塗り、文字は地の上で読める色にする
  await open(page, 'navigate')
  const seg = page.locator('.seg').first()
  expect(await css(seg.locator('.thumb'), 'background-color')).toBe(highlight)
  expect(await css(seg.locator('button[aria-pressed="true"]'), 'color')).toBe(highlightText)
  const tabs = page.getByRole('tablist', { name: '表示の切り替え' })
  expect(await css(tabs.locator('.thumb'), 'background-color')).toBe(highlight)
  expect(await css(tabs.getByRole('tab', { selected: true }), 'color')).toBe(highlightText)
  const pages = page.locator('.pg-row').first()
  expect(await css(pages.locator('.thumb'), 'background-color')).toBe(highlight)
  expect(await css(pages.locator('[aria-current="page"]'), 'color')).toBe(highlightText)
  // 待ちの文: グラデーションの文字抜きのままにせず、通常の文字色に戻す
  await open(page, 'motion')
  const wave = page.locator('[data-spec="wave"] .wave-t').first()
  expect(await css(wave, 'background-image')).toBe('none')
  expect(await css(wave, 'color')).not.toBe('rgba(0, 0, 0, 0)')
  // 危険エリア・危険ボタン・危険な確認窓: 太い枠と上端の実線帯・アイコン枠で区別する
  await open(page, 'feedback')
  const canvasText = await sys('CanvasText')
  const dz = page.locator('.danger-zone')
  await expect(dz).toBeVisible()
  expect(await css(dz.locator('.danger-stripe'), 'background-color')).toBe(canvasText)
  expect(await css(dz, 'border-top-width')).toBe('2px')
  expect(await css(dz.locator('.btn.danger').first(), 'border-top-width')).toBe('2px')
  await dz.getByRole('button', { name: '消去する' }).click()
  const dlg = page.getByRole('alertdialog', { name: 'このプロジェクトを削除しますか' })
  await expect(dlg).toBeVisible()
  expect(await css(dlg, 'border-top-width')).toBe('2px')
  expect(await css(dlg.locator('.danger-stripe'), 'background-color')).toBe(canvasText)
  expect(await css(dlg.locator('.dlg-danger-ic'), 'border-top-width')).toBe('1px')
  // いいね・ブックマーク: オン状態の色を系統色の強調に保つ
  await open(page, 'actions')
  expect(await css(page.getByRole('button', { name: 'お気に入り' }), 'color')).toBe(highlight)
})

test('Button の shortcut: キーで押し、押している間はキャップが沈む。1 文字のキーは入力中には効かない', async ({ page }) => {
  await open(page, 'actions')
  const make = page.getByRole('button', { name: '新規作成' })
  await expect(make).toHaveAttribute('aria-keyshortcuts', /Shift\+N/)
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.down('Shift')
  await page.keyboard.down('N')
  await expect(make.locator('.keycap.down')).toHaveCount(2)
  await expect(make).toHaveClass(/keyed/)
  await page.keyboard.up('N')
  await page.keyboard.up('Shift')
  await expect(make.locator('.keycap.down')).toHaveCount(0)
  // 知らせは読み上げ用の領域にも同じ文が入るので、見える知らせの中で探す
  const toasts = page.getByRole('region', { name: '知らせ' })
  await expect(toasts.getByText('新しい項目を作りました')).toBeVisible()
  // 1 文字の「E」は、入力欄で打っているあいだは押さない
  await page.getByRole('textbox', { name: '件名' }).focus()
  await page.keyboard.press('e')
  await expect(toasts.getByText('編集を開きました')).toHaveCount(0)
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.press('e')
  await expect(toasts.getByText('編集を開きました')).toBeVisible()
})

test('送信のボタン: 送っているあいだは幅を保ったまま待ちの印になり、終わると文字に戻る', async ({ page }) => {
  await open(page, 'actions')
  const send = page.getByRole('button', { name: '送信する' })
  const width = () => send.evaluate((el) => (el as HTMLElement).offsetWidth)
  const before = await width()
  await send.click()
  await expect(send).toHaveAttribute('aria-busy', 'true')
  await expect(send).toHaveClass(/sending/)
  await expect(send.locator('.btn-wait .spinner')).toBeVisible()
  expect(await width()).toBe(before)
  await expect(page.getByText('送信しました').first()).toBeVisible({ timeout: 5000 })
  await expect(send).not.toHaveClass(/sending/)
})

test('TipGroup: 最初は待って出し、隣へ移ると同じ吹き出しが待たずに移る。Esc で消える', async ({ page }) => {
  await open(page, 'actions')
  const group = page.getByRole('group', { name: '文字の書式' })
  const bubble = group.locator('.tg-bubble')
  await group.getByRole('button', { name: '太字' }).hover()
  await expect(bubble).toHaveClass(/on/)
  await expect(bubble).toHaveText('太字')
  const x1 = await bubble.evaluate((el) => parseFloat((el as HTMLElement).style.left))
  await group.getByRole('button', { name: '下線' }).hover()
  // 待ち（0.25s）を挟まずに、出たまま文言と位置が変わる
  await expect(bubble).toHaveText('下線', { timeout: 200 })
  await expect(bubble).toHaveClass(/on/)
  expect(await bubble.evaluate((el) => parseFloat((el as HTMLElement).style.left))).toBeGreaterThan(x1)
  // 中のボタン自身の吹き出しは出さない
  expect(await group.getByRole('button', { name: '下線' }).evaluate((el) => getComputedStyle(el, '::after').display)).toBe('none')
  await page.keyboard.press('Escape')
  await expect(bubble).toHaveCount(0)
})

test('OtpField: 数字だけを受け、全角や区切りを直す。違うとエラー、正しいと確かめる', async ({ page }) => {
  await open(page, 'forms')
  const code = page.getByRole('textbox', { name: '確認コード' })
  await code.fill('１２３ ４５')
  await expect(code).toHaveValue('12345')
  await expect(page.locator('.otp-cell.filled')).toHaveCount(5)
  await code.press('9')
  await expect(code).toHaveAttribute('aria-invalid', 'true')
  await expect(page.locator('.ff-error').filter({ hasText: 'コードが違います' })).toBeVisible()
  await code.press('Backspace')
  await expect(code).not.toHaveAttribute('aria-invalid', 'true')
  await code.press('6')
  await expect(page.getByText('確認しました')).toBeVisible()
  await expect(code).toHaveAttribute('autocomplete', 'one-time-code')
})

test('PasswordStrength: 打つたびに強さが変わり、言葉が読み上げの値になる', async ({ page }) => {
  await open(page, 'forms')
  const meter = page.getByRole('meter', { name: 'パスワードの強さ' })
  await expect(meter).toHaveAttribute('aria-valuetext', '未入力')
  const pw = page.locator('.cat-spec[data-spec="password"]').getByLabel('新しいパスワード', { exact: true })
  await pw.fill('mintleaf')
  await expect(meter).toHaveAttribute('aria-valuetext', '弱い')
  await expect(page.getByText('12 字以上にする')).toBeVisible()
  await pw.fill('Kitchen-walk')
  await expect(meter).toHaveAttribute('aria-valuetext', 'とても強い')
  await expect(page.locator('.pwstr-bars > span.on')).toHaveCount(4)
})

test('FileDrop: Enter とラベルのクリックで選ぶ画面を開き、種類が合うものだけを受け取る', async ({ page }) => {
  await open(page, 'forms')
  const zone = page.getByRole('button', { name: '添付' })
  // スクロールとフォーカスを確認し、対象を指定した実キー操作で開く。
  await zone.scrollIntoViewIfNeeded()
  await expect(zone).toBeVisible()
  await expect(zone).toBeEnabled()
  await zone.focus()
  await expect(zone).toBeFocused()
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), zone.press('Enter')])
  await chooser.setFiles([
    { name: '見積.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF') },
    { name: 'メモ.txt', mimeType: 'text/plain', buffer: Buffer.from('x') },
  ])
  // 受け取ったファイルは同じ枠の中で送信に進み、名前が出る（見本は小さいのですぐ終わる）
  await expect(zone.locator('.fd-name')).toHaveText('見積.pdf')
  await expect(zone.locator('.fd-state .fd-t')).toHaveText('送信しました')
  await expect(page.getByText('メモ.txt')).toHaveCount(0)
  await expect(page.getByText('1 件は追加できません（種類か大きさ）')).toBeVisible()
  // ラベルの中央を枠からの相対位置で押す。生の座標を押すと、負荷で配置の確定が遅れたときに枠の外を押して
  // 選ぶ画面が開かないので、位置は同じ瞬間に測り、押すのは止まった枠が受けることを確かめる locator に任せる
  const position = await zone.evaluate((el) => {
    const z = el.getBoundingClientRect()
    const p = el.querySelector('.fd-pick')!.getBoundingClientRect()
    return { x: p.left - z.left + p.width / 2, y: p.top - z.top + p.height / 2 }
  })
  const [clicked] = await Promise.all([page.waitForEvent('filechooser'), zone.click({ position })])
  await clicked.setFiles([])
})

test('FileDrop: 持って来ると枠が変わり、落とすと受け取る', async ({ page }) => {
  await open(page, 'forms')
  const zone = page.getByRole('button', { name: '添付' })
  const data = await page.evaluateHandle(() => {
    const dt = new DataTransfer()
    dt.items.add(new File(['x'], '図.png', { type: 'image/png' }))
    return dt
  })
  await zone.dispatchEvent('dragenter', { dataTransfer: data })
  await expect(page.locator('.filedrop.over')).toHaveCount(1)
  await zone.dispatchEvent('drop', { dataTransfer: data })
  await expect(page.locator('.filedrop.over')).toHaveCount(0)
  await expect(zone.locator('.fd-name')).toHaveText('図.png')
})

test('FileDrop: ラベルとアイコン上のファイルドラッグを保ち、退出・再進入できる', async ({ page }, testInfo) => {
  await open(page, 'forms')
  const zone = page.getByRole('button', { name: '添付' })
  await zone.scrollIntoViewIfNeeded()
  const file = testInfo.outputPath('ドラッグ.pdf')
  await writeFile(file, '%PDF')
  const cdp = await page.context().newCDPSession(page)
  const data = { items: [], files: [file], dragOperationsMask: 1 }
  const point = async (selector: string) => {
    const box = (await zone.locator(selector).boundingBox())!
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 }
  }
  const label = await point('.fd-t')
  await zone.evaluate((el) => {
    const root = el.parentElement!
    root.dataset.dragClasses = ''
    new MutationObserver((records) => {
      for (const record of records) root.dataset.dragClasses += `${record.oldValue}|`
    }).observe(root, { attributes: true, attributeFilter: ['class'], attributeOldValue: true })
  })
  await cdp.send('Input.dispatchDragEvent', { type: 'dragEnter', ...label, data })
  await expect(page.locator('.filedrop.over')).toHaveCount(1)
  for (const selector of ['.fd-t', '.fd-icon', '.fd-hint', '.fd-pick', '.fd-t']) {
    const at = await point(selector)
    await cdp.send('Input.dispatchDragEvent', { type: 'dragOver', ...at, data })
    // DOM の入れ替え・矢印の移動中も、枠自身が当たり判定を持つ。
    expect(await zone.evaluate((el, p) => document.elementFromPoint(p.x, p.y) === el, at)).toBe(true)
    await page.waitForTimeout(400)
    await expect(page.locator('.filedrop.over')).toHaveCount(1)
    await expect(zone.locator('.rword > .sr-only')).toHaveText('ここで離す')
  }
  expect(await zone.locator('xpath=..').getAttribute('data-drag-classes')).toBe('filedrop|')
  await zone.screenshot({ path: testInfo.outputPath('filedrop-over.png') })
  const box = (await zone.boundingBox())!
  await cdp.send('Input.dispatchDragEvent', { type: 'dragOver', x: box.x - 10, y: box.y - 10, data })
  await expect(page.locator('.filedrop.over')).toHaveCount(0)
  await expect(zone.locator('.rword > .sr-only')).toHaveText('ファイルをドロップ')
  await expect(zone.locator('.rw-out')).toHaveCount(0)
  await zone.screenshot({ path: testInfo.outputPath('filedrop-idle.png') })
  await cdp.send('Input.dispatchDragEvent', { type: 'dragOver', ...label, data })
  await expect(page.locator('.filedrop.over')).toHaveCount(1)
  await cdp.send('Input.dispatchDragEvent', { type: 'drop', ...label, data })
  await expect(page.locator('.filedrop.over')).toHaveCount(0)
  await expect(zone.locator('.fd-name')).toHaveText('ドラッグ.pdf')
  await cdp.detach()
})

test('Scrubber: キーで刻み・10 倍・端へ動き、押した位置へ飛ぶ', async ({ page }) => {
  await open(page, 'forms')
  const s = page.getByRole('slider', { name: '明るさ' })
  await s.focus()
  await page.keyboard.press('End')
  await expect(s).toHaveAttribute('aria-valuenow', '100')
  await page.keyboard.press('ArrowLeft')
  await expect(s).toHaveAttribute('aria-valuenow', '99')
  await page.keyboard.press('Home')
  await page.keyboard.press('PageUp')
  await expect(s).toHaveAttribute('aria-valuenow', '10')
  await expect(s).toHaveAttribute('aria-valuetext', '10%')
  const box = (await s.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect(s).toHaveAttribute('aria-valuenow', '50')
  const zoom = page.getByRole('slider', { name: '拡大率' })
  await zoom.focus()
  await page.keyboard.press('ArrowRight')
  await expect(zoom).toHaveAttribute('aria-valuetext', '1.1 倍')
})

test('Switch: 入になるとチェックを描き、切では消す', async ({ page }) => {
  await open(page, 'forms')
  const sw = page.getByRole('switch', { name: '週次の報告を送る' })
  const offset = () => sw.locator('.sw-thumb path').evaluate((el) => parseFloat(getComputedStyle(el).strokeDashoffset))
  expect(await offset()).toBeGreaterThan(1)
  await sw.click()
  await expect.poll(offset).toBe(0)
  await sw.click()
  await expect.poll(offset).toBeGreaterThan(1)
})

test('検索欄の印: ショートカットで移ると、キーを離すまで沈む', async ({ page }) => {
  await open(page, 'forms')
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.keyboard.down('f')
  await expect(page.locator('.kbd-key.down')).toHaveCount(1)
  await page.keyboard.up('f')
  await expect(page.locator('.kbd-key.down')).toHaveCount(0)
})

test('FileDrop: ドラッグ中はファイルのカードがつき、離すと同じ枠で送信中の輪から「送信しました」へ変わる', async ({ page }) => {
  await open(page, 'forms')
  const zone = page.getByRole('button', { name: '添付', exact: true })
  await zone.scrollIntoViewIfNeeded()
  const height = (await zone.boundingBox())!.height
  await page.evaluate(() => {
    const w = window as unknown as { notes: string[] }
    w.notes = []
    new MutationObserver(() => {
      for (const el of document.querySelectorAll('[aria-live]')) if (el.textContent && !w.notes.includes(el.textContent)) w.notes.push(el.textContent)
    }).observe(document.body, { subtree: true, childList: true, characterData: true })
  })
  const data = await page.evaluateHandle(() => {
    const dt = new DataTransfer()
    dt.items.add(new File([new Uint8Array(2_500_000)], 'brief.pdf', { type: 'application/pdf' }))
    return dt
  })
  const box = (await zone.boundingBox())!
  const at = { clientX: box.x + box.width * 0.6, clientY: box.y + box.height * 0.5 }
  await zone.dispatchEvent('dragenter', { dataTransfer: data, ...at })
  // ブラウザは離すまで名前を見せないので、カードは種類を出す
  const chip = zone.locator('.fd-chip')
  await expect(chip).toHaveText('PDF')
  // dragover を待たず、入った直後からカーソルの右下に出る
  const cb = (await chip.boundingBox())!
  expect(Math.abs(cb.x - at.clientX)).toBeLessThan(40)
  expect(Math.abs(cb.y - at.clientY)).toBeLessThan(40)
  await zone.dispatchEvent('dragover', { dataTransfer: data, ...at })
  await zone.dispatchEvent('drop', { dataTransfer: data, ...at })
  // 離すと丸の位置へ向かって消える
  const icon = (await zone.locator('.fd-layer .fd-icon').first().boundingBox())!
  const target = await chip.evaluate((el) => [parseFloat((el as HTMLElement).style.getPropertyValue('--x')), parseFloat((el as HTMLElement).style.getPropertyValue('--y')), (el as HTMLElement).offsetWidth, (el as HTMLElement).offsetHeight])
  // 丸は離した瞬間に持ち上がりから落ちる動きに入るので、丸の内側（半径以内）を目指していればよい
  expect(Math.hypot(box.x + target[0] + target[2] / 2 - (icon.x + icon.width / 2), box.y + target[1] + target[3] / 2 - (icon.y + icon.height / 2))).toBeLessThan(icon.width / 2)
  await expect(chip).toHaveCount(0)
  const state = zone.locator('.fd-state')
  // 参照と同じく、見出しに名前、下の行に送った量
  await expect(state.locator('.fd-t')).toHaveText('brief.pdf を送信中')
  await expect(state.locator('.fd-sub')).toHaveText(/^[0-9.]+[KM]?B \/ 2\.4MB$/)
  await expect(state.locator('.fd-ring')).toBeVisible()
  // 読み上げでは欄の説明として今の割合と量を確かめられる
  await expect(zone).toHaveAccessibleDescription(/^送信中 \d+%、brief\.pdf、[0-9.]+[KM]?B \/ 2\.4MB$/)
  await expect(state.locator('.fd-name')).toHaveText('brief.pdf')
  await expect(zone).toHaveAttribute('aria-disabled', 'true')
  expect((await zone.boundingBox())!.height).toBe(height)
  await expect(state.locator('.fd-t')).toHaveText('送信しました', { timeout: 15000 })
  await expect(state.locator('.fd-done')).toBeVisible()
  await expect(state.locator('.fd-meta')).toHaveText('brief.pdf・2.4MB')
  expect((await zone.boundingBox())!.height).toBe(height)
  await expect(zone).not.toHaveAttribute('aria-disabled', 'true')
  // 送り終えたあとに次のファイルを持って来ると「ここで離す」に戻り、離れると完了の表示に戻る
  await zone.dispatchEvent('dragenter', { dataTransfer: data, ...at })
  await expect(zone.locator('.fd-state')).toHaveCount(0)
  await expect(zone.locator('.fd-layer .rword > .sr-only')).toHaveText('ここで離す')
  await zone.dispatchEvent('dragleave', { dataTransfer: data, ...at })
  await expect(state.locator('.fd-t')).toHaveText('送信しました')
  await expect.poll(() => page.evaluate(() => (window as unknown as { notes: string[] }).notes)).toEqual(expect.arrayContaining(['brief.pdf を送信しています', 'brief.pdf を送信しました']))
})

test('FileDrop: 送れなかったときは赤い印と理由を出し、押すと選び直せる', async ({ page }) => {
  await open(page, 'forms')
  const zone = page.getByRole('button', { name: '送れなかったファイル' })
  await zone.scrollIntoViewIfNeeded()
  await expect(zone.locator('.fd-fail')).toBeVisible()
  await expect(zone.locator('.fd-state .fd-t')).toHaveText('送信できませんでした')
  await expect(zone.locator('.fd-err')).toHaveText('通信が切れました')
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), zone.click()])
  await chooser.setFiles([])
})

test.describe('ScrollBar（スマホのタッチ環境）', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true })

  test('コンテンツが縦にはみ出すページで右端にスクロールバーを出し、スクロールとドラッグに追従する', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 30000 })
    await expect(page.locator('#boot')).toHaveCount(0)

    const rail = page.locator('.scroll-rail')
    const thumb = page.locator('.scroll-thumb')
    await expect(rail).toHaveAttribute('data-visible', '')
    await expect(rail).toBeVisible()

    const initial = await Promise.all([rail.boundingBox(), thumb.boundingBox()])
    expect(initial[0]).not.toBeNull()
    expect(initial[1]).not.toBeNull()
    expect(initial[1]!.height).toBeGreaterThanOrEqual(32)
    expect(initial[1]!.height).toBeLessThan(initial[0]!.height)

    // 本文をスクロールすると、つまみが下へ動き、スクロール中の印が付く
    await page.locator('.cat').evaluate((el) => { el.scrollTop = 1200 })
    await expect(rail).toHaveAttribute('data-scrolling', '')
    await expect.poll(async () => (await thumb.boundingBox())!.y).toBeGreaterThan(initial[1]!.y + 20)

    // つまみをドラッグして先頭方向へ戻せる
    const beforeDrag = (await thumb.boundingBox())!
    const startX = beforeDrag.x + beforeDrag.width / 2
    const startY = beforeDrag.y + beforeDrag.height / 2
    await page.mouse.move(startX, startY)
    await page.mouse.down()
    await expect(rail).toHaveAttribute('data-dragging', '')
    await page.mouse.move(startX, startY - 60, { steps: 6 })
    await page.mouse.up()
    await expect(rail).not.toHaveAttribute('data-dragging', '')
    const afterDragTop = await page.locator('.cat').evaluate((el) => el.scrollTop)
    expect(afterDragTop).toBeLessThan(1200)

    // ダッシュボード・設定でも表示され、はみ出さない一覧では非表示のまま
    for (const nav of ['dashboard', 'settings']) {
      await page.goto(`/?nav=${nav}`)
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 30000 })
      await expect(page.locator('.scroll-rail')).toHaveAttribute('data-visible', '')
      await expect(page.locator('.scroll-rail')).toBeVisible()
    }

    await page.goto('/?nav=list')
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible({ timeout: 30000 })
    await expect(page.locator('.scroll-rail[data-visible]')).toHaveCount(0)
  })
})

test('ScrollBar: デスクトップ（非タッチ環境）では独自のスクロールバーを描かない', async ({ page }) => {
  await open(page, 'overview')
  await expect(page.locator('.scroll-rail')).toHaveCount(0)
})

test('WaveText: 太さは変わらず、動きを減らす設定では装飾を止めて落ち着く', async ({ page }) => {
  await open(page, 'motion')
  const wave = page.locator('[data-spec="wave"] .wave-t').first()
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.setViewportSize({ width: 1100, height: 560 })
  await expect(wave).not.toBeInViewport()
  await expect(wave).toHaveCSS('animation-play-state', 'paused')
  await wave.scrollIntoViewIfNeeded()
  await expect(wave).toHaveCSS('animation-play-state', 'running')
  for (const ms of [100, 450, 750, 1200]) {
    const state = await wave.evaluate((el, t) => {
      for (const a of el.getAnimations()) { a.pause(); a.currentTime = t }
      const cs = getComputedStyle(el)
      return { weight: cs.fontWeight, bg: cs.backgroundImage }
    }, ms)
    expect(state.weight).toBe('400')
    expect(state.bg).not.toBe('none')
  }
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect.poll(() => wave.evaluate((el) => getComputedStyle(el).backgroundImage)).toBe('none')
  expect(await wave.evaluate((el) => getComputedStyle(el).color)).not.toBe('rgba(0, 0, 0, 0)')
  // 設定の「動きを減らす」でもアニメーションは 1 回で終わり、光の外側の単色位置に収まる
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.evaluate(() => {
    const root = document.documentElement
    root.dataset.assist = JSON.stringify({ ...JSON.parse(root.dataset.assist || '{}'), motion: 'reduce' })
    root.dataset.motion = 'reduce'
  })
  await expect.poll(() => wave.evaluate((el) => {
    const cs = getComputedStyle(el)
    return { count: cs.animationIterationCount, pos: cs.backgroundPosition }
  })).toEqual({ count: '1', pos: '0px 0px' })
})

test('BarList: ホバー外の行はフェードして薄くなり、行間や吹き出しの上でちらつかない', async ({ page }) => {
  await open(page, 'charts')
  const spec = page.locator('[data-spec="barlist"]')
  await spec.scrollIntoViewIfNeeded()
  const rows = spec.locator('.bl')

  // 行の opacity フェード（0.14s ease-out）と、棒の長さ変化（0.6s）の両方を保つ
  expect(await rows.nth(0).evaluate((el) => {
    const cs = getComputedStyle(el)
    return { prop: cs.transitionProperty, dur: cs.transitionDuration, ease: cs.transitionTimingFunction }
  })).toEqual({ prop: 'opacity', dur: '0.14s', ease: 'ease-out' })

  const barTransition = await rows.nth(0).locator('.bl-f').evaluate((el) => {
    const cs = getComputedStyle(el)
    return { prop: cs.transitionProperty, dur: cs.transitionDuration }
  })
  expect(barTransition.prop).toContain('width')
  expect(barTransition.dur.startsWith('0.6s')).toBe(true)

  // 行にホバーすると data-chart-on が付き、ほかの行は 0.5 へフェードし、ホバー中の棒は強調される
  await rows.nth(0).hover()
  await expect(rows.nth(0)).toHaveAttribute('data-chart-on', '')
  await expect(rows.nth(0)).toHaveCSS('opacity', '1')
  await expect(rows.nth(1)).toHaveCSS('opacity', '0.5')
  await expect(rows.nth(2)).toHaveCSS('opacity', '0.5')
  expect(await rows.nth(0).locator('.bl-f').evaluate((el) => getComputedStyle(el).filter)).not.toBe('none')

  // 行間の 8px をまたいで次の行へ移るとき、一時的に全行が薄くなったり元に戻ったりしない
  const b0 = (await rows.nth(0).boundingBox())!
  const b1 = (await rows.nth(1).boundingBox())!
  const b2 = (await rows.nth(2).boundingBox())!
  await page.mouse.move(b0.x + 20, (b0.y + b0.height + b1.y) / 2)
  await expect(rows.nth(0)).toHaveAttribute('data-chart-on', '')
  await expect(rows.nth(2)).toHaveCSS('opacity', '0.5')
  await page.mouse.move(b1.x + 20, b1.y + b1.height / 2)
  await expect(rows.nth(1)).toHaveAttribute('data-chart-on', '')
  await expect(rows.nth(1)).toHaveCSS('opacity', '1')
  await expect(rows.nth(0)).toHaveCSS('opacity', '0.5')
  await expect(rows.nth(2)).toHaveCSS('opacity', '0.5')

  // 吹き出し（.chart-tip）の上にポインタを移しても、ホバー外の行は薄いままでちらつかない
  await page.mouse.move(b2.x + 20, b2.y + b2.height / 2)
  const tip = page.getByRole('tooltip')
  await expect(tip).toBeVisible()
  await expect(tip).toHaveText('高橋 結　7')
  await tip.hover()
  await page.waitForTimeout(150)
  await expect(rows.nth(2)).toHaveAttribute('data-chart-on', '')
  await expect(rows.nth(2)).toHaveCSS('opacity', '1')
  await expect(rows.nth(0)).toHaveCSS('opacity', '0.5')

  // 外へ離れると、すべての行が元の不透明度に戻る
  await page.mouse.move(0, 0)
  await expect(tip).toHaveCount(0)
  await expect(spec.locator('.bl[data-chart-on]')).toHaveCount(0)
  await expect(rows.nth(0)).toHaveCSS('opacity', '1')
  await expect(rows.nth(1)).toHaveCSS('opacity', '1')
  await expect(rows.nth(2)).toHaveCSS('opacity', '1')

  // キーボードのフォーカスでも同じ強調になり、Esc で戻る
  await rows.nth(0).focus()
  await expect(rows.nth(0)).toHaveAttribute('data-chart-on', '')
  await expect(rows.nth(0)).toHaveCSS('opacity', '1')
  await expect(rows.nth(1)).toHaveCSS('opacity', '0.5')
  await page.keyboard.press('Escape')
  await expect(tip).toHaveCount(0)
  await expect(spec.locator('.bl[data-chart-on]')).toHaveCount(0)
  await expect(rows.nth(1)).toHaveCSS('opacity', '1')

  // 動きを減らす設定ではトランジションを止める
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect.poll(() => rows.nth(0).evaluate((el) => getComputedStyle(el).transitionProperty)).toBe('none')
})

test('セクション見出し: 左メニュー・詳細パネル・設定・検索候補で見出しとアイコンの左端がそろう', async ({ page }) => {
  const diff = (a: number | null, b: number | null) => (a == null || b == null ? Infinity : Math.abs(a - b))

  await open(page, 'list&open=p1')
  const sideDiffs = await page.evaluate(() => {
    const textLeft = (el: Element) => {
      const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.textContent?.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP) })
      const t = w.nextNode()
      if (!t) return null
      const r = document.createRange()
      r.selectNodeContents(t)
      return r.getClientRects()[0]?.left ?? null
    }
    return [...document.querySelectorAll('.nav > .nav-h')].map((h) => {
      const btn = h.nextElementSibling
      const svg = btn?.querySelector('svg')
      return { text: h.textContent, hLeft: textLeft(h), iconLeft: svg?.getBoundingClientRect().left ?? null }
    })
  })
  expect(sideDiffs.length).toBeGreaterThan(0)
  for (const d of sideDiffs) expect(diff(d.hLeft, d.iconLeft)).toBeLessThanOrEqual(1)

  const detailOverview = await page.evaluate(() => {
    const panel = document.querySelector('.panel')!
    const sec = [...panel.querySelectorAll('.section')].find((s) => s.querySelector('.erow'))!
    const head = sec.querySelector('.section-t')!
    const ico = sec.querySelector('.erow .ico')!
    const r = document.createRange()
    r.selectNodeContents(head.firstChild!)
    return {
      hLeft: r.getClientRects()[0].left,
      icoLeft: ico.getBoundingClientRect().left,
      overflowX: panel.scrollWidth - panel.clientWidth,
    }
  })
  expect(Math.abs(detailOverview.hLeft - detailOverview.icoLeft)).toBeLessThanOrEqual(1)
  expect(detailOverview.overflowX).toBeLessThanOrEqual(1)

  await page.locator('.panel').getByRole('tab', { name: /関連/ }).click()
  const detailRelated = await page.evaluate(() => {
    const sec = document.querySelector('.panel .section')!
    const head = sec.querySelector('.section-t')!
    const ico = sec.querySelector('.erow .ico')!
    const r = document.createRange()
    r.selectNodeContents(head.firstChild!)
    return { hLeft: r.getClientRects()[0].left, icoLeft: ico.getBoundingClientRect().left }
  })
  expect(Math.abs(detailRelated.hLeft - detailRelated.icoLeft)).toBeLessThanOrEqual(1)

  await open(page, 'settings')
  const settingsCheck = await page.evaluate(() => {
    const scroller = document.querySelector('.settings')!
    const group = [...scroller.querySelectorAll('.setting-group')].find((g) => g.querySelector('.erow'))!
    const h2 = group.querySelector('.setting-h h2')!
    const av = group.querySelector('.setting-body .erow .av')!
    const r = document.createRange()
    r.selectNodeContents(h2.firstChild!)
    return {
      hLeft: r.getClientRects()[0].left,
      avLeft: av.getBoundingClientRect().left,
      overflowX: scroller.scrollWidth - scroller.clientWidth,
    }
  })
  expect(Math.abs(settingsCheck.hLeft - settingsCheck.avLeft)).toBeLessThanOrEqual(1)
  expect(settingsCheck.overflowX).toBeLessThanOrEqual(1)

  await open(page, 'overview')
  await page.getByRole('combobox', { name: '部品を探す' }).fill('ぼたん')
  await expect(page.locator('.suggest .popover-body')).toBeVisible()
  const suggestDiffs = await page.locator('.suggest .subhead').evaluateAll((heads) => heads.map((sh) => {
    const t = sh.querySelector('.sh-t')!
    const r = document.createRange()
    r.selectNodeContents(t.firstChild!)
    const row = sh.parentElement!.nextElementSibling!
    const ico = row.querySelector('.ico')!
    return { hLeft: r.getClientRects()[0].left, icoLeft: ico.getBoundingClientRect().left }
  }))
  expect(suggestDiffs.length).toBeGreaterThan(0)
  for (const d of suggestDiffs) expect(Math.abs(d.hLeft - d.icoLeft)).toBeLessThanOrEqual(1)
})

test('ScrollMap: 本文のスクロールと帯の窓・目盛り・キーが互いに連動する（横・縦）', async ({ page }) => {
  await open(page, 'maps')
  const ov = page.getByRole('slider', { name: '年表の表示位置', exact: true })
  const body = page.getByRole('region', { name: '年表', exact: true })
  await ov.scrollIntoViewIfNeeded()
  // 目盛りは Chronicle が 10 年ごとの線に付けた data-scroll-mark（先頭・2 つめ・末尾の年）
  const years = await body.locator('[data-scroll-mark]').evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.scrollMark!))
  expect(years.length).toBeGreaterThan(3)
  await expect(ov).toHaveAttribute('aria-valuetext', years[0])
  const scrollLeft = () => body.evaluate((el) => el.scrollLeft)
  const max = await body.evaluate((el) => el.scrollWidth - el.clientWidth)
  expect(max).toBeGreaterThan(0)
  // 帯がスクロールバーの役を担うので、本文の枠に OS のスクロールバーは出ない（バーの分だけ表示が欠けない）
  const bar = (el: Element) => {
    const e = el as HTMLElement
    const cs = getComputedStyle(e)
    return { style: cs.scrollbarWidth, x: e.offsetHeight - e.clientHeight - parseFloat(cs.borderTopWidth) - parseFloat(cs.borderBottomWidth), y: e.offsetWidth - e.clientWidth - parseFloat(cs.borderLeftWidth) - parseFloat(cs.borderRightWidth) }
  }
  expect(await body.evaluate(bar)).toEqual({ style: 'none', x: 0, y: 0 })
  expect(await page.getByRole('region', { name: '年代の年表' }).evaluate(bar)).toEqual({ style: 'none', x: 0, y: 0 })
  // 本文を送ると窓と読み上げの値が付いていく
  await body.evaluate((el) => { el.scrollLeft = el.scrollWidth - el.clientWidth })
  await expect(ov).toHaveAttribute('aria-valuetext', years[years.length - 1])
  await expect(ov).toHaveAttribute('aria-valuenow', '100')
  // キー: Home で先頭、→ で次の目盛り、End で末尾
  await ov.focus()
  await page.keyboard.press('Home')
  await expect.poll(scrollLeft).toBe(0)
  await page.keyboard.press('ArrowRight')
  await expect(ov).toHaveAttribute('aria-valuetext', years[1])
  await page.keyboard.press('End')
  await expect.poll(scrollLeft).toBe(max)
  // 帯の中央を押すと、そこが窓の中央になる。そのままドラッグで送る
  const area = (await ov.locator('.sov-area').boundingBox())!
  await page.mouse.move(area.x + area.width / 2, area.y + area.height / 2)
  await page.mouse.down()
  const mid = await scrollLeft()
  expect(Math.abs(mid - max / 2)).toBeLessThan(max * 0.1)
  await page.mouse.move(area.x + area.width * 0.6, area.y + area.height / 2)
  await expect.poll(scrollLeft).toBeGreaterThan(mid)
  await page.mouse.up()
  // 目盛りの名前を押すと、その年が先頭に来る（年の列の幅が不ぞろいで、名前は帯の幅で間引かれるので、出ている 3 つめの名前を使う）
  const tick = ov.locator('.sov-tick').nth(2)
  const picked = (await tick.textContent())!
  await tick.click()
  await expect(ov).toHaveAttribute('aria-valuetext', picked)
  const year = await body.locator(`[data-scroll-mark="${picked}"]`).evaluate((el) => el.getBoundingClientRect().left - el.closest('.cat-sov-x')!.getBoundingClientRect().left)
  expect(Math.abs(year)).toBeLessThan(24)
  // 縦の帯: 本文を送ると年代の目盛りが変わる
  const era = page.getByRole('slider', { name: '年代の年表の表示位置' })
  await expect(era).toHaveAttribute('aria-orientation', 'vertical')
  // 縦の目盛りの名前は本文の枠に重ならない（名前の列が一番長い名前の幅になる）
  const eraBody = page.getByRole('region', { name: '年代の年表' })
  const bodyRight = await eraBody.evaluate((el) => el.getBoundingClientRect().right)
  const tickLeft = await era.locator('.sov-tick').evaluateAll((els) => Math.min(...els.map((e) => e.getBoundingClientRect().left)))
  expect(tickLeft).toBeGreaterThanOrEqual(bodyRight)
  await eraBody.evaluate((el) => { el.scrollTop = el.scrollHeight })
  await expect(era).toHaveAttribute('aria-valuetext', '2020年代')
})

test('概要と年表の繰り返す動きは画面外だけで休止し、戻すと再開する', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await open(page, 'overview')
  const logo = page.locator('.cat-logo-heat')
  await expect(logo).toHaveCSS('animation-play-state', 'running')
  await page.locator('.cat').evaluate(el => { el.scrollTop = el.scrollHeight })
  await expect(logo).toHaveCSS('animation-play-state', 'paused')
  await page.locator('.cat').evaluate(el => { el.scrollTop = 0 })
  await expect(logo).toHaveCSS('animation-play-state', 'running')

  await open(page, 'maps')
  const me = page.locator('.stk-item.me').first()
  const pulse = () => me.evaluate(el => getComputedStyle(el, '::after').animationPlayState)
  await expect.poll(pulse).toBe('paused')
  await me.scrollIntoViewIfNeeded()
  await expect.poll(pulse).toBe('running')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await expect.poll(() => me.evaluate(el => getComputedStyle(el, '::after').animationName)).toBe('none')
})

test('StackTimeline: 末尾から開き、空き期間をまとめ、軸を下に固定し、縦横のミニマップ・顔・軸の期間で操作できる', async ({ page }) => {
  await open(page, 'maps')
  const body = page.getByRole('region', { name: 'メンバーの年表', exact: true })
  const map = page.getByRole('slider', { name: 'メンバーの年表の表示位置' })
  await map.scrollIntoViewIfNeeded()
  const pos = () => body.evaluate((el) => ({ left: el.scrollLeft, top: el.scrollTop, maxL: el.scrollWidth - el.clientWidth, maxT: el.scrollHeight - el.clientHeight }))
  // OS のスクロールバーは出さない。開いたときは末尾（新しい年）で、塔はいちばん多い年まで枠の高さに収まる
  expect(await body.evaluate((el: HTMLElement) => [getComputedStyle(el).scrollbarWidth, el.offsetHeight - el.clientHeight, el.offsetWidth - el.clientWidth])).toEqual(['none', 0, 0])
  await expect.poll(pos).toMatchObject({ maxT: 0 })
  const first = await pos()
  expect(first.maxL).toBeGreaterThan(0)
  expect(first.left).toBe(first.maxL)
  await expect(map).toHaveAttribute('aria-valuetext', '2026')
  // 0 名の年が続く期間（2010〜2012）は破線の 1 列にまとまる
  await expect(body.locator('.stk-axis.empty')).toHaveCount(1)
  await expect(body.locator('.stk-axis.empty .sr-only')).toHaveText('2010年〜2012年 0名')
  // 列の幅は人数に合わせる（4 名の 2013 年は、52 名の 2025 年より細い）
  const width = (y: string) => body.locator('.stk-axis', { has: page.getByRole('button', { name: `${y}年`, exact: false }) }).first().evaluate((el) => el.getBoundingClientRect().width)
  expect(await width('2013')).toBeLessThan(await width('2025'))
  // 枠が低くなっても、軸からの距離を保ち、軸は下端に固定して見える
  await page.locator('.cat-join').evaluate((el) => { el.style.height = '220px' })
  // 下端に寄せ直すのは ResizeObserver の通知（描く前）なので、はみ出しが測れた直後の読み取りより遅れることがある。寄るまで待つ
  await expect.poll(async () => { const p = await pos(); return p.maxT > 0 && p.top === p.maxT }).toBe(true)
  await body.evaluate((el) => { el.scrollTop = 0 })
  const bottoms = await body.evaluate((el) => [el.getBoundingClientRect().bottom, el.querySelector('.stk-axes')!.getBoundingClientRect().bottom])
  expect(Math.abs(bottoms[0] - bottoms[1])).toBeLessThanOrEqual(1)
  // ミニマップの窓は縦にも動き、↓ で縦に送る
  const win = map.locator('.sov-win')
  const area = (await map.locator('.sov-area').boundingBox())!
  await expect.poll(async () => Math.round((await win.boundingBox())!.y - area.y)).toBe(0)
  await map.focus()
  await page.keyboard.press('ArrowDown')
  await expect.poll(async () => (await pos()).top).toBeGreaterThan(0)
  await page.locator('.cat-join').evaluate((el) => { el.style.height = '' })
  // 顔を押すと選び、もう一度押すと外す。名前は吹き出しに出す
  const face = body.getByRole('button', { name: /2026年.*参加/ }).first()
  await face.click()
  await expect(face).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByRole('tooltip')).toContainText('参加')
  // 軸の年を押すと、その年の月へ切り替わる（年の列はなくなり、月の列が並ぶ）
  await page.getByRole('button', { name: '2016年 12名を表示' }).click()
  await expect(page.getByRole('group', { name: '年表の表示単位' }).getByRole('button', { name: '月', exact: true })).toHaveAttribute('aria-pressed', 'true')
  await expect(body.getByText('2016・1名').first()).toBeVisible()
  await expect(body.getByRole('button', { name: /^20\d\d年 / })).toHaveCount(0)
})

test('HeartButton・StarButton・CampfireButton: オンにしたときだけ演出が出て、動きを減らす設定とオフ切替では弾けない', async ({ page }) => {
  await open(page, 'actions')
  const spec = page.locator('[data-spec="reaction"]')
  const heartCase = spec.locator('.cat-case', { hasText: 'ハート' })
  const starCase = spec.locator('.cat-case', { hasText: 'スター' })
  const heart = heartCase.getByRole('button', { name: 'いいね', exact: true })
  const heartCount = heartCase.getByRole('button', { name: /^いいね 1/ })
  const star = starCase.getByRole('button', { name: 'ブックマーク', exact: true })
  const starLg = starCase.getByRole('button', { name: 'お気に入り', exact: true })
  const fire = spec.locator('.cat-case', { hasText: '焚き火' }).getByRole('button', { name: '焚き火', exact: true })

  // 初期表示ではオンのボタンがあっても弾けていない
  await expect(heart).toHaveAttribute('aria-pressed', 'false')
  await expect(starLg).toHaveAttribute('aria-pressed', 'true')
  await expect(spec.locator('.burst-fx')).toHaveCount(0)

  // クリックしてオンにすると淡い光と小さなハートが現れ、アニメーション終了後に片づく
  await heart.click()
  await expect(heart).toHaveAttribute('aria-pressed', 'true')
  await expect(heart.locator('.burst-fx .burst-glow')).toHaveCount(1)
  await expect(heart.locator('.burst-fx path.burst-p')).toHaveCount(6)
  await expect(heart.locator('.burst-fx')).toHaveCount(0, { timeout: 3000 })

  // オンからオフへ戻しても弾けない
  await heart.click()
  await expect(heart).toHaveAttribute('aria-pressed', 'false')
  await expect(heart.locator('.burst-fx')).toHaveCount(0)

  // 件数付きでもボタンの高さがずれず、読み上げ名と数字が更新される
  const beforeBox = (await heartCount.boundingBox())!
  await heartCount.click()
  await expect(heartCount).toHaveAttribute('aria-pressed', 'true')
  await expect(heartCount).toHaveAttribute('aria-label', 'いいね 13')
  await expect(heartCount.locator('.burst-fx')).toHaveCount(1)
  await expect(heartCount.locator('.burst-fx')).toHaveCount(0, { timeout: 3000 })
  const afterBox = (await heartCount.boundingBox())!
  expect(Math.abs(beforeBox.height - afterBox.height)).toBeLessThanOrEqual(0.5)

  // キーボード操作でもスターをオンにして粒を弾けさせられる
  await star.focus()
  await page.keyboard.press('Space')
  await expect(star).toHaveAttribute('aria-pressed', 'true')
  await expect(star.locator('.burst-fx .burst-ring')).toHaveCount(1)
  await expect(star.locator('.burst-fx circle.burst-p')).toHaveCount(10)
  await expect(star.locator('.burst-fx')).toHaveCount(0, { timeout: 2000 })

  // 焚き火は火のない薪から、オンにすると炎が燃え上がり、光と火の粉 9 粒が出て片づく。オフに戻すと炎が消える
  await expect(fire).toHaveAttribute('aria-pressed', 'false')
  await expect(fire.locator('.fire-flame')).toHaveCount(0)
  await fire.click()
  await expect(fire).toHaveAttribute('aria-pressed', 'true')
  await expect(fire.locator('.fire-flame')).toHaveCount(1)
  await expect(fire.locator('.burst-fx .fire-glow')).toHaveCount(1)
  await expect(fire.locator('.burst-fx .burst-p')).toHaveCount(9)
  expect(await fire.locator('.fire-burn').evaluate((el) => getComputedStyle(el).animationName)).toBe('burstFlameRise, burstFlameSway')
  await expect(fire.locator('.burst-fx')).toHaveCount(0, { timeout: 2500 })
  // 燃え上がりが終わったあとは、炎が小さくゆらめき、火の粉がときどき上がる
  await expect.poll(() => fire.locator('.fire-burn').evaluate((el) => getComputedStyle(el).animationName)).toBe('burstFlameIdle')
  expect(await fire.locator('.fire-spark').first().evaluate((el) => getComputedStyle(el).animationName)).toBe('burstSparkIdle')
  await fire.click()
  await expect(fire).toHaveAttribute('aria-pressed', 'false')
  await expect(fire.locator('.fire-flame')).toHaveCount(0)
  await expect(fire.locator('.burst-fx')).toHaveCount(0)

  // 動きを減らす設定ではオンに切り替わっても弾けない
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await heart.click()
  await expect(heart).toHaveAttribute('aria-pressed', 'true')
  await expect(heart.locator('.burst-fx')).toHaveCount(0)
  // 動きを減らす設定では、火が付いた焚き火もゆらめかず、火の粉も上がらない
  await fire.click()
  await expect(fire).toHaveAttribute('aria-pressed', 'true')
  expect(await fire.locator('.fire-burn').evaluate((el) => getComputedStyle(el).animationName)).toBe('none')
  expect(await fire.locator('.fire-spark').first().evaluate((el) => getComputedStyle(el).animationName)).toBe('none')
})

test('フローティングラベル: 入力開始と値保持で枠内上段へ移動し、複数行・エラー・補助設定でも重ならない', async ({ page }) => {
  await open(page, 'forms')
  const spec = page.locator('[data-spec="floating"]')
  await spec.scrollIntoViewIfNeeded()

  const mailBox = spec.locator('.fl-field', { hasText: 'メールアドレス' })
  const mailInput = mailBox.getByRole('textbox', { name: 'メールアドレス' })
  const mailLabel = mailBox.locator('.fl-label')

  // 未入力時: ラベルは縦中央に収まり、placeholder は隠れている
  await expect(mailLabel).toHaveCSS('font-size', '13px')
  expect(await mailInput.evaluate((el) => getComputedStyle(el, '::placeholder').opacity)).toBe('0')
  const [boxBefore, labelBefore] = await Promise.all([mailBox.boundingBox(), mailLabel.boundingBox()])
  expect(Math.abs((labelBefore!.y + labelBefore!.height / 2) - (boxBefore!.y + boxBefore!.height / 2))).toBeLessThan(2)

  // ラベルの位置を押してフォーカス: 上段へ移動して placeholder が見え、高さは変わらない
  await page.mouse.click(labelBefore!.x + 16, labelBefore!.y + labelBefore!.height / 2)
  await expect(mailInput).toBeFocused()
  await expect(mailLabel).toHaveCSS('font-size', '11px')
  await expect.poll(() => mailLabel.evaluate((el) => parseFloat(getComputedStyle(el).top))).toBeLessThan(10)
  await expect.poll(() => mailInput.evaluate((el) => getComputedStyle(el, '::placeholder').opacity)).toBe('1')
  const boxFocused = await mailBox.boundingBox()
  expect(Math.abs(boxFocused!.height - boxBefore!.height)).toBeLessThan(0.5)

  // 入力してフォーカスを外しても上段に残り、消して外すと中央へ戻る
  await mailInput.fill('a@example.com')
  await mailInput.blur()
  await expect(mailBox).toHaveClass(/filled/)
  await expect(mailLabel).toHaveCSS('font-size', '11px')
  await mailInput.fill('')
  await mailInput.blur()
  await expect(mailBox).not.toHaveClass(/filled/)
  await expect(mailLabel).toHaveCSS('font-size', '13px')

  // PasswordField: 表示を切り替え、右端ボタンとラベルが重ならない
  const pwBox = spec.locator('.pw-field.fl-field')
  const pwInput = pwBox.getByRole('textbox', { name: 'パスワード' })
  const pwLabel = pwBox.locator('.fl-label')
  const pwToggle = pwBox.getByRole('button', { name: 'パスワードを表示' })
  await pwInput.fill('secret123')
  await expect(pwLabel).toHaveCSS('font-size', '11px')
  await pwToggle.click()
  await expect(pwInput).toHaveAttribute('type', 'text')
  await expect(pwLabel).toHaveCSS('font-size', '11px')
  const [pwLabelRect, pwToggleRect] = await Promise.all([pwLabel.boundingBox(), pwToggle.boundingBox()])
  expect(pwLabelRect!.x + pwLabelRect!.width).toBeLessThanOrEqual(pwToggleRect!.x + 0.5)

  // TextArea: 未入力時は外枠の縦中央に収まり、クリックで上段へ移り、スクロールでも本文と重ならず、空に戻すと中央へ戻る
  const areaBox = spec.locator('.fl-field.fl-area')
  const area = areaBox.getByRole('textbox', { name: '自己紹介' })
  const areaLabel = areaBox.locator('.fl-label')
  await expect(areaLabel).toHaveCSS('font-size', '13px')
  const [areaBoxBefore, areaLabelBefore] = await Promise.all([areaBox.boundingBox(), areaLabel.boundingBox()])
  expect(Math.abs((areaLabelBefore!.y + areaLabelBefore!.height / 2) - (areaBoxBefore!.y + areaBoxBefore!.height / 2))).toBeLessThan(2)
  await page.mouse.click(areaLabelBefore!.x + 16, areaLabelBefore!.y + areaLabelBefore!.height / 2)
  await expect(area).toBeFocused()
  await expect(areaLabel).toHaveCSS('font-size', '11px')
  await expect.poll(() => areaLabel.evaluate((el) => parseFloat(getComputedStyle(el).top))).toBeLessThan(10)
  await area.fill('1行目\n2行目\n3行目\n4行目\n5行目\n6行目')
  await area.evaluate((el) => { el.scrollTop = el.scrollHeight })
  const areaMetrics = await areaBox.evaluate((el) => ({
    labelBottom: el.querySelector('.fl-label')!.getBoundingClientRect().bottom,
    areaTop: el.querySelector('textarea')!.getBoundingClientRect().top,
  }))
  expect(areaMetrics.areaTop).toBeGreaterThanOrEqual(areaMetrics.labelBottom - 0.5)
  // 上段へ移ったラベル帯を押しても外枠のクリック転送で textarea に再フォーカスする
  await area.blur()
  const areaLabelFloated = await areaLabel.boundingBox()
  await page.mouse.click(areaLabelFloated!.x + 16, areaLabelFloated!.y + areaLabelFloated!.height / 2)
  await expect(area).toBeFocused()
  // 入力を空にしてフォーカスを外すと中央へ戻る
  await area.fill('')
  await area.blur()
  await expect(areaBox).not.toHaveClass(/filled/)
  await expect(areaLabel).toHaveCSS('font-size', '13px')
  await expect.poll(async () => {
    const [b, l] = await Promise.all([areaBox.boundingBox(), areaLabel.boundingBox()])
    return Math.abs((l!.y + l!.height / 2) - (b!.y + b!.height / 2))
  }).toBeLessThan(2)

  // FormField エラー連携: aria-invalid・補足とラベルの色が変わる
  await spec.getByRole('button', { name: 'エラーを確かめる' }).click()
  await expect(mailInput).toHaveAttribute('aria-invalid', 'true')
  await expect(mailInput).toHaveAccessibleDescription(/メールアドレスを入れてください/)
  const dangerColor = await page.evaluate(() => {
    const p = document.createElement('i')
    p.style.color = 'var(--danger)'
    document.body.appendChild(p)
    const c = getComputedStyle(p).color
    p.remove()
    return c
  })
  await expect(mailLabel).toHaveCSS('color', dangerColor)

  // 文字サイズ特大でも上段ラベルと入力文字位置が重ならない
  const nickBox = spec.locator('.fl-field', { hasText: '表示名' })
  await page.evaluate(() => { document.documentElement.dataset.text = 'larger' })
  await expect(nickBox.locator('.fl-label')).toHaveCSS('font-size', '13.75px')
  const largeMetrics = await nickBox.evaluate((el) => {
    const lr = el.querySelector('.fl-label')!.getBoundingClientRect()
    const inp = el.querySelector('input')!
    const ir = inp.getBoundingClientRect()
    return { labelBottom: lr.bottom, textTop: ir.top + parseFloat(getComputedStyle(inp).paddingTop) }
  })
  expect(largeMetrics.labelBottom).toBeLessThanOrEqual(largeMetrics.textTop + 0.5)
  await page.evaluate(() => { delete document.documentElement.dataset.text })

  // 強制カラー・動きを減らす設定への対応
  await page.emulateMedia({ forcedColors: 'active', reducedMotion: 'reduce' })
  await area.focus()
  expect(await areaBox.evaluate((el) => getComputedStyle(el).outlineStyle)).not.toBe('none')
  expect(await mailLabel.evaluate((el) => parseFloat(getComputedStyle(el).transitionDuration))).toBeLessThan(0.01)
})

test('NotificationBell: 通知到着で揺れと波紋が再生され、動きを減らす・強制カラーに対応する', async ({ page }) => {
  await open(page, 'feedback')
  const spec = page.locator('[data-spec="bell"]')
  await spec.scrollIntoViewIfNeeded()

  const stdBtn = spec.locator('.bell-btn').first()
  const stdIcon = stdBtn.locator('.bell-icon')
  const standaloneIcon = spec.getByRole('button', { name: '通知を鳴らす' }).locator('.bell-icon')

  // 初期状態では鳴らず、バッジは 2、読み上げ名は「通知 2件」
  await expect(stdIcon).not.toHaveClass(/ringing/)
  await expect(stdBtn.locator('.bell-count')).toHaveText('2')
  await expect(stdBtn).toHaveAttribute('aria-label', '通知 2件')

  // 通知を届けると 1 回揺れ、途中時刻で回転が付き、終了後に ringing が外れる
  await spec.getByRole('button', { name: '通知を届ける' }).click()
  await expect(stdIcon).toHaveClass(/ringing/)
  await expect(stdBtn).toHaveAttribute('aria-label', '通知 3件')
  await expect(stdBtn.locator('.bell-count')).toHaveText('3')

  const swing = stdIcon.locator('.bell-swing')
  const rotated = await swing.evaluate((el) => {
    const anims = el.getAnimations()
    const a = anims.find((x) => (x as CSSAnimation).animationName === 'bellSwing')
    if (!a) return { found: false, transform: 'none' }
    a.pause()
    a.currentTime = 90
    const transform = getComputedStyle(el).transform
    a.play()
    return { found: true, transform }
  })
  expect(rotated.found).toBe(true)
  expect(rotated.transform).not.toBe('none')
  await expect(stdIcon).not.toHaveClass(/ringing/, { timeout: 3000 })

  // アイコンだけの BellIcon も通知を鳴らすで 1 回鳴る
  await spec.getByRole('button', { name: '通知を鳴らす' }).click()
  await expect(standaloneIcon).toHaveClass(/ringing/)
  await expect(standaloneIcon).not.toHaveClass(/ringing/, { timeout: 3000 })

  // 既読にしても鳴らず、バッジが消えてラベルが「通知」に戻る
  await spec.getByRole('button', { name: '既読にする' }).click()
  await expect(stdIcon).not.toHaveClass(/ringing/)
  await expect(stdBtn.locator('.bell-count')).toHaveCount(0)
  await expect(stdBtn).toHaveAttribute('aria-label', '通知')

  // 端末の reducedMotion: reduce では鳴らず、件数とラベルだけ更新される
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await spec.getByRole('button', { name: '通知を届ける' }).click()
  await expect(stdIcon).not.toHaveClass(/ringing/)
  await expect(stdBtn).toHaveAttribute('aria-label', '通知 1件')

  // 設定の「動きを減らす」（data-motion="reduce"）でも鳴らない
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.evaluate(() => {
    const root = document.documentElement
    root.dataset.assist = JSON.stringify({ ...JSON.parse(root.dataset.assist || '{}'), motion: 'reduce' })
    root.dataset.motion = 'reduce'
  })
  await spec.getByRole('button', { name: '通知を届ける' }).click()
  await expect(stdIcon).not.toHaveClass(/ringing/)
  await expect(stdBtn).toHaveAttribute('aria-label', '通知 2件')

  // 強制カラー（active）でバッジの forced-color-adjust が none になる
  await page.emulateMedia({ forcedColors: 'active' })
  await expect.poll(() => stdBtn.locator('.bell-count').evaluate((el) => getComputedStyle(el).forcedColorAdjust)).toBe('none')
})

test('テキスト入力欄: エラー時に左右へシェイクし、動きを減らす設定では揺れない', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await open(page, 'forms')

  const name = page.getByRole('textbox', { name: '名前' })
  expect(await name.evaluate((el) => getComputedStyle(el).animationName)).toBe('none')

  await page.getByRole('button', { name: '保存する' }).click()
  await expect(name).toHaveAttribute('aria-invalid', 'true')

  const meta = await name.evaluate((el) => {
    const cs = getComputedStyle(el)
    return { name: cs.animationName, dur: cs.animationDuration, count: cs.animationIterationCount }
  })
  expect(meta).toEqual({ name: 'fieldShake', dur: '0.36s', count: '1' })

  const positions = await name.evaluate((el) => {
    const anim = el.getAnimations().find((a) => (a as CSSAnimation).animationName === 'fieldShake')
    if (!anim) throw new Error('fieldShake animation not found')
    anim.pause()
    const at = (ms: number) => {
      anim.currentTime = ms
      return el.getBoundingClientRect().left
    }
    return { left: at(72), right: at(144), rest: at(360) }
  })
  expect(positions.left).toBeLessThan(positions.rest - 2)
  expect(positions.right).toBeGreaterThan(positions.rest + 2)

  // エラーが消えるとアニメーション定義が外れる
  await name.fill('佐藤 葵')
  await expect(name).not.toHaveAttribute('aria-invalid', 'true')
  expect(await name.evaluate((el) => getComputedStyle(el).animationName)).toBe('none')

  // OS の「視差効果を減らす」が有効ならエラー時も揺れない
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await name.fill('')
  await expect(name).toHaveAttribute('aria-invalid', 'true')
  expect(await name.evaluate((el) => ({
    name: getComputedStyle(el).animationName,
    running: el.getAnimations().some((a) => (a as CSSAnimation).animationName === 'fieldShake'),
  }))).toEqual({ name: 'none', running: false })

  // アプリの補助設定 data-motion="reduce" でも揺れない
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await name.fill('佐藤 葵')
  await page.evaluate(() => {
    const root = document.documentElement
    root.dataset.assist = JSON.stringify({ ...JSON.parse(root.dataset.assist || '{}'), motion: 'reduce' })
    root.dataset.motion = 'reduce'
  })
  await name.fill('')
  await expect(name).toHaveAttribute('aria-invalid', 'true')
  expect(await name.evaluate((el) => ({
    name: getComputedStyle(el).animationName,
    running: el.getAnimations().some((a) => (a as CSSAnimation).animationName === 'fieldShake'),
  }))).toEqual({ name: 'none', running: false })

  // 非テキスト部品（Select・DatePicker・Switch）はエラー時でもシェイクしない
  await page.evaluate(() => { delete document.documentElement.dataset.motion })
  for (const locator of [
    page.getByRole('button', { name: /^担当/ }),
    page.getByRole('button', { name: /^開始日/ }),
    page.getByRole('switch', { name: '同意' }),
  ]) {
    await expect(locator).toHaveAttribute('aria-invalid', 'true')
    expect(await locator.evaluate((el) => getComputedStyle(el).animationName)).toBe('none')
  }

  // ログイン画面：エラーメッセージは即座に出て、シェイク中に縦位置が動かない
  await open(page, 'login')
  const layoutCheck = await page.evaluate(() => new Promise<{
    collapseCount: number
    firstFrameErrors: { height: number; opacity: string }[]
    emailTopDelta: number
    pwTopDelta: number
    emailAnim: string
    pwWrapAnim: string
    pwInputAnim: string
    frameCount: number
  }>((resolve) => {
    const form = document.querySelector<HTMLFormElement>('form[aria-label="ログイン"]')!
    const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]')!
    const emailEl = form.querySelector<HTMLInputElement>('input[name="username"]')!
    const pwWrap = form.querySelector<HTMLElement>('.pw-field')!
    const pwEl = pwWrap.querySelector<HTMLInputElement>('input')!

    const emailTops: number[] = []
    const pwTops: number[] = []
    let collapseCount = 0
    let firstFrameErrors: { height: number; opacity: string }[] = []
    let emailAnim = ''
    let pwWrapAnim = ''
    let pwInputAnim = ''
    let start = 0

    const sample = (now: number) => {
      const errors = [...form.querySelectorAll<HTMLElement>('.ff-error')]
      if (!start) {
        if (errors.length < 2) {
          requestAnimationFrame(sample)
          return
        }
        start = now
        collapseCount = form.querySelectorAll('.form-field .collapse').length
        firstFrameErrors = errors.map((err) => ({
          height: err.getBoundingClientRect().height,
          opacity: getComputedStyle(err).opacity,
        }))
        emailAnim = getComputedStyle(emailEl).animationName
        pwWrapAnim = getComputedStyle(pwWrap).animationName
        pwInputAnim = getComputedStyle(pwEl).animationName
      }
      emailTops.push(emailEl.getBoundingClientRect().top)
      pwTops.push(pwWrap.getBoundingClientRect().top)
      if (now - start < 420) {
        requestAnimationFrame(sample)
      } else {
        const span = (values: number[]) => Math.max(...values) - Math.min(...values)
        resolve({
          collapseCount,
          firstFrameErrors,
          emailTopDelta: span(emailTops),
          pwTopDelta: span(pwTops),
          emailAnim,
          pwWrapAnim,
          pwInputAnim,
          frameCount: emailTops.length,
        })
      }
    }
    requestAnimationFrame(sample)
    submit.click()
  }))
  expect(layoutCheck.collapseCount).toBe(0)
  expect(layoutCheck.firstFrameErrors).toHaveLength(2)
  for (const err of layoutCheck.firstFrameErrors) {
    expect(err.height).toBeGreaterThan(0)
    expect(err.opacity).toBe('1')
  }
  expect(layoutCheck.frameCount).toBeGreaterThanOrEqual(2)
  expect(layoutCheck.emailTopDelta).toBeLessThan(0.5)
  expect(layoutCheck.pwTopDelta).toBeLessThan(0.5)
  expect(layoutCheck.emailAnim).toBe('fieldShake')
  expect(layoutCheck.pwWrapAnim).toBe('fieldShake')
  expect(layoutCheck.pwInputAnim).toBe('none')

  // ログイン画面の TextField・PasswordField：PasswordField は表示切替ボタンごと一体で揺れる
  await open(page, 'login')
  await page.getByRole('button', { name: 'ログインする' }).click()
  const email = page.getByRole('textbox', { name: 'メールアドレス' })
  const password = page.getByRole('textbox', { name: 'パスワード' })
  await expect(email).toHaveAttribute('aria-invalid', 'true')
  await expect(password).toHaveAttribute('aria-invalid', 'true')
  expect(await email.evaluate((el) => getComputedStyle(el).animationName)).toBe('fieldShake')

  const pwCheck = await password.evaluate((el) => {
    const wrap = el.closest('.pw-field') as HTMLElement
    const toggle = wrap.querySelector('.pw-toggle') as HTMLElement
    const anim = wrap.getAnimations().find((a) => (a as CSSAnimation).animationName === 'fieldShake')
    if (!anim) throw new Error('PasswordField fieldShake animation not found')
    anim.pause()
    const measure = (ms: number) => {
      anim.currentTime = ms
      const ir = el.getBoundingClientRect()
      const tr = toggle.getBoundingClientRect()
      return { left: ir.left, gap: ir.right - tr.right }
    }
    const at72 = measure(72)
    const at360 = measure(360)
    return {
      wrapAnim: getComputedStyle(wrap).animationName,
      inputAnim: getComputedStyle(el).animationName,
      dx: at72.left - at360.left,
      gapDiff: Math.abs(at72.gap - at360.gap),
    }
  })
  expect(pwCheck.wrapAnim).toBe('fieldShake')
  expect(pwCheck.inputAnim).toBe('none')
  expect(pwCheck.dx).toBeLessThan(-2)
  expect(pwCheck.gapDiff).toBeLessThan(0.5)
})

test('複合入力欄・確認コード: エラー時に部品一式で左右へシェイクする', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await open(page, 'forms')

  // TextArea
  const memo = page.getByRole('textbox', { name: 'メモ' })
  const memoCheck = await memo.evaluate((el) => {
    el.setAttribute('aria-invalid', 'true')
    const anim = el.getAnimations().find((a) => (a as CSSAnimation).animationName === 'fieldShake')
    if (!anim) throw new Error('TextArea fieldShake not found')
    anim.pause()
    const at = (ms: number) => { anim.currentTime = ms; return el.getBoundingClientRect().left }
    return { anim: getComputedStyle(el).animationName, left: at(72), right: at(144), rest: at(360) }
  })
  expect(memoCheck.anim).toBe('fieldShake')
  expect(memoCheck.left).toBeLessThan(memoCheck.rest - 2)
  expect(memoCheck.right).toBeGreaterThan(memoCheck.rest + 2)

  // NumberField（枠・増減ボタンごと一体で揺れ、中の input は二重に揺れない）
  const count = page.getByRole('spinbutton', { name: '人数' })
  const nfCheck = await count.evaluate((el) => {
    el.setAttribute('aria-invalid', 'true')
    const box = el.closest('.nf-box') as HTMLElement
    const btn = box.querySelector('.nf-btn') as HTMLElement
    const anim = box.getAnimations().find((a) => (a as CSSAnimation).animationName === 'fieldShake')
    if (!anim) throw new Error('NumberField fieldShake not found')
    anim.pause()
    const measure = (ms: number) => {
      anim.currentTime = ms
      const ir = el.getBoundingClientRect()
      const br = btn.getBoundingClientRect()
      return { left: ir.left, gap: ir.right - br.right }
    }
    const at72 = measure(72)
    const at360 = measure(360)
    return {
      boxAnim: getComputedStyle(box).animationName,
      inputAnim: getComputedStyle(el).animationName,
      dx: at72.left - at360.left,
      gapDiff: Math.abs(at72.gap - at360.gap),
    }
  })
  expect(nfCheck.boxAnim).toBe('fieldShake')
  expect(nfCheck.inputAnim).toBe('none')
  expect(nfCheck.dx).toBeLessThan(-2)
  expect(nfCheck.gapDiff).toBeLessThan(0.5)

  // Combobox（入力欄と右端矢印 .combo-chev が同時に揺れ、外枠 .combo は揺れない）
  const combo = page.getByRole('combobox', { name: '拠点' })
  const comboCheck = await combo.evaluate((el) => {
    el.setAttribute('aria-invalid', 'true')
    const wrap = el.closest('.combo') as HTMLElement
    const chev = wrap.querySelector('.combo-chev') as HTMLElement
    const inputAnim = el.getAnimations().find((a) => (a as CSSAnimation).animationName === 'fieldShake')
    const chevAnim = chev.getAnimations().find((a) => (a as CSSAnimation).animationName === 'fieldShake')
    if (!inputAnim || !chevAnim) throw new Error('Combobox fieldShake not found')
    inputAnim.pause()
    chevAnim.pause()
    const measure = (ms: number) => {
      inputAnim.currentTime = ms
      chevAnim.currentTime = ms
      const ir = el.getBoundingClientRect()
      const cr = chev.getBoundingClientRect()
      return { left: ir.left, chevLeft: cr.left, gap: ir.right - cr.right }
    }
    const at72 = measure(72)
    const at360 = measure(360)
    return {
      wrapAnim: getComputedStyle(wrap).animationName,
      inputAnim: getComputedStyle(el).animationName,
      chevAnim: getComputedStyle(chev).animationName,
      dx: at72.left - at360.left,
      chevDx: at72.chevLeft - at360.chevLeft,
      gapDiff: Math.abs(at72.gap - at360.gap),
    }
  })
  expect(comboCheck.wrapAnim).toBe('none')
  expect(comboCheck.inputAnim).toBe('fieldShake')
  expect(comboCheck.chevAnim).toBe('fieldShake')
  expect(comboCheck.dx).toBeLessThan(-2)
  expect(comboCheck.chevDx).toBeLessThan(-2)
  expect(comboCheck.gapDiff).toBeLessThan(0.5)

  // フローティングラベル付き入力欄（TextField・PasswordField・TextArea）：外枠・ラベル・ボタンごと一体で揺れ、二重アニメせず、動きを減らす設定で止まる
  const floatSpec = page.locator('[data-spec="floating"]')
  await floatSpec.scrollIntoViewIfNeeded()
  const floatMail = floatSpec.getByRole('textbox', { name: 'メールアドレス' })
  await floatSpec.getByRole('button', { name: 'エラーを確かめる' }).click()
  await expect(floatMail).toHaveAttribute('aria-invalid', 'true')
  const floatMailCheck = await floatMail.evaluate((el) => {
    const wrap = el.closest('.fl-field') as HTMLElement
    const label = wrap.querySelector('.fl-label') as HTMLElement
    const anim = wrap.getAnimations().find((a) => (a as CSSAnimation).animationName === 'fieldShake')
    if (!anim) throw new Error('Floating TextField fieldShake not found')
    anim.pause()
    const measure = (ms: number) => {
      anim.currentTime = ms
      const ir = el.getBoundingClientRect()
      const lr = label.getBoundingClientRect()
      return { left: ir.left, gap: ir.left - lr.left }
    }
    const at72 = measure(72)
    const at360 = measure(360)
    return {
      wrapAnim: getComputedStyle(wrap).animationName,
      inputAnim: getComputedStyle(el).animationName,
      dx: at72.left - at360.left,
      gapDiff: Math.abs(at72.gap - at360.gap),
    }
  })
  expect(floatMailCheck.wrapAnim).toBe('fieldShake')
  expect(floatMailCheck.inputAnim).toBe('none')
  expect(floatMailCheck.dx).toBeLessThan(-2)
  expect(floatMailCheck.gapDiff).toBeLessThan(0.5)

  // 動きを減らす設定（prefers-reduced-motion・data-motion="reduce"）でフローティング欄も揺れない
  await floatSpec.getByRole('button', { name: 'エラーを消す' }).click()
  await expect(floatMail).not.toHaveAttribute('aria-invalid', 'true')
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await floatSpec.getByRole('button', { name: 'エラーを確かめる' }).click()
  await expect(floatMail).toHaveAttribute('aria-invalid', 'true')
  expect(await floatMail.evaluate((el) => {
    const wrap = el.closest('.fl-field') as HTMLElement
    return {
      name: getComputedStyle(wrap).animationName,
      running: wrap.getAnimations().some((a) => (a as CSSAnimation).animationName === 'fieldShake'),
    }
  })).toEqual({ name: 'none', running: false })

  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await floatSpec.getByRole('button', { name: 'エラーを消す' }).click()
  await page.evaluate(() => { document.documentElement.dataset.motion = 'reduce' })
  await floatSpec.getByRole('button', { name: 'エラーを確かめる' }).click()
  await expect(floatMail).toHaveAttribute('aria-invalid', 'true')
  expect(await floatMail.evaluate((el) => {
    const wrap = el.closest('.fl-field') as HTMLElement
    return {
      name: getComputedStyle(wrap).animationName,
      running: wrap.getAnimations().some((a) => (a as CSSAnimation).animationName === 'fieldShake'),
    }
  })).toEqual({ name: 'none', running: false })
  await page.evaluate(() => { delete document.documentElement.dataset.motion })

  // フローティング PasswordField（枠・ラベル・表示切替ボタンごと揺れ、内部 input は揺れない）
  const floatPw = floatSpec.locator('.pw-field.fl-field input')
  const floatPwCheck = await floatPw.evaluate((el) => {
    el.setAttribute('aria-invalid', 'true')
    const wrap = el.closest('.fl-field') as HTMLElement
    const label = wrap.querySelector('.fl-label') as HTMLElement
    const toggle = wrap.querySelector('.pw-toggle') as HTMLElement
    const anim = wrap.getAnimations().find((a) => (a as CSSAnimation).animationName === 'fieldShake')
    if (!anim) throw new Error('Floating PasswordField fieldShake not found')
    anim.pause()
    const measure = (ms: number) => {
      anim.currentTime = ms
      const ir = el.getBoundingClientRect()
      const lr = label.getBoundingClientRect()
      const tr = toggle.getBoundingClientRect()
      return { left: ir.left, labelGap: ir.left - lr.left, toggleGap: ir.right - tr.right }
    }
    const at72 = measure(72)
    const at360 = measure(360)
    return {
      wrapAnim: getComputedStyle(wrap).animationName,
      inputAnim: getComputedStyle(el).animationName,
      dx: at72.left - at360.left,
      labelGapDiff: Math.abs(at72.labelGap - at360.labelGap),
      toggleGapDiff: Math.abs(at72.toggleGap - at360.toggleGap),
    }
  })
  expect(floatPwCheck.wrapAnim).toBe('fieldShake')
  expect(floatPwCheck.inputAnim).toBe('none')
  expect(floatPwCheck.dx).toBeLessThan(-2)
  expect(floatPwCheck.labelGapDiff).toBeLessThan(0.5)
  expect(floatPwCheck.toggleGapDiff).toBeLessThan(0.5)

  // フローティング TextArea（aria-invalid のみでも外枠 .fl-area・ラベルごと揺れ、内部 textarea は揺れない）
  const floatArea = floatSpec.locator('.fl-field.fl-area textarea')
  const floatAreaCheck = await floatArea.evaluate((el) => {
    el.setAttribute('aria-invalid', 'true')
    const wrap = el.closest('.fl-field.fl-area') as HTMLElement
    const label = wrap.querySelector('.fl-label') as HTMLElement
    const anim = wrap.getAnimations().find((a) => (a as CSSAnimation).animationName === 'fieldShake')
    if (!anim) throw new Error('Floating TextArea fieldShake not found')
    anim.pause()
    const measure = (ms: number) => {
      anim.currentTime = ms
      const wr = wrap.getBoundingClientRect()
      const tr = el.getBoundingClientRect()
      const lr = label.getBoundingClientRect()
      return { left: wr.left, textareaGap: tr.left - wr.left, labelGap: lr.left - wr.left }
    }
    const at72 = measure(72)
    const at360 = measure(360)
    return {
      wrapAnim: getComputedStyle(wrap).animationName,
      areaAnim: getComputedStyle(el).animationName,
      dx: at72.left - at360.left,
      textareaGapDiff: Math.abs(at72.textareaGap - at360.textareaGap),
      labelGapDiff: Math.abs(at72.labelGap - at360.labelGap),
    }
  })
  expect(floatAreaCheck.wrapAnim).toBe('fieldShake')
  expect(floatAreaCheck.areaAnim).toBe('none')
  expect(floatAreaCheck.dx).toBeLessThan(-2)
  expect(floatAreaCheck.textareaGapDiff).toBeLessThan(0.5)
  expect(floatAreaCheck.labelGapDiff).toBeLessThan(0.5)

  // OtpField（共通 fieldShake を使い、動きを減らす設定で止まる）
  const code = page.getByRole('textbox', { name: '確認コード' })
  const otp = page.locator('.otp')
  await code.fill('111111')
  await expect(otp).toHaveClass(/invalid/)
  expect(await otp.evaluate((el) => getComputedStyle(el).animationName)).toBe('fieldShake')

  await code.press('Backspace')
  await expect(otp).not.toHaveClass(/invalid/)
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await code.press('1')
  await expect(otp).toHaveClass(/invalid/)
  expect(await otp.evaluate((el) => ({
    name: getComputedStyle(el).animationName,
    running: el.getAnimations().some((a) => (a as CSSAnimation).animationName === 'fieldShake'),
  }))).toEqual({ name: 'none', running: false })
})

test('バージョン履歴の直URLは読み込み失敗後も閉じるか再読み込みできる', async ({ page }) => {
  const historyFile = /\/releaseHistory(?:[-.][^/]*)?$/
  await page.route(historyFile, route => route.abort())
  await open(page, 'settings&open=releases')
  await expect(page.getByRole('alert')).toHaveText('履歴を読み込めませんでした。')
  await expect(page.getByRole('button', { name: '詳細を閉じる' }).first()).toBeVisible()
  await page.unroute(historyFile)
  await page.getByRole('button', { name: '再読み込み' }).click()
  await expect(page.locator('.pwrap .section-t').first()).toBeVisible()
})

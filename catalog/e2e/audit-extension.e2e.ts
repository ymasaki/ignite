import { expect, test } from './test'
import { measure, type LayoutMeasurement, type MeasureArgs } from '../../audit/measure'

const args: MeasureArgs = {
  FONT_SIZES: [16], FONT_WEIGHTS: ['400'], RADII: [0],
  SHELL: { overlayBelow: 800, sideMinBelow: 1000, drawerSideAt: 600, minBoard: 300, rail: 48 },
  rows: '.row', overflow: '.overflow', bars: '.bar', frames: '.frame',
}
const targets: Record<LayoutMeasurement, (where: string) => boolean> = {
  rows: (where) => where.includes(' → '),
  boardLeft: (where) => where === '内容の枠の左',
  boardRight: (where) => where === '内容の枠（詳細パネルを含む）の右',
  boardBottom: (where) => where === '内容の枠の下',
}

test('段組みの限定置換は対象の辺だけを除き、他の規則を維持する', async ({ page }) => {
  await page.setContent(`<style>
    body{margin:0;font-size:16px} .mainwrap{position:relative;width:500px;height:500px;--shell-x:16;--shell-top:16;--shell-gap:16;--shell-bottom:16}
    header.top{height:30px;padding-left:40px} .row{height:50px;margin-top:30px}
    .board{position:absolute;left:40px;top:200px;width:400px;height:200px}
    .bad{font-size:15px;border-radius:7px} .overflow{width:20px;white-space:nowrap;overflow:hidden}
    .bar{position:relative;height:40px} .bar button{position:absolute;left:0;top:0;width:40px;height:30px}
  </style><div class="mainwrap"><header class="top"><span>見出し</span></header><main class="shell-main">
    <div class="row">先頭</div><div class="row">次の段</div><div class="board"><span class="bad">文字</span>
    <div class="overflow">長い長い文字列</div><div class="bar"><button>一</button><button>二</button></div></div>
  </main></div>`)
  const baseline = await measure(page, args)
  for (const rule of ['文字の大きさ', '角丸', '横のはみ出し', '操作の重なり']) expect(baseline.some((f) => f.rule.startsWith(rule))).toBe(true)
  expect(baseline.some((f) => f.where.startsWith('ヘッダーの左端'))).toBe(true)
  for (const key of Object.keys(targets) as LayoutMeasurement[]) {
    const match = (f: typeof baseline[number]) => f.rule === '段組みの余白（5 章）' && targets[key](f.where)
    expect(baseline.filter(match).length).toBeGreaterThan(0)
    expect(await measure(page, { ...args, skipLayout: [key] })).toEqual(baseline.filter((f) => !match(f)))
  }
  expect(await measure(page, { ...args, skipLayout: [] })).toEqual(baseline)
})

const panArgs = { ...args, panRegions: [{ viewport: '.viewport', content: '.viewport > .canvas' }] }
async function panFixture(page: import('@playwright/test').Page, extra = '', content = '<button class="moving">パン内容</button>') {
  await page.setViewportSize({ width: 800, height: 600 })
  await page.setContent(`<style>
    body{margin:0;font-size:16px} .outer{position:absolute;left:50px;top:50px;width:350px;height:300px}
    .viewport{position:relative;width:250px;height:250px;overflow:hidden}
    .canvas{position:absolute;width:600px;height:200px;transform:translate(150px,0) scale(1.1);transform-origin:0 0}
    button{font:inherit;width:160px;height:30px} .moving{position:absolute;left:0;top:10px}
    ${extra}
  </style><div class="outer"><div class="viewport"><div class="canvas">${content}</div>
    <button class="mini" style="position:absolute;left:210px;top:160px">固定操作</button>
  </div></div><div style="position:absolute;left:500px;top:50px;width:40px;overflow:hidden"><button class="outside">外部</button></div>`)
}
const clips = (findings: Awaited<ReturnType<typeof measure>>) => findings.filter((f) => f.expected === '中身が枠に切られない')

test('パン境界だけ受理し、兄弟固定操作・外部・内部クリップを保つ', async ({ page }) => {
  await panFixture(page, '', '<button class="moving">パン内容</button><div style="position:absolute;top:70px;width:30px;overflow:hidden"><button class="inside">内部不正</button></div>')
  const baseline = await measure(page, args)
  expect(await measure(page, { ...args, panRegions: [] })).toEqual(baseline)
  expect(clips(baseline).some((f) => f.where.includes('moving'))).toBe(true)
  const measured = await measure(page, panArgs)
  expect(clips(measured).some((f) => f.where.includes('moving'))).toBe(false)
  for (const name of ['mini', 'outside', 'inside']) expect(clips(measured).some((f) => f.where.includes(name))).toBe(true)
  // 別規則は変えない。
  expect(measured.filter((f) => f.rule !== '横のはみ出し（5 章）')).toEqual(baseline.filter((f) => f.rule !== '横のはみ出し（5 章）'))
})

for (const position of ['fixed', 'sticky']) {
  for (const self of [true, false]) test(`パン内の${self ? '自身' : '祖先'}が${position}なら切れを検出`, async ({ page }) => {
    await panFixture(page, '', self
      ? `<button class="moving" style="position:${position}">固定</button>`
      : `<div style="position:${position}"><button class="moving">固定</button></div>`)
    expect(clips(await measure(page, panArgs)).some((f) => f.where.includes('moving'))).toBe(true)
  })
}

test('viewportがvisibleなら外祖先による内容クリップを免除しない', async ({ page }) => {
  await panFixture(page, '.viewport{overflow:visible}.outer{width:300px;overflow:hidden}')
  expect(clips(await measure(page, panArgs)).some((f) => f.where.includes('moving'))).toBe(true)
})

for (const boundary of ['ancestor', 'window']) test(`子が窓外でもviewportの${boundary}クリップを検出`, async ({ page }) => {
  await panFixture(page, `.canvas{transform:translate(2000px,0)}${boundary === 'ancestor' ? '.outer{width:200px;overflow:hidden}' : '.outer{left:650px}'}`)
  expect((await measure(page, panArgs)).some((f) => f.expected === 'パンの枠が切られない')).toBe(true)
})

test('誤った所属や同一要素指定ではパンとして受理しない', async ({ page }) => {
  await panFixture(page)
  for (const content of ['.outside', '.viewport', '.missing']) {
    expect(clips(await measure(page, { ...args, panRegions: [{ viewport: '.viewport', content }] })).some((f) => f.where.includes('moving'))).toBe(true)
  }
})


test('複数の枠はそれぞれの内容だけを受理する', async ({ page }) => {
  await panFixture(page)
  await page.evaluate(() => {
    const other = document.querySelector('.outer')!.cloneNode(true) as HTMLElement
    other.style.top = '350px'
    other.querySelector('.viewport')!.classList.add('second')
    document.body.append(other)
  })
  const findings = clips(await measure(page, panArgs))
  expect(findings.filter((f) => f.where.includes('moving'))).toHaveLength(0)
  expect(findings.filter((f) => f.where.includes('mini'))).toHaveLength(2)
})


test('カレンダーの幅: 表と余白を越える外枠だけを検出する', async ({ page }) => {
  await page.setContent(`<style>
    .popover-body{box-sizing:border-box;width:278px;padding:12px;border:1px solid}
    .cal table{width:252px}
  </style><div class="datepicker"><div class="popover-body"><div class="cal"><table><tbody><tr><td>1</td></tr></tbody></table></div></div></div>`)
  const widths = async () => (await measure(page, args)).filter(f => f.rule === 'カレンダーの幅（7 章）')
  expect(await widths()).toEqual([])
  await page.locator('.popover-body').evaluate(el => { (el as HTMLElement).style.minWidth = '600px' })
  expect(await widths()).toHaveLength(1)
  await page.locator('.datepicker').evaluate(el => el.classList.remove('datepicker'))
  expect(await widths()).toEqual([])
})

test('グラフの確認口を Tab から外す・読み上げから隠す違反を検出する', async ({ page }) => {
  await page.setContent('<div data-chart-tip="受付 3件" tabindex="0" aria-label="受付 3件">3</div><svg aria-hidden="true"><path data-chart-tip="円の区分" /></svg>')
  const graphFindings = async () => (await measure(page, args)).filter(f => f.rule.startsWith('グラフの値の確認'))
  expect(await graphFindings()).toEqual([])
  await page.locator('div').evaluate(el => el.tabIndex = -1)
  expect(await graphFindings()).toHaveLength(1)
  await page.locator('div').evaluate(el => { el.tabIndex = 0; el.setAttribute('aria-hidden', 'true') })
  expect(await graphFindings()).toHaveLength(1)
})

test('角丸の枠の中の角丸の枠を拾い、ボタン・丸い部品・除いた枠は拾わない', async ({ page }) => {
  await page.setContent(`<style>
    body{margin:0;font-size:16px} .face{border:1px solid #ccc;border-radius:14px;padding:20px;width:400px}
    .card{border:1px solid #ccc;border-radius:12px;padding:10px} .plain{border-radius:12px;background:#eee;padding:10px}
    button{border:1px solid #ccc;border-radius:10px} .pill{border:1px solid #ccc;border-radius:99px}
  </style><div class="face"><div class="card nested">カード</div><div class="plain">地だけ</div>
    <button>押す</button><span class="pill">タグ</span><div class="card sample">見本</div></div>`)
  const nested = (f: Awaited<ReturnType<typeof measure>>) => f.filter((x) => x.rule === '角丸の枠を重ねない（7 章）').map((x) => x.where)
  expect(nested(await measure(page, args))).toEqual(['div.face の中の div.card.nested', 'div.face の中の div.card.sample'])
  expect(nested(await measure(page, { ...args, nestOk: '.sample' }))).toEqual(['div.face の中の div.card.nested'])
})

test('本体の中で角丸の枠の外に置いた中身を拾い、枠・帯・ヘッダー・読み上げだけの文字・除いた見本は拾わない', async ({ page }) => {
  await page.setContent(`<style>
    body{margin:0;font-size:16px} .card{border:1px solid #ccc;border-radius:12px;padding:10px}
    .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}
  </style><div class="mainwrap"><header class="top"><span>画面名</span></header><main class="shell-main">
    <h2 class="bare">見出し</h2>
    <div class="loose"><button>押す</button><span>補足</span></div>
    <span class="sr">読み上げだけ</span>
    <div class="frame"><span>内容の枠の中</span></div>
    <div class="bar"><button>帯の操作</button></div>
    <div class="card"><button>カードの中</button></div>
    <div class="sample"><span>見本の補足</span></div>
  </main></div>`)
  const bare = (f: Awaited<ReturnType<typeof measure>>) => f.filter((x) => x.rule === '中身は角丸の枠の上に置く（1 章）').map((x) => x.where)
  expect(bare(await measure(page, args))).toEqual(['h2.bare の中の h2.bare', 'div.loose の中の button', 'div.sample の中の span'])
  expect(bare(await measure(page, { ...args, bareOk: '.sample' }))).toEqual(['h2.bare の中の h2.bare', 'div.loose の中の button'])
})

test('主ボタンの置き場所と数の違反を拾い、枠線のボタン・見えないもの・窓ごとに 1 つは拾わない', async ({ page }) => {
  const run = async (html: string) => {
    await page.setContent(`<style>body{margin:0;font-size:16px}</style><div class="mainwrap">${html}</div>`)
    const found = await measure(page, args)
    // 見出しの横の通常のボタンは 28px が決まりの高さ
    expect(found.filter((f) => f.rule.startsWith('ボタンの高さ') && f.where === 'div.section-h > button.btn')).toEqual([])
    return found.filter((f) => f.rule.startsWith('主ボタン')).map((f) => [f.where, f.actual])
  }
  const ok = '<button class="btn">開く</button><button class="btn pri" style="display:none">隠れた追加</button>'
  const heading = '<div class="section-h"><h3 class="section-t">共有した人</h3><button class="btn" style="height:28px">人を追加</button></div>'
  expect(await run(`<header class="top">${ok}</header><main class="shell-main"><div class="lscreen-bar"><button class="btn">作る</button></div>${heading}<button class="btn pri">保存する</button></main><div class="dialog"><button class="btn pri">変更する</button></div>`)).toEqual([])
  expect(await run('<header class="top"><button class="btn pri">人を追加</button></header>')).toEqual([['header.top > button.btn.pri', 'ヘッダーに主ボタン「人を追加」']])
  expect(await run('<div class="section-h"><button class="btn pri">人を招待</button></div>')).toEqual([['div.section-h > button.btn.pri', '見出しの横に主ボタン「人を招待」']])
  expect(await run('<div class="lscreen-bar"><button class="btn pri">案件を作る</button></div>')).toEqual([['div.lscreen-bar > button.btn.pri', '一覧の帯に主ボタン「案件を作る」']])
  expect(await run('<main class="shell-main"><button class="btn pri">保存する</button><button class="btn pri">送信する</button></main>')).toEqual([['画面', '2 個（保存する・送信する）']])
})

test('グローバルヘッダーの左右の余白のずれと主ボタンを拾い、そろっていれば拾わない', async ({ page }) => {
  const run = async (padding: string, button = 'btn') => {
    await page.setContent(`<style>:root{--shell-x:12px}body{margin:0;font-size:16px}.ghead{display:flex;justify-content:space-between;padding:${padding}}.btn{height:40px}</style><div class="app app-head"><header class="ghead"><div class="brand">製品</div><button class="${button}">作る</button></header><div class="mainwrap"></div></div>`)
    return (await measure(page, args)).filter((f) => /^(段組みの余白|主ボタン)/.test(f.rule)).map((f) => f.where)
  }
  expect(await run('8px 12px')).toEqual([])
  expect(await run('8px 20px 8px 4px')).toEqual(['グローバルヘッダーの左端（div.brand）', 'グローバルヘッダーの右端'])
  expect(await run('8px 12px', 'btn pri')).toEqual(['header.ghead > button.btn.pri'])
})

test('回る数字の桁が字を切るのを拾い、収まる桁・消えていく桁は拾わない', async ({ page }) => {
  // 桁 1 つ分の帯。cut は字より狭い窓（以前の 1ch が古い書体のまま残った状態）、fit は帯の幅に任せた窓
  const strip = (d: number) => `<span class="roll-strip" style="transform: translateY(-${d * 10}%)"></span>${d}`
  await page.setContent(`<style>
    body{margin:0;font-size:32px;font-weight:700} .roll-col{display:inline-block;height:37px;overflow:hidden} .roll-strip{display:block;white-space:pre;line-height:37px} .roll-strip::before{content:'0\\A 1\\A 2\\A 3\\A 4\\A 5\\A 6\\A 7\\A 8\\A 9'}
    .cut .roll-col{width:8px} .roll-col.gone{width:0}
  </style><span class="roll fit"><span class="roll-col">${strip(8)}</span></span>
    <span class="roll cut"><span class="roll-col">${strip(8)}</span></span>
    <span class="roll cut"><span class="roll-col gone">${strip(0)}</span></span>`)
  const cut = (await measure(page, args)).filter((f) => f.expected === '数字の字が桁の枠に収まる')
  expect(cut.map((f) => f.where)).toEqual(['body > span.roll.cut'])
})

test('セクション見出しの左端が下のアイコンにそろっていない違反を検出し、そろう構成は通す', async ({ page }) => {
  await page.setContent(`<style>
    body{margin:0;font-size:16px}
    .nav,.section,.setting-group,.suggest{width:240px}
    .nav-h{display:block;height:24px}
    .nav button,.erow{display:flex;align-items:center;gap:8px;width:100%;box-sizing:border-box;padding:8px 12px;border:0;background:none;font:inherit}
    .erow{padding:7px 8px}
    .ic{display:block;flex:none;width:18px;height:18px}
    .section-h,.setting-h{display:flex;align-items:center}
    .section-t,.setting-h h2,.sh-t{margin:0;font:inherit}
    .subhead{display:flex;align-items:center;padding:8px 0 4px 2px}
    .subhead.inset{padding-left:6px}
    .align-nav .nav-h{padding-left:12px}
    .align-section .erow{width:calc(100% + 16px);margin-inline:-8px}
    .align-section .subhead{padding-left:0}
    .align-suggest .subhead.inset{padding-left:8px}
  </style>
    <div class="nav bad-nav"><span class="nav-h">基礎</span><button type="button"><span class="ic"></span><span class="side-t">色</span></button></div>
    <div class="nav align-nav"><span class="nav-h">基礎</span><button type="button"><span class="ic"></span><span class="side-t">色</span></button></div>
    <section class="section bad-sec"><div class="section-h"><h3 class="section-t">更新の記録</h3></div><div class="erow"><span class="ic"></span><span class="er-b">行</span></div></section>
    <section class="section align-section"><div class="section-h"><h3 class="section-t">更新の記録</h3></div><div class="erow"><span class="ic"></span><span class="er-b">行</span></div></section>
    <section class="setting-group bad-set"><div class="setting-h"><h2>開発者</h2></div><div class="setting-body"><div class="erow"><span class="ic"></span><span class="er-b">人</span></div></div></section>
    <section class="setting-group align-section"><div class="setting-h"><h2>開発者</h2></div><div class="setting-body"><div class="erow"><span class="ic"></span><span class="er-b">人</span></div></div></section>
    <div class="bad-sub"><div class="subhead"><span class="sh-t">メモ</span></div><div class="erow"><span class="ic"></span><span class="er-b">行</span></div></div>
    <div class="align-section"><div class="subhead"><span class="sh-t">メモ</span></div><div class="erow"><span class="ic"></span><span class="er-b">行</span></div></div>
    <div class="suggest bad-sug"><div aria-hidden="true"><div class="subhead inset"><span class="sh-t">部品</span></div></div><div class="erow"><span class="ic"></span><span class="er-b">Button</span></div></div>
    <div class="suggest align-suggest"><div aria-hidden="true"><div class="subhead inset"><span class="sh-t">部品</span></div></div><div class="erow"><span class="ic"></span><span class="er-b">Button</span></div></div>`)
  const align = (await measure(page, args)).filter((f) => f.rule === 'セクション見出しの左端（5 章）').map((f) => f.where)
  expect(align).toEqual([
    'div.nav.bad-nav > span.nav-h',
    'div.section-h > h3.section-t',
    'div.setting-h > h2',
    'div.bad-sub > div.subhead',
    'div > div.subhead.inset',
  ])
})

test('まとまりの見出しの線から中身までの余白が違う違反を検出し、そろう構成は通す', async ({ page }) => {
  await page.setContent(`<style>
    :root{--section-gap:12px} body{margin:0;font-size:16px} h2,h3,p{margin:0;font:inherit}
    .section-h{margin-bottom:12px} .setting-body{padding-top:12px} .pad{padding-top:8px} .card{padding:16px;border:1px solid black}
  </style>
    <section class="section"><div class="section-h"><h3>方針</h3></div><p class="empty good">なし</p></section>
    <section class="section"><div class="section-h"><h3>方針</h3></div><div class="pad"><p class="empty bad-wrap">なし</p></div></section>
    <section class="section"><div class="section-h"><h3>方針</h3></div><div class="card"><p class="prose in-card">本文</p></div></section>
    <section class="setting-group"><div class="setting-h"><h2>人</h2></div><div class="setting-body"><div><p class="empty good">なし</p></div></div></section>
    <section class="setting-group"><div class="setting-h"><h2>人</h2></div><p class="prose bad-direct">本文</p></section>
    <section class="setting-group"><div class="setting-h"><h2>人</h2></div><div class="setting-row">行</div></section>`)
  const gaps = (await measure(page, args)).filter((f) => f.rule === 'まとまりの余白（5 章）')
  expect(gaps.map((f) => [f.where, f.actual])).toEqual([
    ['div.pad > p.empty.bad-wrap', '20px'],
    ['section.setting-group > p.prose.bad-direct', '0px'],
  ])
})

test('操作の重なりは寸法の読み取りを抑え、DOM順・1pxの境界・包含を保つ', async ({ page }) => {
  await page.setContent(`<style>.bar{position:relative}button,.notice{position:absolute;top:0;width:20px;height:20px;padding:0;border:0}</style>
    <div class="bar"><button class="right" style="left:18px"></button><button class="left" style="left:0"></button><button class="middle" style="left:9px"></button>
    <button class="edge" style="left:37px"></button><div class="notice" style="left:60px"><button></button></div>
    ${Array.from({ length: 60 }, (_, i) => `<button class="sample" style="top:${40 + i * 3}px;left:${i * 4}px"></button>`).join('')}</div>`)
  const reads = await page.evaluateHandle(() => {
    const count = { value: 0 }
    const original = Element.prototype.getBoundingClientRect
    Element.prototype.getBoundingClientRect = function () {
      if (this.classList.contains('sample')) count.value++
      return original.call(this)
    }
    return count
  })
  const hits = (await measure(page, args)).filter(f => f.rule.startsWith('操作の重なり'))
  expect(hits.filter(f => !f.where.includes('.sample')).map(f => f.where)).toEqual([
    'div.bar > button.right × button.left', 'div.bar > button.right × button.middle', 'div.bar > button.left × button.middle',
  ])
  expect(await reads.evaluate(c => c.value)).toBeLessThan(60 * 16)
})

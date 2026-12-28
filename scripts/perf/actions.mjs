// 負荷の見本（parts/main.tsx）と、開いたあとに測る操作の対応。parts.mjs（回数と時間）と score.mjs（総合点）が同じ操作を使う。
import { wait } from './browser.mjs'

export const step = (page, times, pause = 120) => async () => {
  for (let i = 0; i < times; i++) {
    await page.evaluate(() => window.perfStep?.())
    await wait(pause)
  }
}
export const widths = (page, list, pause = 200) => async () => {
  for (const width of list) {
    await page.setViewportSize({ width, height: 900 })
    await wait(pause)
  }
}
const idle = (ms) => () => wait(ms)
export const theme = (page) => async () => {
  for (const mode of ['dark', 'light', 'dark', 'light']) {
    await page.evaluate((m) => { document.documentElement.dataset.mode = m }, mode)
    await wait(200)
  }
}

// 読み上げ先と、通知やパネルを閉じた後の戻り先。取り外した要素を計測側で保持しない。
async function releasePanel(page, kind) {
  await page.evaluate(name => {
    const panel = document.createElement(name === 'live' ? 'dialog' : 'div')
    panel.setAttribute('open', '')
    panel.id = 'sample'
    panel.innerHTML = '<button>戻り先</button>' + '<span>項目</span>'.repeat(500)
    document.body.append(panel)
    window.previousPanel = new WeakRef(panel)
    if (name === 'focus') panel.querySelector('button').focus()
    window.perfStep()
  }, kind)
  if (kind === 'live') await page.waitForFunction(() => document.querySelector('#sample [aria-live]')?.textContent === '保存しました')
  else if (kind === 'focus') {
    await page.waitForFunction(() => document.activeElement?.matches('[data-active]'))
    await page.evaluate(() => window.perfStep())
    await page.waitForFunction(() => !document.querySelector('[data-active]') && document.activeElement === document.querySelector('#sample button'))
  } else {
    const close = page.locator('[data-toast-close]')
    await page.locator('#sample button').focus()
    await close.focus()
    await close.evaluate(button => button.click())
    await page.waitForFunction(() => document.activeElement === document.querySelector('#sample button'))
    await close.waitFor({ state: 'detached' })
  }
  await page.evaluate(() => {
    document.body.tabIndex = -1
    document.body.focus()
    document.getElementById('sample').remove()
  })
  await wait(250)
}

const boundsCheck = page => widths(page, [1120, 1080, 1240, 1280], 120)
const scene = page => ({
  幅の変更: boundsCheck(page),
  移動: async () => {
    await page.mouse.move(600, 360)
    await page.mouse.down()
    await page.mouse.move(420, 270, { steps: 25 })
    await page.mouse.up()
    await wait(160)
  },
  強調: step(page, 3, 300),
})

const choices = page => ({
  開く: async () => {
    await page.locator('[aria-haspopup]').click()
    await page.waitForFunction(() => document.activeElement?.textContent === '項目0')
    await wait(300)
  },
  キー移動: async () => {
    for (let i = 0; i < 20; i++) await page.keyboard.press('ArrowDown')
    await page.waitForFunction(() => document.activeElement?.textContent === '項目20')
  },
  閉じる: async () => {
    await step(page, 1)()
    await page.evaluate(() => {
      if (document.activeElement?.textContent !== '項目20') throw new Error('一覧の更新でフォーカスが移りました')
      window.previousPanel = new WeakRef(document.querySelector('[role=listbox], [role=menu]'))
    })
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => document.activeElement?.matches('[aria-expanded="false"]') && !document.querySelector('.popover-body'))
    await wait(250)
  },
})

const combo = page => ({
  開く: async () => {
    await page.locator('[role=combobox]').click()
    await page.waitForSelector('[role=option]')
    await wait(300)
  },
  キー移動: async () => {
    for (let i = 0; i < 20; i++) await page.keyboard.press('ArrowDown')
    await page.waitForFunction(() => {
      const input = document.querySelector('[role=combobox]')
      const active = document.getElementById(input.getAttribute('aria-activedescendant'))
      return active?.classList.contains('on') && active.querySelector('.sel-label').textContent === 'プロジェクト20'
    })
  },
  絞り込み: async () => {
    await page.locator('[role=combobox]').fill('12')
    await page.waitForFunction(() => document.querySelector('[role=option].on .sel-label')?.textContent === 'プロジェクト12')
    await page.keyboard.press('Enter')
    await page.waitForFunction(() => document.querySelector('[role=combobox]').value === 'プロジェクト12' && !document.querySelector('[role=listbox]'))
  },
})
const day = page => ({
  開く: async () => {
    await page.locator('.select-btn').click()
    await page.waitForSelector('.cal-d:focus')
    await wait(300)
  },
  日の移動: async () => {
    for (let i = 0; i < 15; i++) await page.keyboard.press('ArrowRight')
    await page.waitForFunction(() => document.activeElement.textContent === '19')
  },
})

function branch(page) {
  return {
    開閉: async () => {
      for (const count of [856, 872]) {
        await page.locator('[data-node="c0g0"] .tc-toggle').evaluate(e => e.click())
        await wait(700)
        await page.waitForFunction(n => document.querySelectorAll('[data-node]').length === n, count)
      }
    },
    枠を広げる: async () => {
      await page.setViewportSize({ width: 1440, height: 800 })
      await page.waitForFunction(() => document.querySelectorAll('.canvas-map .n').length === 872)
      await wait(400)
    },
  }
}

/** 見本ごとの、開いたあとに測る操作 */
export const ACTIONS = {
  day, small: combo, combo,
  select: choices, menu: choices,
  focus: page => ({ 復帰: () => releasePanel(page, 'focus') }),
  scene, plain: scene,
  branch, narrow: branch,
  grid: page => ({
    幅の変更: boundsCheck(page),
    スクロール: async () => {
      for (let i = 0; i < 30; i++) {
        await page.evaluate(top => { document.querySelector('.data-table-scroll').scrollTop = top }, i * 145)
        await wait(30)
      }
    },
    値の変更: step(page, 3, 300),
  }),
  pick: (page) => ({
    行の選択: async () => {
      for (let i = 0; i < 10; i++) {
        await page.locator('tbody tr').nth(i).locator('.sel-cell input').evaluate(e => e.click())
        await wait(60)
      }
      await page.waitForFunction(() => document.querySelectorAll('tr.sel').length === 10)
    },
  }),
  keys: (page) => ({
    修飾キー: async () => {
      for (let i = 0; i < 10; i++) {
        await page.keyboard.down('Shift')
        await page.waitForFunction(() => document.querySelector('.btn'))
        await page.keyboard.up('Shift')
        await wait(40)
      }
    },
  }),
  live: (page) => ({ 読み上げ: () => releasePanel(page, 'live') }),
  toast: (page) => ({ 復帰: () => releasePanel(page, 'toast') }),
  series: (page) => ({ 幅の変更: widths(page, [1300, 1200, 1100, 1000, 1100, 1440]) }),
  faces: () => ({}),
  marks: (page) => ({
    スクロール: async () => {
      for (let i = 1; i <= 40; i++) {
        await page.evaluate(top => { document.querySelector('[data-scroll-overview]').scrollLeft = top }, i * 320)
        await wait(50)
      }
      await page.waitForFunction(() => document.querySelector('.sov-bars .on') && document.querySelector('.scroll-overview').getAttribute('aria-valuetext') === '1280')
    },
  }),
  code: (page) => ({ 見出しの更新: step(page, 12, 80) }),
  timeline: (page) => ({ 幅の変更: widths(page, [1200, 1000, 800, 1000, 1200, 1440]) }),
  scatter: page => ({
    近い点の選択: () => page.evaluate(async () => {
      const svg = document.querySelector('.plot svg')
      // 点に直接触れなかったときの判定を、同じ軌道と頻度で比べる。
      const labels = new Set()
      for (let i = 0; i < 40; i++) {
        svg.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: 65 + 23 * i, clientY: 91 + (i * 109) % 470 }))
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        labels.add(document.querySelector('.xy-pt[data-chart-on]')?.getAttribute('data-chart-tip'))
      }
      if (labels.size < 10) throw new Error('散布図で点を切り替えられませんでした')
    }),
  }),
  columns: (page) => ({ 値の変更: step(page, 3, 800) }),
  kpi: (page) => ({ 幅の変更: widths(page, [640, 480, 360, 480, 640, 1440]), 再表示: step(page, 6, 300) }),
  kpi8: (page) => ({ 幅の変更: widths(page, [1360, 1180, 960, 1180, 1360, 1440]), 再表示: step(page, 6, 300) }),
  rolling: (page) => ({ 値の変更: step(page, 3, 900), 色の切り替え: theme(page) }),
  tree: (page) => ({
    幅の変更: widths(page, [1300, 1200, 1100, 1000, 1100, 1440], 350),
    選択の変更: step(page, 6),
    開閉: async () => {
      for (let i = 0; i < 4; i++) {
        await page.locator('[data-node="c0"] .tc-toggle').evaluate(e => e.click())
        await wait(650)
      }
    },
    移動: async () => {
      await page.mouse.move(720, 400)
      await page.mouse.down()
      await page.mouse.move(420, 250, { steps: 30 })
      await page.mouse.up()
      await wait(100)
    },
  }),
  collapse: (page) => ({ 幅の変更: widths(page, [1200, 1000, 1440]) }),
  table: (page) => ({
    スクロール: async () => {
      for (let i = 1; i <= 60; i++) {
        await page.evaluate((top) => { document.querySelector('.data-table-scroll').scrollTop = top }, i * 150)
        await wait(30)
      }
    },
  }),
  mutating: (page) => ({ 中身の差し替え: step(page, 40, 40) }),
  charts: (page) => ({ 幅の変更: widths(page, [1300, 1200, 1100, 1000, 1100, 1440]) }),
  skeleton: () => ({ 待機: idle(2000) }),
  wave: page => ({
    待機: idle(2000),
    画面外の待機: async () => {
      await page.evaluate(() => { document.querySelector('#root').style.transform = 'translateY(150vh)' })
      await wait(2000)
    },
  }),
  shell: (page) => ({ 幅の変更: widths(page, Array.from({ length: 40 }, (_, i) => 1439 - i), 40) }),
}

// DESIGN.md の決まりのうち、描いた画面で測れるもの。page.evaluate の中で動くので、外の変数を読まない（引数で受ける）。
import type { Page } from '@playwright/test'

export type LayoutMeasurement = 'rows' | 'boardLeft' | 'boardRight' | 'boardBottom'

/** 横の切り抜きだけを受理する、パン描画の枠と内容のセレクタ */
export interface AuditPanRegion { viewport: string; content: string }

export interface MeasureArgs {
  FONT_SIZES: number[]
  FONT_WEIGHTS: string[]
  RADII: number[]
  SHELL: { overlayBelow: number; sideMinBelow: number; drawerSideAt: number; minBoard: number; rail: number }
  rows: string
  overflow: string
  bars: string
  frames: string
  /** 角丸の枠を重ねてよい枠（部品そのものが持つ枠・見本の枠）。この中と、これ自身は測らない */
  nestOk?: string
  /** 角丸の枠の外に置いてよい中身（1 章の例外）。この中と、これ自身は測らない */
  bareOk?: string
  panRegions?: AuditPanRegion[]
  skipLayout?: LayoutMeasurement[]
}
export type Measured = { rule: string; where: string; expected: string; actual: string }

export function measure(page: Page, args: MeasureArgs): Promise<Measured[]> {
  return page.evaluate(({ FONT_SIZES, FONT_WEIGHTS, RADII, SHELL, rows: rowSel, overflow, bars, frames, nestOk = '', bareOk = '', panRegions = [], skipLayout = [] }) => {
    const out: Measured[] = []
    // この evaluate は同期で読み取り専用。次の画面幅では全て測り直す。文字の Range は要素の枠と分ける。
    const rects = new Map<Element, DOMRect>()
    const bounds = (el: Element) => {
      let r = rects.get(el)
      if (!r) { r = el.getBoundingClientRect(); rects.set(el, r) }
      return r
    }
    const root = getComputedStyle(document.querySelector('.mainwrap') || document.documentElement)
    const px = (v: string) => parseFloat(root.getPropertyValue(v))
    const shell = { x: px('--shell-x'), top: px('--shell-top'), gap: px('--shell-gap'), bottom: px('--shell-bottom') }
    const near = (a: number, b: number) => Math.abs(a - b) <= 1
    // 文字と角丸は目盛りの値そのもの。±1 では目盛りの間（15px・7px）をすり抜ける
    const exact = (a: number, b: number) => Math.abs(a - b) <= 0.05
    const visibleRect = (el: Element, r: DOMRect) => {
      if (!(r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth)) return false
      const cs = getComputedStyle(el)
      return cs.visibility !== 'hidden' && cs.display !== 'none'
    }
    const visible = (el: Element) => visibleRect(el, bounds(el))
    /** 要素の見分け方（クラス名の並び。長いときは先頭 3 つ） */
    const who = (el: Element) => {
      const cls = [...el.classList].filter((c) => !/^c\d$/.test(c)).slice(0, 3).join('.')
      return `${el.tagName.toLowerCase()}${cls ? '.' + cls : ''}`
    }
    const parentWho = (el: Element) => (el.parentElement ? who(el.parentElement) + ' > ' : '') + who(el)

    const chartAccess = () => {
      // 7・12 章: グラフの確認口は Tab で到達し、読み上げから隠さない。
      // 円の SVG 区分はホバー専用で、対応する凡例から同じ値を確認する。
      for (const el of document.querySelectorAll<HTMLElement | SVGElement>('[data-chart-tip]')) {
        if (el instanceof SVGElement && !el.hasAttribute('tabindex')) continue
        if (el.closest('[inert]')) continue
        if (el.tabIndex < 0 || el.closest('[aria-hidden="true"]')) {
          out.push({ rule: 'グラフの値の確認（7・12 章）', where: who(el), expected: 'Tab で到達でき、読み上げから隠れていない', actual: `tabIndex=${el.tabIndex}、aria-hidden=${!!el.closest('[aria-hidden="true"]')}` })
        }
      }
    }
    chartAccess()

    const shellSpacing = () => {
      // 5 章: 画面の段組み。ヘッダー → 最初の段が --shell-top、段と段が --shell-gap、左右が --shell-x、最後の段の下が --shell-bottom
      const main = document.querySelector('.mainwrap')
      const header = document.querySelector('header.top')
      // 段は本体（main.shell-main、display:contents）の子。位置は箱を持つ .mainwrap で測る
      const body = main?.querySelector(':scope > .shell-main') || main
      if (main && body && header) {
        const rowSpacing = () => {
          const rows = skipLayout.includes('rows') ? [] : [...body.querySelectorAll(rowSel)].filter(visible)
          let prev = bounds(header).bottom
          rows.forEach((row, i) => {
            const r = bounds(row)
            const expected = i > 0 ? shell.gap : shell.top
            const gap = Math.round(r.top - prev)
            if (!near(gap, expected)) out.push({ rule: '段組みの余白（5 章）', where: `${i === 0 ? 'ヘッダー' : who(rows[i - 1])} → ${who(row)}`, expected: `${expected}px（${i === 0 ? '--shell-top' : '--shell-gap'}）`, actual: `${gap}px` })
            prev = r.bottom
          })
        }
        rowSpacing()
        const boardSpacing = () => {
          const board = document.querySelector('.board')
          if (board && visible(board)) {
            const b = bounds(board)
            const m = bounds(main)
            const panel = document.querySelector('.pslot')
            const right = panel && visible(panel) ? bounds(panel).right : b.right
            if (!skipLayout.includes('boardLeft') && !near(b.left - m.left, shell.x)) out.push({ rule: '段組みの余白（5 章）', where: '内容の枠の左', expected: `${shell.x}px（--shell-x）`, actual: `${Math.round(b.left - m.left)}px` })
            // 設定の面は行の幅で止めて左に寄せる（7 章「画面の型」の設定）ので、右は測らない
            if (!skipLayout.includes('boardRight') && !board.classList.contains('settings-board') && !near(m.right - right, shell.x)) out.push({ rule: '段組みの余白（5 章）', where: '内容の枠（詳細パネルを含む）の右', expected: `${shell.x}px（--shell-x）`, actual: `${Math.round(m.right - right)}px` })
            // 詳細を下の 1 行に畳んでいるあいだ（.app.panel-peek。常時表示の詳細では重ねる幅のいつもの姿）は、その行の高さ 64px ぶん内容を上に縮める（shell.css の .app.panel-peek .content と合わせる）
            const peek = main.closest('.app.panel-peek') ? 64 : 0
            const bottom = shell.bottom + peek
            if (!skipLayout.includes('boardBottom') && !near(m.bottom - b.bottom, bottom)) out.push({ rule: '段組みの余白（5 章）', where: '内容の枠の下', expected: peek ? `${bottom}px（--shell-bottom と下の 1 行 ${peek}px）` : `${shell.bottom}px（--shell-bottom）`, actual: `${Math.round(m.bottom - b.bottom)}px` })
          }
        }
        boardSpacing()
        // 5 章: ヘッダーの左端は内容の段と同じ --shell-x。左メニューのつまみがあるときは、つまみから 8px 離す
        const first = [...header.children].find(visible)
        const m = bounds(main)
        const handle = document.querySelector('.side-handle')
        const clear = handle && visible(handle) ? Math.max(shell.x, Math.round(bounds(handle).right - m.left) + 8) : shell.x
        if (first && !near(bounds(first).left - m.left, clear)) out.push({ rule: '段組みの余白（5 章）', where: `ヘッダーの左端（${who(first)}）`, expected: `${clear}px（${clear === shell.x ? '--shell-x' : 'つまみから 8px'}）`, actual: `${Math.round(bounds(first).left - m.left)}px` })
      }
    }
    shellSpacing()

    const globalHeader = () => {
      // 5 章: グローバルヘッダー（AppShell の header）の中身は、左右とも内容の段と同じ --shell-x から始まる
      const bar = document.querySelector('.ghead')
      if (!bar || !visible(bar)) return
      const items = [...bar.children].filter(visible)
      const left = bounds(items[0]).left - bounds(bar).left
      if (!near(left, shell.x)) out.push({ rule: '段組みの余白（5 章）', where: `グローバルヘッダーの左端（${who(items[0])}）`, expected: `${shell.x}px（--shell-x）`, actual: `${Math.round(left)}px` })
      const right = bounds(bar).right - bounds(items[items.length - 1]).right
      if (!near(right, shell.x)) out.push({ rule: '段組みの余白（5 章）', where: 'グローバルヘッダーの右端', expected: `${shell.x}px（--shell-x）`, actual: `${Math.round(right)}px` })
    }
    globalHeader()

    // 5 章: 横にはみ出さない（ページ全体と、帯・切り替えの中）
    if (document.documentElement.scrollWidth > innerWidth + 1) out.push({ rule: '横のはみ出し（5 章）', where: 'ページ全体', expected: `幅 ${innerWidth}px 以内`, actual: `${document.documentElement.scrollWidth}px` })
    // セレクタは実要素へ解決し、厳密な子孫関係がある組だけを使う。
    const pans = panRegions.flatMap(({ viewport, content }) => {
      const contents = [...document.querySelectorAll(content)]
      return [...document.querySelectorAll(viewport)].flatMap((vp) => {
        if (!['hidden', 'clip'].includes(getComputedStyle(vp).overflowX)) return []
        return contents.filter((c) => c !== vp && vp.contains(c)).map((c) => ({ viewport: vp, content: c }))
      })
    })
    const acceptsPan = (el: Element, vp: Element) => {
      if (!pans.some((p) => p.viewport === vp && p.content.contains(el))) return false
      // 固定操作は、対象自身も含めてパン内容と区別する。
      for (let n: Element | null = el; n; n = n.parentElement) {
        if (['fixed', 'sticky'].includes(getComputedStyle(n).position)) return false
        if (n === vp) return true
      }
      return false
    }
    const horizontalClip = (el: Element, name: (a: Element) => string, pan = false) => {
      const r = bounds(el)
      let clip = ''
      let scrolls = false
      for (let a = el.parentElement; a && !clip && !scrolls; a = a.parentElement) {
        const ox = getComputedStyle(a).overflowX
        if (pan && acceptsPan(el, a)) { scrolls = true; break }
        scrolls = ox === 'auto' || ox === 'scroll'
        if (ox !== 'hidden' && ox !== 'clip') continue
        const ar = bounds(a)
        if (r.right > ar.right + 1 || r.left < ar.left - 1) clip = name(a)
      }
      if (!clip && !scrolls && (r.right > innerWidth + 1 || r.left < -1)) clip = '窓'
      return clip
    }
    const panViewportClipping = () => {
      // 枠自身は子が窓外にパンされていても独立して測る。
      for (const vp of new Set(pans.map((p) => p.viewport))) {
        if (!visible(vp)) continue
        const r = bounds(vp)
        const clip = horizontalClip(vp, who)
        if (clip) out.push({ rule: '横のはみ出し（5 章）', where: parentWho(vp), expected: 'パンの枠が切られない', actual: `${clip} の外へ ${Math.round(r.left)}〜${Math.round(r.right)}px` })
      }
    }
    panViewportClipping()

    const contentClipping = () => {
      // 枠に切られた中身（5 章「どの大きさでも崩さない」）。枠は overflow:hidden なので、ページ全体のはみ出しには出ない。スクロールできる枠の中はよい
      for (const el of document.querySelectorAll<HTMLElement>('button, a[href], input, textarea, [role="tab"], h1, h2, h3, th, td, label')) {
        if (el.closest('[inert], [aria-hidden="true"], .fit-measure, .sr-only') || !visible(el)) continue
        const r = bounds(el)
        if (r.width < 1 || r.height < 1) continue
        const clip = horizontalClip(el, (a) => a.className ? `.${String(a.className).split(' ')[0]}` : a.tagName, true)
        if (clip) out.push({ rule: '横のはみ出し（5 章）', where: parentWho(el), expected: '中身が枠に切られない', actual: `${clip} の外へ ${Math.round(r.left)}〜${Math.round(r.right)}px` })
      }
    }
    contentClipping()

    const rollingDigits = () => {
      // 回る数字（RollingNumber）の桁は、見えている数字の字の幅を切らない。桁の枠は overflow:hidden で、箱どうしの比較では
      // 枠の中の字のはみ出しが見えないので、字の幅（Range）で測る。消えていく桁（.gone）は幅 0 が正しい
      for (const col of document.querySelectorAll<HTMLElement>('.roll-col:not(.gone)')) {
        const strip = col.querySelector<HTMLElement>('.roll-strip')
        // 今の数字の文字は、帯の後ろに置かれている（帯の 0〜9 は CSS が描く）
        const digit = col.lastChild
        if (!strip || digit?.nodeType !== Node.TEXT_NODE || !visible(col)) continue
        const range = document.createRange()
        range.selectNodeContents(digit)
        const glyph = range.getBoundingClientRect().width
        const box = bounds(col).width
        if (glyph > box + 0.5) out.push({ rule: '横のはみ出し（5 章）', where: parentWho(col.parentElement || col), expected: '数字の字が桁の枠に収まる', actual: `字 ${glyph.toFixed(1)}px > 桁 ${box.toFixed(1)}px` })
      }
    }
    rollingDigits()

    const popoverCut = (el: Element) => {
      const r = bounds(el)
      let cut = r.top < -1 || r.bottom > innerHeight + 1 || r.left < -1 || r.right > innerWidth + 1 ? '窓' : ''
      for (let a = getComputedStyle(el).position === 'fixed' ? null : el.parentElement; a && !cut; a = a.parentElement) {
        const cs = getComputedStyle(a)
        if (cs.position === 'fixed') break
        if (cs.overflowY === 'visible') continue
        const ar = bounds(a)
        if (r.top < ar.top - 1 || r.bottom > ar.bottom + 1) cut = a.className ? `.${String(a.className).split(' ')[0]}` : a.tagName
      }
      return cut
    }
    const popoverClipping = () => {
      // 開いたパネルは窓と枠に切られない（縦も）。スクロールして見える場所でも、開いた直後に操作の一部が隠れるので測る
      for (const el of document.querySelectorAll('.popover-body')) {
        if (!visible(el)) continue
        const r = bounds(el)
        const cut = popoverCut(el)
        if (cut) out.push({ rule: '開いたパネルが切れない（5 章）', where: parentWho(el), expected: '全体が見える', actual: `${cut} に切られる ${Math.round(r.top)}〜${Math.round(r.bottom)}px` })
      }
    }
    popoverClipping()

    const calendarWidth = () => {
      // DatePicker の面は日付の表と余白の幅に収める（7 章）。親フォームの最小幅を受け継がない
      for (const el of document.querySelectorAll('.datepicker .popover-body')) {
        const table = el.querySelector('.cal table')
        if (!table || !visible(el)) continue
        const cs = getComputedStyle(el)
        const expected = bounds(table).width + parseFloat(cs.paddingLeft) + parseFloat(cs.paddingRight) + parseFloat(cs.borderLeftWidth) + parseFloat(cs.borderRightWidth)
        const actual = bounds(el).width
        if (actual > expected + 1) out.push({ rule: 'カレンダーの幅（7 章）', where: parentWho(el), expected: `日付の表と余白 ${Math.round(expected)}px`, actual: `${Math.round(actual)}px` })
      }
    }
    calendarWidth()

    const overflowContent = () => {
      for (const el of document.querySelectorAll(overflow)) {
        if (!visible(el) || el.closest('.kpis-measure')) continue
        const e = el as HTMLElement
        // KPI の帯は、畳んだ項目（幅 0）の中の読み上げ用の数字が scrollWidth に入るので、見えている項目の右端で測る
        const kpis = el.classList.contains('kpis')
        const content = kpis ? Math.round(Math.max(0, ...[...el.children].filter((c) => bounds(c).width > 0).map((c) => bounds(c).right)) - bounds(el).left) : e.scrollWidth
        const box = kpis ? Math.round(bounds(el).width) : e.clientWidth
        if (content > box + 1) out.push({ rule: '横のはみ出し（5 章）', where: parentWho(el), expected: '中身が枠に収まる（入らなければ落とす・段を足す）', actual: `中身 ${content}px > 枠 ${box}px` })
      }
    }
    overflowContent()

    const singleLineValues = () => {
      // 5 章: 1 行で出す値（横棒の値）が折り返さない
      for (const el of document.querySelectorAll('.bl-v')) {
        if (!visible(el)) continue
        const lh = parseFloat(getComputedStyle(el).lineHeight) || parseFloat(getComputedStyle(el).fontSize) * 1.5
        const h = bounds(el).height
        if (h > lh * 1.5) out.push({ rule: '横のはみ出し（5 章）', where: parentWho(el), expected: '値が 1 行に収まる', actual: `${Math.round(h)}px（${Math.round(h / lh)} 行）` })
      }
    }
    singleLineValues()

    const panelLayout = () => {
      // 5 章「画面の骨組みの区切り」: 詳細パネルは、主役に最小幅が残る幅では重ねずに横に並べ、足りなければ左メニューを畳む
      const openPanel = document.querySelector('.pslot .panel, .drawer')
      if (openPanel && innerWidth >= SHELL.overlayBelow) {
        if (openPanel.classList.contains('drawer')) out.push({ rule: '詳細パネルを重ねない（5 章）', where: '.drawer', expected: `幅 ${SHELL.overlayBelow}px 以上では横に並べる（.pslot）`, actual: `幅 ${innerWidth}px で重ねている` })
        const board = document.querySelector('.content > .board')
        const bw = board ? Math.round(bounds(board).width) : 0
        if (board && bw < SHELL.minBoard) out.push({ rule: '主役の最小幅（5 章）', where: '.content > .board', expected: `${SHELL.minBoard}px 以上`, actual: `${bw}px` })
        // グローバルヘッダーの枠（.app-head）の .side は引き出しで、横に並ばない
        const sidebar = document.querySelector('.app-head') ? null : document.querySelector('.side')
        const sw = sidebar ? Math.round(bounds(sidebar).width) : 0
        if (innerWidth > SHELL.drawerSideAt && innerWidth < SHELL.sideMinBelow && sw > SHELL.rail) out.push({ rule: '左メニューを畳む（5 章）', where: '.side', expected: `幅 ${SHELL.sideMinBelow}px 未満で詳細パネルを開いたら ${SHELL.rail}px`, actual: `${sw}px` })
      }
    }
    panelLayout()

    const closedDrawerShadow = () => {
      // 4 章: 閉じた引き出し（画面の外にある左メニュー）に影を付けない
      const side = document.querySelector('.side')
      if (side && bounds(side).right <= 0 && getComputedStyle(side).boxShadow !== 'none') out.push({ rule: '影（4 章）', where: '閉じた引き出し（.side）', expected: '影なし', actual: getComputedStyle(side).boxShadow })
    }
    closedDrawerShadow()

    const controlOverlap = () => {
      // 5 章: 同じ段の操作どうしが重ならない
      for (const bar of document.querySelectorAll(bars)) {
        const controls = [...bar.querySelectorAll('button, input, .notice')].flatMap((el, order) => {
          if (el.closest('.popover-body')) return []
          const rect = bounds(el)
          return visibleRect(el, rect) ? [{ el, order, rect }] : []
        })
        // 縦列・横列のどちらでも、枠の平均寸法に比べて広く散っている軸で近い候補だけを調べる。
        let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity
        let widths = 0, heights = 0
        for (const { rect } of controls) {
          left = Math.min(left, rect.left); right = Math.max(right, rect.right)
          top = Math.min(top, rect.top); bottom = Math.max(bottom, rect.bottom)
          widths += rect.width; heights += rect.height
        }
        const horizontal = (right - left) * heights >= (bottom - top) * widths
        const start = horizontal ? 'left' : 'top', end = horizontal ? 'right' : 'bottom'
        controls.sort((a, b) => a.rect[start] - b.rect[start])
        const hits: { first: number; second: number; finding: Measured }[] = []
        for (let i = 0; i < controls.length; i++) {
          const a = controls[i]
          for (let j = i + 1; j < controls.length; j++) {
            const b = controls[j]
            if (a.rect[end] - b.rect[start] <= 1) break
            const w = Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left)
            const h = Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top)
            if (w <= 1 || h <= 1 || a.el.contains(b.el) || b.el.contains(a.el)) continue
            const [first, second] = a.order < b.order ? [a, b] : [b, a]
            hits.push({ first: first.order, second: second.order, finding: { rule: '操作の重なり（5 章）', where: `${parentWho(first.el)} × ${who(second.el)}`, expected: '重ならない', actual: `${Math.round(w)}×${Math.round(h)}px 重なる` } })
          }
        }
        // レポートは座標に依存させず、従来どおり DOM 順にする。
        hits.sort((a, b) => a.first - b.first || a.second - b.second)
        for (const hit of hits) out.push(hit.finding)
      }
    }
    controlOverlap()

    const fitPriority = () => {
      // 5 章: 落とす順番。主役（data-fit="main"）を省略記号で詰めているのに、落としてよいもの（data-fit="extra"）が見えている
      for (const m of document.querySelectorAll('[data-fit="main"]')) {
        const owner = m.closest('button, [role="button"]') || m.parentElement
        if (!owner || !visible(owner) || getComputedStyle(m).display === 'none' || m.scrollWidth <= m.clientWidth + 1) continue
        const extras = m.parentElement ? [...m.parentElement.querySelectorAll('[data-fit="extra"]')].filter(visible) : []
        if (extras.length) out.push({ rule: '落とす順番（5 章）', where: parentWho(m), expected: '主役を詰める前に extra を隠す', actual: `${extras.map(who).join('・')} が見えたまま詰めている` })
      }
    }
    fitPriority()

    const scale = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--text-scale')) || 1
    const scaled = FONT_SIZES.map((s) => Math.round(s * scale * 100) / 100)
    const textStyle = (el: Element, cs: CSSStyleDeclaration) => {
      if ([...el.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())) {
        const fs = parseFloat(cs.fontSize)
        const sizes = el.closest('.av') ? FONT_SIZES : scaled
        if (!sizes.some((s) => exact(fs, s))) out.push({ rule: '文字の大きさ（3 章）', where: parentWho(el), expected: sizes.join('/') + 'px', actual: `${Math.round(fs * 10) / 10}px` })
        if (!FONT_WEIGHTS.includes(cs.fontWeight)) out.push({ rule: '文字の太さ（3 章）', where: parentWho(el), expected: FONT_WEIGHTS.join('/'), actual: cs.fontWeight })
      }
    }
    const radiusStyle = (el: Element, cs: CSSStyleDeclaration) => {
      const rad = cs.borderTopLeftRadius
      if (rad && rad !== '0px') {
        if (rad.endsWith('%')) {
          if (rad !== '50%') out.push({ rule: '角丸（4 章）', where: parentWho(el), expected: RADII.join('/') + 'px・50%', actual: rad })
        } else if (!RADII.some((r) => exact(parseFloat(rad), r)) && parseFloat(rad) < 99) out.push({ rule: '角丸（4 章）', where: parentWho(el), expected: RADII.join('/') + 'px・50%', actual: rad })
      }
    }
    const visibleBody = [...document.querySelectorAll('body *')].filter(visible)
    const typographyAndRadius = () => {
      // 3・4 章: 文字の大きさ・太さ、角丸。文字の大きさは --text-scale を掛けた目盛り。顔アイコンの頭文字は丸に合わせるので掛けない
      for (const el of visibleBody) {
        if (el.closest('svg, canvas, #boot')) continue
        const cs = getComputedStyle(el)
        textStyle(el, cs)
        radiusStyle(el, cs)
      }
    }
    typographyAndRadius()

    const pillInset = () => {
      // 4 章: 角丸が高さの半分の横長の部品は、端に置いた丸いもの（顔アイコン・色の丸・×）を端の半円と同心にする（外枠からの横と縦の距離をそろえる）
      const half = (el: Element, h: number) => {
        const rad = getComputedStyle(el).borderTopLeftRadius
        return rad.endsWith('%') ? parseFloat(rad) >= 50 : parseFloat(rad) >= h / 2 - 0.5
      }
      /** 端の子から 1 つだけの子をたどり、正方形で角丸が半分以上のもの */
      const round = (start: Element | null) => {
        for (let el = start; el; el = el.children.length === 1 ? el.children[0] : null) {
          const r = bounds(el)
          if (r.height >= 12 && Math.abs(r.width - r.height) <= 1 && half(el, r.height)) return el
        }
        return null
      }
      const textBeside = (el: Element, dir: 'previousSibling' | 'nextSibling') => {
        for (let n = el[dir]; n; n = n[dir]) if (n.nodeType === Node.TEXT_NODE && n.textContent?.trim()) return true
        return false
      }
      for (const pill of visibleBody) {
        if (!pill.firstElementChild || pill.closest('svg, canvas, #boot')) continue
        const p = bounds(pill)
        if (p.width <= p.height + 4 || !half(pill, p.height)) continue
        const ends = [
          !textBeside(pill.firstElementChild, 'previousSibling') && pill.firstElementChild,
          pill.lastElementChild !== pill.firstElementChild && !textBeside(pill.lastElementChild!, 'nextSibling') && pill.lastElementChild,
        ]
        for (const end of ends) {
          const dot = end ? round(end) : null
          if (!dot) continue
          const d = bounds(dot)
          const side = Math.min(d.left - p.left, p.right - d.right)
          const top = d.top - p.top
          if (Math.abs(side - top) > 1) out.push({ rule: '丸い部品の余白（4 章）', where: `${who(pill)} > ${who(dot)}`, expected: `端の半円と同心（横 ${Math.round(top * 10) / 10}px）`, actual: `横 ${Math.round(side * 10) / 10}px・縦 ${Math.round(top * 10) / 10}px` })
        }
      }
    }
    pillInset()

    const paintedCorners = () => {
      // 4 章: 角丸の枠の角を、中の子要素が四角い地で塗りつぶしていないか。角から 1.5px 内側の点にある要素から枠までたどる
      const CORNERS = [
        { name: '左上', prop: 'borderTopLeftRadius', at: (r: DOMRect) => [r.left + 1.5, r.top + 1.5] },
        { name: '右上', prop: 'borderTopRightRadius', at: (r: DOMRect) => [r.right - 1.5, r.top + 1.5] },
        { name: '左下', prop: 'borderBottomLeftRadius', at: (r: DOMRect) => [r.left + 1.5, r.bottom - 1.5] },
        { name: '右下', prop: 'borderBottomRightRadius', at: (r: DOMRect) => [r.right - 1.5, r.bottom - 1.5] },
      ] as const
      const painted = (c: CSSStyleDeclaration) => (c.backgroundColor !== 'rgba(0, 0, 0, 0)' && c.backgroundColor !== 'transparent') || c.backgroundImage !== 'none'
      const cornerCover = (hit: Element, frame: Element, prop: keyof CSSStyleDeclaration, r: number, fcs: CSSStyleDeclaration) => {
      let clipped = fcs.overflow !== 'visible'
      let bad: Element | null = null
      for (let el: Element | null = hit; el && el !== frame && !clipped; el = el.parentElement) {
        const ecs = getComputedStyle(el)
        const er = parseFloat(String(ecs[prop])) || 0
        if (ecs.overflow !== 'visible' && er >= r - 2) clipped = true
        else if (painted(ecs) && er < r - 2) bad = bad || el
      }
        return { clipped, bad }
      }
      for (const frame of document.querySelectorAll(frames)) {
        if (!visible(frame)) continue
        const rect = bounds(frame)
        const fcs = getComputedStyle(frame)
        for (const c of CORNERS) {
          const r = parseFloat(fcs[c.prop])
          if (!(r >= 6)) continue
          const [x, y] = c.at(rect)
          const hit = document.elementFromPoint(x, y)
          if (!hit || hit === frame || !frame.contains(hit)) continue
          if (hit.closest('.popover-body') && !frame.matches('.popover-body')) continue // 枠の上に浮いたパネルは枠の中身の地ではない
          const { clipped, bad } = cornerCover(hit, frame, c.prop, r, fcs)
          if (!clipped && bad) out.push({ rule: '角丸（4 章）', where: `${who(frame)} の${c.name}の角 ← ${parentWho(bad)}`, expected: `枠の角丸 ${r}px を中の地が塗らない`, actual: `${who(bad)}（角丸 ${parseFloat(getComputedStyle(bad)[c.prop]) || 0}px）の地が角を塗る` })
        }
      }
    }
    paintedCorners()

    // 7 章: 角丸の枠の上に角丸の枠を重ねない。枠はカード・パネルの段の角丸（12px 以上。丸い部品の 99px・50% を除く）で四辺に線があるもの。
    // ボタン・入力欄（角丸 10 以下）は枠に数えない。部品そのものが持つ枠（表・コード・アイコンの箱など）は nestOk で除く
    const lined = (cs: CSSStyleDeclaration) => (['Top', 'Right', 'Bottom', 'Left'] as const).every((side) => {
      const color = cs[`border${side}Color`]
      return parseFloat(cs[`border${side}Width`]) > 0 && cs[`border${side}Style`] !== 'none' && color !== 'transparent' && !/^rgba\(.*,\s*0\)$/.test(color)
    })
    const card = (el: Element) => {
      const cs = getComputedStyle(el)
      const rad = cs.borderTopLeftRadius
      const r = parseFloat(rad)
      return !rad.endsWith('%') && r >= 12 && r < 99 && lined(cs)
    }
    const nestedCards = () => {
      for (const el of visibleBody) {
        if ((nestOk && el.closest(nestOk)) || !card(el)) continue
        for (let a = el.parentElement; a; a = a.parentElement) {
          if (!card(a)) continue
          out.push({ rule: '角丸の枠を重ねない（7 章）', where: `${who(a)} の中の ${who(el)}`, expected: '角丸の枠の中は見出し・線・余白で区切る', actual: `角丸 ${parseFloat(getComputedStyle(a).borderTopLeftRadius)}px の枠の中に、角丸 ${parseFloat(getComputedStyle(el).borderTopLeftRadius)}px の枠` })
          break
        }
      }
    }
    nestedCards()

    const contentSurface = () => {
      // 1 章: 上のヘッダーのほかは、中身を角丸の枠の上に置く（ページの地に直接置かない）。
      // 本体（.shell-main）の中の見える文字・操作・画像を拾い、祖先に角丸の枠（上の card）か、内容の枠・帯（frames・bars）がなければ指摘する。
      // 読み上げだけの文字（1px 以下）は見えないので除く。同じ枠の外の塊は 1 回だけ書く
      const shellMain = document.querySelector('.shell-main')
      if (shellMain) {
        const surface = [frames, bars].filter(Boolean).join(', ')
        const onSurface = new Map<Element, boolean>()
        const covered = (el: Element): boolean => {
          const known = onSurface.get(el)
          if (known !== undefined) return known
          const ok = el === shellMain || !el.parentElement ? false : (surface && el.matches(surface)) || card(el) || covered(el.parentElement)
          onSurface.set(el, ok)
          return ok
        }
        const reported = new Set<Element>()
        const checkContent = (el: Element) => {
          const content = el.matches('button, input, select, textarea, img, svg, canvas, video') || [...el.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim())
          if (!content || !visible(el) || (bareOk && el.closest(bareOk))) return
          const r = bounds(el)
          if (r.width <= 1 || r.height <= 1 || el.parentElement?.closest('svg') || covered(el)) return
          // 枠の外にある一番外側の塊（本体の直下）で 1 回にまとめる
          let top: Element = el
          while (top.parentElement && top.parentElement !== shellMain) top = top.parentElement
          if (reported.has(top)) return
          reported.add(top)
          out.push({ rule: '中身は角丸の枠の上に置く（1 章）', where: `${who(top)} の中の ${who(el)}`, expected: '上のヘッダーのほかは、内容の枠（Board など）・カード・帯の上に置く', actual: `角丸の枠の外に「${(el.textContent || el.getAttribute('aria-label') || el.tagName).trim().slice(0, 20)}」` })
        }
        shellMain.querySelectorAll('*').forEach(checkContent)
      }
    }
    contentSurface()

    const kpiBounds = () => {
      // 7 章 Kpi: アイコンの箱は正方形で、枠の中身は枠の幅に収まる
      for (const el of document.querySelectorAll('.kpis-wrap > .kpis > .kpi:not(.hide)')) {
        if (!visible(el)) continue
        const ic = el.querySelector('.kpi-ic')
        if (ic) {
          const r = bounds(ic)
          if (Math.abs(r.width - r.height) > 1) out.push({ rule: 'KPI のアイコンの箱（7 章）', where: parentWho(el), expected: '正方形', actual: `${Math.round(r.width)}×${Math.round(r.height)}px` })
        }
        const k = el as HTMLElement
        if (k.scrollWidth > k.clientWidth + 1) out.push({ rule: 'KPI の枠の幅（7 章）', where: parentWho(el), expected: '中身が枠に収まる', actual: `中身 ${k.scrollWidth}px > 枠 ${k.clientWidth}px` })
      }
    }
    kpiBounds()

    // 見出しの横のボタン（Section・SettingGroup の action。layout.css と同じ範囲）
    const HEADING_BTN = ':is(.section-h, .setting-h) > .btn, :is(.section-h, .setting-h) > .popover > .btn'
    const buttonHeight = () => {
      // 5 章: ボタンの高さ（ヘッダーは 40px、見出しの横は 28px、ほかは 34px）
      for (const el of document.querySelectorAll('.btn')) {
        if (!visible(el)) continue
        const h = Math.round(bounds(el).height)
        const expected = el.closest('header.top, .ghead') ? 40 : el.matches(HEADING_BTN) ? 28 : 34
        if (!near(h, expected)) out.push({ rule: 'ボタンの高さ（5 章）', where: parentWho(el), expected: `${expected}px`, actual: `${h}px` })
      }
    }
    buttonHeight()

    const primaryPlacement = () => {
      // 7 章「塗ったボタンと枠線のボタン」: 塗ったボタン（主ボタン）は押すと決まる操作だけ。始める・開く操作が並ぶ場所では枠線にする
      const label = (el: Element) => (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 20)
      const places: [string, string][] = [['ヘッダー', 'header.top .btn'], ['ヘッダー', '.ghead .btn'], ['見出しの横', HEADING_BTN], ['一覧の帯', '.lscreen-bar .btn']]
      for (const [place, sel] of places) {
        for (const el of document.querySelectorAll(sel)) {
          if (!el.matches('.pri') || !visible(el) || el.closest('.popover-body')) continue
          out.push({ rule: '主ボタンの置き場所（7 章）', where: parentWho(el), expected: `${place}は通常のボタン（枠線）。追加は対象の見出しの横か一覧の帯の先頭`, actual: `${place}に主ボタン「${label(el)}」` })
        }
      }
      // 1 つの画面・窓・詳細パネルに主ボタンは 1 つまで
      const byScope = new Map<Element, Element[]>()
      for (const el of document.querySelectorAll('.btn.pri')) {
        if (!visible(el)) continue
        const scope = el.closest('.dialog, .popover-body, .drawer, .pslot') ?? document.body
        byScope.set(scope, [...(byScope.get(scope) ?? []), el])
      }
      for (const [scope, buttons] of byScope) {
        if (buttons.length > 1) out.push({ rule: '主ボタンは 1 つまで（7 章）', where: scope === document.body ? '画面' : who(scope), expected: '1 個以下。ほかは通常のボタン（枠線）', actual: `${buttons.length} 個（${buttons.map(label).join('・')}）` })
      }
    }
    primaryPlacement()

    const buttonLabels = () => {
      // 1 章: アイコンだけのボタンは aria-label と data-tip。記号だけで動作が明らかなボタンは data-no-tip で意図して外せる。ブラウザ標準の title は使わない
      for (const el of document.querySelectorAll('button, [role="button"]')) {
        if (!visible(el) || (el.textContent || '').trim() || !el.querySelector('svg')) continue
        if (!el.getAttribute('aria-label')) out.push({ rule: 'アイコンだけのボタン（1 章）', where: parentWho(el), expected: 'aria-label あり', actual: 'なし' })
        if (!el.hasAttribute('data-tip') && !el.hasAttribute('data-no-tip')) out.push({ rule: 'アイコンだけのボタン（1 章）', where: parentWho(el), expected: 'data-tip あり', actual: 'なし' })
      }
      for (const el of document.querySelectorAll('[title]')) {
        if (!el.closest('svg')) out.push({ rule: 'title を使わない（1 章）', where: parentWho(el), expected: 'data-tip', actual: `title="${el.getAttribute('title')}"` })
      }
    }
    buttonLabels()

    const sectionHeadingAlignment = () => {
      // 5 章: セクション見出しの左端は、項目のホバー・選択の背景の外端ではなくアイコン・中身の左端にそろえる
      const textLeft = (el: Element) => {
        const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: (n) => (n.textContent?.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP) })
        const t = w.nextNode()
        if (!t) return null
        const r = document.createRange()
        r.selectNodeContents(t)
        return r.getClientRects()[0]?.left ?? null
      }
      const headingLeft = (el: Element) => {
        const tl = textLeft(el)
        const first = el.firstElementChild
        if (first && !first.matches('.section-c, .sh-t, .sh-c') && visible(first)) {
          const fl = bounds(first).left
          return tl == null ? fl : Math.min(fl, tl)
        }
        return tl
      }
      const rowLead = (row: Element) => {
        const first = row.firstElementChild
        return first && !first.classList.contains('er-b') && visible(first) ? first : null
      }
      const unindented = (el: Element, stop: Element) => {
        for (let a = el.parentElement; a && a !== stop; a = a.parentElement) {
          const cs = getComputedStyle(a)
          if (parseFloat(cs.paddingLeft) > 0.5 || parseFloat(cs.marginLeft) > 0.5) return false
        }
        return true
      }
      const check = (heading: Element, hLeft: number | null, icon: Element | null) => {
        if (hLeft == null || !icon) return
        const iconLeft = bounds(icon).left
        if (!near(hLeft, iconLeft)) {
          out.push({ rule: 'セクション見出しの左端（5 章）', where: parentWho(heading), expected: `下のアイコンの左端 ${Math.round(iconLeft)}px にそろえる`, actual: `${Math.round(hLeft)}px` })
        }
      }
      for (const h of document.querySelectorAll('.nav > .nav-h')) {
        if (!visible(h) || h.closest('.side-min, [inert]') || parseFloat(getComputedStyle(h).opacity) < 0.5) continue
        let next = h.nextElementSibling
        while (next && !(next.tagName === 'BUTTON' && visible(next))) next = next.nextElementSibling
        if (!next) continue
        const icon = [...next.children].find((c) => !c.classList.contains('side-t') && visible(c)) || null
        check(h, textLeft(h), icon)
      }
      for (const [wrapSel, headSel, titleSel] of [['.section', ':scope > .section-h', '.section-t'], ['.setting-group', ':scope > .setting-h', 'h2']] as const) {
        for (const box of document.querySelectorAll(wrapSel)) {
          if (!visible(box) || box.closest('[inert]')) continue
          const head = box.querySelector(headSel)?.querySelector(titleSel)
          if (!head || !visible(head)) continue
          const row = [...box.querySelectorAll('.erow:not(.lg):not(.branch)')].find((r) => visible(r) && !r.closest('.popover-body, .expand-body, .chain') && unindented(r, box) && rowLead(r))
          if (row) check(head, headingLeft(head), rowLead(row))
        }
      }
      for (const sh of document.querySelectorAll('.subhead')) {
        if (!visible(sh) || sh.closest('[inert]')) continue
        const parent = sh.parentElement
        const anchor = parent && parent.getAttribute('aria-hidden') === 'true' && parent.children.length === 1 ? parent : sh
        const next = anchor.nextElementSibling
        if (!next || !next.matches('.erow:not(.branch)') || !visible(next) || next.closest('.chain')) continue
        const lead = sh.firstElementChild
        const hLeft = lead && !lead.matches('.sh-t, .sh-c') && visible(lead) ? bounds(lead).left : textLeft(sh.querySelector('.sh-t') || sh)
        check(sh, hLeft, rowLead(next))
      }
    }
    sectionHeadingAlignment()

    const sectionGap = () => {
      // 5 章: 見出しの線から中身までは --section-gap。部品や、部品を包んだ入れ物が余白を足すと、まとまりごとに中身の始まりがずれる
      const LEAF = '.empty:not(.inset), .prose, .kv, .form-field, .radios, .notice, .field, .btn, .seg, .tabs, .subhead'
      for (const head of document.querySelectorAll('.section > .section-h, .setting-group > .setting-h')) {
        if (!visible(head) || head.closest('[inert]')) continue
        const gap = parseFloat(getComputedStyle(head).getPropertyValue('--section-gap'))
        if (!gap) continue
        let el: Element | null = head.nextElementSibling
        // 先頭の子をたどる。自分の枠・地を持つ入れ物（カードなど）の中と、行の高さで間を持つ SettingRow は測らない
        while (el && !el.matches(LEAF)) {
          const cs = getComputedStyle(el)
          if (el.matches('.setting-row') || parseFloat(cs.borderTopWidth) > 0 || cs.backgroundColor !== 'rgba(0, 0, 0, 0)') { el = null; break }
          el = [...el.children].find(visible) || null
        }
        if (!el || !visible(el)) continue
        const actual = bounds(el).top - bounds(head).bottom
        if (!near(actual, gap)) out.push({ rule: 'まとまりの余白（5 章）', where: parentWho(el), expected: `見出しの線から ${gap}px`, actual: `${Math.round(actual)}px` })
      }
    }
    sectionGap()

    return out
  }, args)
}

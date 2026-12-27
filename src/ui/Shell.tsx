// アプリの枠（左メニューかグローバルヘッダー・画面名の段・帯・内容・詳細パネル）。見た目は styles/components/shell.css。
// 大きさへの対応はこの部品が持つ（DESIGN.md 5 章）。骨組み（左メニューを畳む・詳細パネルを詰める・重ねる）は shellLayout.ts が
// 窓の幅と寸法から決める。スマホ幅（600px 以下）では左メニューを引き出しにし、開くボタンは画面名と 1 つにまとめる（幅を空けるため）。開いた引き出しは左へ払って閉じる。

import IconChevronLeft from '@tabler/icons-react/dist/esm/icons/IconChevronLeft.mjs'
import IconClock from '@tabler/icons-react/dist/esm/icons/IconClock.mjs'
import IconMenu2 from '@tabler/icons-react/dist/esm/icons/IconMenu2.mjs'
import IconRefresh from '@tabler/icons-react/dist/esm/icons/IconRefresh.mjs'
import { createContext, Fragment, useCallback, useContext, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from 'react'

import { shortcutsOn } from '../assist'
import { FOCUSABLE } from './A11y'
import { Button, IconButton } from './Button'
import { Toaster } from './Toast'
import { Drawer, isTyping, type DrawerPeek } from './Controls'
import { useFitStep } from './Fit'
import { reducedMotion } from './Motion'
import { SHELL_SIZES, shellLayout, swipeCloses, type ShellLayout, type ShellSizes, type ShellState } from './shellLayout'
import { startTips } from './tip'

// 左メニューを畳む・広げる動きの長さ（shell.css の .app の grid-template-columns と合わせる）
const SIDE_MS = 280

const onResize = (cb: () => void) => (window.addEventListener('resize', cb), () => window.removeEventListener('resize', cb))
function readShellInset(): number | undefined {
  if (typeof document === 'undefined') return undefined
  const cs = getComputedStyle(document.documentElement)
  const x = parseFloat(cs.getPropertyValue('--shell-x'))
  const gap = parseFloat(cs.getPropertyValue('--shell-gap'))
  if (!Number.isFinite(x) || !Number.isFinite(gap)) return undefined
  return x * 2 + gap + 2
}

/**
 * 窓の幅から決まる骨組み。骨組みが変わったときだけ描き直す（窓の幅が 1px 変わるたびに枠の中身を描き直さない）。
 * 利用者が左メニューを広げたとき（keepSide）の骨組みも一緒に持ち、どちらを使うかは描くときに選ぶ
 */
function useShellLayouts(state: Omit<ShellState, 'width' | 'keepSide'>, sizes: ShellSizes, measureMax: boolean): [plain: ShellLayout, kept: ShellLayout, plainMax: number, keptMax: number] {
  const at = (width: number, inset?: number) => {
    const extra = inset === undefined ? 0 : Math.max(0, Math.ceil(inset - (sizes.gutter * 2 + sizes.panel.gap)))
    const effSizes = extra > 0 ? { ...sizes, mainMin: sizes.mainMin + extra } : sizes
    const plain = shellLayout({ ...state, width }, effSizes)
    const kept = shellLayout({ ...state, width, keepSide: true }, effSizes)
    const maxOf = (keepSide: boolean) => (measureMax ? shellLayout({ ...state, width, keepSide, panelOpen: true, panelWidth: 1e6 }, effSizes).panelW : 0)
    return JSON.stringify([plain, kept, maxOf(false), maxOf(true)])
  }
  const key = useSyncExternalStore(onResize, () => at(window.innerWidth, measureMax ? readShellInset() : undefined), () => at(1440))
  return useMemo(() => JSON.parse(key), [key])
}

const onModeChange = (cb: () => void) => {
  const mo = new MutationObserver(cb)
  mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-mode'] })
  return () => mo.disconnect()
}
/** 今描いている表示モード（<html data-mode> の light / dark。「端末に合わせる」も決まった方。切り替わったら描き直す） */
export function useShownMode(): 'light' | 'dark' {
  return useSyncExternalStore(onModeChange, () => (document.documentElement.dataset.mode === 'dark' ? 'dark' : 'light'), () => 'light')
}

/**
 * 左メニューの一番上のブランド（マークと名前。small は名前の上の小さな行）。onClick を渡すと押せる（ホームへ戻るなど。label は読み上げ用の名前）。
 * 名前（.side-t）は、左メニューを畳むと消える
 */
export function Brand({ mark, name, small, onClick, label }: { mark?: ReactNode; name: ReactNode; small?: ReactNode; onClick?: () => void; label?: string }) {
  const body = (
    <>
      {mark}
      <span className="brand-txt side-t">
        {small && <small>{small}</small>}
        {name}
      </span>
    </>
  )
  return onClick ? (
    <button type="button" className="brand" aria-label={label} onClick={onClick}>
      {body}
    </button>
  ) : (
    <div className="brand">{body}</div>
  )
}

export interface NavItem<K extends string> {
  key: K
  label: string
  icon: ReactNode
  /** まとまりの見出し。続く項目で同じ値なら 1 回だけ出す（畳むと文字を消し、項目の位置は動かさない） */
  group?: string
}

/**
 * 左メニューの項目の並び。選んでいる項目は aria-current="page"（current が null なら、どれも選んでいない。設定の画面など）。collapsed（AppShell の side が受け取る状態）なら、名前（.side-t）は消え、
 * ホバーで右に吹き出し（data-tip）と読み上げ用の名前（aria-label）を付ける。選択中の地は選んだ項目にその場で付け、項目の間を動かさない
 */
export function SideNav<K extends string>({ items, current, onSelect, collapsed = false, label = 'メインメニュー' }: { items: NavItem<K>[]; current: K | null; onSelect: (key: K) => void; collapsed?: boolean; label?: string }) {
  return (
    <nav className="nav" aria-label={label}>
      {items.map((it, i) => (
        <Fragment key={it.key}>
          {it.group != null && it.group !== items[i - 1]?.group && <span className="nav-h">{it.group}</span>}
          <button type="button" {...(collapsed ? { 'data-tip': it.label, 'aria-label': it.label } : {})} aria-current={current === it.key ? 'page' : undefined} onClick={() => onSelect(it.key)}>
            {it.icon}
            <span className="side-t">{it.label}</span>
          </button>
        </Fragment>
      ))}
    </nav>
  )
}

/** グローバルヘッダー（AppShell の header）。画面の一番上に、ブランド・主要画面の項目・右端の操作を 1 段で置く */
export interface ShellHeader<K extends string> {
  /** 左端のブランド（Brand）。引き出しの一番上にも出す */
  brand: ReactNode
  /** 主要画面の項目。横に入らないときは引き出しに縦に並べる（group の見出しは引き出しでだけ出す） */
  items: NavItem<K>[]
  /** 選んでいる項目。null なら、どれも選んでいない（設定の画面など） */
  current: K | null
  onSelect: (key: K) => void
  /** 読み上げ用のメニューの名前 */
  label?: string
  /** 右端の操作（NotificationBell・設定の IconButton・Avatar など、どの画面でも使うもの）。幅が足りなくても詰めないので、3 つまでにする */
  end?: ReactNode
}

// 主要画面の項目を詰める順番（詰めていない順）: アイコンと名前 → 名前だけ → メニューのボタン → アイコンだけのボタン
const HEADER_STEPS = ['full', 'text', 'menu', 'icon'] as const

/** グローバルヘッダーの段。項目が横に入らないときはメニューのボタンにまとめ、onMenuForm で枠に伝える（引き出しは枠が持つ） */
function GlobalHeader<K extends string>({ header, open, inert, onOpen, onMenuForm }: { header: ShellHeader<K>; open: boolean; inert: boolean; onOpen: () => void; onMenuForm: (menu: boolean) => void }) {
  const { brand, items, current, onSelect, label = 'メインメニュー', end } = header
  const draw = (form: (typeof HEADER_STEPS)[number], measuring = false) => {
    if (form === 'icon') return <IconButton size="lg" label="メニュー" aria-haspopup="dialog" aria-expanded={open} onClick={onOpen}><IconMenu2 size={18} stroke={1.7} /></IconButton>
    if (form === 'menu') return <Button className="ghead-menu" aria-haspopup="dialog" aria-expanded={open} onClick={onOpen} icon={<IconMenu2 size={18} stroke={1.7} />}>メニュー</Button>
    const list = items.map((it) => (
      <button key={it.key} type="button" aria-current={current === it.key ? 'page' : undefined} onClick={() => onSelect(it.key)}>
        {form === 'full' && it.icon}
        {/* 選ぶと太字になるので、太字の幅を先に取っておく（隣の項目を動かさない） */}
        <span className="ghead-t" data-text={it.label}>{it.label}</span>
      </button>
    ))
    // 測るための写しは、読み上げの目印（nav）を増やさない
    return measuring ? <div className="ghead-items">{list}</div> : <nav className="ghead-items" aria-label={label}>{list}</nav>
  }
  const { step, measure } = useFitStep(HEADER_STEPS.map((form) => draw(form, true)))
  const menuForm = step >= 2
  useLayoutEffect(() => onMenuForm(menuForm), [menuForm, onMenuForm])
  return (
    <header className="ghead" inert={inert}>
      {brand}
      <div className="ghead-nav">
        {draw(HEADER_STEPS[step])}
        {measure}
      </div>
      {end && <div className="ghead-end">{end}</div>}
    </header>
  )
}

/** 畳んだ左メニューのアイコンのボタン 1 つ（.side-ic。高さ 34px。useFitCount の slot に渡す値は SIDE_ICON_SIZE）。label は吹き出しと読み上げの名前 */
export const SIDE_ICON_SIZE = 34
export function SideIconButton({ label, children, ...rest }: { label: string; children: ReactNode } & Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'className' | 'type'>) {
  return <button type="button" className="side-ic" data-tip={label} aria-label={label} {...rest}>{children}</button>
}

/**
 * 左メニューの下の状態の 1 行（最終同期・集計の鮮度など）。見出し label を左、値 value を右に置く。知らせは見出しと入れ替えるので、
 * 出し入れで行の高さも値の位置も変わらない。state は idle / updating（回るアイコン）/ updated（値を強調し、しばらくで戻す）。
 * collapsed では文字の代わりに icon（既定は時計。更新中は回る）を出し、内容は吹き出しと読み上げで渡す。joined は上の SettingsButton と同じまとまりにする
 */
export function SideStatus({ label, value, state = 'idle', collapsed = false, joined = false, icon, updatingLabel = '更新中', updatedLabel = '更新しました' }: {
  label: string; value: ReactNode; state?: 'idle' | 'updating' | 'updated'; collapsed?: boolean; joined?: boolean; icon?: ReactNode; updatingLabel?: string; updatedLabel?: string
}) {
  const text = typeof value === 'string' ? `${label} ${value}` : label
  return (
    <div className={`side-status${joined ? ' joined' : ''}${state === 'idle' ? '' : ` ${state}`}`} {...(collapsed ? { 'data-tip': text } : {})}>
      {collapsed && <span className="sr-only">{text}</span>}
      <span className="side-status-ic" aria-hidden="true">{state === 'updating' ? <IconRefresh size={16} stroke={1.7} /> : icon ?? <IconClock size={16} stroke={1.7} />}</span>
      <span className="side-t side-status-l" key={state}>
        {state === 'idle' ? label : (
          <span className="side-status-note">
            {state === 'updating' && <IconRefresh size={12} stroke={2} aria-hidden="true" />}
            {state === 'updating' ? updatingLabel : updatedLabel}
          </span>
        )}
      </span>
      <b className="side-t num">{value}</b>
    </div>
  )
}

/** 左メニューの一番下のアカウントの欄。children に EntityRow（畳むと顔だけになる）を置く。読み込み中は Skeleton、人が分からないときは text（メールなど）を出す */
export function SideAccount({ text, children }: { text?: string; children?: ReactNode }) {
  return <div className="side-account">{children ?? <span className="side-account-t">{text}</span>}</div>
}

/** 左メニューの中身に渡す状態。collapsed はアイコンの列に畳んでいる（名前の吹き出しを付ける）、settled は畳み終わった（はみ出してよい）、
 * collapsible は畳める形（引き出しでない）か */
export interface ShellSideState {
  collapsed: boolean
  settled: boolean
  collapsible: boolean
}

/**
 * 詳細パネル。開閉と閉じる途中（閉じる動きを見せるあいだ）はアプリが持つ。
 * id は中身の別（変わったら畳んだのを戻す）、peek は重ねる形で畳んだときの 1 行（useShell().revealMain）。
 * pinned は閉じない常時表示（open・onClose は渡さない。中の PanelHeader にも onClose を渡さず×を出さない）。
 * 横に並べる形ではいつも出し、重ねる形では peek の 1 行に畳んで残す（押すと広げ、Esc・外側のクリック・revealMain で 1 行に戻す。重ねる形で id が変わったら広げる）
 */
/**
 * 詳細パネルの幅をドラッグ（と境目にフォーカスして ← →）で変える。
 * width と onChange を渡す制御モードのほか、width を省いた非制御モード（resize: true や min・mainMin のみの指定）にも対応する。
 * width / defaultWidth を省くと窓に合わせた幅から始める。min は詳細パネルの最低幅（既定は SHELL_SIZES の panel.compact）、
 * max は上限、mainMin はコンテンツ（主役）側の最低幅（既定は sizes.mainMin）。
 * 主役に最小幅が残らない分は、決めた幅でも詰め、最低幅でも残らない窓では重ねる
 */
export interface ShellPanelResize {
  /** 制御モードでの詳細パネル幅（px）。省くと非制御（defaultWidth または窓に合わせた自動幅から始め、ドラッグ・キーで内部の幅を変える） */
  width?: number
  /** 非制御（width を省いたとき）の初期幅（px）。省くと窓に合わせた幅（panel.share）から始める */
  defaultWidth?: number
  /** 幅が変わったときの通知。width を省いた非制御では省略可（幅を保存・監視したいときだけ渡す） */
  onChange?: (width: number) => void
  /** 詳細パネルの最低幅（px）。既定は sizes.panel.compact（320）。狭い窓で詰めるときの下限にもなる */
  min?: number
  /** 詳細パネルの上限（px）。主役に最低幅が残る幅と小さいほうが上限になる */
  max?: number
  /** コンテンツ（主役）側の最低幅（px）。既定は sizes.mainMin（400）。左メニューを畳む・詳細を重ねる区切りにも同じ値を使う */
  mainMin?: number
}

export type ShellPanel = {
  content: ReactNode
  id?: string
  resize?: boolean | ShellPanelResize
} & ({ pinned?: false; open: boolean; closing?: boolean; onClose: () => void; peek?: DrawerPeek } | { pinned: true; open?: undefined; closing?: undefined; onClose?: undefined; peek: DrawerPeek })

/** 枠の中（詳細パネルの中身など）から使う操作 */
interface ShellApi {
  /**
   * 主役（裏の画面）を変える操作のあとに呼ぶ。詳細を重ねる形（引き出し）のときは、詳細を下の 1 行に畳んで変化を見せる。
   * 横に並べる形では裏が見えているので何もしない（DESIGN.md 5 章「操作の結果を見える場所に出す」）
   */
  revealMain: () => void
  /** AppShell の中か（枠の外に置く画面の型が、枠の中で見本として描かれたときに main を重ねないため） */
  inShell: boolean
}
const ShellContext = /* @__PURE__ */ createContext<ShellApi>({ revealMain: () => {}, inShell: false })
export const useShell = () => useContext(ShellContext)

/** 主要画面の行き来の置き場所。左メニュー（side）かグローバルヘッダー（header）のどちらか 1 つ */
export type ShellFrame<K extends string = string> =
  | { side: (close: () => void, state: ShellSideState) => ReactNode; foot?: ReactNode; collapse?: { collapsed: boolean; onChange: (collapsed: boolean) => void }; header?: undefined }
  | { header: ShellHeader<K>; side?: undefined; foot?: undefined; collapse?: undefined }

/**
 * アプリの枠。領域で組む（DESIGN.md 5 章の役割）:
 * - header（周り）: 左メニューの代わりに、画面の一番上のグローバルヘッダー（ShellHeader）で主要画面を行き来する。side・foot・collapse とは一緒に渡さない。
 *   項目が横に入らないときは、引き出しのメニューにまとめる
 * - side（周り）: 左メニューの中身（押したら引き出しを閉じる close と、畳み方の状態を受け取る）。foot は一番下の欄
 * - collapse: 渡すと左メニューをアイコンの列に畳める（覚えている設定と変更。つまみ・[ キー・動きはこの部品が持つ）
 * - title / titleAfter（周り）: ヘッダーの見出し（画面の名前）と見出しの後ろ（表示範囲の選択など。狭いと省略記号で詰める）
 * - search / tools（ヘッダーの右）: search は主役（検索欄。860px 以下では 2 段目に幅いっぱい、低い横長の画面では 1 段目）、
 *   tools は補助（絞り込みなど。search に付随して並べ、狭いときは中の data-fit="extra" の文字を落としてアイコンにする）。
 *   ショートカットの手がかりに data-fit="hint" を付けると 860px 以下で落とす。actions はそのほかの右の要素（詰めない）。
 *   右上は補助の操作の場所。主ボタン（追加・作成・保存）は置かず、対象の見出しの横（Section の action。通常のボタン）か一覧の帯の先頭に置く（監査あり）
 * - aux（補助）: ヘッダーの直後の帯（KPI）。低い横長の画面では出さない（高さを主役に回す）
 * - band: aux の後の帯（絞り込みの帯など。いつも出す）
 * - children（主役）: 内容。panel を渡すと内容の段（.content）に入れ、右に詳細パネルを並べる
 * - panel（周り）: 詳細パネル。幅に合わせて横に並べる → 詰める → 重ねる（Drawer）を shellLayout が決める。pinned で閉じない常時表示、resize でドラッグして幅を変える
 * - sizes: 寸法（既定は SHELL_SIZES）。区切りの幅は寸法から計算で出る
 */
export function AppShell<K extends string = string>({ side, foot, collapse, header, title, titleAfter, search, tools, actions, aux, band, panel, sizes: baseSizes = SHELL_SIZES, children }: ShellFrame<K> & {
  title: ReactNode
  titleAfter?: ReactNode
  search?: ReactNode
  tools?: ReactNode
  actions?: ReactNode
  aux?: ReactNode
  band?: ReactNode
  panel?: ShellPanel
  sizes?: ShellSizes
  children: ReactNode
}) {
  const [open, setOpen] = useState(false)
  const close = useCallback(() => setOpen(false), [])
  const sideRef = useRef<HTMLElement>(null)
  const scrimRef = useRef<HTMLDivElement>(null)
  const mainRef = useRef<HTMLElement>(null)
  const pinned = !!panel?.pinned
  const panelOpen = pinned || !!panel?.open
  // 幅を変えられるパネルの最低幅（min）と主役の最低幅（mainMin）は骨組みの計算に渡す（区切りの幅もこれで決まる）
  const resizeObj: ShellPanelResize | undefined = panel?.resize === true ? {} : panel?.resize || undefined
  const controlled = Boolean(resizeObj && (resizeObj.width !== undefined || ('width' in resizeObj && resizeObj.onChange)))
  const [innerWidth, setInnerWidth] = useState<number | undefined>(undefined)
  if (innerWidth !== undefined && (!resizeObj || controlled)) setInnerWidth(undefined)
  const rawWidth = controlled ? resizeObj?.width : (innerWidth ?? resizeObj?.defaultWidth)
  // グローバルヘッダーの枠は横に並ぶ左メニューを持たない（メニューはいつも引き出し）ので、その幅を主役と詳細パネルに回す
  const topNav = !!header
  const sizes = useMemo(() => {
    const min = resizeObj?.min
    const mainMin = resizeObj?.mainMin
    const frame = topNav ? { ...baseSizes, side: { full: 0, rail: 0 }, drawerAt: Infinity } : baseSizes
    if (min === undefined && mainMin === undefined) return frame
    return {
      ...frame,
      ...(mainMin === undefined ? {} : { mainMin }),
      ...(min === undefined ? {} : { panel: { ...baseSizes.panel, compact: min, full: Math.max(baseSizes.panel.full, min) } }),
    }
  }, [baseSizes, topNav, resizeObj?.min, resizeObj?.mainMin])
  const panelWidth = rawWidth === undefined ? undefined : Math.min(rawWidth, resizeObj?.max ?? Infinity)
  // 幅が足りずに自動で畳んでいるあいだにつまみで広げたら、畳む幅より広くなる（自動で畳む場面でなくなる）まで畳まない（覚えている設定は変えない）
  const [keepSide, setKeepSide] = useState(false)
  const [plain, kept, plainMax, keptMax] = useShellLayouts({ collapsed: !!collapse?.collapsed, panelOpen, railable: !!collapse, panelWidth }, sizes, panelOpen && !!resizeObj)
  // 幅が足りないので自動で畳む場面か（そのときのつまみは、覚えている設定ではなく「この場面のあいだ広げる」を切り替える）
  const autoCase = plain.autoRail
  if (keepSide && !autoCase) setKeepSide(false)
  const layout = keepSide ? kept : plain
  const toggle = () => (autoCase ? setKeepSide((v) => !v) : collapse?.onChange(!collapse.collapsed))
  const rail = layout.side === 'rail'
  const drawerSide = layout.side === 'drawer'
  // 窓の幅で左メニューが引き出し ⇔ 横に並ぶ形に切り替わった直後は、動きを付けずに最後の姿で出す（.side-switch）
  const [lastDrawer, setLastDrawer] = useState(drawerSide)
  const [switching, setSwitching] = useState(false)
  if (lastDrawer !== drawerSide) {
    setLastDrawer(drawerSide)
    setSwitching(true)
    // 引き出しを開いたまま窓を広げたら閉じた状態に戻す（狭め直したときに開いた姿で出さない）
    if (!drawerSide) setOpen(false)
  }
  // グローバルヘッダーの項目がメニューのボタンにまとまっているか。横に並ぶ形に戻ったら、開いたままの引き出しを閉じる
  const [menuForm, setMenuForm] = useState(false)
  const onMenuForm = useCallback((menu: boolean) => {
    setMenuForm(menu)
    if (!menu) setOpen(false)
  }, [])
  useEffect(() => {
    if (!switching) return
    let f2 = 0
    const f1 = requestAnimationFrame(() => (f2 = requestAnimationFrame(() => setSwitching(false))))
    return () => (cancelAnimationFrame(f1), cancelAnimationFrame(f2))
  }, [switching])
  // 畳み終わったら（幅の動きのあと）はみ出してよい（名前の吹き出し・ポップオーバーを右に出す）。広げるときはすぐ外す
  const [settled, setSettled] = useState(rail)
  useEffect(() => {
    if (!rail) return setSettled(false)
    const t = window.setTimeout(() => setSettled(true), reducedMotion() || switching ? 0 : SIDE_MS)
    return () => window.clearTimeout(t)
    // switching は切り替わった瞬間の値だけを見る（戻ったときに待ち直さない）
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rail])
  // [ キーでも畳む・広げる（入力中・引き出しのときは除く）
  const collapsible = !!collapse && !drawerSide
  const toggleFromKey = useEffectEvent(toggle)
  useEffect(() => {
    if (!collapsible) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === '[' && shortcutsOn() && !isTyping() && !e.metaKey && !e.ctrlKey && !e.altKey && !e.isComposing) toggleFromKey()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [collapsible])
  // 引き出しの左メニュー（狭い幅）は、開いているあいだ modal のダイアログ。中の最初の項目へフォーカスを移し、Esc で閉じ、閉じたら開いたボタンへ戻す。
  // 閉じているあいだは画面の外にずらしているだけなので、inert で Tab と読み上げから外す（下の aside）
  const drawerOpen = drawerSide && open
  useEffect(() => {
    if (!drawerOpen) return
    const back = document.activeElement as HTMLElement | null
    sideRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus()
    // 中で開いた一覧・ポップオーバーが Esc で先に閉じたとき（preventDefault 済み）は、引き出しまで閉じない
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !e.defaultPrevented && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      back?.focus?.()
    }
  }, [drawerOpen])
  // 開いた引き出しは左へ払って閉じる（指・ペンだけ。マウスは文字の選択とぶつかる）。払うあいだは指に付いて動き、背景の暗さも薄める。
  // 離したときの距離と速さで閉じるか戻るかを決める（swipeCloses）。縦に動かしたら中のスクロールに任せる。
  // 開く向き（画面の左端から引き出す）は持たない。端末の「戻る」の払い（iOS・Android のジェスチャー操作）とぶつかるので、開くのはメニューのボタンだけ
  useEffect(() => {
    const el = sideRef.current
    const scrim = scrimRef.current
    if (!drawerOpen || !el || !scrim) return
    delete el.dataset.swiped
    let drag: { id: number; x0: number; y0: number; dx: number; lastX: number; lastT: number; vx: number; on: boolean } | null = null
    const paint = (dx: number) => {
      el.style.transition = scrim.style.transition = 'none'
      el.style.transform = `translateX(${dx}px)`
      scrim.style.opacity = String(Math.max(0, 1 + dx / (el.offsetWidth || 1)))
    }
    const reset = () => {
      for (const s of [el.style, scrim.style]) s.transition = s.transform = s.opacity = ''
    }
    // 払い終えた直後の click（指を離した位置の項目）は押したことにしない
    const eat = (e: MouseEvent) => (el.contains(e.target as Node) || e.target === scrim) && (e.preventDefault(), e.stopPropagation())
    let eatTimer = 0
    const down = (e: PointerEvent) => {
      if (e.pointerType === 'mouse' || !e.isPrimary || drag) return
      drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, lastX: e.clientX, lastT: e.timeStamp, vx: 0, on: false }
    }
    const move = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return
      const dx = e.clientX - drag.x0
      if (!drag.on) {
        const dy = e.clientY - drag.y0
        if (Math.hypot(dx, dy) < 10) return
        // 左向きが主の動きだけを払いとして受ける（縦・右向きは見送る）
        if (dx >= 0 || Math.abs(dx) <= Math.abs(dy)) return void (drag = null)
        drag.on = true
      }
      const dt = e.timeStamp - drag.lastT
      if (dt > 0) drag.vx = (e.clientX - drag.lastX) / dt
      drag.lastX = e.clientX
      drag.lastT = e.timeStamp
      drag.dx = Math.min(0, dx)
      paint(drag.dx)
    }
    const end = (e: PointerEvent) => {
      if (!drag || e.pointerId !== drag.id) return
      const d = drag
      drag = null
      if (!d.on) return
      // 止めてから離したら速さは 0（ゆっくり戻した・止めたのに、最後の速さで閉じない）
      const vx = e.timeStamp - d.lastT > 100 ? 0 : d.vx
      window.addEventListener('click', eat, true)
      window.clearTimeout(eatTimer)
      eatTimer = window.setTimeout(() => window.removeEventListener('click', eat, true), 400)
      // 閉じるときは払った勢いのまま引っ込める目印を付ける（shell.css の .side[data-swiped]。次に開くと外す）
      const closes = e.type === 'pointerup' && swipeCloses(d.dx, vx, el.offsetWidth)
      if (closes) el.dataset.swiped = ''
      reset()
      if (closes) setOpen(false)
    }
    el.addEventListener('pointerdown', down)
    scrim.addEventListener('pointerdown', down)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
    return () => {
      el.removeEventListener('pointerdown', down)
      scrim.removeEventListener('pointerdown', down)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      window.clearTimeout(eatTimer)
      window.removeEventListener('click', eat, true)
      reset()
    }
  }, [drawerOpen])
  // Esc で吹き出し（data-tip）を消し、マウスを動かす・フォーカスを移すと戻す（WCAG 1.4.13。見えている説明を閉じられるように）
  useEffect(() => {
    startTips() // 窓からはみ出す吹き出しを寄せる（startAssist を呼ばないアプリでも効くように）
    const root = document.documentElement
    const off = (e: KeyboardEvent) => e.key === 'Escape' && (root.dataset.tips = 'off')
    const on = () => root.dataset.tips && delete root.dataset.tips
    window.addEventListener('keydown', off)
    window.addEventListener('pointermove', on)
    window.addEventListener('focusin', on)
    return () => (window.removeEventListener('keydown', off), window.removeEventListener('pointermove', on), window.removeEventListener('focusin', on))
  }, [])
  // 本文へ移る（スキップリンク）: 本体の最初の操作へ。本体（main）は箱を作らないので、それ自体にはフォーカスを置けない
  const skip = () => mainRef.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus()
  // 寸法は CSS に変数で渡す（左メニューの幅・パネルの幅。shell.css は既定値を持つ）。横に並べたパネルの幅は窓に合わせて shellLayout が決める
  const vars = { '--side-full': `${sizes.side.full}px`, '--side-rail': `${sizes.side.rail}px`, '--panel-full': `${sizes.panel.full}px` } as CSSProperties
  const inline = panel && (layout.panel === 'full' || layout.panel === 'compact')
  // 重ねた詳細を下の 1 行に畳んでいるか。閉じた・別の中身を開いた・ブラウザで戻った・横に並べる形になったら戻す
  const [minimized, setMinimized] = useState(false)
  // 常時表示（pinned）のパネルを重ねる形で広げているか。はじめは 1 行に畳み、重ねる形のまま別の中身（id）を選んだら広げる。
  // 横に並べる形になったら戻す（狭め直したときに、全面の詳細をいきなり重ねない）
  const [expanded, setExpanded] = useState(false)
  if (expanded && inline) setExpanded(false)
  const [minKey, setMinKey] = useState(panel?.id)
  if (minKey !== panel?.id || (minimized && (!panel?.open || inline))) {
    if (minKey !== panel?.id && pinned && !inline) setExpanded(true)
    setMinKey(panel?.id)
    setMinimized(false)
  }
  const peeked = !!panel && !inline && (pinned ? !expanded : minimized)
  // 広げた常時表示のパネルは Esc で 1 行に戻す（閉じない。中で開いた一覧などが先に Esc を受けたときは戻さない）
  const pinExpanded = pinned && !inline && expanded
  useEffect(() => {
    if (!pinExpanded) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !e.defaultPrevented && setExpanded(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [pinExpanded])
  useEffect(() => {
    const expand = () => setMinimized(false)
    window.addEventListener('popstate', expand)
    return () => window.removeEventListener('popstate', expand)
  }, [])
  // 幅を変えるつまみ。上限は resize.max と、主役に最小幅が残る幅の小さいほう（実余白を含めた骨組みと実測の幅で測る）
  const [resizing, setResizing] = useState(false)
  const maxPanelW = Math.max(sizes.panel.compact, Math.min(resizeObj?.max ?? Infinity, keepSide ? keptMax : plainMax))
  const widthRange = () => {
    const min = sizes.panel.compact
    // ドラッグ中に layout.panelW の古いクロージャ値を使わず、不変量（.content 内幅 - パネル隙間 - mainMin）から実測上限を求める
    const content = mainRef.current?.querySelector<HTMLElement>(':scope > .content')
    const slot = content?.querySelector<HTMLElement>(':scope > .pslot')
    const panelEl = slot?.querySelector<HTMLElement>(':scope > .panel')
    let drawn = Infinity
    const width = content?.clientWidth ?? 0
    if (content && slot && panelEl && width > 0) {
      const cs = getComputedStyle(content)
      const innerW = width - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)
      const gapW = slot.getBoundingClientRect().width - panelEl.getBoundingClientRect().width
      drawn = innerW - gapW - sizes.mainMin
    }
    return { min, max: Math.max(min, Math.floor(Math.min(maxPanelW, drawn))) }
  }
  const setWidth = (w: number, { min, max } = widthRange()) => {
    const next = Math.round(Math.min(max, Math.max(min, w)))
    if (!controlled) setInnerWidth(next)
    resizeObj?.onChange?.(next)
  }
  // ドラッグの後始末。つまみ自身の pointerup だけに頼ると、ドラッグ中につまみが消える（重ねる表示へ切り替わる・パネルを閉じる）・
  // キャプチャが外れる・窓の外で放すときに解除が届かず、枠に残る resizing（col-resize のカーソル）が画面を移っても残る
  const stopResize = useRef<(() => void) | null>(null)
  const onHandleDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return
    e.preventDefault()
    stopResize.current?.()
    const el = e.currentTarget
    const id = e.pointerId
    el.setPointerCapture(id)
    const startX = e.clientX
    const startW = layout.panelW
    setResizing(true)
    // パネルは右にあるので、境目を左へ動かすと広がる。キャプチャが外れても窓で受けて追い続ける
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== id) return
      // 押していない移動（窓の外で放して戻った等）は終わりとみなす
      if (!(ev.buttons & 1)) return stop()
      setWidth(startW + startX - ev.clientX)
    }
    const end = (ev: PointerEvent) => ev.pointerId === id && stop()
    const stop = () => {
      if (stopResize.current !== stop) return
      stopResize.current = null
      setResizing(false)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end, true)
      window.removeEventListener('pointercancel', end, true)
      window.removeEventListener('blur', stop)
      if (el.hasPointerCapture?.(id)) el.releasePointerCapture(id)
    }
    stopResize.current = stop
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end, true)
    window.addEventListener('pointercancel', end, true)
    window.addEventListener('blur', stop)
  }
  // つまみが消えたら（重ねる表示・パネルを閉じる・枠を外す）ドラッグを終える
  const handleShown = Boolean(inline && panelOpen && resizeObj)
  useEffect(() => {
    if (!handleShown) stopResize.current?.()
  }, [handleShown])
  useEffect(() => () => stopResize.current?.(), [])
  const onHandleKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 64 : 16
    const range = widthRange()
    const next = { ArrowLeft: layout.panelW + step, ArrowRight: layout.panelW - step, Home: range.min, End: range.max }[e.key]
    if (next === undefined) return
    e.preventDefault()
    setWidth(next, range)
  }
  // 右パネルの幅だけが変わる間、左メニューを毎回作り直さない。
  const railSettled = rail && settled
  const menu = useMemo(() => side?.(close, { collapsed: rail, settled: railSettled, collapsible }), [side, close, rail, railSettled, collapsible])
  const shellApi: ShellApi = { revealMain: () => !inline && (pinned ? setExpanded(false) : panel?.open && panel.peek && setMinimized(true)), inShell: true }
  // 画面名の段。グローバルヘッダーの枠では、画面の一番上の header と目印（banner）が重ならないよう本体（main）の中に置く
  const top = (
    <header className="top">
      <div className="ttl">
        <h1>
          {header ? <span>{title}</span> : (
            <>
              <span className="ttl-t">{title}</span>
              <Button className="ttl-menu" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(true)} icon={<IconMenu2 size={18} stroke={1.7} />}>
                {title}
              </Button>
            </>
          )}
        </h1>
        {titleAfter}
      </div>
      {(search || tools) && (
        <div className={`sbar${search ? ' has-search' : ''}`}>
          {search}
          {tools}
        </div>
      )}
      {actions}
    </header>
  )
  return (
    <ShellContext.Provider value={shellApi}>
      <div className={`app${header ? ' app-head' : ''}${peeked ? ' panel-peek' : ''}${resizing ? ' panel-resizing' : ''}${rail ? ' side-min' : ''}${rail && settled ? ' side-min-done' : ''}${switching ? ' side-switch' : ''}`} style={vars}>
        {/* Tab を押したときだけ出る。左メニュー（お気に入りが多いと長い）を毎回越えずに本体へ（WCAG 2.4.1） */}
        <button type="button" className="skip-link" onClick={skip}>本文へ移る</button>
        {header && <GlobalHeader header={header} open={open} inert={drawerOpen} onOpen={() => setOpen(true)} onMenuForm={onMenuForm} />}
        <aside ref={sideRef} className={`side ${open ? 'open' : ''}`} aria-label="メニュー" inert={drawerSide && !open} {...(drawerOpen ? { role: 'dialog', 'aria-modal': true } : {})}>
          {menu}
          {/* グローバルヘッダーの項目が横に入らないときだけ、同じ項目を縦に並べる。ブランドを押したときも閉じる */}
          {header && menuForm && (
            <>
              <div className="ghead-brand" onClick={close}>{header.brand}</div>
              <SideNav items={header.items} current={header.current} label={header.label} onSelect={(key) => { header.onSelect(key); close() }} />
            </>
          )}
          {/* 一番下の欄（集計日など）。畳んだアイコンの列では文字が入らないので出さない（shell.css の .shell-foot） */}
          {foot && <div className="side-foot shell-foot">{foot}</div>}
        </aside>
        {/* 畳む・広げるのつまみ。左メニューと本体の境目にまたがり、境目と一緒に動く。左メニューの外に置く（中だと畳むあいだの切り取りで欠ける） */}
        {collapsible && (
          <button type="button" className="side-handle" aria-expanded={!rail} aria-label={rail ? 'メニューを広げる' : 'メニューを折りたたむ'} data-tip={rail ? 'メニューを広げる（[ キー）' : 'メニューを折りたたむ（[ キー）'} onClick={toggle}>
            <IconChevronLeft size={14} stroke={2} />
          </button>
        )}
        <div ref={scrimRef} className={`side-scrim ${open ? 'on' : ''}`} onClick={close} />
        {/* 読み上げのランドマーク: 左メニュー（aside）・ヘッダー（header）・本体（main）・詳細パネル（section）。内容はどれかの中に置く */}
        <div className="mainwrap" inert={drawerOpen}>
          {!header && top}
          {/* 本体。枠の段組みを変えないように箱を作らない（shell.css の .shell-main は display:contents） */}
          <main ref={mainRef} className="shell-main">
            {header && top}
            {aux && <div className="shell-aux">{aux}</div>}
            {band}
            {panel ? (
              <div className="content">
                {children}
                {inline && panelOpen && (
                  <div className={`pslot${panel.closing ? ' closing' : ''}`} style={{ '--panel-w': `${layout.panelW}px` } as CSSProperties}>
                    {resizeObj && (
                      // 窓の分割のつまみ（WAI-ARIA の window splitter）。ドラッグ・← →（Shift で大きく）・Home（最低幅）・End（上限）
                      <div
                        className="pslot-handle"
                        role="separator"
                        aria-orientation="vertical"
                        aria-label="詳細の幅"
                        aria-valuenow={layout.panelW}
                        aria-valuemin={sizes.panel.compact}
                        aria-valuemax={maxPanelW}
                        tabIndex={0}
                        data-tip="ドラッグで幅を変える"
                        onPointerDown={onHandleDown}
                        onKeyDown={onHandleKey}
                      />
                    )}
                    <section className="panel" aria-label="詳細">{panel.content}</section>
                  </div>
                )}
              </div>
            ) : (
              children
            )}
          </main>
        </div>
      </div>
      <Toaster inert={drawerOpen || (panelOpen && !inline && !peeked)} />
      {panel && !inline && (
        <Drawer
          open={panelOpen}
          closing={panel.closing}
          onClose={panel.pinned ? () => setExpanded(false) : panel.onClose}
          pinned={pinned}
          peek={panel.peek}
          minimized={peeked}
          onExpand={() => (pinned ? setExpanded(true) : setMinimized(false))}
        >
          {panel.content}
        </Drawer>
      )}
    </ShellContext.Provider>
  )
}

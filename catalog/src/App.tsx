import IconBuilding from '@tabler/icons-react/dist/esm/icons/IconBuilding.mjs'
import IconFilter from '@tabler/icons-react/dist/esm/icons/IconFilter.mjs'
import IconPalette from '@tabler/icons-react/dist/esm/icons/IconPalette.mjs'
import { AppShell, Brand, currentTheme, IconBox, IconButton, Popover, SearchSuggest, Segmented, Select, setTheme, SettingsButton, SideNav, toast, useShell, withFade, type Mode, type Skin, type ShellPanel, type SuggestGroup, type Theme } from '@ymasaki/ignite'
import { useEffect, useRef, useState } from 'react'
import { ChartsPage } from './Charts'
import { CodePage } from './Code'
import { ActionsPage, NavigatePage } from './Controls'
import { DataPage, MarksPage } from './Display'
import { FeedbackPage } from './Feedback'
import { FormsPage } from './Forms'
import { HeaderLayoutPage } from './HeaderLayout'
import { MapsPage } from './Maps'
import { ColorPage, MotionPage, ShapePage, TypePage } from './Foundations'
import { pageOf, PAGES } from './nav'
import { OverviewPage } from './Overview'
import { ResponsivePage } from './Responsive'
import { SetupPage } from './Setup'
import { LOGO } from './logo'
import { AboutPanel, DashboardPage, DetailPanel, ListPage, LoginPage, SettingsPage } from './Screens'

const NAV = PAGES.map(({ key, label, icon, group }) => ({ key, label, icon, group }))
// 部品の検索の候補。部品の名前のほかに、標本の見出しとページの名前でも探せる（かな・カタカナの違いは部品が吸収する）
const FIND: SuggestGroup[] = ['基礎', '部品'].map((group) => ({ key: group, label: group, items: PAGES.filter((p) => p.group === group).flatMap((p) => p.specs.flatMap((s) => (s.parts?.length ? s.parts : [s.title]).map((name) => ({ key: `${p.key}/${s.id}/${name}`, title: name, text: `${s.title} ${p.label}`, sub: name === s.title || s.title === p.label ? p.label : `${p.label} · ${s.title}`, lead: <IconBox>{p.icon}</IconBox> })))) }))
const PAGE_VIEWS = { setup: SetupPage, color: ColorPage, type: TypePage, shape: ShapePage, motion: MotionPage, actions: ActionsPage, navigate: NavigatePage, forms: FormsPage, feedback: FeedbackPage, marks: MarksPage, data: DataPage, code: CodePage, charts: ChartsPage, maps: MapsPage, responsive: ResponsivePage }

const read = () => {
  const p = new URLSearchParams(location.search)
  const nav = p.get('nav') ?? ''
  return { nav: pageOf(nav) || nav === 'settings' ? nav : 'overview', open: p.get('open'), spec: p.get('spec'), view: p.get('view') }
}

/** URL を状態の正本にする（監査が URL で画面を開く） */
function useRoute() {
  const [route, setRoute] = useState(read)
  useEffect(() => {
    const on = () => setRoute(read())
    window.addEventListener('popstate', on)
    return () => window.removeEventListener('popstate', on)
  }, [])
  const go = (next: { nav?: string; open?: string | null; spec?: string | null; view?: string }) => {
    const p = new URLSearchParams(location.search)
    if (next.nav) { p.set('nav', next.nav); p.delete('view') }
    if (next.view) p.set('view', next.view)
    if (next.open) p.set('open', next.open)
    else p.delete('open')
    if (next.spec) p.set('spec', next.spec)
    else p.delete('spec')
    history.pushState(null, '', `?${p}`)
    setRoute(read())
  }
  return { ...route, go }
}

/** 詳細の中から主役を変える操作の例（狭い幅では詳細を畳んで結果を見せる） */
function PanelContent({ id, onClose, go }: { id: string; onClose?: () => void; go: (nav: string) => void }) {
  const { revealMain } = useShell()
  return <DetailPanel id={id} onClose={onClose} onShowDashboard={() => { go('dashboard'); revealMain() }} />
}

/** テーマをその場で試す。画面を移らずに、見ている部品の色が変わる */
function ThemePicker({ theme, onChange }: { theme: Theme; onChange: (t: Theme) => void }) {
  const change = (next: Partial<Theme>) => { const t = { ...currentTheme(), ...next }; withFade(() => setTheme(t)); onChange(t) }
  return (
    <Popover trigger={(open, toggle) => <IconButton size="lg" label="テーマを変える" tip="テーマ" aria-expanded={open} onClick={toggle}><IconPalette size={18} stroke={1.8} /></IconButton>}>
      <div className="cat-theme">
        <Segmented fill label="テーマカラー" value={theme.skin} onChange={(skin: Skin) => change({ skin })} options={[{ value: 'red', label: '赤' }, { value: 'blue', label: '青' }, { value: 'green', label: '緑' }]} />
        <Segmented fill label="表示モード" value={theme.mode} onChange={(mode: Mode) => change({ mode })} options={[{ value: 'light', label: 'ライト' }, { value: 'dark', label: 'ダーク' }, { value: 'auto', label: '自動' }]} />
      </div>
    </Popover>
  )
}

// 入力のたびに背後の標本を描き直さない。検索欄のない画面を経由しても下書きは引き継ぐ。
function PartSearch({ draft, go }: { draft: { current: string }; go: ReturnType<typeof useRoute>['go'] }) {
  const [value, setValue] = useState(() => draft.current)
  const change = (next: string) => {
    draft.current = next
    setValue(next)
  }
  return (
    <div className="cat-search">
      <SearchSuggest label="部品を探す" placeholder="部品を探す" shortcut priority={1} value={value} onChange={change} groups={FIND}
        onSelect={(it) => {
          const [nav, spec] = it.key.split('/')
          change('')
          go({ nav, spec })
        }} />
    </div>
  )
}

export function App() {
  const { nav, open, spec, view, go } = useRoute()
  const [collapsed, setCollapsed] = useState(false)
  const draft = useRef('')
  const [company, setCompany] = useState('all')
  // 詳細パネルの幅（境目をドラッグして変える。詳細・コンテンツの最低幅を指定）。設定・バージョン履歴のパネルは窓に合わせた幅のまま
  // 「一覧と詳細」は幅をアプリで持つ制御モード、「常に出す詳細」は幅を枠に任せる非制御モードの例
  const [panelW, setPanelW] = useState<number>()
  const resize = { width: panelW, onChange: setPanelW, min: 320, mainMin: 400 }
  const pinnedResize = { min: 320, mainMin: 400 }
  // テーマはヘッダーのパレットと概要の両方で選べるので、選択の表示をここで 1 つに持つ
  const [theme, setThemeState] = useState(currentTheme)
  const headerTools = nav === 'header'
  const close = () => go({ open: null })
  // 設定の画面では、行から開いたバージョン履歴・ライセンスを詳細パネルに出す
  const about = nav === 'settings' && open ? <AboutPanel id={open} onClose={close} /> : null
  const View = PAGE_VIEWS[nav as keyof typeof PAGE_VIEWS]
  // 常に出す詳細の型: 閉じない詳細パネル（×なし）。何も選んでいなければ先頭を出す
  const pinned = nav === 'pinned'
  const pick = open ?? 'p1'
  const panel: ShellPanel = pinned
    ? { pinned: true, id: pick, resize: pinnedResize, peek: { title: 'プロジェクトの詳細' }, content: <PanelContent id={pick} go={(n) => go({ nav: n })} /> }
    : { open: nav === 'settings' ? !!about : !!open, onClose: close, id: open ?? undefined, resize: nav === 'settings' ? undefined : resize, peek: { title: nav === 'settings' ? 'このアプリについて' : 'プロジェクトの詳細' }, content: nav === 'settings' ? about : open ? <PanelContent id={open} onClose={close} go={(n) => go({ nav: n })} /> : null }
  // グローバルヘッダーの型は枠そのものが違うので、カタログの枠と入れ替える
  if (nav === 'globalheader') return <HeaderLayoutPage view={view} open={open} go={go} detail={open && <PanelContent id={open} onClose={close} go={() => go({ view: 'dashboard' })} />} onExit={() => go({ nav: 'overview' })} />
  return (
    <AppShell
      side={(closeSide, state) => (
        <>
          <Brand mark={LOGO} name="Ignite" small="デザインシステム" onClick={() => go({ nav: 'overview' })} />
          <SideNav items={NAV} current={nav === 'settings' ? null : nav} collapsed={state.collapsed} onSelect={(key) => { go({ nav: key }); closeSide() }} />
          <SettingsButton current={nav === 'settings'} collapsed={state.collapsed} onClick={() => { go({ nav: 'settings' }); closeSide() }} />
        </>
      )}
      collapse={{ collapsed, onChange: setCollapsed }}
      title={headerTools ? 'メンバー検索' : nav === 'settings' ? '設定' : pageOf(nav)?.label}
      titleAfter={headerTools ? <Select label="対象" size="lg" fit value={company} onChange={setCompany} options={[{ value: 'all', label: '対象', lead: <IconBuilding size={16} stroke={1.8} />, meta: '285名' }, { value: 'long', label: '長い名前の対象', meta: '123名' }]} /> : undefined}
      search={headerTools ? undefined : <PartSearch draft={draft} go={go} />}
      tools={headerTools ? <IconButton label="絞り込み" size="lg" onClick={() => toast('絞り込みを開きました')}><IconFilter size={18} stroke={1.8} /></IconButton> : undefined}
      actions={headerTools ? undefined : <ThemePicker theme={theme} onChange={setThemeState} />}
      aux={nav === 'dashboard' ? <DashboardPage.Band /> : undefined}
      panel={panel}
    >
      {nav === 'overview' && <OverviewPage theme={theme} onTheme={setThemeState} onOpen={(key) => go({ nav: key })} />}
      {View && <View key={nav} target={spec} />}
      {(nav === 'list' || headerTools) && <ListPage selected={open} onOpen={(id) => go({ open: id })} />}
      {pinned && <ListPage selected={pick} onOpen={(id) => go({ open: id })} />}
      {nav === 'dashboard' && <DashboardPage />}
      {nav === 'settings' && <SettingsPage detail={open} onOpen={(id) => go({ open: id })} />}
      {/* ログインはアプリでは枠の外に置く画面。カタログでは左メニューを残したまま本体の中に見せる */}
      {nav === 'login' && <LoginPage mark={LOGO} />}
    </AppShell>
  )
}

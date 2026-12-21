// 部品を数百個並べた負荷の見本。scripts/perf/parts.mjs が ?case= で 1 つずつ開いて測る。カタログと配布物には入らない。
import '@ymasaki/ignite/styles.css'
import { Button, Combobox, DatePicker, useReturnFocus, Menu, Select, announce, toast, Toaster, AppShell, AvatarStack, CodeBlock, ScrollMap, StackTimeline, Canvas, Collapse, ColumnChart, DataTable, Kpi, KpiBand, LineChart, RollingNumber, SideNav, Skeleton, ScatterChart, TreeCard, TreeChart, WaveText, type TreeItem } from '@ymasaki/ignite'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'

declare global {
  interface Window {
    /** 測定の側から見本の値を進める */
    perfStep?: () => void
    /** 描き直しや名前の読み出しを数える */
    perfRenders: number
  }
}
window.perfRenders = 0

/** 測定の側から進められる回数 */
function useStep(): number {
  const [n, setN] = useState(0)
  window.perfStep = () => setN((v) => v + 1)
  return n
}

const range = (n: number) => Array.from({ length: n }, (_, i) => i)

/** 400 個の回る数字。進めると全部の値が変わる */
function Rolling() {
  const step = useStep()
  return <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>{range(400).map((i) => <span key={i} className="num"><RollingNumber value={1000 + ((i * 37 + step * 111) % 9000)} /></span>)}</div>
}

interface Node extends TreeItem { name: string; children?: Node[] }
/** 6 列 × 5 組 × 9 件（307 節）のツリー。積んだ子はすべて開く */
const TREE: Node = { id: 'root', name: '全体', children: range(6).map((c) => ({ id: `c${c}`, name: `列 ${c + 1}`, children: range(5).map((g) => ({ id: `c${c}g${g}`, name: `組 ${g + 1}`, children: range(9).map((k) => ({ id: `c${c}g${g}k${k}`, name: `項目 ${k + 1}` })) })) })) }
const TREE_OPEN = TREE.children!.flatMap((c) => [c.id, ...c.children!.map((g) => g.id)])

/** 最長の列を開閉すると、動きの途中も図全体の高さが変わる。見本を選んだときだけ872節を作る。 */
function Branch() {
  const [root] = useState<Node>(() => ({
    id: 'root', name: '全体', children: range(4).map(c => ({
      id: 'c' + c, name: '列' + c, children: range(c ? 12 : 15).map(g => ({
        id: `c${c}g${g}`, name: '組' + g,
        children: range(16).map(i => ({ id: `c${c}g${g}i${i}`, name: '項目' + i })),
      })),
    })),
  }))
  const open = root.children!.flatMap(c => [c.id, ...c.children!.map(g => g.id)])
  return (
    <div style={{ height: 700 }}>
      <Canvas label="長い列のツリー">
        <TreeChart<Node> root={root} defaultOpen={open} render={(n, state) => <TreeCard title={n.name} name={n.name} sub="担当なし" meta={n.children?.length} state={state} />} />
      </Canvas>
    </div>
  )
}

function Tree() {
  const step = useStep()
  return (
    <div style={{ height: '100vh' }}>
      <Canvas label="負荷のツリー">
        <TreeChart<Node> root={TREE} defaultOpen={TREE_OPEN} selected={`c0g0k${step % 9}`} render={(n, state) => <TreeCard title={n.name} name={n.name} sub="担当なし" meta={n.children?.length} state={state} />} />
      </Canvas>
    </div>
  )
}

/** 300 個の開いた Collapse */
function Collapses() {
  return <div>{range(300).map((i) => <Collapse key={i} open><p style={{ margin: 0 }}>出し入れする中身 {i}</p></Collapse>)}</div>
}

/** 600 行・3 階層の表。階層の見出しを積む */
const DEPTHS = range(600).map((i) => (i % 60 === 0 ? 0 : i % 10 === 0 ? 1 : 2))
function Table() {
  return (
    <div style={{ height: 600 }}>
      <DataTable label="負荷の表" stickyHead depths={DEPTHS} columns={['名前', '担当', '作業', '期限']} rows={DEPTHS.map((d, i) => [{ content: `${'作業'.repeat(d + 1)} ${i}` }, { content: '佐藤 葵' }, { content: i % 13 }, { content: '11/30' }])} />
    </div>
  )
}

/** 表の中身を進めるたびに差し替える（スクロールできる枠の確かめ直しの負荷） */
function Mutating() {
  const step = useStep()
  return <DataTable label="差し替わる表" columns={['名前', '値']} rows={range(40).map((i) => [{ content: `行 ${i}` }, { content: (i * 7 + step) % 100 }])} />
}

/** 折れ線と縦棒を 30 枚ずつ */
function Charts() {
  const labels = range(12).map((i) => `${i + 1}月`)
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 12 }}>
      {range(30).map((i) => <div key={`l${i}`}><LineChart xLabels={labels} series={[{ label: '利用者', values: labels.map((_, k) => 20 + ((k * 7 + i * 3) % 40)) }]} /></div>)}
      {range(30).map((i) => <div key={`c${i}`}><ColumnChart labels={labels} series={[{ label: '件数', values: labels.map((_, k) => 5 + ((k * 5 + i) % 30)) }]} /></div>)}
    </div>
  )
}

/** 読み込み中の形を 30 個（何もしない間の負荷） */
function Skeletons() {
  return <div style={{ display: 'grid', gridTemplateColumns: 'repeat(5, minmax(0, 1fr))', gap: 12 }}>{range(30).map((i) => <Skeleton key={i} />)}</div>
}

/** 待ちの文を 10 個（何もしない間の負荷） */
function Waves() {
  return <div style={{ display: 'grid', gap: 12 }}>{range(10).map((i) => <WaveText key={i}>読み込んでいます</WaveText>)}</div>
}

function Counted({ children }: { children: ReactNode }) {
  window.perfRenders++
  return <>{children}</>
}
const NAV = range(24).map((i) => ({ key: `n${i}`, label: `画面 ${i + 1}`, icon: <span aria-hidden="true">●</span> }))
const KPIS = [{ key: 'all', items: range(6).map((i) => <Kpi key={i} icon={<span>●</span>} label={`指標 ${i + 1}`} value={1200 + i * 37} />) }]
/** アプリの枠。窓の幅を 1px ずつ変えたときに、左メニューの中身が描き直される回数を数える */
function Shell() {
  return (
    <AppShell title="負荷の枠" collapse={{ collapsed: false, onChange: () => undefined }} aux={<KpiBand groups={KPIS} />} side={(_close, state) => <Counted><SideNav items={NAV} current="n0" collapsed={state.collapsed} onSelect={() => undefined} /></Counted>}>
      <div style={{ padding: 16 }}>{range(40).map((i) => <p key={i}>内容 {i}</p>)}</div>
    </AppShell>
  )
}

// 幅変更と繰り返す画面遷移で、測定用の写しと保持される DOM の増え方を見る。
function Band({ count }: { count: number }) {
  const step = useStep()
  if (step % 2) return null
  const groups = range(count).map((i) => ({
    key: String(i),
    summary: <Kpi key={`s${i}`} label={`合計 ${i}`} value={i} icon="●" />,
    items: range(3).map((j) => <Kpi key={`${i}-${j}`} label={`項目 ${i}-${j}`} value={i + j} icon="●" />),
  }))
  return <KpiBand groups={groups} />
}

// 幅が決まる前後の描画回数。幅に収まらない顔が何個描かれるかも測る。
function Faces() {
  const people = range(2000).map(i => ({ id: String(i) }))
  return <div style={{ width: 240 }}><AvatarStack items={people} activeId="1999" fit tip={p => p.id}
    render={p => { window.perfRenders++; return <span>{p.id}</span> }} /></div>
}

function Marks() {
  const ref = useRef<HTMLDivElement>(null)
  const marks = range(2000).map(i => ({ at: i * 10, label: String(i), value: i % 7 + 1 }))
  return <>
    <div ref={ref} style={{ overflow: 'auto' }}><div style={{ width: 20000, height: 100 }} /></div>
    <ScrollMap label="目盛り" target={ref} marks={marks} />
  </>
}

function CodeSample() {
  const [source] = useState(() => range(300).map(i => `const 名前${i} = format("表示 ${i}", ${i}); // 色分け`).join('\n'))
  const step = useStep()
  return <CodeBlock code={source} title={String(step)} language="ts" maxLines={20} />
}

function Columns() {
  const labels = range(100).map(String)
  const step = useStep()
  return <ColumnChart labels={labels} series={[{ label: '件数', values: labels.map((_, i) => (i * 7 + step * 23) % 100) }]} />
}

function Scatter() {
  const points = range(2000).map(i => ({ label: `点${i}`, x: (i * 41 + 27) % 181, y: (i * 83 + 33) % 197, size: (i * 71) % 110 }))
  return <div style={{ margin: '39.5px 0 10px 42.3px', maxWidth: 1180 }}>
    <ScatterChart points={points} xLabel="横" yLabel="縦" height={650} />
  </div>
}

function Timeline() {
  const periods = range(20).map(i => ({ key: String(i), label: String(i), items: range(20).map(j => String(i * 20 + j)) }))
  return <div style={{ height: 400 }}><StackTimeline periods={periods} label="年表" itemKey={String} itemLabel={String}
    renderItem={id => { window.perfRenders++; return id }} /></div>
}

// 表示幅が変わっても、系列名を点数分読み直さないかを数える。
function Series() {
  const labels = range(720).map(String)
  const series = [3, 7].map(k => ({
    get label() { window.perfRenders++; return '系列' + k },
    values: labels.map((_, i) => i * k % 101),
  }))
  return <>
    <LineChart xLabels={labels} series={series} area />
    <ColumnChart labels={labels} series={series} />
  </>
}

// フォームを残したまま一覧だけ閉じる。親の描き直しを挟んでも移動中の項目にフォーカスが残るかも確かめる。
function Choices({ menu = false }: { menu?: boolean }) {
  const label = '一覧' + useStep()
  return menu
    ? <Menu label={label} items={range(100).map(i => ({ key: String(i), label: '項目' + i, onSelect: () => {} }))} />
    : <Select label={label} value="0" options={range(1000).map(i => ({ value: String(i), label: '項目' + i }))} onChange={() => {}} />
}

function Focus() {
  const active = useStep() === 1
  const opened = useRef<HTMLButtonElement>(null)
  useReturnFocus(active)
  // 戻り先を記憶してから内側へ移す。計測側は移動したのを確かめて閉じる。
  useEffect(() => { if (active) opened.current?.focus() }, [active])
  return active ? <button ref={opened} data-active="">閉じる</button> : null
}

function Release() {
  window.perfStep = () => {
    if (document.querySelector('dialog[open]')) announce('保存しました')
    else toast('変更あり', { duration: null })
  }
  return <Toaster />
}

// 同じ並びのまま強調だけを動かす。縮図の有無で座標の計測回数を比べる。
function Scene({ map }: { map: boolean }) {
  const step = useStep()
  return <div style={{ height: 700 }}><Canvas label="図" minimap={map}>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(25, 80px)', gap: 4 }}>
      {range(2000).map(i => <div key={i} data-node={'n' + i} data-on={i === step ? '' : undefined}
        data-parent={i > 0 ? 'n' + (i - 1) : undefined} style={{ height: 28 }}>{i}</div>)}
    </div>
  </Canvas></div>
}

function Grid() {
  const step = useStep()
  const depths = range(2000).map(i => i % 60 === 0 ? 0 : i % 10 === 0 ? 1 : 2)
  return <div style={{ height: 600 }}>
    <DataTable label="大きい表" stickyHead depths={depths} columns={['名前', '値']}
      rows={depths.map((d, i) => [{ content: '深さ ' + d + ' / ' + i }, { content: i === step ? '選択' : i }])} />
  </div>
}

function Combo({ count }: { count: number }) {
  const [value, setValue] = useState<string | null>('0')
  const [options] = useState(() => range(count).map(i => ({
    value: String(i),
    get label() { window.perfRenders++; return 'プロジェクト' + i },
    meta: String(i % 9),
  })))
  return <div style={{ width: 320 }}><Combobox label="候補" value={value} onChange={setValue} options={options} /></div>
}

function Day() {
  const [value, setValue] = useState<string | null>('2026-01-04')
  return <DatePicker label="日付" value={value} today="2026-01-04" onChange={setValue} />
}

// 1 行を選ぶたびに、行の数だけ描き直すかを見る。中身の行は画面の外から渡す固定の値。
const PICK_KEYS = range(1000).map(String)
const PICK_ROWS = PICK_KEYS.map(k => [{ content: '名前 ' + k }, { content: '担当' }, { content: Number(k) % 7 }, { content: '11/30' }])
function Pick() {
  const [picked, setPicked] = useState<string[]>([])
  return <div style={{ height: 600 }}><DataTable label="選ぶ表" stickyHead columns={['名前', '担当', '件数', '期限']} rows={PICK_ROWS} rowKeys={PICK_KEYS} selected={picked} onSelect={setPicked} /></div>
}

// 修飾キーを押すたびに、ショートカット付きのボタンが描き直す量を見る。
function Keys() {
  return <div>{range(200).map(i => <Button key={i} shortcut="mod+s" onClick={() => {}}>{`保存 ${i}`}</Button>)}</div>
}

const CASES: Record<string, () => ReactNode> = {
  day: Day, small: () => <Combo count={40} />, combo: () => <Combo count={1000} />,
  select: () => <Choices />, menu: () => <Choices menu />, focus: Focus,
  scene: () => <Scene map />, plain: () => <Scene map={false} />, grid: Grid,
  branch: Branch, narrow: Branch,
  live: Release, toast: Release, series: Series, faces: Faces, marks: Marks,
  code: CodeSample, columns: Columns, scatter: Scatter, timeline: Timeline,
  kpi: () => <Band count={2} />, kpi8: () => <Band count={8} />,
  pick: Pick, keys: Keys,
  rolling: Rolling, tree: Tree, collapse: Collapses, table: Table, mutating: Mutating,
  charts: Charts, skeleton: Skeletons, wave: Waves, shell: Shell,
}
const params = new URLSearchParams(location.search)
const Case = CASES[params.get('case') ?? '']
const many = params.get('many')
const root = createRoot(document.getElementById('root')!)
if (many) void import('./many').then(({ Many }) => root.render(<Many name={many} />))
else root.render(Case ? <Case /> : <p>?case= に {Object.keys(CASES).join(' / ')} を指定します</p>)

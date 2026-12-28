// 同じ部品を多数並べた負荷の見本。scripts/perf/many.mjs が ?many=部品名 で 1 つずつ開いて測る。
// 部品を足したら MANY にも足す。
import { Accordion, AnimatedList, Appear, Avatar, AvatarGroup, AvatarStack, Badge, BarList, BellIcon, BoxPlot, Button, CampfireButton, Canvas, Checkbox, Chip, Chronicle, CodeBlock, Collapse, CollapseInline, ColumnChart, Combobox, CopyText, Crumbs, DangerRow, DangerZone, DataTable, DatePicker, Delta, EntityRow, Expandable, FileDrop, FitBar, FormField, Funnel, Gauge, HeartButton, HeatMap, Highlight, IconBox, IconButton, KeyCaps, KeyValues, Kpi, KpiBand, LineChart, LoginForm, MarkPicker, Menu, MonthStepper, Notice, NotificationBell, NumberField, OtpField, Pagination, PanelBody, PanelFrame, PanelHeader, PasswordField, PasswordStrength, PieChart, Popover, ProgressBar, Prose, ProviderLogo, RadarChart, RadioGroup, RollingNumber, RollingWord, ScatterChart, ScrollMap, Scrubber, SearchField, SearchSuggest, Section, Segmented, Select, SettingRow, SideNav, Skeleton, Sparkline, Spinner, StackColumns, StackTimeline, StarButton, Stat, Stepper, Steps, SubHeading, Switch, Tabs, Tag, TextArea, TextField, TileMap, TipGroup, TreeCard, TreeChart, TreePill, TwoFactorForm, Waterfall, WaveText, type TreeItem } from '@ymasaki/ignite'
import { useRef, useState, type ReactNode } from 'react'

const no = () => undefined
const range = (n: number) => Array.from({ length: n }, (_, i) => i)
const ic = <span aria-hidden="true">●</span>
const LABELS = range(12).map((i) => `${i + 1}月`)
const vals = (i: number, n = 12) => range(n).map((k) => 5 + ((k * 7 + i * 3) % 40))
const OPTS = range(5).map((i) => ({ value: `v${i}`, label: `選択肢 ${i}`, count: i, meta: i }))
const MONTHS = ['2026-01', '2026-02', '2026-03']
const NAV = range(6).map((i) => ({ key: `n${i}`, label: `画面 ${i}`, icon: ic }))
const PEOPLE = range(6).map((i) => ({ id: `p${i}` }))
const TREE: TreeItem = { id: 'r', children: range(3).map((i) => ({ id: `c${i}` })) }
const PERIODS = range(4).map((k) => ({ key: `${k}`, label: `${k}`, items: [`a${k}`, `b${k}`] }))
const SPANS = [{ key: 'a', row: 0, from: 1900, to: 1950, label: '期間' }]

function Marks({ i }: { i: number }) {
  const ref = useRef<HTMLDivElement>(null)
  return <><div ref={ref} style={{ overflow: 'auto' }}><div style={{ width: 2000, height: 10 }} /></div><ScrollMap label={`目盛り ${i}`} target={ref} marks={[{ at: 0, label: '0' }, { at: 900, label: '9' }]} /></>
}

/** 部品名 → i 番目の見本。親の描き直しでは、実際のアプリと同じように引数を作り直して渡す */
export const MANY: Record<string, (i: number, step: number) => ReactNode> = {
  Accordion: (i) => <Accordion items={range(3).map((k) => ({ key: `${k}`, title: `見出し ${i}-${k}`, children: '中身' }))} defaultOpen={['0']} />,
  AnimatedList: () => <AnimatedList items={range(5)} keyOf={String}>{(x) => <span>{x}</span>}</AnimatedList>,
  Appear: (i) => <Appear>中身 {i}</Appear>,
  Avatar: () => <Avatar initial="佐" />,
  AvatarGroup: () => <AvatarGroup items={range(6).map((k) => ({ key: `${k}`, initial: '佐', tip: `人 ${k}` }))} max={4} label="担当" />,
  AvatarStack: () => <AvatarStack items={PEOPLE} fit tip={(p) => p.id} render={(p) => <span>{p.id}</span>} />,
  Badge: (i) => <Badge count={i} />,
  BarList: (i) => <BarList items={range(5).map((k) => ({ label: `項目 ${k}`, value: k + i }))} />,
  BellIcon: () => <BellIcon />,
  BoxPlot: () => <BoxPlot items={range(4).map((k) => ({ label: `群 ${k}`, min: 1, q1: 2, median: 3 + k, q3: 8, max: 12 }))} />,
  Button: (i) => <Button icon={ic} onClick={no}>操作 {i}</Button>,
  'Button（shortcut）': (i) => <Button shortcut="mod+s" onClick={no}>保存 {i}</Button>,
  CampfireButton: () => <CampfireButton pressed={false} onChange={no} />,
  Canvas: (i) => <div style={{ height: 200 }}><Canvas label={`図 ${i}`}><div data-node="a">節</div></Canvas></div>,
  Checkbox: (i) => <Checkbox checked={i % 2 === 0} onChange={no} label={`項目 ${i}`} />,
  Chip: (i) => <Chip removeLabel="外す" removeTip="外す" onRemove={no}>条件 {i}</Chip>,
  Chronicle: () => <Chronicle from={1900} to={2000} rows={2} spans={SPANS} label="年表" />,
  CodeBlock: () => <CodeBlock code={'const a = 1\nconst b = "二"'} language="ts" title="例" />,
  Collapse: (i) => <Collapse open><p>中身 {i}</p></Collapse>,
  CollapseInline: (i) => <CollapseInline open><span>中身 {i}</span></CollapseInline>,
  ColumnChart: (i) => <ColumnChart labels={LABELS} series={[{ label: '件数', values: vals(i) }]} />,
  Combobox: (i) => <Combobox label={`候補 ${i}`} value="v1" onChange={no} options={OPTS} />,
  CopyText: (i) => <CopyText text={`a${i}@example.com`} label="メール" />,
  Crumbs: () => <Crumbs items={['全体', '部', '課']} label={(x) => x} onPick={no} />,
  DangerZone: () => <DangerZone><DangerRow label="削除"><Button variant="danger">削除</Button></DangerRow></DangerZone>,
  DataTable: (i) => <DataTable label={`表 ${i}`} columns={['名前', '値']} rows={range(5).map((k) => [{ content: `行 ${k}` }, { content: k }])} />,
  DatePicker: (i) => <DatePicker label={`日付 ${i}`} value="2026-01-04" today="2026-01-04" onChange={no} />,
  Delta: (i) => <Delta value={i - 50} />,
  EntityRow: (i) => <EntityRow lead={ic} title={`行 ${i}`} sub="補足" onClick={no} />,
  Expandable: (i) => <Expandable lines={2}>{`長い文 ${i}。`.repeat(60)}</Expandable>,
  FileDrop: (i) => <FileDrop label={`ファイル ${i}`} onFiles={no} />,
  FitBar: () => <FitBar steps={['full', 'short']}>{(s) => <span>{s === 'full' ? '長い長い長いラベル' : '短い'}</span>}</FitBar>,
  FormField: (i) => <FormField label={`欄 ${i}`} hint="補足"><TextField value="" onChange={no} /></FormField>,
  Funnel: () => <Funnel steps={range(4).map((k) => ({ label: `手順 ${k}`, value: 100 - k * 20 }))} ofPrev="前から" ofFirst="全体から" />,
  Gauge: (i) => <Gauge label="達成率" value={i % 100} />,
  HeartButton: (i) => <HeartButton pressed={i % 2 === 0} onChange={no} count={i} />,
  HeatMap: () => <HeatMap rows={['月', '火', '水']} cols={LABELS} values={range(3).map((r) => vals(r))} />,
  Highlight: (i) => <Highlight text={`検索の対象 ${i}`} q="対象" />,
  IconBox: () => <IconBox>{ic}</IconBox>,
  IconButton: () => <IconButton label="閉じる" onClick={no}>{ic}</IconButton>,
  KeyCaps: () => <KeyCaps shortcut="mod+shift+k" />,
  KeyValues: (i) => <KeyValues rows={[['名前', `値 ${i}`], ['日付', '1/4']]} />,
  Kpi: (i) => <Kpi icon={ic} label={`指標 ${i}`} value={1200 + i} />,
  KpiBand: () => <KpiBand groups={[{ key: 'a', items: range(4).map((k) => <Kpi key={k} icon={ic} label={`指標 ${k}`} value={k} />) }]} />,
  LineChart: (i) => <LineChart xLabels={LABELS} series={[{ label: '件数', values: vals(i) }]} />,
  LoginForm: () => <LoginForm onSubmit={no} />,
  MarkPicker: () => <MarkPicker value={1} onChange={no} label="色" />,
  Menu: (i) => <Menu label={`操作 ${i}`} items={range(4).map((k) => ({ key: `${k}`, label: `項目 ${k}`, onSelect: no }))} />,
  MonthStepper: () => <MonthStepper value="2026-02" months={MONTHS} onChange={no} />,
  Notice: (i) => <Notice>注意 {i}</Notice>,
  NotificationBell: (i) => <NotificationBell count={i} onClick={no} />,
  NumberField: (i) => <NumberField label={`数 ${i}`} value={i} onChange={no} />,
  OtpField: (i) => <OtpField label={`コード ${i}`} value="12" onChange={no} />,
  Pagination: () => <Pagination page={3} count={20} onChange={no} />,
  Panel: (i) => <div className="panel" style={{ height: 200, overflow: 'auto' }}><PanelFrame><PanelHeader visual={ic} smallVisual={ic} title={`名前 ${i}`} onClose={no} /><PanelBody>本文</PanelBody></PanelFrame></div>,
  PasswordField: (i) => <PasswordField label={`合言葉 ${i}`} value="" onChange={no} />,
  PasswordStrength: () => <PasswordStrength value="abcDEF123" />,
  PieChart: (i) => <PieChart items={range(4).map((k) => ({ label: `項目 ${k}`, value: k + 1 + i }))} donut />,
  Popover: () => <Popover trigger={(_o, toggle) => <button type="button" onClick={toggle}>開く</button>}>中身</Popover>,
  ProgressBar: (i) => <ProgressBar value={i} label="進み具合" showValue />,
  Prose: (i) => <Prose>{`本文 ${i}`}</Prose>,
  ProviderLogo: () => <ProviderLogo provider="google" />,
  RadarChart: (i) => <RadarChart axes={LABELS.slice(0, 5)} series={[{ label: '値', values: vals(i, 5) }]} />,
  RadioGroup: (i) => <RadioGroup label={`選ぶ ${i}`} value="v1" options={OPTS} onChange={no} />,
  RollingNumber: (i) => <RollingNumber value={1000 + i} />,
  RollingWord: () => <RollingWord>表示</RollingWord>,
  ScatterChart: (i) => <ScatterChart xLabel="横" yLabel="縦" points={range(10).map((k) => ({ label: `点 ${k}`, x: k, y: (k * 7 + i) % 10 }))} />,
  ScrollMap: (i) => <Marks i={i} />,
  Scrubber: (i) => <Scrubber label={`量 ${i}`} value={i % 100} onChange={no} />,
  SearchField: (i) => <SearchField label={`探す ${i}`} value="" placeholder="名前で絞り込み" onChange={no} />,
  SearchSuggest: (i) => <SearchSuggest label={`探す ${i}`} value="" placeholder="名前" onChange={no} onSelect={no} groups={[{ key: 'g', label: '人', items: [{ key: 'a', title: '佐藤' }] }]} />,
  Section: (i) => <Section title={`見出し ${i}`} count={3}>中身</Section>,
  Segmented: (i) => <Segmented label={`表示 ${i}`} value="v1" options={OPTS} onChange={no} />,
  Select: (i) => <Select label={`並び順 ${i}`} value="v1" options={OPTS} onChange={no} />,
  'Select（fit）': (i) => <Select fit label={`並び順 ${i}`} value="v1" options={OPTS} onChange={no} />,
  SettingRow: (i) => <SettingRow label={`設定 ${i}`} note="補足"><Switch label="使う" hideLabel checked onChange={no} /></SettingRow>,
  SideNav: () => <SideNav items={NAV} current="n0" onSelect={no} />,
  Skeleton: () => <Skeleton />,
  Sparkline: (i) => <Sparkline label="推移" values={vals(i)} />,
  Spinner: () => <Spinner />,
  StackColumns: (i) => <StackColumns labels={LABELS} stacks={[{ label: '新規', values: vals(i) }, { label: '継続', values: vals(i + 1) }]} />,
  StackTimeline: () => <div style={{ height: 160 }}><StackTimeline periods={PERIODS} label="年表" itemKey={String} itemLabel={String} renderItem={(x) => x} /></div>,
  StarButton: (i) => <StarButton pressed={i % 2 === 0} onChange={no} />,
  Stat: (i) => <Stat label="合計" value={i} />,
  Stepper: () => <Stepper label="月" prevLabel="前" nextLabel="次" value="v1" options={OPTS} onChange={no} />,
  Steps: () => <Steps steps={['入力', '確認', '完了']} current={1} label="進み具合" />,
  SubHeading: (i) => <SubHeading count={i}>小見出し</SubHeading>,
  Switch: (i) => <Switch label={`使う ${i}`} checked={i % 2 === 0} onChange={no} />,
  Tabs: (i) => <Tabs label={`タブ ${i}`} value="v1" tabs={OPTS} onChange={no} />,
  Tag: (i) => <Tag>状態 {i}</Tag>,
  TextArea: (i) => <TextArea label={`本文 ${i}`} value={'一行目\n二行目'} onChange={no} />,
  TextField: (i) => <TextField label={`欄 ${i}`} value="" onChange={no} />,
  TileMap: () => <TileMap label="内訳" items={range(6).map((k) => ({ key: `${k}`, label: `項目 ${k}`, size: k + 1, value: `${k + 1}`, ratio: k / 6 }))} />,
  TipGroup: (i) => <TipGroup label={`まとまり ${i}`}><IconButton label="写す">{ic}</IconButton><IconButton label="消す">{ic}</IconButton></TipGroup>,
  TreeChart: () => <TreeChart root={TREE} defaultOpen={['r']} render={(n, state) => <TreeCard title={n.id} name={n.id} state={state} />} />,
  TreePill: (i) => <TreePill title={`項目 ${i}`} />,
  TwoFactorForm: () => <TwoFactorForm onSubmit={no} />,
  Waterfall: () => <Waterfall start={{ label: '期初', value: 100 }} steps={[{ label: '増', value: 20 }, { label: '減', value: -10 }]} total="期末" />,
  WaveText: () => <WaveText>読み込んでいます</WaveText>,
}

declare global {
  interface Window {
    /** 並べる個数を変える */
    perfCount?: (n: number) => void
    perfParts?: string[]
  }
}
// サーバー描画の計測（node-jobs.tsx）からも同じ見本を読む
if (typeof window !== 'undefined') window.perfParts = Object.keys(MANY)

/** 個数を外から変えられる入れ物。最初は 0 個で、ページを開く費用と部品の費用を分ける */
export function Many({ name }: { name: string }) {
  const [n, setN] = useState(0)
  const [step, setStep] = useState(0)
  window.perfCount = setN
  window.perfStep = () => setStep((v) => v + 1)
  const part = MANY[name]
  return <>{range(n).map((i) => <div key={i} data-many="">{part(i, step)}</div>)}</>
}

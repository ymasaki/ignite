// まとまり（Section・SettingGroup）の見出しの線から中身までの余白を測る見本。部品を 1 つずつ、枠の最初の中身として置く。
// 部品を足したら PARTS に 1 行足す（parts.e2e.ts の「まとまりの余白」が、上の余白と左端を全部品で比べる）
import { Accordion, AvatarGroup, BarList, Button, Checkbox, Chip, CodeBlock, Combobox, CopyText, Crumbs, DangerRow, DangerZone, DataTable, DatePicker, EmptyState, EntityRow, Expandable, FileDrop, FormField, KeyValues, LineChart, LinkButton, MonthStepper, Notice, NumberField, OtpField, Pagination, PasswordField, ProgressBar, Prose, RadioGroup, Scrubber, SearchField, Section, Segmented, Select, SettingBody, SettingGroup, SettingRow, Skeleton, Spinner, Stat, Steps, SubHeading, Switch, Tabs, Tag, TextArea, TextField } from '@ymasaki/ignite'
import type { ReactNode } from 'react'
import { createRoot } from 'react-dom/client'

const no = () => undefined
const options = [{ value: 'a', label: '申請制' }, { value: 'b', label: '全面許可' }]
const row = <EntityRow lead={null} title="佐藤 葵" sub="編集者" />

export const PARTS: Record<string, ReactNode> = {
  Accordion: <Accordion items={[{ key: 'a', title: '見出し', children: '本文' }, { key: 'b', title: '見出し', children: '本文' }]} />,
  AvatarGroup: <AvatarGroup label="担当" items={[{ key: 'a', initial: '佐', tip: '佐藤 葵' }]} />,
  BarList: <BarList items={[{ label: '設計', value: 3 }]} />,
  Button: <Button onClick={no}>追加</Button>,
  Checkbox: <Checkbox checked label="知らせる" onChange={no} />,
  Chip: <Chip removeLabel="外す" removeTip="外す" onRemove={no}>設計</Chip>,
  CodeBlock: <CodeBlock code="npm test" />,
  Combobox: <Combobox label="担当" value="a" options={options} onChange={no} />,
  CopyText: <CopyText text="ign-0121" label="番号" />,
  Crumbs: <Crumbs items={['本社']} label={(x) => x} onPick={no} />,
  DangerZone: <DangerZone><DangerRow label="削除"><Button onClick={no}>削除する</Button></DangerRow></DangerZone>,
  DataTable: <DataTable label="表" columns={[{ label: '名前' }, { label: '数' }]} rows={[[{ content: '設計' }, { content: '3' }]]} />,
  DatePicker: <DatePicker label="日付" value={null} onChange={no} />,
  EmptyState: <EmptyState>まだ誰もいません</EmptyState>,
  EntityRow: row,
  Expandable: <Expandable><Prose>本文</Prose></Expandable>,
  包んだEmptyState: <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}><EmptyState>まだ誰もいません</EmptyState><Button onClick={no}>追加</Button></div>,
  包んだEntityRow: <div>{row}{row}</div>,
  包んだSubHeading: <div><SubHeading>メモ</SubHeading>{row}</div>,
  FileDrop: <FileDrop label="ファイル" onFiles={no} />,
  FormField: <FormField label="名前"><TextField value="" onChange={no} /></FormField>,
  KeyValues: <KeyValues rows={[['担当', '佐藤 葵']]} />,
  LineChart: <LineChart series={[{ label: '件数', values: [1, 2, 3] }]} />,
  LinkButton: <LinkButton onClick={no}>すべて見る</LinkButton>,
  MonthStepper: <MonthStepper value="2026-12" months={['2026-11', '2026-12']} onChange={no} />,
  Notice: <Notice>通信が切れています</Notice>,
  NumberField: <NumberField label="数" value={1} onChange={no} />,
  OtpField: <OtpField label="番号" value="" onChange={no} />,
  Pagination: <Pagination page={1} count={5} onChange={no} />,
  PasswordField: <PasswordField label="合言葉" value="" onChange={no} />,
  ProgressBar: <ProgressBar label="進み" value={40} />,
  Prose: <Prose>本文</Prose>,
  RadioGroup: <RadioGroup label="方針" value="a" options={options} onChange={no} />,
  Scrubber: <Scrubber label="量" value={40} onChange={no} />,
  SearchField: <SearchField label="検索" placeholder="検索" value="" onChange={no} />,
  Segmented: <Segmented label="表示" value="a" options={options} onChange={no} />,
  Select: <Select label="対象" value="a" options={options} onChange={no} />,
  Skeleton: <Skeleton heading={false} />,
  Spinner: <Spinner />,
  Stat: <Stat label="件数" value={3} />,
  Steps: <Steps label="手順" steps={['入力', '確認']} current={0} />,
  SubHeading: <SubHeading>メモ</SubHeading>,
  Switch: <Switch checked label="知らせる" onChange={no} />,
  Tabs: <Tabs label="表示" value="a" tabs={options} onChange={no} />,
  Tag: <Tag>設計</Tag>,
  TextArea: <TextArea label="メモ" value="" onChange={no} />,
  TextField: <TextField label="名前" value="" onChange={no} />,
}

const FRAMES: Record<string, (part: ReactNode) => ReactNode> = {
  section: (p) => <Section title="見出し">{p}</Section>,
  body: (p) => <SettingGroup title="見出し"><SettingBody>{p}</SettingBody></SettingGroup>,
  group: (p) => <SettingGroup title="見出し">{p}</SettingGroup>,
}

/** 部品 × 枠を全部描く。data-part・data-frame で引く */
export function mountSectionParts() {
  document.getElementById('root')!.style.display = 'none'
  document.documentElement.style.overflow = document.body.style.overflow = 'auto'
  const host = document.createElement('div')
  host.id = 'fx'
  host.style.padding = '24px'
  document.body.append(host)
  createRoot(host).render(
    <>
      {Object.entries(FRAMES).map(([frame, wrap]) => Object.entries(PARTS).map(([part, node]) => (
        <div key={frame + part} data-frame={frame} data-part={part} style={{ width: 480, display: 'flow-root', marginBottom: 24 }}>{wrap(node)}</div>
      )))}
      <div data-frame="group" data-part="SettingRow" style={{ width: 480 }}><SettingGroup title="見出し"><SettingRow label="名前">値</SettingRow></SettingGroup></div>
    </>,
  )
}

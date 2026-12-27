// 操作テスト専用の見本。カタログの実例では作れない条件（あとから増える件数・フォームの中の欄など）を、
// 監査サーバー（Vite）が配るこのファイルをテストがページへ読み込んで描く。カタログの画面とビルドには入らない。
import { Accordion, AppShell, Avatar, AvatarStack, Board, Brand, Dialog, EntityRow, Expandable, FormField, NotificationBell, NumberField, Pagination, PasswordField, Popover, SearchSuggest, Select, TextArea, TextField } from '@ymasaki/ignite'
import { useEffect, useState, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'

declare global {
  interface Window {
    /** テストから見本の状態を変える入口 */
    fx?: (v: string) => void
  }
}

/** テストから値を差し替えられる状態 */
function useFx(initial: string): string {
  const [v, setV] = useState(initial)
  useEffect(() => {
    window.fx = setV
    return () => { delete window.fx }
  }, [])
  return v
}

/** 件数をあとから読み込む一覧のページ送り（最初は 1 ページ） */
function PaginationFx() {
  const count = Number(useFx('1'))
  return <Pagination page={1} count={count} onChange={() => undefined} />
}

/** フォームの中の数の欄。送信したときの値を出す */
function NumberFx() {
  const [value, setValue] = useState<number | null>(1)
  const [sent, setSent] = useState('')
  return (
    <form onSubmit={(e) => { e.preventDefault(); setSent(String(value)) }}>
      <FormField label="数"><NumberField value={value} onChange={setValue} /></FormField>
      <button type="submit">送信</button>
      <output data-sent>{sent}</output>
    </form>
  )
}

/** 短い名前と、同じ幅の長い名前 2 つ */
function SelectFx() {
  const value = useFx('a')
  return <Select label="対象" value={value} onChange={() => undefined} options={[{ value: 'a', label: '短' }, { value: 'b', label: '長い名前の選択肢その一' }, { value: 'c', label: '長い名前の選択肢その二' }]} />
}

/** 中に動きのある要素を持つ本文 */
function ExpandFx() {
  return (
    <div style={{ width: 320 }}>
      <Expandable lines={2}>
        <p>{'開閉する本文の見本。'.repeat(20)}<span data-inner>語</span></p>
      </Expandable>
    </div>
  )
}

/** 初めから開いたまとまりの中の、畳んだ長い本文 */
function NestedExpandFx() {
  return (
    <div style={{ width: 320 }}>
      <Accordion defaultOpen={['a']} items={[{ key: 'a', title: '見出し', children: <Expandable lines={2}><p>{'開閉する本文の見本。'.repeat(40)}</p></Expandable> }]} />
    </div>
  )
}

/** 絞り込みを外に任せる検索（候補の数が外から変わる） */
function SuggestFx() {
  const n = Number(useFx('3'))
  const [q, setQ] = useState('')
  const [picked, setPicked] = useState('')
  const items = Array.from({ length: n }, (_, i) => ({ key: String(i), title: `候補${i + 1}` }))
  return (
    <>
      <SearchSuggest value={q} onChange={setQ} groups={[{ key: 'g', label: '候補', items }]} onSelect={(it) => setPicked(it.title)} label="検索" placeholder="検索" filter={false} />
      <output data-picked>{picked}</output>
    </>
  )
}

/** 無効にした枠内上段型の入力欄 3 種 */
function DisabledFloatingFx() {
  const none = () => undefined
  return (
    <div style={{ display: 'grid', gap: 16, width: 320 }}>
      <TextField label="利用 ID" floating value="ign-0121" onChange={none} disabled />
      <PasswordField label="合言葉" floating value="secret" onChange={none} disabled />
      <TextArea label="メモ" floating value="無効の本文" onChange={none} disabled />
    </div>
  )
}

function AvatarRowFx() {
  const [active, setActive] = useState('山')
  return <EntityRow lead={null} title="担当者" trailing={
    <AvatarStack fit items={['山', '川', '森', '海'].map(id => ({ id }))} activeId={active} onPick={p => setActive(p.id)}
      tip={p => p.id} render={(p, size) => <Avatar initial={p.id} size={size} />} />
  } />
}

/** グローバルヘッダーから開くお知らせの窓と、内容・詳細の引き出し（drawer）・確認の窓（dialog）の重なり。内容は部品の中で一番手前の重なり順（20）で敷き詰める */
function HeaderLayersFx() {
  const over = useFx('')
  return (
    <div style={{ position: 'fixed', inset: 0, background: 'var(--bg)' }}>
      <AppShell
        header={{
          brand: <Brand mark={null} name="見本" onClick={() => undefined} />,
          items: [{ key: 'a', label: '一覧', icon: null }],
          current: 'a',
          onSelect: () => undefined,
          end: <Popover trigger={(open, toggle) => <NotificationBell size="lg" label="お知らせ" aria-expanded={open} onClick={toggle} />}>{() => <p data-notices>お知らせの中身</p>}</Popover>,
        }}
        title="一覧"
        panel={{ open: over === 'drawer', onClose: () => undefined, content: <p>詳細</p> }}
      >
        <Board><div data-front style={{ position: 'relative', zIndex: 20, flex: 1, background: 'var(--panel)' }} /></Board>
      </AppShell>
      <Dialog open={over === 'dialog'} onClose={() => undefined} title="確認">確認の中身</Dialog>
    </div>
  )
}

const FIXTURES: Record<string, () => ReactNode> = { pagination: PaginationFx, number: NumberFx, select: SelectFx, expand: ExpandFx, nestedExpand: NestedExpandFx, suggest: SuggestFx, disabledFloating: DisabledFloatingFx, avatarRow: AvatarRowFx, headerLayers: HeaderLayersFx }

/** カタログの画面を隠し、見本だけを描く */
export function mount(name: string) {
  const Fx = FIXTURES[name]
  if (!Fx) throw new Error(`見本がありません: ${name}`)
  document.getElementById('root')!.style.display = 'none'
  const host = document.createElement('div')
  host.id = 'fx'
  host.style.padding = '24px'
  document.body.append(host)
  createRoot(host).render(<Fx />)
}

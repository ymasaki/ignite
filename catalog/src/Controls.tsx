import { IconBold, IconBookmark, IconCopy, IconDownload, IconFilter, IconItalic, IconLink, IconList, IconPencil, IconPlus, IconRefresh, IconSearch, IconSend, IconSettings, IconShare, IconTrash, IconUnderline } from '@tabler/icons-react'
import { Accordion, Button, CopyText, FormField, KeyCaps, TextField, TipGroup, Crumbs, ExternalLink, IconButton, KeyValues, LinkButton, Menu, MonthStepper, Pagination, Popover, ProviderLogo, Prose, ScrollOverview, Segmented, Stepper, Steps, SubHeading, Tabs, toast } from '@ymasaki/ignite'
import { useEffect, useRef, useState } from 'react'
import { STEPPER_MONTHS, MONTHS } from './data'
import { Case, Cases, Page, Spec } from './kit'

const I = { size: 16, stroke: 1.8 }

/** データの更新で親が描き直されても、開いた一覧の今の項目が動かないことを確かめる */
export function useTick() {
  const [, setTick] = useState(0)
  useEffect(() => {
    const t = setInterval(() => setTick((n) => n + 1), 1000)
    return () => clearInterval(t)
  }, [])
}

/** 送信のボタン。送っているあいだはボタンそのものが待ちの印になり、終わると文字が戻る */
function SubmitDemo() {
  const [busy, setBusy] = useState(false)
  const [memo, setMemo] = useState('週次の報告')
  return (
    <form className="cat-form" onSubmit={(e) => { e.preventDefault(); setBusy(true); setTimeout(() => { setBusy(false); toast('送信しました', { tone: 'ok' }) }, 1600) }}>
      <FormField label="件名"><TextField value={memo} onChange={setMemo} /></FormField>
      <div className="cat-row"><Button type="submit" variant="primary" icon={<IconSend {...I} />} loading={busy}>送信する</Button><Button type="submit" loading>保存する</Button></div>
    </form>
  )
}

export function ActionsPage({ target }: { target?: string | null }) {
  const p = 'actions'
  useTick()
  return (
    <Page page={p} target={target}>
      <Spec page={p} id="button">
        <Cases>
          <Case label="主"><Button variant="primary" icon={<IconPlus {...I} />}>追加する</Button></Case>
          <Case label="通常"><Button icon={<IconDownload {...I} />}>書き出す</Button></Case>
          <Case label="危険"><Button variant="danger" icon={<IconTrash {...I} />}>削除する</Button></Case>
          <Case label="押し込み"><Button active icon={<IconFilter {...I} />}>絞り込み中</Button></Case>
          <Case label="処理中"><Button loading>送信中</Button></Case>
          <Case label="押せない"><Button disabled>保存する</Button></Case>
        </Cases>
      </Spec>
      <Spec page={p} id="submit"><SubmitDemo /></Spec>
      <Spec page={p} id="shortcut">
        <Cases>
          <Case label="修飾キーと組む"><Button icon={<IconPlus {...I} />} shortcut="shift+n" onClick={() => toast('新しい項目を作りました')}>新規作成</Button></Case>
          <Case label="主ボタン"><Button variant="primary" shortcut="mod+enter" onClick={() => toast('公開しました', { tone: 'ok' })}>公開する</Button></Case>
          <Case label="1 文字"><Button icon={<IconPencil {...I} />} shortcut="e" onClick={() => toast('編集を開きました')}>編集する</Button></Case>
          <Case label="キャップだけ"><KeyCaps shortcut="mod+shift+p" /></Case>
        </Cases>
      </Spec>
      <Spec page={p} id="icon">
        <Cases>
          <Case label="標準"><div className="cat-row"><IconButton label="設定を開く"><IconSettings {...I} /></IconButton><IconButton label="共有する"><IconShare {...I} /></IconButton><IconButton label="保存する"><IconBookmark {...I} /></IconButton></div></Case>
          <Case label="ヘッダー"><IconButton size="lg" label="更新する"><IconRefresh size={18} stroke={1.8} /></IconButton></Case>
        </Cases>
      </Spec>
      <Spec page={p} id="tipgroup">
        <TipGroup label="文字の書式">
          <IconButton label="太字"><IconBold {...I} /></IconButton>
          <IconButton label="斜体"><IconItalic {...I} /></IconButton>
          <IconButton label="下線"><IconUnderline {...I} /></IconButton>
          <IconButton label="リンクを付ける"><IconLink {...I} /></IconButton>
          <IconButton label="箇条書き"><IconList {...I} /></IconButton>
        </TipGroup>
      </Spec>
      <Spec page={p} id="text">
        <Cases>
          <Case label="文字のボタン"><LinkButton>詳しく見る</LinkButton></Case>
          <Case label="外部のページ"><ExternalLink href="https://example.com/">利用の案内</ExternalLink></Case>
          <Case label="値をコピー"><div className="cat-parts"><CopyText text="ignite" label="名前" /></div></Case>
        </Cases>
      </Spec>
      <Spec page={p} id="menu">
        <div className="cat-row">
          <Menu label="操作" items={[{ key: 'edit', label: '編集する', icon: <IconPencil {...I} />, onSelect: () => toast('編集を開きました') }, { key: 'copy', label: '複製する', icon: <IconCopy {...I} />, onSelect: () => toast('複製しました', { tone: 'ok' }) }, { key: 'off', label: '書き出す', disabled: true, onSelect: () => undefined }, { key: 'del', label: '削除する', icon: <IconTrash {...I} />, danger: true, separator: true, onSelect: () => toast('削除できませんでした', { tone: 'danger' }) }]} />
          <Menu label="その他の操作" iconOnly items={[{ key: 'a', label: '編集する', onSelect: () => undefined }]} />
        </div>
      </Spec>
      <Spec page={p} id="popover">
        <div className="cat-row">
          <Popover trigger={(open, toggle) => <Button active={open} aria-expanded={open} onClick={toggle} icon={<IconSearch {...I} />}>担当を見る</Button>}>
            <KeyValues rows={[['担当', '佐藤 葵'], ['期限', '2026年11月']]} />
          </Popover>
        </div>
      </Spec>
      <Spec page={p} id="provider">
        <div className="cat-row">
          <Button icon={<ProviderLogo provider="google" />}>Google でログインする</Button>
          <Button icon={<ProviderLogo provider="apple" />}>Apple でログインする</Button>
          <Button icon={<ProviderLogo provider="microsoft" />}>Microsoft でログインする</Button>
          <Button icon={<ProviderLogo provider="github" />}>GitHub でログインする</Button>
          <Button icon={<ProviderLogo provider="okta" />}>Okta でログインする</Button>
        </div>
      </Spec>
    </Page>
  )
}

export function NavigatePage({ target }: { target?: string | null }) {
  const p = 'navigate'
  const [seg, setSeg] = useState('all')
  const [tab, setTab] = useState('a')
  const [month, setMonth] = useState(MONTHS[MONTHS.length - 1])
  const [week, setWeek] = useState('w2')
  const [page, setPage] = useState(4)
  return (
    <Page page={p} target={target}>
      <Spec page={p} id="segmented"><div className="cat-row"><Segmented label="状態で絞り込む" value={seg} onChange={setSeg} options={[{ value: 'all', label: 'すべて', count: 6 }, { value: 'open', label: '進行中', count: 3 }, { value: 'done', label: '完了', count: 2 }]} /></div></Spec>
      <Spec page={p} id="tabs"><Tabs label="表示の切り替え" value={tab} onChange={setTab} tabs={[{ value: 'a', label: '概要' }, { value: 'b', label: '履歴', count: 12 }, { value: 'c', label: 'メンバー', count: 4 }]} /></Spec>
      <Spec page={p} id="accordion">
        <div className="cat-sheet"><Accordion defaultOpen={['a']} items={[{ key: 'a', title: '概要', meta: '3件', children: 'デザインを更新し、表示速度を改善する' }, { key: 'b', title: '履歴', children: '10 月に第 1 弾を公開した' }]} /></div>
      </Spec>
      <Spec page={p} id="crumbs"><Crumbs items={['プロジェクト', '進行中']} label={(x) => x} onPick={() => undefined} current="ウェブサイト刷新" /></Spec>
      <Spec page={p} id="pagination"><Pagination page={page} count={20} onChange={setPage} /></Spec>
      <Spec page={p} id="stepper">
        <Cases>
          <Case label="対象の月"><MonthStepper value={month} months={STEPPER_MONTHS} onChange={setMonth} /></Case>
          <Case label="対象の週"><Stepper label="対象の週" prevLabel="前の週" nextLabel="次の週" value={week} onChange={setWeek} options={Array.from({ length: 12 }, (_, i) => ({ value: `w${12 - i}`, label: `第 ${12 - i} 週` }))} /></Case>
        </Cases>
      </Spec>
      <Spec page={p} id="steps"><Steps label="登録の手順" steps={['入力', '確認', '完了']} current={1} /></Spec>
      <Spec page={p} id="scrolloverview">
        <div className="cat-sov-cases">
          <Case label="横の年表（年ごとの件数を棒に）" fill><YearTimeline /></Case>
          <Case label="縦の年表（年代を目盛りに）" fill><EraChronicle /></Case>
        </div>
      </Spec>
    </Page>
  )
}

// 年表の見本。年ごとの出来事の数は決まった式で作る（描くたびに変わらない）
const YEARS = Array.from({ length: 37 }, (_, i) => 1990 + i)
const eventsOf = (y: number) => Array.from({ length: 1 + ((y * 7) % 5) + (y % 3 === 0 ? 2 : 0) }, (_, k) => `${y}年の出来事 ${k + 1}`)

/** 横に長い年表と、下の概観の帯。年の見出しに data-scroll-mark（年）と data-scroll-value（件数）を付けるだけで目盛りと棒になる */
function YearTimeline() {
  const ref = useRef<HTMLDivElement>(null)
  return (
    <div className="cat-sov">
      <div ref={ref} className="cat-sov-x" tabIndex={0} role="region" aria-label="年表">
        {YEARS.map((y) => {
          const items = eventsOf(y)
          return (
            <section key={y} className="cat-sov-year" aria-label={`${y}年`}>
              <b data-scroll-mark={y} data-scroll-value={items.length}>{y}</b>
              {items.map((t) => <span key={t}>{t}</span>)}
            </section>
          )
        })}
      </div>
      <ScrollOverview target={ref} label="年表の表示位置" />
    </div>
  )
}

const ERAS = ['1960年代', '1970年代', '1980年代', '1990年代', '2000年代', '2010年代', '2020年代']

/** 縦に長い年表と、右の概観の帯（axis="y"）。年代の見出しが目盛りになる */
function EraChronicle() {
  const ref = useRef<HTMLDivElement>(null)
  return (
    <div className="cat-sov y">
      <div ref={ref} className="cat-sov-y" tabIndex={0} role="region" aria-label="年代の年表">
        {ERAS.map((e, i) => (
          <section key={e} data-scroll-mark={e}>
            <SubHeading>{e}</SubHeading>
            <Prose>{Array.from({ length: 3 + (i % 3) }, (_, k) => `${e}の出来事 ${k + 1}。右の帯で読んでいる位置がわかる。`).join('\n\n')}</Prose>
          </section>
        ))}
      </div>
      <ScrollOverview target={ref} axis="y" label="年代の年表の表示位置" />
    </div>
  )
}

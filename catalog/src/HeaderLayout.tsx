import IconArrowBackUp from '@tabler/icons-react/dist/esm/icons/IconArrowBackUp.mjs'
import IconFolders from '@tabler/icons-react/dist/esm/icons/IconFolders.mjs'
import IconLayoutDashboard from '@tabler/icons-react/dist/esm/icons/IconLayoutDashboard.mjs'
import IconSettings from '@tabler/icons-react/dist/esm/icons/IconSettings.mjs'
import IconUsers from '@tabler/icons-react/dist/esm/icons/IconUsers.mjs'
import { AppShell, Avatar, Board, Brand, EntityRow, IconButton, ListScreen, NotificationBell, SearchField, type NavItem, type ShellPanel } from '@ymasaki/ignite'
import { useState, type ReactNode } from 'react'
import { PROJECTS } from './data'
import { LOGO } from './logo'
import { AboutPanel, DashboardPage, ListPage, SettingsPage } from './Screens'

type View = 'dashboard' | 'projects' | 'members'
const NAV: NavItem<View>[] = [
  { key: 'dashboard', label: 'ダッシュボード', icon: <IconLayoutDashboard size={18} stroke={1.8} /> },
  { key: 'projects', label: 'プロジェクト', icon: <IconFolders size={18} stroke={1.8} /> },
  { key: 'members', label: 'メンバー', icon: <IconUsers size={18} stroke={1.8} /> },
]

function MembersPage() {
  const [q, setQ] = useState('')
  const rows = PROJECTS.filter((p) => p.owner.includes(q) || p.ownerReading.includes(q))
  return (
    <Board>
      <ListScreen layout="tiles" count={`${rows.length}名`} tools={<SearchField label="メンバーを探す" placeholder="名前" value={q} onChange={setQ} shortcut />}>
        {rows.map((p) => <EntityRow key={p.id} lead={<Avatar initial={p.initial} tone={p.tone} />} title={p.owner} sub={p.name} />)}
      </ListScreen>
    </Board>
  )
}

/** グローバルヘッダーの型。左メニューのない枠を、カタログの枠と入れ替えて画面全体で見せる */
export function HeaderLayoutPage({ view, open, go, detail, onExit }: { view: string | null; open: string | null; go: (next: { view?: string; open?: string | null }) => void; detail: ReactNode; onExit: () => void }) {
  const [unread, setUnread] = useState(3)
  const settings = view === 'settings'
  const current = settings ? null : NAV.find((it) => it.key === view)?.key ?? 'dashboard'
  const close = () => go({ open: null })
  const panel: ShellPanel = {
    open: !!open && (settings || current === 'projects'),
    onClose: close,
    id: open ?? undefined,
    peek: { title: settings ? 'このアプリについて' : 'プロジェクトの詳細' },
    content: open && (settings ? <AboutPanel id={open} onClose={close} /> : detail),
  }
  return (
    <AppShell
      header={{
        brand: <Brand mark={LOGO} name="Ignite" onClick={() => go({ view: 'dashboard' })} />,
        items: NAV,
        current,
        onSelect: (key) => go({ view: key }),
        end: <>
          <IconButton size="lg" label="カタログへ戻る" onClick={onExit}><IconArrowBackUp size={18} stroke={1.8} /></IconButton>
          <NotificationBell size="lg" count={unread} onClick={() => setUnread(0)} />
          <IconButton size="lg" label="設定" aria-current={settings ? 'page' : undefined} onClick={() => go({ view: 'settings' })}><IconSettings size={18} stroke={1.8} /></IconButton>
        </>,
      }}
      title={settings ? '設定' : NAV.find((it) => it.key === current)?.label}
      aux={current === 'dashboard' ? <DashboardPage.Band /> : undefined}
      panel={panel}
    >
      {current === 'dashboard' && <DashboardPage />}
      {current === 'projects' && <ListPage selected={open} onOpen={(id) => go({ open: id })} />}
      {current === 'members' && <MembersPage />}
      {settings && <SettingsPage detail={open} onOpen={(id) => go({ open: id })} />}
    </AppShell>
  )
}

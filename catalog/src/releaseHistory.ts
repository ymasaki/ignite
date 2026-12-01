// バージョン履歴を開いたときにだけ CHANGELOG.md を読み、表示項目を作る。
import type { Release, ReleaseCategory } from '@ymasaki/ignite'
import changelog from '../../CHANGELOG.md?raw'

const CATEGORY: Record<string, ReleaseCategory> = { 追加: 'added', 変更: 'improved', 破壊的変更: 'improved', 修正: 'fixed' }

/** 画面では書式を使わないので、コードの印とリンクの記法を外して文だけにする */
const plain = (s: string) => s.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/`/g, '').trim()

/** CHANGELOG.md の「## 版（日付）」「### 区分」「- 項目」を新しい順の履歴にする */
export function parseChangelog(md: string): Release[] {
  const releases: Release[] = []
  let category: ReleaseCategory | null = null
  let prefix = ''
  for (const line of md.split('\n')) {
    const version = line.match(/^## (\S+)（(\d{4}-\d{2}-\d{2})）\s*$/)
    if (version) {
      releases.push({ version: version[1], date: version[2], items: [] })
      category = null
      continue
    }
    const heading = line.match(/^### (.+?)\s*$/)
    if (heading) {
      category = CATEGORY[heading[1]] ?? null
      prefix = heading[1] === '破壊的変更' ? '破壊的変更: ' : ''
      continue
    }
    const current = releases[releases.length - 1]
    if (!current || !category) continue
    if (line.startsWith('- ')) current.items.push({ category, text: prefix + plain(line.slice(2)) })
    else if (/^\s+\S/.test(line) && current.items.length) current.items[current.items.length - 1].text += ` ${plain(line)}`
  }
  return releases
}

export const RELEASES = parseChangelog(changelog)

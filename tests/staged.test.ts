import { execFileSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { expect, it, vi } from 'vitest'
import { main } from '../cli/check'

const tokenTheme = ':root{--ink:#123456}\n[data-mode="dark"]{--ink:#abcdef}\n'
const cases = ['.', 'app'].flatMap((subdir) => [
  { subdir, themes: [], bad: '.a{color:#123456}\n', good: '.a{color:var(--ink)}\n' },
  { subdir, themes: ['web/styles'], bad: '.seg{padding:8px}\n', good: tokenTheme },
  { subdir, themes: ['web/styles'], bad: '@media(max-width:600px){.x{padding:8px}}\n', good: tokenTheme },
])

// 制限時間は 30 秒。git の起動と検査を 4 回ずつくり返すので、並列のタスクで機械が混むと既定の 5 秒を超える（負荷 20 前後で 8 秒かかった）
it.each(cases)('--staged は $subdir から index を読み、テーマ指定 $themes でも $bad を検査する', ({ subdir, themes, bad, good }) => {
  const repo = fs.mkdtempSync(path.join(os.tmpdir(), 'ignite-staged-'))
  const root = path.join(repo, subdir)
  const log = vi.spyOn(console, 'log').mockImplementation(() => {})
  try {
    fs.mkdirSync(path.join(root, 'web/styles'), { recursive: true })
    fs.writeFileSync(path.join(root, 'ignite.config.json'), JSON.stringify({ source: ['web'], styles: ['web/styles'], themes }))
    const css = path.join(root, 'web/styles/a.css')
    const git = (...args: string[]) => execFileSync('git', args, { cwd: repo, stdio: 'pipe' })
    git('init', '--quiet')
    fs.writeFileSync(css, bad)
    git('add', '.')
    fs.writeFileSync(css, good)
    expect(main(root, ['--staged'])).toBe(1)
    expect(main(root, [])).toBe(0)
    git('add', '.')
    fs.writeFileSync(css, bad)
    expect(main(root, ['--staged'])).toBe(0)
    expect(main(root, [])).toBe(1)
  } finally {
    log.mockRestore()
    fs.rmSync(repo, { recursive: true, force: true })
  }
}, 30_000)

it('日本語と改行を含むパスも index の順序で検査し、除外したファイルも件数に含める', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ignite-index-names-'))
  const log = vi.spyOn(console, 'log').mockImplementation(() => {})
  try {
    const dir = path.join(root, 'src')
    fs.mkdirSync(dir)
    const names = ['名.css', 'a\nb.css']
    for (const name of names) fs.writeFileSync(path.join(dir, name), '.a{color:#fff}')
    fs.writeFileSync(path.join(dir, 'file.bin'), '画像')
    const git = (...args: string[]) => execFileSync('git', args, { cwd: root })
    git('init', '-q')
    git('add', '--', 'src')
    for (const name of names) fs.writeFileSync(path.join(dir, name), '.a{color:var(--ink)}')
    expect(main(root, ['--staged'])).toBe(1)
    expect(log.mock.calls.slice(0, 2).map(([msg]) => msg.split(':')[0])).toEqual(['src/a\nb.css', 'src/名.css'])
    git('add', '--', 'src')
    expect(main(root, ['--staged'])).toBe(0)
    expect(log).toHaveBeenLastCalledWith('[ignite] OK（3 ファイル）')
  } finally {
    log.mockRestore()
    fs.rmSync(root, { recursive: true, force: true })
  }
}, 30_000)

// @vitest-environment jsdom
import { expect, it } from 'vitest'
import { AnimatedList } from '../src/ui/Motion'
import { advance, domSetup, render } from './dom'

domSetup()
it('入れ替え中の行は以前の隣に残り、期限までに復帰した行を保つ', () => {
  delete document.documentElement.dataset.motion
  const show = (items: string[]) => render(
    <AnimatedList items={items} keyOf={s => s}>{s => <span data-item={s} />}</AnimatedList>,
  )
  const keys = () => [...document.querySelectorAll<HTMLElement>('[data-item]')].map(el => el.dataset.item)
  show(['', 'a', 'b\nb', 'c', 'd'])
  show(['c', 'a'])
  expect(keys()).toEqual(['', 'c', 'd', 'a', 'b\nb'])
  advance(200)
  show(['c', '', 'a'])
  advance(119)
  expect(keys()).toContain('b\nb')
  advance(1)
  expect(keys()).toEqual(['c', '', 'a'])
  show(['b\nb', 'a'])
  advance(320)
  expect(keys()).toEqual(['b\nb', 'a'])
})


it('100msごとに行を入れ替えても、期限を迎えた行から片付ける', () => {
  delete document.documentElement.dataset.motion
  for (let i = 0; i < 50; i++) {
    render(<AnimatedList items={[i]} keyOf={String}>{n => <span>{n}</span>}</AnimatedList>)
    advance(100)
    // 320ms以内に退場した3行と表示中の1行だけが残る。
    expect(document.querySelectorAll('.collapse').length).toBeLessThanOrEqual(4)
  }
  // 各タイマーでの再描画を反映してから次の期限へ進む。
  for (let i = 0; i < 4; i++) advance(100)
  expect(document.querySelectorAll('.collapse')).toHaveLength(1)
})

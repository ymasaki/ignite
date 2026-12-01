// 幅の候補は整数に丸めた行幅で比較し、同点なら先の組を開く。
import { expect, it } from 'vitest'
import { fitKpiGroups, kpiVariants, pickWidestFit } from '../src/ui/Kpi'

it('まとめる方が広い場合、同じ幅、端数、どれも入らない場合も全候補を測った結果と一致する', () => {
  const widths: [number, number][] = [[24, 50], [1.25, 1], [3, 3], [8.375, 3], [2, 4.25], [7, 7.25]]
  const variants = kpiVariants(widths.length)
  const sums = variants.map(v => Math.round(v.reduce((sum, open, i) => sum + widths[i][open ? 0 : 1], 2)))
  for (let available = 0; available <= 100; available++) {
    const wanted = variants[pickWidestFit(sums, available)].map(open => open ? '1' : '0').join('')
    expect(fitKpiGroups(widths, 2, available)).toBe(wanted)
  }
})

it('同じ幅の40組でもDOM用の組み合わせを展開せず、先の組を優先する', () => {
  expect(fitKpiGroups(Array.from({ length: 40 }, () => [20, 10]), 2, 602))
    .toBe('1'.repeat(20) + '0'.repeat(20))
})

it('公開の幅選択に大量の候補を直接渡しても、入らないときは最初の最小幅を返す', () => {
  const widths = Array<number>(200_000).fill(100)
  widths[123_456] = 30
  widths[123_457] = 30
  expect(pickWidestFit(widths, 10)).toBe(123_456)
})

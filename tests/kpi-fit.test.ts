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

it('小数の差を足し終えた後に丸め、先の組を優先する', () => {
  expect(fitKpiGroups([[10.4, 10], [10.4, 10]], 0, 20)).toBe('10')
})

it('刻みに合わない多数の小数幅でも、上限に届く場合と届かない場合で選択順を保つ', () => {
  const at60 = (v: number) => Math.round(v * 60) / 60
  const widths: [number, number][] = Array.from({ length: 18 }, (_, i) =>
    [at60(135 + (i * 2417 % 7321) / 64), at60(64 + (i * 733 % 1949) / 64)])
  expect(fitKpiGroups(widths, 2, 2430.75)).toBe('111101000000100101')
  // 14組の最小幅は142.8px。幅を2pxずつ増やしても156pxに丸まる候補はない。
  const repeated: [number, number][] = Array.from({ length: 14 }, () => [12.2, 10.2])
  expect(fitKpiGroups(repeated, 0, 156)).toBe('11111100000000')
  // 開く方が狭い組を先に開く。同じ幅なら先の組の選択を優先する。
  expect(fitKpiGroups([[10.2, 12.2], ...repeated.slice(1)], 0, 155)).toBe('11111110000000')
})

it('12組で開く方が狭い・小数の境目・同点を含め、全候補の比較と一致する', () => {
  const variants = kpiVariants(12)
  for (const scale of [1, 64, 10]) {
    const widths: [number, number][] = Array.from({ length: 12 }, (_, i) => [10 + (i * 31 % 69) / scale, 10 + (i * 7 % 46) / scale])
    const fixed = scale === 64 ? -0.5 : 2
    // 従来と同じく最小幅＋差分で列挙する。10進小数の直接加算は 153.5 が 153.499… になり得る。
    const base = widths.reduce((sum, w) => sum + Math.min(...w), fixed)
    const sums = variants.map(v => Math.round(v.reduce((sum, open, i) =>
      sum + (widths[i][open ? 0 : 1] - Math.min(...widths[i])), base)))
    const min = Math.min(...sums), max = Math.max(...sums)
    for (const available of [min - 1, min, min + 0.75, (min + max) / 2, max - 1, max]) {
      const expected = variants[pickWidestFit(sums, available)].map(open => open ? '1' : '0').join('')
      expect(fitKpiGroups(widths, fixed, available)).toBe(expected)
    }
  }
})

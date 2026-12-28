import { expect, it, vi } from 'vitest'
import { limit, retry } from '../scripts/perf/limit.mjs'

const never = () => new Promise<never>(() => {})

it('返らない処理は、名前と時間を出して失敗にする', async () => {
  await expect(limit('部品', 20, never)).rejects.toThrow('部品: 0.02 秒たっても終わりません')
  await expect(limit('部品', 1000, async () => 3)).resolves.toBe(3)
})

it('1 度だけやり直し、2 度目も駄目なら失敗にする', async () => {
  const log = vi.spyOn(console, 'error').mockImplementation(() => {})
  const second = vi.fn().mockImplementationOnce(never).mockResolvedValueOnce('ok')
  await expect(retry('画面', 20, second)).resolves.toBe('ok')
  const broken = vi.fn().mockRejectedValue(new Error('違います'))
  await expect(retry('画面', 20, broken)).rejects.toThrow('違います')
  expect(broken).toHaveBeenCalledTimes(2)
  expect(log).toHaveBeenCalledTimes(2)
  log.mockRestore()
})

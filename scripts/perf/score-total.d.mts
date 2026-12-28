export const WEIGHTS: Record<string, number>
export function total(metrics: Record<string, number>, baseline: Record<string, number>): {
  score: number
  groups: Record<string, number>
  worse: { key: string; ratio: number }[]
}

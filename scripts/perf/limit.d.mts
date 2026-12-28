export function limit<T>(label: string, ms: number, work: () => Promise<T>): Promise<T>
export function retry<T>(label: string, ms: number, work: () => Promise<T>): Promise<T>
export function deadline(ms: number, describe: () => string): () => void
export function stopOnSignal(): void

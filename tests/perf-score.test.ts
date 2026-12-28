// 性能の総合点（scripts/perf/score-total.mjs）の計算。点の付け方が崩れると、悪い変更を良いと判定してしまう。
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { total, WEIGHTS } from '../scripts/perf/score-total.mjs';

const base = { 'parts/act/a': 1000, 'parts/act/b': 1000, 'parts/heap/a': 500 };

it('基準と同じなら 100、小さくなれば下がり、重みの合計は 1 になる', () => {
    expect(total(base, base).score).toBe(100);
    expect(total({ ...base, 'parts/heap/a': 400 }, base).score).toBeLessThan(100);
    expect(Object.values(WEIGHTS).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 10);
});
it('1 つを大きく悪くして別の 1 つを同じ比だけ良くしても、得をしない', () => {
    const traded = total({ ...base, 'parts/act/a': 500, 'parts/act/b': 2100 }, base);
    expect(traded.score).toBeGreaterThan(110);
    expect(traded.worse.map(w => w.key)).toEqual(['parts/act/b']);
});
it('もともと小さい処理のわずかな差は、点をほとんど動かさない', () => {
    const small = { 'many/step/Tag': 5 };
    expect(total({ 'many/step/Tag': 7 }, small).score).toBeLessThan(104);
});
it('測れなかった項目・足りない項目・基準にない項目は点にせず失敗する', () => {
    expect(() => total({ ...base, 'parts/act/a': NaN }, base)).toThrow('測れなかった');
    expect(() => total({ 'parts/act/a': 1000, 'parts/heap/a': 500 }, base)).toThrow('測っていない');
    expect(() => total({ ...base, 'parts/act/c': 1 }, base)).toThrow('基準にない');
});
it('保存した基準のすべての項目に重みがある', () => {
    const saved: Record<string, number> = JSON.parse(readFileSync('scripts/perf/baseline.json', 'utf8'));
    expect(total(saved, saved).score).toBe(100);
    expect(new Set(Object.keys(saved).map(k => k.split('/').slice(0, 2).join('/')))).toEqual(new Set(Object.keys(WEIGHTS)));
});

// @vitest-environment jsdom
// 測る処理のまとめ（src/ui/frame.ts）。全部品が 1 つのタイマーと監視を共有するので、1 つの部品の都合がほかへ及ばないことを確かめる。
import { expect, it, vi } from 'vitest';
import { afterLayout, measureThenWrite, observeResize } from '../src/ui/frame';
import { domSetup, frame, observers } from './dom';

domSetup();
const paint = () => { frame(); vi.advanceTimersByTime(0); };
const box = () => document.body.appendChild(document.createElement('div'));

it('同じフレームに頼まれた分は、全部測ってから書く', () => {
    const log: string[] = [];
    for (const name of ['a', 'b']) afterLayout(() => measureThenWrite(() => { log.push(`${name} 測る`); return () => log.push(`${name} 書く`); }));
    paint();
    expect(log).toEqual(['a 測る', 'b 測る', 'a 書く', 'b 書く']);
});
it('まとめて呼んでいる途中で取り消した分は呼ばない。同じ関数を別々に頼んだ分は、片方だけ取り消せる', () => {
    const late = vi.fn(), shared = vi.fn();
    let cancel = () => { };
    afterLayout(() => cancel());
    cancel = afterLayout(late);
    afterLayout(shared)();
    afterLayout(shared);
    paint();
    expect(late).not.toHaveBeenCalled();
    expect(shared).toHaveBeenCalledTimes(1);
});
it('1 つが失敗しても、残りの部品は測って書く。次に頼まれた分も動く', () => {
    const thrown: (() => void)[] = [];
    vi.stubGlobal('queueMicrotask', (cb: () => void) => thrown.push(cb));
    const write = vi.fn(), next = vi.fn();
    afterLayout(() => { throw new Error('壊れた部品'); });
    afterLayout(() => measureThenWrite(() => { throw new Error('測れない'); }));
    afterLayout(() => measureThenWrite(() => write));
    paint();
    expect(write).toHaveBeenCalledTimes(1);
    expect(thrown.map(cb => { try { cb(); } catch (e) { return (e as Error).message; } })).toEqual(['壊れた部品', '測れない']);
    afterLayout(next);
    paint();
    expect(next).toHaveBeenCalledTimes(1);
});
it('大きさの監視は 1 つを共有し、最後の 1 つをやめたら手放す', () => {
    const [a, b] = [box(), box()];
    const onA = vi.fn(), onA2 = vi.fn(), onB = vi.fn();
    const stops = [observeResize(a, onA), observeResize(a, onA2), observeResize(b, onB)];
    expect(observers).toHaveLength(1);
    stops[0]();
    observers[0].notify();
    expect([onA, onA2, onB].map(f => f.mock.calls.length)).toEqual([0, 1, 1]);
    stops[1]();
    observers[0].notify();
    expect([onA2, onB].map(f => f.mock.calls.length)).toEqual([1, 2]);
    expect(observers[0].disconnect).not.toHaveBeenCalled();
    stops[2]();
    expect(observers[0].disconnect).toHaveBeenCalledTimes(1);
    observeResize(a, onA)();
    expect(observers).toHaveLength(2);
});

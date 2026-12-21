// @vitest-environment jsdom
// 同じ部品を多数並べても、測る（読む）と書くの往復が部品の数だけ増えないかを、計測の見本（scripts/perf/parts/many.tsx）の全部品で確かめる。
// 往復のたびにブラウザはレイアウトを計算し直すので、往復の回数が取り付けの費用になる。
import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { MANY } from '../scripts/perf/parts/many';
import { domSetup, host, settle } from './dom';

domSetup();

// 1 画面に 1 つだけ置く前提の部品。位置を書いたあとに次の部品が測る（1 個あたり 1 往復まで）
const ONE_PER_SCREEN = new Set(['Canvas', 'StackTimeline', 'ScrollMap']);
const READS = ['offsetLeft', 'offsetTop', 'offsetWidth', 'offsetHeight', 'clientWidth', 'clientHeight', 'scrollWidth', 'scrollHeight', 'scrollLeft', 'scrollTop'] as const;

/** n 個を一度に取り付けたときの、「書いたあとに測る」の回数 */
async function trips(part: (i: number, step: number) => ReactNode, n: number): Promise<number> {
    let dirty = false;
    let count = 0;
    const read = () => { if (dirty) count++; dirty = false; };
    const restore: (() => void)[] = [];
    for (const name of READS) {
        const owner = name.startsWith('offset') ? HTMLElement.prototype : Element.prototype;
        const before = Object.getOwnPropertyDescriptor(owner, name)!;
        Object.defineProperty(owner, name, { configurable: true, get() { read(); return name.startsWith('scroll') ? 120 : 100; }, set() { dirty = true; } });
        restore.push(() => Object.defineProperty(owner, name, before));
    }
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(() => { read(); return new DOMRect(0, 0, 100, 100); });
    for (const owner of [HTMLElement.prototype, SVGElement.prototype]) {
        const before = Object.getOwnPropertyDescriptor(owner, 'style')!;
        Object.defineProperty(owner, 'style', { ...before, get() {
            const style: CSSStyleDeclaration = before.get!.call(this);
            // 同じ値の書き直しはブラウザが無視するので、中身が変わった書き込みだけを数える
            const write = <T,>(run: () => T): T => { const was = style.cssText; const r = run(); if (style.cssText !== was) dirty = true; return r; };
            return new Proxy(style, {
                get: (_, key) => { const v = Reflect.get(style, key, style); return typeof v === 'function' ? (...args: unknown[]) => write(() => v.apply(style, args)) : v; },
                set: (_, key, value) => write(() => Reflect.set(style, key, value, style)),
            });
        } });
        restore.push(() => Object.defineProperty(owner, 'style', before));
    }
    const root = createRoot(host);
    act(() => root.render(Array.from({ length: n }, (_, i) => <div key={i}>{part(i, 0)}</div>)));
    await settle();
    act(() => root.unmount());
    rect.mockRestore();
    restore.forEach((f) => f());
    return count;
}

it.each(Object.keys(MANY).filter((name) => !ONE_PER_SCREEN.has(name)))('%s を並べても、測る・書くの往復は個数に比例しない', async (name) => {
    vi.stubGlobal('DOMRect', class { constructor(public x: number, public y: number, public width: number, public height: number) {} left = 0; top = 0; right = 100; bottom = 100; });
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    expect(await trips(MANY[name], 8)).toBe(await trips(MANY[name], 2));
});

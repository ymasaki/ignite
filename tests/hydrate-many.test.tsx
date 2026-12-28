// @vitest-environment jsdom
// 計測の見本（scripts/perf/parts/many.tsx）の全部品で、サーバーで描いた HTML をそのまま引き継げることを確かめる。
// 測ってから決まる値や端末の設定を最初の描画に混ぜると、引き継ぎで食い違い、全体を描き直すことになる。
import { act } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import { MANY } from '../scripts/perf/parts/many';
import { domSetup, host, settle } from './dom';

domSetup();

it.each(Object.keys(MANY))('%s はサーバーで描いた HTML を引き継ぐ', async (name) => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const tree = <div>{[0, 1].map(i => <div key={i}>{MANY[name](i, 0)}</div>)}</div>;
    host.innerHTML = renderToString(tree);
    const first = host.firstElementChild;
    const errors: unknown[] = [];
    let root!: ReturnType<typeof hydrateRoot>;
    act(() => { root = hydrateRoot(host, tree, { onRecoverableError: e => errors.push(e) }); });
    await settle();
    expect(errors).toEqual([]);
    expect(host.firstElementChild).toBe(first);
    act(() => root.unmount());
});

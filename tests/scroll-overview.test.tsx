// @vitest-environment jsdom
import { useRef } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { overviewCurrent, overviewKeySeek, overviewSeek, overviewWindow, ScrollMap, ScrollOverview, thinMarks, type ScrollMark } from '../src/ui/ScrollOverview';
import { domSetup, el, event, frame, key, render, resize, settle } from './dom';

domSetup();

const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) });

/** 横にスクロールする枠の寸法を差し替える（jsdom は配置を計算しないため） */
function mockScroller(node: HTMLElement, { view, total }: { view: number; total: number }) {
    // 再描画で ref が付け直されても、同じ要素のスクロール位置は残る。
    let left = node.scrollLeft;
    Object.defineProperty(node, 'clientWidth', { configurable: true, get: () => view });
    Object.defineProperty(node, 'scrollWidth', { configurable: true, get: () => total });
    Object.defineProperty(node, 'scrollLeft', { configurable: true, get: () => left, set: (v: number) => { left = v; } });
    // プロトタイプを差し替えた spy を上書きしないよう、この枠だけに定義する
    Object.defineProperty(node, 'getBoundingClientRect', { configurable: true, value: () => rect(0, 0, view, 200) });
}

describe('概観の計算', () => {
    it('見えている範囲を全体の割合にし、全体が収まるときは窓を全体にする', () => {
        expect(overviewWindow(0, 250, 1000)).toEqual({ start: 0, size: 0.25 });
        expect(overviewWindow(500, 250, 1000)).toEqual({ start: 0.5, size: 0.25 });
        // 端を越えた値（バウンスなど）でも窓は帯の中に収める
        expect(overviewWindow(900, 250, 1000)).toEqual({ start: 0.75, size: 0.25 });
        expect(overviewWindow(0, 1000, 800)).toEqual({ start: 0, size: 1 });
    });

    it('帯の割合からスクロール位置を出し、端で止める', () => {
        expect(overviewSeek(0.4, 250, 1000)).toBe(400);
        expect(overviewSeek(-0.2, 250, 1000)).toBe(0);
        expect(overviewSeek(0.9, 250, 1000)).toBe(750);
    });

    it('キー: 目盛りがあれば前後の目盛り、なければ 1/10。Page は 1 画面、Home・End は端', () => {
        const marks = [0, 300, 600];
        expect(overviewKeySeek('ArrowRight', 0, 250, 1000, marks)).toBe(300);
        expect(overviewKeySeek('ArrowDown', 300, 250, 1000, marks)).toBe(600);
        expect(overviewKeySeek('ArrowLeft', 600, 250, 1000, marks)).toBe(300);
        // 最後の目盛りより先は末尾へ、最初の目盛りより前は先頭へ
        expect(overviewKeySeek('ArrowRight', 650, 250, 1000, marks)).toBe(750);
        expect(overviewKeySeek('ArrowUp', 0, 250, 1000, marks)).toBe(0);
        // 本文の余白で先頭の目盛りが位置 0 より後ろにあっても、→ で次の目盛りへ進む
        expect(overviewKeySeek('ArrowRight', 0, 250, 1000, [8, 300, 600])).toBe(300);
        expect(overviewKeySeek('ArrowRight', 100, 250, 1000)).toBe(125);
        expect(overviewKeySeek('PageDown', 100, 250, 1000)).toBe(325);
        expect(overviewKeySeek('PageUp', 100, 250, 1000)).toBe(0);
        expect(overviewKeySeek('Home', 400, 250, 1000)).toBe(0);
        expect(overviewKeySeek('End', 0, 250, 1000)).toBe(750);
        expect(overviewKeySeek('Enter', 0, 250, 1000)).toBeNull();
    });

    it('名前を書く目盛りは、前に書いた目盛りから間隔をあけたものだけ', () => {
        expect(thinMarks([0, 0.05, 0.1, 0.5, 0.52, 1], 400, 64)).toEqual([0, 3, 5]);
        expect(thinMarks([0, 0.5, 1], 0, 64)).toEqual([0]);
    });

    it('いま見ている目盛りは表示の先頭にある目盛りで、末尾まで送れば最後の目盛りになる', () => {
        const marks = [0, 400, 900];
        expect(overviewCurrent(marks, 0, 250, 1000)).toBe(0);
        expect(overviewCurrent(marks, 375, 250, 1000)).toBe(0);
        expect(overviewCurrent(marks, 400, 250, 1000)).toBe(1);
        // 残りが 1 画面を切ると読む位置が末尾へ動く（650: 残り 100 → 読む位置は 650 + 150 = 800）
        expect(overviewCurrent(marks, 650, 250, 1000)).toBe(1);
        // 最後の目盛りが表示の中央より後ろにあっても、末尾まで送れば選ばれる
        expect(overviewCurrent(marks, 750, 250, 1000)).toBe(2);
        expect(overviewCurrent([], 0, 250, 1000)).toBe(-1);
    });
});

/** 帯の幅を与えて測り直させる（jsdom は幅が 0 なので、目盛りの名前が間引かれて先頭しか残らない） */
function giveBand(width = 400) {
    Object.defineProperty(el('.sov-area'), 'clientWidth', { configurable: true, get: () => width });
    resize();
    frame();
}

function Timeline({ marks }: { marks?: ScrollMark[] }) {
    const ref = useRef<HTMLDivElement>(null);
    return (
        <div>
            <div className="area" ref={(node) => {
                if (node && ref.current !== node) mockScroller(node, { view: 250, total: 1000 });
                ref.current = node;
            }}>
                <b data-scroll-mark="2000" data-scroll-value="2">2000</b>
                <b data-scroll-mark="2001" data-scroll-value="4">2001</b>
                <b data-scroll-mark="2002">2002</b>
            </div>
            <ScrollOverview target={ref} label="年表の表示位置" marks={marks} />
        </div>
    );
}

describe('ScrollOverview', () => {
    it('本文の data-scroll-mark を測って目盛りと量の棒にし、本文のスクロールに窓が付いていく', () => {
        // 目盛りの要素の位置（本文の先頭から 0・400・900px）
        const at = { '2000': 0, '2001': 400, '2002': 900 } as Record<string, number>;
        vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
            const m = this.dataset.scrollMark;
            if (m) return rect(at[m] - (this.parentElement as HTMLElement).scrollLeft, 0, 40, 20);
            if (this.classList.contains('sov-area')) return rect(0, 300, 400, 32);
            return rect(0, 0, 0, 0);
        });
        render(<Timeline />);
        giveBand();
        const ov = el('.scroll-overview');
        expect(ov.getAttribute('role')).toBe('slider');
        expect(ov.getAttribute('aria-label')).toBe('年表の表示位置');
        expect(ov.getAttribute('aria-valuetext')).toBe('2000');
        expect(el('.sov-win').style.width).toBe('25%');
        // 量の棒は値のある目盛りだけ（2002 は値がない）。高さは最大値に対する割合
        const bars = [...document.querySelectorAll<HTMLElement>('.sov-bars > i')];
        expect(bars.map((b) => b.style.height)).toEqual(['50%', '100%']);
        expect(bars[0].className).toBe('on');

        const area = el('.area');
        area.scrollLeft = 750;
        event(area, 'scroll');
        frame();
        expect(el('.sov-win').style.left).toBe('75%');
        expect(ov.getAttribute('aria-valuenow')).toBe('100');
        expect(ov.getAttribute('aria-valuetext')).toBe('2002');
        expect(document.querySelector('.sov-tick.on')?.textContent).toBe('2002');
    });

    it('棒・名前を省くときも元の番号を使い、位置が同じままの再測定・名前の変更も反映する', async () => {
        const marks = [{ at: 0, label: 'A' }, { at: 300, label: 'B', value: 1 }, { at: 700, label: 'C', value: 2 }];
        render(<Timeline marks={marks} />);
        giveBand(100);
        const area = el('.area');
        area.scrollLeft = 300;
        event(area, 'scroll');
        frame();
        expect(el('.sov-bars > i.on').style.left).toBe('30%');
        expect(document.querySelector('.sov-tick.on')).toBeNull();
        giveBand();
        await settle();
        expect(el('.sov-tick.on').textContent).toBe('B');
        render(<Timeline marks={[marks[0], { ...marks[1], value: 0, label: '更新' }, marks[2]]} />);
        await settle();
        expect(el('.area').scrollLeft).toBe(300);
        expect(el('.sov-tick.on').textContent).toBe('更新');
        expect(el('.scroll-overview').getAttribute('aria-valuetext')).toBe('更新');
        expect(document.querySelector('.sov-bars > i.on')).toBeNull();
    });

    it('同じ位置・順不同・末尾補正でも公開関数と同じ目盛りを選ぶ', () => {
        for (const ats of [[0, 200, 200, 900], [400, 200, 800, 0], []]) {
            render(<Timeline marks={ats.map((at, i) => ({ at, label: String(i) }))} />);
            for (const pos of [0, 198, 199, 700, 750]) {
                el('.area').scrollLeft = pos;
                event(el('.area'), 'scroll');
                frame();
                const cur = overviewCurrent(ats, pos, 250, 1000);
                expect(el('.scroll-overview').getAttribute('aria-valuetext')).toBe(cur < 0 ? Math.round(pos / 750 * 100) + '%' : String(cur));
            }
        }
    });

    it('窓の外を押すとそこを窓の中央に、ドラッグでつかんだ位置関係のまま送る。目盛りの名前とキーでも送る', () => {
        const marks: ScrollMark[] = [{ at: 0, label: 'A' }, { at: 300, label: 'B' }, { at: 600, label: 'C' }];
        vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
            return this.classList.contains('sov-area') ? rect(0, 300, 400, 32) : rect(0, 0, 0, 0);
        });
        render(<Timeline marks={marks} />);
        giveBand();
        const area = el('.area');
        const band = el('.sov-area');
        // 帯の 60% を押す → 窓（幅 25%）の中央をそこへ → 先頭は 47.5% → 475px
        event(band, 'pointerdown', { isPrimary: true, pointerType: 'mouse', button: 0, pointerId: 1, clientX: 240, clientY: 310 });
        expect(area.scrollLeft).toBe(475);
        expect(el('.scroll-overview').hasAttribute('data-dragging')).toBe(true);
        // そのまま 40px（10%）右へ動かすと 100px 送る
        event(band, 'pointermove', { pointerId: 1, clientX: 280, clientY: 310 });
        expect(area.scrollLeft).toBe(575);
        event(band, 'pointerup', { pointerId: 1 });
        expect(el('.scroll-overview').hasAttribute('data-dragging')).toBe(false);

        // 目盛りの名前を押すと、その目盛りへ
        event(el('.sov-tick[data-mark-index="1"]'), 'pointerdown', { isPrimary: true, pointerType: 'mouse', button: 0, pointerId: 2, clientX: 0, clientY: 0 });
        expect(area.scrollLeft).toBe(300);

        key('.scroll-overview', 'ArrowRight');
        expect(area.scrollLeft).toBe(600);
        key('.scroll-overview', 'Home');
        expect(area.scrollLeft).toBe(0);
        key('.scroll-overview', 'End');
        expect(area.scrollLeft).toBe(750);
    });

    it('縦の帯は目盛りの名前をすべて見えない写しに積み、名前の列の幅を確保する（横の帯には置かない）', () => {
        const marks: ScrollMark[] = [{ at: 0, label: '1960年代' }, { at: 300, label: '1970年代' }, { at: 600, label: '2020年代' }];
        function Both() {
            const x = useRef<HTMLDivElement>(null);
            const y = useRef<HTMLDivElement>(null);
            return (
                <div>
                    <div ref={x} />
                    <ScrollOverview target={x} label="横" marks={marks} />
                    <div ref={y} />
                    <ScrollOverview target={y} label="縦" axis="y" marks={marks} />
                </div>
            );
        }
        render(<Both />);
        expect(document.querySelector('.scroll-overview.x .sov-sizer')).toBeNull();
        const sizer = el('.scroll-overview.y .sov-sizer');
        expect([...sizer.children].map((c) => c.textContent)).toEqual(['1960年代', '1970年代', '2020年代']);
    });

    it('つないだ枠に data-scroll-overview を付けて OS のスクロールバーを隠し、外すと戻す', async () => {
        const marks: ScrollMark[] = [{ at: 0, label: '2000' }];
        function Toggle({ on }: { on: boolean }) {
            const ref = useRef<HTMLDivElement>(null);
            return (
                <div>
                    <div className="area" ref={ref} />
                    {on && <ScrollOverview target={ref} label="表示位置" marks={marks} />}
                </div>
            );
        }
        render(<Toggle on />);
        await settle();
        expect(el('.area').hasAttribute('data-scroll-overview')).toBe(true);
        render(<Toggle on={false} />);
        expect(el('.area').hasAttribute('data-scroll-overview')).toBe(false);
    });

    it('ScrollOverview は ScrollMap の旧名（同じ部品）', () => expect(ScrollOverview).toBe(ScrollMap));

    it('縦横（both）: 窓が縦にも動き、押す・ドラッグで縦横に送り、↑↓・Page は縦、←→ は横の目盛りへ送る', () => {
        const marks: ScrollMark[] = [{ at: 0, label: 'A' }, { at: 300, label: 'B' }, { at: 600, label: 'C' }];
        // 帯は 400×100。本文は横 250/1000・縦 100/400
        vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
            return this.classList.contains('sov-area') ? rect(0, 300, 400, 100) : rect(0, 0, 0, 0);
        });
        function Stack() {
            const ref = useRef<HTMLDivElement>(null);
            return (
                <div>
                    <div className="area" ref={(node) => {
                        if (node && ref.current !== node) {
                            mockScroller(node, { view: 250, total: 1000 });
                            let top = 0;
                            Object.defineProperty(node, 'clientHeight', { configurable: true, get: () => 100 });
                            Object.defineProperty(node, 'scrollHeight', { configurable: true, get: () => 400 });
                            Object.defineProperty(node, 'scrollTop', { configurable: true, get: () => top, set: (v: number) => { top = Math.max(0, Math.min(300, v)); } });
                        }
                        ref.current = node;
                    }} />
                    <ScrollMap target={ref} label="積み上げの年表の表示位置" axis="both" marks={marks} />
                </div>
            );
        }
        render(<Stack />);
        giveBand();
        const ov = el('.scroll-overview');
        expect(ov.className).toBe('scroll-overview x both');
        expect(ov.getAttribute('aria-disabled')).toBeNull();
        const area = el('.area');
        const win = el('.sov-win');
        expect([win.style.left, win.style.width, win.style.top, win.style.height]).toEqual(['0%', '25%', '0%', '25%']);
        // 本文を縦に送ると窓が下がる
        area.scrollTop = 300;
        event(area, 'scroll');
        frame();
        expect(win.style.top).toBe('75%');
        // 帯の (60%, 50%) を押す → 窓の中央をそこへ → 横 475px・縦 150px
        const band = el('.sov-area');
        event(band, 'pointerdown', { isPrimary: true, pointerType: 'mouse', button: 0, pointerId: 1, clientX: 240, clientY: 350 });
        expect([area.scrollLeft, area.scrollTop]).toEqual([475, 150]);
        // つかんだまま右へ 10%・下へ 10% 動かすと、横 100px・縦 40px 送る
        event(band, 'pointermove', { pointerId: 1, clientX: 280, clientY: 360 });
        expect([area.scrollLeft, area.scrollTop]).toEqual([575, 190]);
        event(band, 'pointerup', { pointerId: 1 });
        // ↑↓ は縦に 1/10 画面、PageUp は縦に 1 画面、← は横の前の目盛り
        key('.scroll-overview', 'ArrowDown');
        expect([area.scrollLeft, area.scrollTop]).toEqual([575, 200]);
        key('.scroll-overview', 'PageUp');
        expect(area.scrollTop).toBe(110);
        key('.scroll-overview', 'ArrowLeft');
        expect([area.scrollLeft, area.scrollTop]).toEqual([300, 110]);
    });

    it('全体が表示に収まるときは操作を止め、Tab で止まらない', async () => {
        function Short() {
            const ref = useRef<HTMLDivElement>(null);
            return (
                <div>
                    <div className="area" ref={(node) => {
                        if (node && ref.current !== node) mockScroller(node, { view: 500, total: 500 });
                        ref.current = node;
                    }} />
                    <ScrollOverview target={ref} label="表示位置" axis="x" />
                </div>
            );
        }
        render(<Short />);
        await settle();
        const ov = el('.scroll-overview');
        expect(ov.getAttribute('aria-disabled')).toBe('true');
        expect(ov.tabIndex).toBe(-1);
        expect(el('.sov-win').style.width).toBe('100%');
    });
});

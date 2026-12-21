// @vitest-environment jsdom
import { useRef } from 'react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { StackTimeline, type StackPeriod } from '../src/ui/StackTimeline';
import { STACK_AXIS, STACK_TOP, STACK_TOWER_BOTTOM, stackFit, stackLayout, stackMiniDots, stackSegmentAt, stackSegments, stackTowersHeight, stackWidth } from '../src/ui/stackGeometry';
import { click, domSetup, el, render, resize, settle } from './dom';

domSetup();

describe('積み上げの年表の計算', () => {
    const l = stackLayout(20, 3);

    it('列の幅は件数に合わせ、0 件の期間は続くものを 1 列にまとめる', () => {
        // 20px・3 個まで: 1 個は最小幅 64、3 個は 3×(20+3)−3+16 = 82、5 個も 3 個並び（2 段）
        const segs = stackSegments([1, 0, 0, 3, 0, 5], l);
        expect(segs.map((g) => [g.kind, g.from, g.to, g.cols, g.rows, g.x, g.width])).toEqual([
            ['period', 0, 0, 1, 1, 0, 64],
            ['empty', 1, 2, 1, 0, 64, 60],
            ['period', 3, 3, 3, 1, 124, 82],
            ['empty', 4, 4, 1, 0, 206, 60],
            ['period', 5, 5, 3, 2, 266, 82],
        ]);
        expect(stackWidth(segs)).toBe(348);
        expect(stackWidth([])).toBe(0);
    });

    it('塔の高さはいちばん段の多い塔で決まり、位置 x の列と割合を返す', () => {
        const segs = stackSegments([1, 0, 0, 3, 0, 5], l);
        expect(stackTowersHeight(segs, l)).toBe(STACK_TOWER_BOTTOM + 2 * 23 - 3);
        expect(stackTowersHeight([], l)).toBe(0);
        expect(stackSegmentAt(segs, 32)).toEqual({ i: 0, f: 0.5 });
        expect(stackSegmentAt(segs, 124)).toEqual({ i: 2, f: 0 });
        expect(stackSegmentAt(segs, 999)).toEqual({ i: 4, f: 1 });
        expect(stackSegmentAt([], 10)).toEqual({ i: 0, f: 0 });
    });

    it('大きさはいちばん多い期間が高さに収まるまで小さくし、下限でも収まらなければ横に並べる数を増やす', () => {
        const room = (rows: number, size: number) => rows * size * 1.15 + STACK_AXIS + STACK_TOP + STACK_TOWER_BOTTOM + 0.01;
        // 6 個並び 2 段なら上限 28 のまま
        expect(stackFit(12, room(2, 28))).toEqual({ size: 28, cols: 6 });
        // 6 個並び 5 段（30 個）が 20px でちょうど収まる高さ
        expect(stackFit(30, room(5, 20))).toEqual({ size: 20, cols: 6 });
        // 16px でも収まらないので、横に並べる数を増やす
        expect(stackFit(60, room(5, 16))).toEqual({ size: 16, cols: 12 });
        expect(stackFit(5, 999, { size: 50, sizes: [10, 30] })).toEqual({ size: 30, cols: 6 });
    });

    it('縮図の点は列の幅に入るだけ並べて下から積み、いちばん高い塔が高さに収まる大きさにする', () => {
        const segs = stackSegments([4, 0, 9], l);
        const { r, dots } = stackMiniDots(segs, (x) => x / 2, 40);
        expect(dots).toHaveLength(13);
        expect(r).toBeGreaterThan(0);
        expect(Math.max(...dots.map((d) => d.y + r))).toBeLessThanOrEqual(40);
        expect(Math.min(...dots.map((d) => d.y - r))).toBeGreaterThanOrEqual(0);
        // 1 列目（4 件。幅 82 → 縮図で 0〜41）の点は 1 列目の中
        expect(dots.slice(0, 4).every((d) => d.x > 0 && d.x < 41)).toBe(true);
    });
});

interface P { id: string; name: string }
const people = (n: number, y: number): P[] => Array.from({ length: n }, (_, i) => ({ id: `${y}-${i}`, name: `人 ${y}-${i}` }));
const PERIODS: StackPeriod<P>[] = [2019, 2020, 2021, 2022].map((y, i) => ({ key: String(y), label: `${y}年`, short: String(y), items: people([2, 0, 0, 3][i], y) }));

describe('StackTimeline', () => {
    // jsdom は canvas を描画しない。縮図はブラウザーで確認する。
    beforeEach(() => { vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null); });
    it('枠の寸法だけが変わったときは塔を描き直さない', () => {
        const draw = vi.fn((p: P) => p.name);
        render(<StackTimeline label="年表" periods={PERIODS} itemKey={p => p.id} itemLabel={p => p.name} renderItem={draw} />);
        expect(draw).toHaveBeenCalled();
        draw.mockClear();
        Object.defineProperty(el('.stk-scroll'), 'clientWidth', { value: 600 });
        resize();
        expect(draw).not.toHaveBeenCalled();
    });
    it('塔・まとめた空き列・軸を描き、項目と期間を押すと知らせ、選択と目印に印を付ける', async () => {
        const onItem = vi.fn();
        const onPeriod = vi.fn();
        const segs = vi.fn();
        function View() {
            const ref = useRef<HTMLDivElement>(null);
            return <StackTimeline label="メンバーの年表" unit="名" periods={PERIODS} itemKey={(p) => p.id} itemLabel={(p) => `${p.name}・参加`} renderItem={(p) => <b>{p.name[0]}</b>} onItem={onItem} onPeriod={onPeriod} active="2022-1" mark="2019-0" scrollRef={ref} onLayout={segs} />;
        }
        render(<View />);
        await settle();
        expect(el('.stk-scroll').getAttribute('aria-label')).toBe('メンバーの年表');
        expect(el('.stk-scroll').hasAttribute('data-scroll-overview')).toBe(true);
        expect([...document.querySelectorAll('.stk-tower')].map((t) => t.getAttribute('aria-label'))).toEqual(['2019年 2名', '2022年 3名']);
        expect(document.querySelectorAll('.stk-seg.empty')).toHaveLength(2);
        expect(el('.stk-axis.empty .sr-only').textContent).toBe('2020年〜2021年 0名');
        expect(el('.stk-axis.empty small').textContent).toBe('〜2021');
        expect([...document.querySelectorAll('[data-scroll-mark]')].map((n) => n.getAttribute('data-scroll-mark'))).toEqual(['2019', '2020', '2022']);
        // 項目はボタンで、名前は吹き出しと読み上げ
        const item = el('.stk-item[data-chart-tip="人 2022-1・参加"]');
        expect(item.tagName).toBe('BUTTON');
        expect(item.classList.contains('on')).toBe(true);
        expect(item.getAttribute('aria-pressed')).toBe('true');
        expect(el('.stk-item[data-chart-tip="人 2019-0・参加"]').classList.contains('me')).toBe(true);
        click('.stk-item[data-chart-tip="人 2019-1・参加"]');
        expect(onItem).toHaveBeenCalledWith(PERIODS[0].items[1]);
        click('.stk-axis-label[data-key="2022"]');
        expect(onPeriod).toHaveBeenCalledWith(PERIODS[3]);
        expect(el('.stk-axis-label[data-key="2022"]').getAttribute('aria-label')).toBe('2022年 3名を表示');
        // 列の並びを知らせる（空き列のまとめを含む）
        expect(segs.mock.calls.at(-1)![0].map((g: { kind: string }) => g.kind)).toEqual(['period', 'empty', 'period']);
        // 下にミニマップ（縦横の ScrollMap）
        expect(el('.stk-controls .scroll-overview').className).toBe('scroll-overview x both');
        expect(el('.stk-controls .scroll-overview').getAttribute('aria-label')).toBe('メンバーの年表の表示位置');
    });

    it('onItem・onPeriod がなければ項目は読み取り用の画像、軸は文字だけにする', () => {
        render(<StackTimeline label="年表" periods={PERIODS} itemKey={(p) => p.id} itemLabel={(p) => p.name} renderItem={(p) => p.name[0]} />);
        const item = el('.stk-item');
        expect(item.tagName).toBe('SPAN');
        expect(item.getAttribute('role')).toBe('img');
        expect(item.tabIndex).toBe(0);
        expect(document.querySelector('button.stk-axis-label')).toBeNull();
        expect(el('.stk-axis:not(.empty) small').textContent).toBe('2件');
    });
});

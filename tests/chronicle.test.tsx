// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { Chronicle, ChronicleMap, chronicleTicks, chronicleX, type ChronicleEvent, type ChronicleSpan } from '../src/ui/Chronicle';
import { domSetup, el, render } from './dom';

domSetup();

describe('年表の計算', () => {
    it('年を左端からの位置にする（1 年の幅に比例）', () => {
        expect(chronicleX(1950, 1940, 24)).toBe(240);
        expect(chronicleX(1940.5, 1940, 24)).toBe(12);
    });

    it('目盛りは step の倍数の年だけ（範囲の両端を含む）', () => {
        expect(chronicleTicks(1935, 1980, 10)).toEqual([1940, 1950, 1960, 1970, 1980]);
        expect(chronicleTicks(1940, 1960, 0)).toEqual([]);
    });

});

describe('Chronicle', () => {
    const spans: ChronicleSpan[] = [
        { key: 'a', label: 'バウハウス', from: 1919, to: 1933, row: 2, lead: 1910, tail: 1945, icon: <svg /> },
        { key: 'b', label: 'アール・デコ', from: 1925, to: 1950, row: 4, tone: 'soft', years: 'from', fromLabel: 'この頃' },
    ];
    const events: ChronicleEvent[] = [
        { key: 'x', at: 1929, label: '大恐慌', row: 6, tone: 'pri' },
        { key: 'y', at: 1908, label: '装飾は罪悪である', row: 0, when: '1908-', direction: 'horizontal' },
    ];

    it('年と行で帯・前触れ・続き・出来事を置き、幅は年の範囲に比例する', () => {
        render(<Chronicle label="デザイン史" from={1900} to={1950} rows={8} yearWidth={20} spans={spans} events={events} eras={[{ key: 'w', label: 'WW I', from: 1914, to: 1918 }]} />);
        const root = el('.chronicle');
        expect(root.style.width).toBe('1000px');
        expect(root.style.getPropertyValue('--chr-h')).toBe('192px');
        const bar = el('.chr-span.pri .chr-bar');
        expect([bar.style.left, bar.style.width]).toEqual(['380px', '280px']);
        expect(el('.chr-span.pri').style.top).toBe('48px');
        expect([el('.chr-lead').style.left, el('.chr-lead').style.width]).toEqual(['200px', '180px']);
        expect([el('.chr-tail').style.left, el('.chr-tail').style.width]).toEqual(['660px', '240px']);
        expect(el('.chr-era').style.left).toBe('280px');
        // 始まりの丸がある帯は、始まりの年を丸の右へずらす
        expect(el('.chr-span.pri .chr-year').className).toContain('after-badge');
        // 片側だけの年・始まりの年の代わりの文字。年表の右端まで続く帯の終わりの年は書かない
        expect([...document.querySelectorAll('.chr-span.soft .chr-year')].map((n) => n.textContent)).toEqual(['この頃']);
        const ev = el('.chr-event.pri');
        expect([ev.style.left, ev.style.top]).toEqual(['580px', '144px']);
        expect(el('.chr-event.h .chr-when').textContent).toBe('1908-');
    });

    it('10 年ごとの線に data-scroll-mark を付け（量の棒は出さない）、読み上げは年の順の一覧にする', () => {
        render(<Chronicle label="デザイン史" from={1900} to={1950} rows={8} spans={spans} events={events} />);
        const marks = [...document.querySelectorAll<HTMLElement>('.chr-grid')].map((n) => [n.dataset.scrollMark, n.dataset.scrollValue]);
        expect(marks).toEqual([['1900', undefined], ['1910', undefined], ['1920', undefined], ['1930', undefined], ['1940', undefined], ['1950', undefined]]);
        expect(el('.chronicle').getAttribute('aria-label')).toBe('デザイン史');
        expect([...document.querySelectorAll('.chronicle .sr-only li')].map((n) => n.textContent)).toEqual([
            '1908- 装飾は罪悪である',
            '1919〜1933年 バウハウス',
            '1925〜1950年 アール・デコ',
            '1929年 大恐慌',
        ]);
    });

    it('縮図は左右の余白を含む全体に対する割合で帯・前触れ・続き・点・網を置く（本文と窓の範囲が一致する）', () => {
        // 幅 1000px ＋余白 24px × 2 = 1048px。1919 年は 24 + 380 = 404px
        render(<ChronicleMap from={1900} to={1950} rows={8} yearWidth={20} spans={spans} events={events} eras={[{ key: 'w', label: 'WW I', from: 1914, to: 1918 }]} />);
        const near = (v: string, px: number, of = 1048) => expect(parseFloat(v)).toBeCloseTo((px / of) * 100, 3);
        const bar = el('.chr-map-span.pri > i:not(.lead):not(.tail)');
        near(bar.style.left, 404);
        near(bar.style.width, 280);
        near(el('.chr-map-span.pri > i.lead').style.left, 224);
        near(el('.chr-map-span.pri > i.tail').style.width, 240);
        // 行 2 の帯は行の中ほど（2 × 24 + 12 = 60px / 192px）、行 6 の点は 6 × 24 + 22 = 166px
        near(el('.chr-map-span.pri').style.top, 60, 192);
        const dot = el('.chr-map-dot.pri');
        near(dot.style.left, 604);
        near(dot.style.top, 166, 192);
        near(el('.chr-map-era').style.left, 304);
    });
});

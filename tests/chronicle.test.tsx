// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { Chronicle, chronicleCounts, chronicleTicks, chronicleX, type ChronicleEvent, type ChronicleSpan } from '../src/ui/Chronicle';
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

    it('目盛りごとの量は、その間にある出来事と、そこで始まる帯の数', () => {
        expect(chronicleCounts([1940, 1950, 1960], [{ from: 1943 }, { from: 1961 }], [{ at: 1940 }, { at: 1949 }, { at: 1950 }])).toEqual([3, 1, 1]);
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

    it('10 年ごとの線に data-scroll-mark と量を付け、読み上げは年の順の一覧にする', () => {
        render(<Chronicle label="デザイン史" from={1900} to={1950} rows={8} spans={spans} events={events} />);
        const marks = [...document.querySelectorAll<HTMLElement>('.chr-grid')].map((n) => [n.dataset.scrollMark, n.dataset.scrollValue]);
        expect(marks).toEqual([['1900', '1'], ['1910', '1'], ['1920', '2'], ['1930', '0'], ['1940', '0'], ['1950', '0']]);
        expect(el('.chronicle').getAttribute('aria-label')).toBe('デザイン史');
        expect([...document.querySelectorAll('.chronicle .sr-only li')].map((n) => n.textContent)).toEqual([
            '1908- 装飾は罪悪である',
            '1919〜1933年 バウハウス',
            '1925〜1950年 アール・デコ',
            '1929年 大恐慌',
        ]);
    });
});

// @vitest-environment jsdom
// 表示の負荷を増やさない決まり（要素を増やさない・測るのをまとめる・変わらないときは描き直さない）の回帰テスト。
import { act } from 'react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { AvatarStack } from '../src/ui/Avatar';
import { fitAvatars } from '../src/ui/avatarFit';
import { expect, it, vi } from 'vitest';
import { afterLayout, measureThenWrite } from '../src/ui/frame';
import { RollingNumber, Collapse } from '../src/ui/Motion';
import { AppShell } from '../src/ui/Shell';
import { Combobox } from '../src/ui/Form';
import { Select } from '../src/ui/Controls';
import { DatePicker } from '../src/ui/DatePicker';
import { DataTable } from '../src/ui/Table';
import { Kpi, KpiBand } from '../src/ui/Kpi';
import { LineChart } from '../src/ui/Chart';
import { ColumnChart } from '../src/ui/Plot';
import { CodeBlock } from '../src/ui/Code';
import { pickSuggestions } from '../src/ui/Search';
import { useScrollFocus } from '../src/ui/A11y';
import { useRef } from 'react';
import { domSetup, observers, render, el, event, frame, resize, advance, key, click, input } from './dom';
domSetup();
it('コードの地の文に装飾のための要素を足さず、桁と改行と色を保つ', () => {
    const code = 'abc\n\nconst 名前 = 2';
    render(<CodeBlock code={code} language="ts" />);
    const lines = document.querySelectorAll('.cb-ln');
    expect(lines).toHaveLength(3);
    expect(lines[0].childElementCount).toBe(0);
    expect(el('.cb-b code').textContent).toBe(code + '\n');
    expect(el('.cb-w').textContent).toBe('名前');
    expect(el('.t-keyword').textContent).toBe('const');
    expect(el('.t-number').textContent).toBe('2');
});
it('回る数字は桁ごとに帯の要素を 1 つだけ作り、文字として置くのは今の数字だけにする', () => {
    render(<RollingNumber value={1280} />);
    const cols = [...document.querySelectorAll<HTMLElement>('.roll-col')];
    expect(cols).toHaveLength(4);
    expect(document.querySelectorAll('.roll *')).toHaveLength(4 * 2 + 1);
    expect(cols.map(c => c.textContent)).toEqual(['1', '2', '8', '0']);
    const strips = cols.map(c => c.querySelector<HTMLElement>('.roll-strip')!);
    expect(strips.map(s => s.childNodes.length)).toEqual([0, 0, 0, 0]);
    expect(strips.map(s => s.style.transform)).toEqual(['translateY(-10%)', 'translateY(-20%)', 'translateY(-80%)', 'translateY(0%)']);
    // 値が変わっても帯は作り直さず、位置と今の数字の文字だけが変わる
    render(<RollingNumber value={1295} />);
    expect([...document.querySelectorAll('.roll-strip')]).toEqual(strips);
    expect(cols.map(c => c.textContent)).toEqual(['1', '2', '9', '5']);
});
it('測る処理は先にすべて呼び、書き込みはそのあとでまとめて行う', async () => {
    const order: string[] = [];
    measureThenWrite(() => { order.push('読む1'); return () => order.push('書く1'); });
    measureThenWrite(() => { order.push('読む2'); return () => order.push('書く2'); });
    measureThenWrite(() => { order.push('読む3'); });
    expect(order).toEqual([]);
    await Promise.resolve();
    expect(order).toEqual(['読む1', '読む2', '読む3', '書く1', '書く2']);
    measureThenWrite(() => { order.push('次'); });
    await Promise.resolve();
    expect(order.at(-1)).toBe('次');
});
it('描いたあとの処理は描画のあとに 1 回呼び、取り消すと呼ばない', () => {
    const cb = vi.fn();
    afterLayout(cb);
    expect(cb).not.toHaveBeenCalled();
    frame();
    expect(cb).toHaveBeenCalledTimes(1);
    afterLayout(cb)();
    frame();
    expect(cb).toHaveBeenCalledTimes(1);
});
it('一度に描いたCollapseは、高さをすべて測ってからまとめて書く', async () => {
    const log: string[] = [];
    const height = vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(() => { log.push('読む'); return 40; });
    render(<>{[1, 2, 3].map(i => <Collapse key={i} open><p>中身</p></Collapse>)}</>);
    const outers = [...document.querySelectorAll<HTMLElement>('.collapse')];
    outers.forEach(o => { const s = o.style; Object.defineProperty(s, 'height', { configurable: true, set(v: string) { log.push('書く'); s.setProperty('height', v); }, get: () => s.getPropertyValue('height') }); });
    log.length = 0;
    render(<>{[1, 2, 3].map(i => <Collapse key={i} open><p>変わった中身</p></Collapse>)}</>);
    await act(async () => { await Promise.resolve(); });
    expect(log.slice(0, 6)).toEqual(['読む', '読む', '読む', '書く', '書く', '書く']);
    expect(outers.map(o => o.style.getPropertyValue('height'))).toEqual(['40px', '40px', '40px']);
    height.mockRestore();
});
it('枠は窓の幅が変わっても、骨組みが変わらなければ描き直さない', () => {
    let renders = 0;
    function Side() { renders++; return <span>メニュー</span>; }
    vi.stubGlobal('innerWidth', 1440);
    render(<AppShell title="画面" collapse={{ collapsed: false, onChange: () => undefined }} side={() => <Side />}>本文</AppShell>);
    const first = renders;
    for (const width of [1439, 1400, 1300, 1200]) { vi.stubGlobal('innerWidth', width); event(window, 'resize'); }
    expect(renders).toBe(first);
    expect(el('.app').classList.contains('side-min')).toBe(false);
    // 畳む幅を下回ったら描き直して、左メニューをアイコンの列にする
    vi.stubGlobal('innerWidth', 900);
    event(window, 'resize');
    expect(renders).toBeGreaterThan(first);
    expect(el('.app').classList.contains('side-min')).toBe(true);
});
it('階層の表はスクロールでは行を測り直さず、大きさが変わったときと描き直したあとに測り直す', () => {
    const depths = [0, ...Array(199).fill(1)];
    const rows = depths.map((_, i) => [{ content: `行${i}` }, { content: i }]);
    const measured: number[] = [];
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        const i = this instanceof HTMLTableRowElement ? this.sectionRowIndex : -1;
        if (i >= 0) measured.push(i);
        const top = i >= 0 ? (i + 1) * 30 - (this.closest('.data-table-scroll')?.scrollTop ?? 0) : 0;
        return { top, left: 0, right: 100, bottom: top + 30, width: 100, height: 30, x: 0, y: top, toJSON: () => ({}) };
    });
    render(<DataTable label="階層" stickyHead depths={depths} columns={['名前', '値']} rows={rows} />);
    const sc = el('.data-table-scroll');
    expect(measured).toEqual([0, 199]);
    rect.mockClear();
    Object.defineProperty(sc, 'scrollTop', { configurable: true, writable: true, value: 40 });
    event(sc, 'scroll');
    const afterFirst = rect.mock.calls.length;
    sc.scrollTop = 45;
    event(sc, 'scroll');
    sc.scrollTop = 50;
    event(sc, 'scroll');
    expect(afterFirst).toBe(0);
    expect(rect.mock.calls.length).toBe(0);
    const settled = rect.mock.calls.length;
    sc.scrollTop = 52;
    event(sc, 'scroll');
    expect(rect.mock.calls.length).toBe(settled);
    expect(document.querySelectorAll('tr.stuck').length).toBeGreaterThan(0);
    resize();
    expect(rect.mock.calls.length).toBeGreaterThan(settled);
    expect(measured).toEqual([0, 199, 0, 199]);
});
it('グラフは画面に出る前に、置き場所の実際の幅で描く', () => {
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(360);
    render(<><LineChart series={[{ label: '人数', values: [1, 2, 3] }]} /><ColumnChart labels={['a', 'b']} series={[{ label: '件数', values: [1, 2] }]} /></>);
    expect([...document.querySelectorAll('svg[role=img]')].map(s => s.getAttribute('width'))).toEqual(['360', '360']);
});
it('グラフの幅だけが変わるときは点ごとの読み上げや操作の内容を作り直さない', () => {
    const width = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(640);
    const label = vi.fn(() => '件数');
    const series = [{ get label() { return label(); }, values: [1, 2, 3] }, { label: '人数', values: [4, 5, 6] }];
    const labels = ['前々回', '前回', '今回'];
    render(<><LineChart xLabels={labels} series={series} /><ColumnChart labels={labels} series={series} /></>);
    const before = el('.line-hits span').getAttribute('data-chart-tip');
    label.mockClear();
    width.mockReturnValue(320);
    resize();
    expect([...document.querySelectorAll('svg[role=img]')].map(s => s.getAttribute('width'))).toEqual(['320', '320']);
    expect(el('.line-hits span').getAttribute('data-chart-tip')).toBe(before);
    expect(el('.plot table').textContent).toContain('件数');
    expect(label).not.toHaveBeenCalled();
});
it('スクロール枠は中身が続けて変わっても、描いたあとに 1 回だけ確かめる', async () => {
    function Area({ n }: { n: number }) { const ref = useRef<HTMLDivElement>(null); useScrollFocus(ref, '内容'); return <div ref={ref} className="area">{Array.from({ length: n }, (_, i) => <p key={i}>{i}</p>)}</div>; }
    render(<Area n={1} />);
    const area = el('.area');
    let reads = 0;
    Object.defineProperty(area, 'scrollHeight', { configurable: true, get: () => { reads++; return 100; } });
    render(<Area n={2} />);
    await act(async () => { await Promise.resolve(); });
    render(<Area n={3} />);
    await act(async () => { await Promise.resolve(); });
    expect(reads).toBe(0);
    expect(area.hasAttribute('tabindex')).toBe(false);
    frame();
    expect(reads).toBe(1);
    expect(area.getAttribute('role')).toBe('region');
    advance(100);
    expect(reads).toBe(1);
});
it('候補は多く当たっても、先頭で当たるものを前に limit 件だけ選び、件数は全体を数える', () => {
    const items = Array.from({ length: 500 }, (_, i) => ({ key: String(i), title: i % 2 ? `山田 ${i}` : `小山 ${i}` }));
    const [group] = pickSuggestions([{ key: 'g', label: '人', items }], '山', 6);
    expect(group.count).toBe(500);
    expect(group.items.map(it => it.key)).toEqual(['1', '3', '5', '7', '9', '11']);
    const [few] = pickSuggestions([{ key: 'g', label: '人', items: items.slice(0, 4) }], '山', 6);
    expect(few.items.map(it => it.key)).toEqual(['1', '3', '0', '2']);
});


it('KPI帯は組を増やしても各枠の測定用の写しを1個までにする', () => {
    const groups = Array.from({ length: 8 }, (_, i) => ({
        key: String(i),
        summary: <Kpi key={`s${i}`} icon={null} label="合計" value={2} />,
        items: [0, 1].map(j => <Kpi key={`${i}-${j}`} icon={null} label="項目" value={1} />),
    }));
    render(<KpiBand groups={groups} />);
    const copies = document.querySelectorAll('.kpis-measure .kpi');
    expect(copies.length).toBeGreaterThan(0);
    expect(copies.length).toBeLessThanOrEqual(8 * 3);
});

it('縦棒の補間中は操作領域と読み上げ表のために系列名を読み直さない', () => {
    delete document.documentElement.dataset.motion;
    const label = vi.fn(() => '件数');
    const view = (n: number) => <ColumnChart labels={['前', '今']} series={[{ get label() { return label(); }, values: [10, n] }]} legend />;
    render(view(2));
    render(view(8));
    expect(el('.plot table').textContent).toContain('8');
    const old = document.querySelectorAll('.plot-bar')[1].getAttribute('d');
    label.mockClear();
    frame(160);
    expect(document.querySelectorAll('.plot-bar')[1].getAttribute('d')).not.toBe(old);
    frame(500);
    expect(label).not.toHaveBeenCalled();
});

it('幅に収まる顔だけを描き、選択中の顔と残りの件数を保つ', () => {
    const items = Array.from({ length: 2000 }, (_, i) => ({ id: String(i) }));
    const draw = vi.fn((item: { id: string }) => <span>{item.id}</span>);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(240);
    render(<AvatarStack fit items={items} activeId="1999" tip={it => it.id} render={draw} />);
    expect(draw.mock.calls.length).toBeLessThan(30);
    expect(el('.avstack').textContent).toBe('012345671999+1991');
    const more = vi.fn((rest: number) => rest === 9996 ? 0 : 60);
    expect(fitAvatars(10000, 89, 26, more).shown).toBe(4);
    expect(more.mock.calls.length).toBeLessThan(6);
});

it('顔の並びはサーバーの全件を引き継いだあと、測った幅に合わせる', async () => {
    const items = Array.from({ length: 8 }, (_, i) => ({ id: String(i) }));
    const view = <AvatarStack fit items={items} tip={it => it.id} render={it => <b>{it.id}</b>} />;
    const container = document.createElement('div');
    container.innerHTML = renderToString(view);
    expect(container.querySelectorAll('b')).toHaveLength(8);
    const first = container.querySelector('b');
    const onRecoverableError = vi.fn();
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(50);
    let root!: ReturnType<typeof hydrateRoot>;
    await act(async () => { root = hydrateRoot(container, view, { onRecoverableError }); });
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(container.querySelector('b')).toBe(first);
    expect(container.textContent).toBe('0+7');
    act(() => root.unmount());
});

it('閉じた枠は高さを監視せず、開き直したときに再開する', () => {
    const view = (open: boolean) => <Collapse open={open}>中身</Collapse>;
    render(view(false));
    expect(observers).toHaveLength(0);
    render(view(true));
    expect(observers).toHaveLength(1);
    render(view(false));
    expect(observers[0].disconnect).toHaveBeenCalledOnce();
    expect(observers).toHaveLength(1);
    render(view(true));
    expect(observers).toHaveLength(2);
});

it('高さの動きが始まらない・中断される場合も、閉じた中身を解放し、開き直しを妨げない', () => {
    delete document.documentElement.dataset.motion;
    const view = (open: boolean) => <Collapse open={open}>{open && <button>操作</button>}</Collapse>;
    render(view(true));
    const box = el('.collapse');
    const running = [{ transitionProperty: 'height' }];
    const animations = vi.fn(() => running);
    Object.defineProperty(box, 'getAnimations', { value: animations });
    render(view(false));
    frame();
    expect(box.textContent).toBe('操作');
    event(box, 'transitioncancel');
    frame();
    expect(box.textContent).toBe('操作');
    animations.mockReturnValue([]);
    event(box, 'transitioncancel');
    frame();
    expect(box.childElementCount).toBe(0);
    render(view(true));
    render(view(false));
    render(view(true));
    frame();
    expect(box.textContent).toBe('操作');
    render(view(false));
    frame();
    expect(box.childElementCount).toBe(0);
});

it('パネルの幅だけを連続して変えても左メニューは再描画しない。中身の変更は反映する', () => {
    vi.stubGlobal('innerWidth', 1440);
    const menu = vi.fn(() => <span>左の一覧</span>);
    const view = (side: () => React.ReactNode) => (
        <AppShell title="画面" side={side} panel={{ open: true, onClose: vi.fn(), resize: true, content: '詳細' }}>本文</AppShell>
    );
    render(view(menu));
    const width = () => Number(el('.pslot-handle').getAttribute('aria-valuenow'));
    const before = width();
    menu.mockClear();
    for (let i = 0; i < 5; i++) key('.pslot-handle', 'ArrowLeft');
    expect(width()).toBe(before + 80);
    expect(menu).not.toHaveBeenCalled();
    render(view(() => <span>新しい一覧</span>));
    expect(document.body.textContent).toContain('新しい一覧');
});

it('選択肢の端でも全件を取り直さず、親の更新で移動中の項目を変えない', () => {
    const options = Array.from({ length: 100 }, (_, i) => ({ value: String(i), label: '項目' + i }));
    const view = (label: string) => <Select label={label} options={options} value="1" onChange={() => {}} />;
    render(view('対象'));
    click('.select-btn');
    const scan = vi.spyOn(el('[role=listbox]'), 'querySelectorAll');
    const move = (direction: string, i: number) => {
        key('[role=listbox]', direction);
        expect(document.activeElement?.textContent).toBe('項目' + i);
    };
    move('ArrowUp', 0);
    move('ArrowUp', 0);
    move('End', 99);
    move('ArrowDown', 99);
    move('Home', 0);
    expect(scan).not.toHaveBeenCalled();
    scan.mockRestore();
    render(view('変更'));
    expect(document.activeElement?.textContent).toBe('項目0');
    move('ArrowDown', 1);
});

it('候補の移動では一覧を再作成せず、絞り込みや入れ替えの後は新しい候補を強調する', () => {
    let reads = 0;
    const options = Array.from({ length: 100 }, (_, i) => ({
        value: String(i),
        get label() { reads++; return '候補' + i; },
    }));
    const pick = vi.fn();
    const view = (items: typeof options) => <Combobox label="検索" options={items} value="3" onChange={pick} />;
    render(view(options));
    click('input');
    const active = () => {
        const row = el('[role=option].on');
        expect(el('input').getAttribute('aria-activedescendant')).toBe(row.id);
        return row.textContent;
    };
    expect(active()).toBe('候補3');
    expect(document.querySelectorAll('[role=option] svg.sel-check')).toHaveLength(1);
    reads = 0;
    for (let i = 0; i < 10; i++) key('input', 'ArrowDown');
    expect(active()).toBe('候補13');
    expect(reads).toBeLessThan(20);
    input('input', '9');
    expect(active()).toBe('候補9');
    render(view([...options].reverse()));
    expect(active()).toBe('候補99');
    key('input', 'Enter');
    expect(pick).toHaveBeenLastCalledWith('99');
    expect(document.querySelector('[role=listbox]')).toBeNull();
});

it('日付を開いて同じ月の中を移るときはカレンダーを複製しない', () => {
    const copy = vi.spyOn(HTMLTableElement.prototype, 'cloneNode');
    render(<DatePicker label="日付" value="2026-01-04" today="2026-01-04" onChange={vi.fn()} />);
    click('.select-btn');
    for (let i = 0; i < 15; i++) key('[role=grid]', 'ArrowRight');
    expect(document.activeElement?.getAttribute('aria-label')).toBe('2026年1月19日 月曜日');
    expect(copy).not.toHaveBeenCalled();
    copy.mockRestore();
});

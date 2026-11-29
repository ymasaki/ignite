// @vitest-environment jsdom
import { useState } from 'react';
import { expect, it, vi } from 'vitest';
import { Checkbox, RadioGroup, Switch, NumberField, Combobox } from '../src/ui/Form';
import { FormField } from '../src/ui/Field';
import { TextArea, TextField, PasswordField } from '../src/ui/TextArea';
import { OtpField } from '../src/ui/OtpField';
import { Scrubber } from '../src/ui/Scrubber';
import { SearchSuggest } from '../src/ui/Search';
import { DataTable } from '../src/ui/Table';
import { domSetup, render, el, event, click, input, key, frame, host } from './dom';
domSetup();
it('見出し・補足・検証エラーを入力と結び、入力内容を通知する', () => {
    const change = vi.fn();
    render(<FormField label="名前" hint="姓名" error="必須です" required><TextField value="" onChange={change}/></FormField>);
    const field = el<HTMLInputElement>('input');
    expect(el<HTMLLabelElement>('label').htmlFor).toBe(field.id);
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(field.getAttribute('aria-required')).toBe('true');
    expect(field.getAttribute('aria-describedby')!.split(' ').map(id => document.getElementById(id)!.textContent)).toEqual(['姓名', '必須です']);
    input('input', '山田');
    expect(change).toHaveBeenLastCalledWith('山田');
    render(<TextArea label="メモ" value="" onChange={change} maxLength={20} rows={2}/>);
    input('textarea', '記録');
    expect(change).toHaveBeenLastCalledWith('記録');
    expect(el<HTMLTextAreaElement>('textarea').maxLength).toBe(20);
});
it('パスワードの表示を切り替え、フォーム送信で伏せ直す', () => {
    const change = vi.fn();
    render(<form><PasswordField label="鍵" value="abc" onChange={change}/></form>);
    expect(el<HTMLInputElement>('input').type).toBe('password');
    click('button');
    expect(el<HTMLInputElement>('input').type).toBe('text');
    input('input', 'def');
    expect(change).toHaveBeenCalledWith('def');
    event(el('form'), 'submit');
    expect(el<HTMLInputElement>('input').type).toBe('password');
});
it('チェックの中間状態・ラジオの無効・switchの入切を通知する', () => {
    const change = vi.fn();
    render(<><Checkbox label="項目" checked={false} indeterminate onChange={change}/><RadioGroup label="選択" value="a" options={[{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }, { value: 'c', label: 'C', disabled: true }]} onChange={change}/><Switch label="通知" checked={false} onChange={change}/></>);
    expect(el<HTMLInputElement>('[type=checkbox]').indeterminate).toBe(true);
    click('[type=checkbox]');
    expect(change).toHaveBeenLastCalledWith(true);
    click('[value=b]');
    expect(change).toHaveBeenLastCalledWith('b');
    change.mockClear();
    click('[value=c]');
    expect(change).not.toHaveBeenCalled();
    click('[role=switch]');
    expect(change).toHaveBeenLastCalledWith(true);
});
it('数値欄は全角入力を確定し、上下限・矢印・IMEを区別する', () => {
    const change = vi.fn();
    function Field() { const [value, set] = useState<number | null>(1); return <NumberField label="量" value={value} onChange={v => { set(v); change(v); }} min={0} max={2} step={0.1} unit="kg"/>; }
    render(<Field />);
    input('input', '３');
    expect(el('input').getAttribute('aria-valuenow')).toBe('3');
    key('input', 'Enter');
    expect(change).toHaveBeenLastCalledWith(2);
    expect(el<HTMLButtonElement>('[aria-label="量を増やす"]').disabled).toBe(true);
    // 記号だけで動作が明らかな増減は吹き出しを出さない（読み上げの名前は残す）
    expect(el('[aria-label="量を増やす"]').hasAttribute('data-tip')).toBe(false);
    expect(el('[aria-label="量を減らす"]').hasAttribute('data-tip')).toBe(false);
    key('input', 'ArrowDown');
    expect(change).toHaveBeenLastCalledWith(1.9);
    input('input', '０．５');
    key('input', 'ArrowUp');
    expect(change).toHaveBeenLastCalledWith(0.6);
    change.mockClear();
    key('input', 'Enter', { isComposing: true });
    expect(change).not.toHaveBeenCalled();
    input('input', '文字');
    event(el('input'), 'focusout');
    expect(change).toHaveBeenLastCalledWith(null);
    click('[aria-label="量を増やす"]');
    expect(change).toHaveBeenLastCalledWith(0.1);
});
it('数値の外部更新は未確定の下書きを置き換える', () => {
    const change = vi.fn();
    render(<NumberField value={1} label="量" onChange={change}/>);
    input('input', '99');
    render(<NumberField value={2} label="量" onChange={change}/>);
    expect(el<HTMLInputElement>('input').value).toBe('2');
    event(el('input'), 'focusout');
    expect(change).not.toHaveBeenCalled();
});
it('確認コードは全角・余分な文字を正規化して完了通知する', () => {
    const change = vi.fn(), complete = vi.fn();
    function Code() { const [v, set] = useState(''); return <OtpField label="コード" length={4} value={v} onChange={v => { set(v); change(v); }} onComplete={complete}/>; }
    render(<Code />);
    event(el('input'), 'focusin');
    input('input', '１２ a３４５');
    frame();
    expect(change).toHaveBeenLastCalledWith('1234');
    expect(complete).toHaveBeenCalledExactlyOnceWith('1234');
    expect(document.querySelectorAll('.otp-cell.filled')).toHaveLength(4);
    click('input');
    frame();
    expect(el<HTMLInputElement>('input').selectionStart).toBe(4);
    event(el('input'), 'focusout');
    expect(el('.otp').classList.contains('focus')).toBe(false);
});
it('Comboboxは絞り込み・循環選択・変換確定・選択解除を区別する', () => {
    const change = vi.fn();
    const options = [{ value: 'a', label: 'Alpha' }, { value: 'b', label: 'Beta', meta: 2, lead: 'B' }];
    function Combo() { const [v, set] = useState<string | null>('a'); return <Combobox label="候補" value={v} options={options} onChange={v => { set(v); change(v); }}/>; }
    render(<Combo />);
    click('input');
    expect(el('input').getAttribute('aria-expanded')).toBe('true');
    key('input', 'ArrowUp');
    expect(el('[role=option].on').textContent).toContain('Beta');
    key('input', 'Enter', { keyCode: 229 });
    expect(change).not.toHaveBeenCalled();
    key('input', 'Enter');
    expect(change).toHaveBeenLastCalledWith('b');
    input('input', 'zzz');
    expect(el('.combo-empty').textContent).toBe('該当なし');
    key('input', 'Escape');
    expect(el<HTMLInputElement>('input').value).toBe('Beta');
    input('input', '');
    event(el('input'), 'focusout');
    expect(change).toHaveBeenLastCalledWith(null);
    key('input', 'ArrowDown');
    click('[role=option]');
    expect(change).toHaveBeenLastCalledWith('a');
});
it('検索候補はキーボード選択と追加検索を通知し、候補だけをEscで閉じる', () => {
    const select = vi.fn(), more = vi.fn(), change = vi.fn();
    const groups = [{ key: 'g', label: '人', items: [{ key: 'a', title: '山田', reading: 'やまだ' }, { key: 'b', title: '山本', reading: 'やまもと' }] }];
    render(<SearchSuggest label="検索" placeholder="人で絞り込み" value="山" onChange={change} groups={groups} onSelect={select} more={{ label: 'ほかも探す', onSelect: more }}/>);
    event(el('input'), 'focusin');
    expect(document.querySelectorAll('[role=option]')).toHaveLength(3);
    key('input', 'ArrowUp');
    key('input', 'Enter');
    expect(more).toHaveBeenCalledOnce();
    expect(el('input').getAttribute('aria-expanded')).toBe('true');
    key('input', 'ArrowDown');
    key('input', 'Enter');
    expect(select).toHaveBeenLastCalledWith(groups[0].items[0]);
    expect(el('input').getAttribute('aria-expanded')).toBe('false');
    key('input', 'ArrowDown');
    expect(key('input', 'Escape').defaultPrevented).toBe(true);
    input('input', '山本');
    expect(change).toHaveBeenCalledWith('山本');
    event(document.body, 'pointerdown');
    expect(el('input').getAttribute('aria-expanded')).toBe('false');
});
it('帯の数値をキーとポインタで変更し、ドラッグ解除と上限を守る', () => {
    const change = vi.fn();
    render(<Scrubber label="音量" value={50} min={0} max={100} step={5} ticks={4} onChange={change}/>);
    key('[role=slider]', 'ArrowRight');
    expect(change).toHaveBeenLastCalledWith(55);
    key('[role=slider]', 'PageDown');
    expect(change).toHaveBeenLastCalledWith(0);
    key('[role=slider]', 'End');
    expect(change).toHaveBeenLastCalledWith(100);
    const slider = el('[role=slider]');
    vi.spyOn(slider, 'getBoundingClientRect').mockReturnValue({ left: 0, width: 200 } as DOMRect);
    event(slider, 'pointerdown', { button: 0, pointerId: 1, clientX: 50 });
    expect(change).toHaveBeenLastCalledWith(25);
    event(slider, 'pointermove', { clientX: 500 });
    expect(change).toHaveBeenLastCalledWith(100);
    event(slider, 'pointercancel');
    expect(slider.classList.contains('drag')).toBe(false);
    change.mockClear();
    event(slider, 'pointermove', { clientX: 1 });
    expect(change).not.toHaveBeenCalled();
});
it('表の選択・全選択・並べ替えを通知し、空と読込中の状態を区別する', () => {
    const select = vi.fn(), sort = vi.fn();
    const rows = [[{ content: 'A' }, { content: 5, ratio: 0.5 }], [{ content: 'B' }, { content: 2, ratio: 1 }]];
    render(<DataTable label="一覧" columns={[{ label: '名前', sortable: true }, '数']} rows={rows} rowKeys={['a', 'b']} selected={['a']} onSelect={select} onSort={sort} sort={{ column: 0, dir: 'desc' }} stickyHead depths={[0, 1]}/>);
    expect(el('th[aria-sort]').getAttribute('aria-sort')).toBe('descending');
    click('.th-sort');
    expect(sort).toHaveBeenCalledWith(0);
    click('tbody input');
    expect(select).toHaveBeenLastCalledWith([]);
    click('thead input');
    expect(select).toHaveBeenLastCalledWith(['a', 'b']);
    expect(host.textContent).toContain('第2階層');
    expect(document.querySelector('.heat-2')).not.toBeNull();
    render(<DataTable label="一覧" columns={['名前']} rows={[]} empty="データなし"/>);
    expect(host.textContent).toContain('データなし');
    render(<DataTable label="一覧" columns={['名前']} rows={rows} loading/>);
    expect(el('table').getAttribute('aria-busy')).toBe('true');
    expect(document.querySelector('[role=status]')).not.toBeNull();
});
it('階層の表はスクロール直後に固定クラスを同期反映し、再描画や読込中への切り替えでも整合を保つ', () => {
    const depths = [0, 1, 2, 2, 1];
    const rows = depths.map((_, i) => [{ content: `行${i}` }, { content: i }]);
    const keys = ['a', 'b', 'c', 'd', 'e'];
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        const tag = this.tagName;
        const st = tag === 'TBODY' ? (this.closest('.data-table-scroll')?.scrollTop ?? 0) : 0;
        const top = tag === 'TBODY' ? 30 - st : 0;
        const height = tag === 'THEAD' || tag === 'TR' ? 30 : tag === 'TBODY' ? 150 : 120;
        return { top, left: 0, right: 200, bottom: top + height, width: 200, height, x: 0, y: top, toJSON: () => ({}) };
    });
    try {
        render(<DataTable label="階層" stickyHead depths={depths} columns={['名前', '値']} rows={rows} rowKeys={keys} selected={['a']} onSelect={() => undefined}/>);
        const sc = el('.data-table-scroll');
        const trs = () => [...document.querySelectorAll<HTMLTableRowElement>('tbody tr')];
        expect(document.querySelectorAll('tbody tr.stuck')).toHaveLength(0);
        // スクロールイベント直後に React の再描画を待たず同期的に固定クラスと位置が反映される
        Object.defineProperty(sc, 'scrollTop', { configurable: true, writable: true, value: 45 });
        sc.dispatchEvent(new Event('scroll'));
        expect(trs()[0].classList.contains('stuck')).toBe(true);
        expect(trs()[0].classList.contains('stuck-last')).toBe(false);
        expect(trs()[0].style.getPropertyValue('--stuck-top')).toBe('30px');
        expect(trs()[0].style.getPropertyValue('--stuck-z')).toBe('10');
        expect(trs()[1].classList.contains('stuck')).toBe(true);
        expect(trs()[1].classList.contains('stuck-last')).toBe(true);
        expect(trs()[1].style.getPropertyValue('--stuck-top')).toBe('60px');
        expect(trs()[1].style.getPropertyValue('--stuck-z')).toBe('9');
        // 選択変更で React が className を描き直しても固定クラスが維持される
        render(<DataTable label="階層" stickyHead depths={depths} columns={['名前', '値']} rows={rows} rowKeys={keys} selected={['b']} onSelect={() => undefined}/>);
        expect(trs()[0].classList.contains('stuck')).toBe(true);
        expect(trs()[1].classList.contains('stuck')).toBe(true);
        expect(trs()[1].classList.contains('stuck-last')).toBe(true);
        expect(trs()[1].classList.contains('sel')).toBe(true);
        // 先頭へ戻すと固定クラスと CSS 変数が外れる
        sc.scrollTop = 0;
        sc.dispatchEvent(new Event('scroll'));
        expect(document.querySelectorAll('tbody tr.stuck')).toHaveLength(0);
        expect(trs()[0].style.getPropertyValue('--stuck-top')).toBe('');
        expect(trs()[0].style.getPropertyValue('--stuck-z')).toBe('');
        // 再び固定してから loading・stickyHead 解除に切り替えると固定状態が掃除される
        sc.scrollTop = 45;
        sc.dispatchEvent(new Event('scroll'));
        expect(document.querySelectorAll('tbody tr.stuck')).toHaveLength(2);
        const firstRow = trs()[0];
        render(<DataTable label="階層" stickyHead={false} depths={depths} columns={['名前', '値']} rows={rows} rowKeys={keys} selected={['b']} onSelect={() => undefined}/>);
        expect(firstRow.classList.contains('stuck')).toBe(false);
        expect(firstRow.style.getPropertyValue('--stuck-top')).toBe('');
        render(<DataTable label="階層" stickyHead loading depths={depths} columns={['名前', '値']} rows={rows} rowKeys={keys} selected={['b']} onSelect={() => undefined}/>);
        expect(document.querySelectorAll('tbody tr.stuck')).toHaveLength(0);
    } finally {
        rect.mockRestore();
    }
});

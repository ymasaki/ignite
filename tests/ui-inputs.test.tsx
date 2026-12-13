// @vitest-environment jsdom
import { act, useState } from 'react';
import { createPortal } from 'react-dom';
import { expect, it, vi } from 'vitest';
import { Checkbox, RadioGroup, Switch, NumberField, Combobox } from '../src/ui/Form';
import { CampfireButton, HeartButton, StarButton } from '../src/ui/BurstButton';
import { FormField } from '../src/ui/Field';
import { TextArea, TextField, PasswordField } from '../src/ui/TextArea';
import { OtpField } from '../src/ui/OtpField';
import { Scrubber } from '../src/ui/Scrubber';
import { SearchSuggest } from '../src/ui/Search';
import { DataTable } from '../src/ui/Table';
import { domSetup, render, el, event, click, input, key, frame, host, advance } from './dom';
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
it('フローティングラベルは見出しを枠内に結び、単独・FormField・パスワード・複数行で状態を保つ', () => {
    const change = vi.fn();
    // FormField に floating を渡すと上見出し .ff-head を出さず、枠内にラベル・必須（読み上げ外）・補足・エラーを結ぶ
    render(<FormField label="メール" hint="連絡先" error="必須です" required floating><TextField value="" onChange={change}/></FormField>);
    expect(document.querySelector('.ff-head')).toBeNull();
    expect(document.querySelectorAll('label')).toHaveLength(1);
    const label = el<HTMLLabelElement>('label.fl-label');
    const field = el<HTMLInputElement>('.fl-field input');
    expect(label.htmlFor).toBe(field.id);
    expect(el('.fl-label .fl-label-t').textContent).toBe('メール');
    expect(el('.fl-label .ff-req').getAttribute('aria-hidden')).toBe('true');
    expect(field.getAttribute('aria-label')).toBeNull();
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(field.getAttribute('aria-required')).toBe('true');
    expect(field.getAttribute('aria-describedby')!.split(' ').map(id => document.getElementById(id)!.textContent)).toEqual(['連絡先', '必須です']);
    expect(el('.fl-field').classList.contains('filled')).toBe(false);

    // 子の TextField 側にだけ floating を渡しても二重ラベルにならない
    render(<FormField label="氏名"><TextField floating value="佐藤" onChange={change}/></FormField>);
    expect(document.querySelector('.ff-head')).toBeNull();
    expect(document.querySelectorAll('label')).toHaveLength(1);
    expect(el('.fl-field').classList.contains('filled')).toBe(true);

    // 単独の TextField floating は自前の id で結び、value の有無で .filled を切り替える
    render(<TextField label="件名" floating value="" onChange={change}/>);
    expect(el<HTMLLabelElement>('label.fl-label').htmlFor).toBe(el<HTMLInputElement>('input').id);
    expect(el('.fl-field').classList.contains('filled')).toBe(false);
    render(<TextField label="件名" floating value="案内" onChange={change}/>);
    expect(el('.fl-field').classList.contains('filled')).toBe(true);

    // PasswordField floating は表示切り替えと送信時の伏せ直しを保つ
    render(<form><PasswordField label="暗証" floating value="abc" onChange={change}/></form>);
    expect(el<HTMLLabelElement>('label.fl-label').htmlFor).toBe(el<HTMLInputElement>('input').id);
    expect(el('.pw-field.fl-field').classList.contains('filled')).toBe(true);
    expect(el<HTMLInputElement>('input').type).toBe('password');
    click('.pw-toggle');
    expect(el<HTMLInputElement>('input').type).toBe('text');
    event(el('form'), 'submit');
    expect(el<HTMLInputElement>('input').type).toBe('password');

    // TextArea floating は外枠クリックで textarea へ移る
    render(<TextArea label="紹介" floating value="本文" onChange={change} rows={2}/>);
    expect(el('.fl-field.fl-area').classList.contains('filled')).toBe(true);
    expect(el<HTMLLabelElement>('label.fl-label').htmlFor).toBe(el<HTMLTextAreaElement>('textarea').id);
    click('.fl-field.fl-area');
    expect(document.activeElement).toBe(el('textarea'));

    // label なしの TextField floating は通常欄へフォールバックし、group の FormField は上見出しを保つ
    render(<TextField floating value="" onChange={change}/>);
    expect(document.querySelector('.fl-field')).toBeNull();
    expect(document.querySelector('label')).toBeNull();
    render(<FormField label="通知" group floating><span/></FormField>);
    expect(el('.ff-head .ff-label').textContent).toBe('通知');

    // 親と子の指定が異なる場合や Fragment・group 越しでも、枠内は親の判定に統一して消失や二重ラベルを防ぐ
    render(<FormField label="親優先" required floating><TextField floating={false} value="" onChange={change}/></FormField>);
    expect(document.querySelector('.ff-head')).toBeNull();
    expect(document.querySelectorAll('label.fl-label')).toHaveLength(1);
    expect(el('.fl-label .fl-label-t').textContent).toBe('親優先');
    expect(el('.fl-label .ff-req').getAttribute('aria-hidden')).toBe('true');
    expect(el('input').getAttribute('aria-label')).toBeNull();

    render(<FormField label="親オフ" floating={false}><TextField floating value="x" onChange={change}/></FormField>);
    expect(el('.ff-head .ff-label').textContent).toBe('親オフ');
    expect(document.querySelector('.fl-field')).toBeNull();
    expect(document.querySelectorAll('label')).toHaveLength(1);

    render(<FormField label="親オフ鍵" floating={false}><PasswordField floating value="x" onChange={change}/></FormField>);
    expect(document.querySelector('.fl-field')).toBeNull();
    expect(document.querySelectorAll('label')).toHaveLength(1);

    render(<FormField label="親オフ複数" floating={false}><TextArea floating value="x" onChange={change}/></FormField>);
    expect(document.querySelector('.fl-field')).toBeNull();
    expect(document.querySelectorAll('label')).toHaveLength(1);

    render(<FormField label="グループ" group><TextField floating value="x" onChange={change}/></FormField>);
    expect(el('.ff-head .ff-label').textContent).toBe('グループ');
    expect(document.querySelector('.fl-field')).toBeNull();
    expect(document.querySelector('label.fl-label')).toBeNull();

    render(<FormField label="グループ2" group floating><TextField floating value="x" onChange={change}/></FormField>);
    expect(el('.ff-head .ff-label').textContent).toBe('グループ2');
    expect(document.querySelector('.fl-field')).toBeNull();
    expect(document.querySelector('label.fl-label')).toBeNull();

    render(<FormField label="包み"><><TextField floating value="x" onChange={change}/></></FormField>);
    expect(el('.ff-head .ff-label').textContent).toBe('包み');
    expect(document.querySelector('.fl-field')).toBeNull();
    expect(document.querySelectorAll('label')).toHaveLength(1);

    render(<FormField label="親ラップ" floating><div><TextField value="" onChange={change}/></div></FormField>);
    expect(document.querySelector('.ff-head')).toBeNull();
    expect(document.querySelectorAll('label.fl-label')).toHaveLength(1);
    expect(el('.fl-label .fl-label-t').textContent).toBe('親ラップ');
});
it('FormFieldのエラー文はCollapseで包まず即座に出し入れする', () => {
    const change = vi.fn();
    render(<FormField label="名前"><TextField value="" onChange={change}/></FormField>);
    expect(document.querySelector('.ff-error')).toBeNull();
    expect(document.querySelector('.collapse')).toBeNull();
    render(<FormField label="名前" error="必須です"><TextField value="" onChange={change}/></FormField>);
    expect(document.querySelector('.collapse')).toBeNull();
    const errorEl = el('.ff-error');
    expect(errorEl.textContent).toBe('必須です');
    expect(el('input').getAttribute('aria-describedby')).toBe(errorEl.id);
    render(<FormField label="名前"><TextField value="山田" onChange={change}/></FormField>);
    expect(document.querySelector('.ff-error')).toBeNull();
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
    let firstHeight = 30;
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        const tag = this.tagName;
        const st = this.closest('.data-table-scroll')?.scrollTop ?? 0;
        const i = this instanceof HTMLTableRowElement ? this.sectionRowIndex : -1;
        const top = i >= 0 ? 30 - st + i * 30 + (i === 1 ? firstHeight - 30 : 0) : tag === 'TBODY' ? 30 - st : 0;
        const height = i === 0 ? firstHeight : i === 1 ? 60 - firstHeight : tag === 'THEAD' || tag === 'TR' ? 30 : tag === 'TBODY' ? 150 : 120;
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
        // 表全体の高さが同じまま行の高さが変わり、React が className を描き直しても固定位置を更新する
        firstHeight = 40;
        render(<DataTable label="階層" stickyHead depths={depths} columns={['名前', '値']} rows={rows} rowKeys={keys} selected={['b']} onSelect={() => undefined}/>);
        expect(trs()[0].classList.contains('stuck')).toBe(true);
        expect(trs()[1].classList.contains('stuck')).toBe(true);
        expect(trs()[1].classList.contains('stuck-last')).toBe(true);
        expect(trs()[1].classList.contains('sel')).toBe(true);
        expect(trs()[1].style.getPropertyValue('--stuck-top')).toBe('70px');
        // 行を並べ替えた後も、同じ階層・同じ表の高さのまま新しい行高を使う。
        const order = [1, 0, 2, 3, 4];
        firstHeight = 20;
        render(<DataTable label="階層" stickyHead depths={depths} columns={['名前', '値']} rows={order.map(i => rows[i])} rowKeys={order.map(i => keys[i])} selected={['b']} onSelect={() => undefined}/>);
        expect(trs()[0].classList.contains('sel')).toBe(true);
        expect(trs()[0].classList.contains('stuck-last')).toBe(false);
        expect(trs()[0].style.getPropertyValue('--stuck-top')).toBe('30px');
        expect(trs()[1].classList.contains('stuck-last')).toBe(true);
        expect(trs()[1].style.getPropertyValue('--stuck-top')).toBe('50px');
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
it('表の行全体のクリックでチェックを切り替え、行内の操作やテキスト選択では切り替えない', () => {
    const select = vi.fn(), rowBtn = vi.fn(), rowLink = vi.fn(), roleBtn = vi.fn(), popItem = vi.fn();
    function RowTable() {
        const [picked, setPicked] = useState<string[]>(['a']);
        const [portalOpen, setPortalOpen] = useState(true);
        const rows = [
            [
                { content: '行A' },
                { content: <>
                    <span>値A</span>
                    <button type="button" onClick={rowBtn}>行内ボタン</button>
                    <a href="#row-a" onClick={e => { e.preventDefault(); rowLink(); }}>リンク</a>
                    <input type="text" aria-label="メモ" />
                    <span role="button" tabIndex={0} onClick={roleBtn}>独自ボタン</span>
                    <div className="popover-body" onClick={popItem}>ポップ項目</div>
                    {portalOpen && createPortal(<div id="table-portal">ポータル内容</div>, document.body)}
                </> },
            ],
            [{ content: '行B' }, { content: 2 }],
        ];
        return <>
            <div id="outside-text">表の外の文字列</div>
            <button type="button" onClick={() => setPortalOpen(false)}>閉じる</button>
            <DataTable label="行選択表" columns={['名前', '操作']} rows={rows} rowKeys={['a', 'b']} selected={picked} onSelect={keys => { setPicked(keys); select(keys); }}/>
        </>;
    }
    render(<RowTable />);
    const rowA = el('tbody tr:nth-child(1)');
    const rowB = el('tbody tr:nth-child(2)');
    expect(rowA.classList.contains('pick')).toBe(true);
    expect(rowB.classList.contains('pick')).toBe(true);
    expect(el('thead tr').classList.contains('pick')).toBe(false);
    expect(rowA.getAttribute('role')).toBeNull();
    expect(rowA.getAttribute('tabindex')).toBeNull();
    // 行見出しセル・値セル・チェック列セル余白のクリックでトグルする
    click('tbody tr:nth-child(2) th');
    expect(select).toHaveBeenCalledTimes(1);
    expect(select).toHaveBeenLastCalledWith(['a', 'b']);
    expect(el<HTMLInputElement>('tbody tr:nth-child(2) input[type=checkbox]').checked).toBe(true);
    click('tbody tr:nth-child(2) td:last-child');
    expect(select).toHaveBeenCalledTimes(2);
    expect(select).toHaveBeenLastCalledWith(['a']);
    click('tbody tr:nth-child(2) td.sel-cell');
    expect(select).toHaveBeenCalledTimes(3);
    expect(select).toHaveBeenLastCalledWith(['a', 'b']);
    // チェックボックス本体・装飾ボックス・label クリックでは二重トグルせず 1 回だけ切り替わる
    select.mockClear();
    click('tbody tr:nth-child(2) td.sel-cell input[type=checkbox]');
    expect(select).toHaveBeenCalledTimes(1);
    expect(select).toHaveBeenLastCalledWith(['a']);
    click('tbody tr:nth-child(2) td.sel-cell .check-box');
    expect(select).toHaveBeenCalledTimes(2);
    expect(select).toHaveBeenLastCalledWith(['a', 'b']);
    click('tbody tr:nth-child(2) td.sel-cell label.check');
    expect(select).toHaveBeenCalledTimes(3);
    expect(select).toHaveBeenLastCalledWith(['a']);
    // 行内の別操作・ポップオーバー・ポータル・右クリック・preventDefault 済みでは切り替えない
    select.mockClear();
    click('tbody tr:nth-child(1) button');
    expect(rowBtn).toHaveBeenCalledOnce();
    click('tbody tr:nth-child(1) a[href]');
    expect(rowLink).toHaveBeenCalledOnce();
    click('tbody tr:nth-child(1) input[aria-label="メモ"]');
    click('tbody tr:nth-child(1) [role=button]');
    expect(roleBtn).toHaveBeenCalledOnce();
    click('tbody tr:nth-child(1) .popover-body');
    expect(popItem).toHaveBeenCalledOnce();
    click('#table-portal');
    event(rowB, 'click', { button: 2 });
    const canceled = new MouseEvent('click', { bubbles: true, cancelable: true });
    canceled.preventDefault();
    act(() => { rowB.dispatchEvent(canceled); });
    expect(select).not.toHaveBeenCalled();
    // 行内のテキストを選択中はクリックしても切り替わらず、表外の選択時は切り替わる
    const rowATitle = el('tbody tr:nth-child(1) th').firstChild!;
    const outside = el('#outside-text').firstChild!;
    const getSel = vi.spyOn(window, 'getSelection').mockReturnValue({ isCollapsed: false, toString: () => '行A', anchorNode: rowATitle, focusNode: rowATitle } as unknown as Selection);
    click('tbody tr:nth-child(1) td:last-child span');
    expect(select).not.toHaveBeenCalled();
    getSel.mockReturnValue({ isCollapsed: false, toString: () => '表の外', anchorNode: outside, focusNode: outside } as unknown as Selection);
    click('tbody tr:nth-child(2) th');
    expect(select).toHaveBeenCalledTimes(1);
    expect(select).toHaveBeenLastCalledWith(['a', 'b']);
    getSel.mockRestore();
    // 選択不可の表・見出し行・空・読込中行には .pick が付かず切り替わらない
    const plainSelect = vi.fn();
    render(<DataTable label="通常表" columns={['名前']} rows={[[{ content: 'X' }]]} onSelect={plainSelect}/>);
    expect(el('tbody tr').classList.contains('pick')).toBe(false);
    click('tbody tr th');
    expect(plainSelect).not.toHaveBeenCalled();
    render(<DataTable label="空表" columns={['名前']} rows={[]} rowKeys={[]} selected={[]} onSelect={plainSelect} empty="空"/>);
    expect(el('tbody tr').classList.contains('pick')).toBe(false);
    render(<DataTable label="読込表" columns={['名前']} rows={[]} rowKeys={[]} selected={[]} onSelect={plainSelect} loading/>);
    expect(el('tbody tr').classList.contains('pick')).toBe(false);
});
it('HeartButtonとStarButtonはオフからオンへの切替時だけ演出を出し、初期オンや動きを減らす設定では出さない', () => {
    delete document.documentElement.dataset.motion;
    const change = vi.fn();
    function Demo({ initial = false, count }: { initial?: boolean; count?: number }) {
        const [liked, setLiked] = useState(initial);
        const [starred, setStarred] = useState(initial);
        return (
            <>
                <HeartButton pressed={liked} count={count != null ? (liked ? count + 1 : count) : undefined} onChange={v => { setLiked(v); change('heart', v); }} />
                <StarButton pressed={starred} onChange={v => { setStarred(v); change('star', v); }} />
            </>
        );
    }
    render(<Demo count={12} />);
    const heart = el<HTMLButtonElement>('.burst-heart');
    const star = el<HTMLButtonElement>('.burst-star');
    expect(heart.getAttribute('aria-label')).toBe('いいね 12');
    expect(heart.getAttribute('aria-pressed')).toBe('false');
    expect(heart.getAttribute('data-tip')).toBe('いいね');
    expect(star.getAttribute('aria-label')).toBe('ブックマーク');
    expect(star.getAttribute('aria-pressed')).toBe('false');
    expect(document.querySelectorAll('.burst-fx')).toHaveLength(0);

    // オフ→オンで淡い光と小さなハートが出て、一定時間後に片づく
    click('.burst-heart');
    expect(change).toHaveBeenLastCalledWith('heart', true);
    expect(heart.getAttribute('aria-pressed')).toBe('true');
    expect(heart.getAttribute('aria-label')).toBe('いいね 13');
    expect(heart.querySelector('.burst-ic')?.classList.contains('pop')).toBe(true);
    expect(heart.querySelectorAll('.burst-fx .burst-glow')).toHaveLength(1);
    expect(heart.querySelectorAll('.burst-fx .burst-ring')).toHaveLength(0);
    expect(heart.querySelectorAll('.burst-fx path.burst-p')).toHaveLength(6);
    // 浮かぶ先は押すたびにばらつく。上へ向かい、距離は基準の ±15%（14〜25px）、遅れは 0〜230ms、ゆれ幅は 1.7〜5.2px に収まる
    const flights = () => [...heart.querySelectorAll<SVGPathElement>('.burst-fx .burst-p')].map(c => ({
        y: parseFloat(c.style.getPropertyValue('--by')),
        d: Math.hypot(parseFloat(c.style.getPropertyValue('--bx')), parseFloat(c.style.getPropertyValue('--by'))),
        delay: parseFloat(c.style.getPropertyValue('--bd')),
        sway: Math.abs(parseFloat(c.style.getPropertyValue('--bs'))),
    }));
    const first = flights();
    for (const f of first) {
        expect(f.y).toBeLessThan(0);
        expect(f.d).toBeGreaterThanOrEqual(14 * 0.85 - 0.1);
        expect(f.d).toBeLessThanOrEqual(25 * 1.15 + 0.1);
        expect(f.delay).toBeGreaterThanOrEqual(0);
        expect(f.delay).toBeLessThanOrEqual(230);
        expect(f.sway).toBeGreaterThanOrEqual(2.5 * 0.7 - 0.1);
        expect(f.sway).toBeLessThanOrEqual(4 * 1.3 + 0.1);
    }
    advance(1400);
    expect(heart.querySelectorAll('.burst-fx')).toHaveLength(0);
    expect(heart.querySelector('.burst-ic')?.classList.contains('pop')).toBe(false);
    click('.burst-heart');
    click('.burst-heart');
    expect(flights()).toHaveLength(6);
    expect(flights()).not.toEqual(first);
    advance(1400);

    // オン→オフでは弾けず、星をオフ→オンにすると10粒が弾ける
    click('.burst-heart');
    expect(heart.getAttribute('aria-pressed')).toBe('false');
    expect(heart.querySelectorAll('.burst-fx')).toHaveLength(0);
    click('.burst-star');
    expect(change).toHaveBeenLastCalledWith('star', true);
    expect(star.querySelectorAll('.burst-fx circle.burst-p')).toHaveLength(10);
    expect(star.querySelectorAll('.burst-fx .burst-ring')).toHaveLength(1);
    // 途中でオフへ戻すと演出もすぐ閉じる
    click('.burst-star');
    expect(star.querySelectorAll('.burst-fx')).toHaveLength(0);

    // 動きを減らす設定ではオンにしても弾けない
    document.documentElement.dataset.motion = 'reduce';
    click('.burst-heart');
    expect(heart.getAttribute('aria-pressed')).toBe('true');
    expect(heart.querySelectorAll('.burst-fx')).toHaveLength(0);

    // 初期描画でオン・tip={false}・disabled・onClick のキャンセル扱いを確認する
    delete document.documentElement.dataset.motion;
    change.mockClear();
    render(
        <>
            <StarButton size="lg" pressed tip={false} onChange={v => change('init', v)} />
            <HeartButton pressed={false} disabled onChange={v => change('dis', v)} />
            <HeartButton pressed={false} onClick={e => e.preventDefault()} onChange={v => change('prev', v)} />
            <StarButton pressed={false} onClick={e => e.stopPropagation()} onChange={v => change('stop', v)} />
        </>
    );
    expect(document.querySelectorAll('.burst-fx')).toHaveLength(0);
    const lgStar = el<HTMLButtonElement>('.burst-star.lg');
    expect(lgStar.hasAttribute('data-tip')).toBe(false);
    expect(lgStar.hasAttribute('data-no-tip')).toBe(true);
    click('.burst-heart:disabled');
    click('.burst-heart:not(:disabled)');
    expect(change).not.toHaveBeenCalled();
    click('.burst-star:not(.lg)');
    expect(change).toHaveBeenLastCalledWith('stop', true);
});
it('CampfireButtonは火のない薪から、オンへの切替時だけ炎が燃え上がって火の粉が上へ舞い、燃えている薪に変わる', () => {
    delete document.documentElement.dataset.motion;
    const change = vi.fn();
    function Demo({ initial = false }: { initial?: boolean }) {
        const [lit, setLit] = useState(initial);
        return <CampfireButton pressed={lit} count={lit ? 6 : 5} onChange={v => { setLit(v); change(v); }} />;
    }
    render(<Demo />);
    const fire = el<HTMLButtonElement>('.burst-campfire');
    expect(fire.getAttribute('aria-label')).toBe('焚き火 5');
    expect(fire.getAttribute('aria-pressed')).toBe('false');
    expect(fire.getAttribute('data-tip')).toBe('焚き火');
    // オフは薪だけで炎がない
    expect(fire.querySelector('.fire-icon')).not.toBeNull();
    expect(fire.querySelector('.fire-flame')).toBeNull();

    click('.burst-campfire');
    expect(change).toHaveBeenLastCalledWith(true);
    expect(fire.getAttribute('aria-label')).toBe('焚き火 6');
    expect(fire.querySelector('.fire-flame')).not.toBeNull();
    expect(fire.querySelector('.fire-core')).not.toBeNull();
    expect(fire.querySelector('.burst-ic')?.classList.contains('pop')).toBe(true);
    // 輪の代わりに光が広がり、火の粉 9 粒は炎の根元から上へ飛ぶ
    expect(fire.querySelectorAll('.burst-fx .burst-ring')).toHaveLength(0);
    expect(fire.querySelectorAll('.burst-fx .fire-glow')).toHaveLength(1);
    const embers = [...fire.querySelectorAll<SVGCircleElement>('.burst-fx .burst-p')];
    expect(embers).toHaveLength(9);
    for (const c of embers) {
        expect(c.getAttribute('cy')).toBe('2');
        expect(parseFloat(c.style.getPropertyValue('--by'))).toBeLessThan(0);
        expect(parseFloat(c.style.getPropertyValue('--bd'))).toBeLessThanOrEqual(410);
    }
    // 火の粉が昇りきるまで残し、そのあと片づける
    advance(1350);
    expect(fire.querySelectorAll('.burst-fx')).toHaveLength(1);
    advance(70);
    expect(fire.querySelectorAll('.burst-fx')).toHaveLength(0);
    expect(fire.querySelector('.fire-flame')).not.toBeNull();

    // オフへ戻すと演出なしで薪に戻る
    click('.burst-campfire');
    expect(change).toHaveBeenLastCalledWith(false);
    expect(fire.querySelector('.fire-flame')).toBeNull();
    expect(fire.querySelectorAll('.burst-fx')).toHaveLength(0);

    // 動きを減らす設定ではオンにしても燃え上がりの演出を出さず、燃えている薪だけを出す
    document.documentElement.dataset.motion = 'reduce';
    click('.burst-campfire');
    expect(fire.querySelector('.fire-flame')).not.toBeNull();
    expect(fire.querySelectorAll('.burst-fx')).toHaveLength(0);
    delete document.documentElement.dataset.motion;

    // 初期描画でオンなら燃えている薪を出し、演出は出さない
    render(<Demo initial />);
    expect(el('.burst-campfire').querySelector('.fire-flame')).not.toBeNull();
    expect(document.querySelectorAll('.burst-fx')).toHaveLength(0);
});

// @vitest-environment jsdom
import { act, useRef } from 'react';
import { expect, it, vi } from 'vitest';
import { Dialog, ConfirmDialog } from '../src/ui/Dialog';
import { Popover, Select, Segmented, SearchField, Drawer } from '../src/ui/Controls';
import { FileDrop, dragLabel, splitFiles, uploadPercent } from '../src/ui/FileDrop';
import { ChartTooltip, chartTip } from '../src/ui/ChartTooltip';
import { announce, focusFirstInvalid, keepFocus, useReturnFocus, useScrollFocus } from '../src/ui/A11y';
import { Collapse, Expandable, RollingNumber, RollingWord, WaveText, withFade } from '../src/ui/Motion';
import { domSetup, render, el, event, click, input, key, frame, advance, resize, unmount, observers, host } from './dom';
domSetup();
it('Popoverは外側・Escape・子のcloseで閉じ、Escapeで元へ戻る', () => {
    render(<Popover trigger={(open, toggle) => <button aria-expanded={open} onClick={toggle}>開く</button>}>{close => <button className="close" onClick={close}>確定</button>}</Popover>);
    click('button');
    expect(document.querySelector('.popover-body')).not.toBeNull();
    event(document, 'keydown', { key: 'Escape' });
    expect(document.querySelector('.popover-body')).toBeNull();
    expect(document.activeElement).toBe(el('button'));
    click('button');
    click('.close');
    expect(document.querySelector('.popover-body')).toBeNull();
    click('button');
    event(document.body, 'pointerdown');
    expect(document.querySelector('.popover-body')).toBeNull();
});
it('Selectは現在項目へフォーカスし、端への移動と選択を通知する', () => {
    const change = vi.fn();
    render(<Select label="対象" value="b" options={[{ value: 'a', label: 'A', lead: '絵', meta: 1 }, { value: 'b', label: 'B' }]} onChange={change} fit/>);
    click('.select-btn');
    expect(document.activeElement?.textContent).toContain('B');
    key('[role=listbox]', 'Home');
    expect(document.activeElement?.textContent).toContain('A');
    click('[role=option]');
    expect(change).toHaveBeenLastCalledWith('a');
    expect(el('.select-btn').getAttribute('aria-expanded')).toBe('false');
    click('.select-btn');
    key('[role=listbox]', 'End');
    key('[role=listbox]', 'ArrowDown');
    expect(document.activeElement?.textContent).toContain('B');
    event(document, 'keydown', { key: 'Escape' });
    expect(document.activeElement).toBe(el('.select-btn'));
});
it('切替と検索欄のショートカットは選択・優先行き先・解除を反映する', () => {
    const change = vi.fn();
    render(<><Segmented label="種別" value="a" options={[{ value: 'a', label: 'Alpha', short: 'A', count: 1 }, { value: 'b', label: 'Beta', short: 'B', count: 2 }]} onChange={change} short/><SearchField label="検索" placeholder="名前で絞り込み" value="" onChange={change} shortcut/></>);
    frame();
    click('.seg button:nth-of-type(2)');
    expect(change).toHaveBeenLastCalledWith('b');
    event(window, 'keydown', { key: 'f' });
    expect(document.activeElement).toBe(el('input'));
    event(window, 'keyup', { key: 'f' });
    expect(el('kbd').classList.contains('down')).toBe(false);
    resize();
    unmount();
    expect(observers.every(o => o.disconnect.mock.calls.length)).toBe(true);
});
it('Drawerの展開時だけ背面をinertにし、畳んだ行から展開と閉鎖を通知する', () => {
    const close = vi.fn(), expand = vi.fn();
    const body = (min: boolean) => <><button className="back">元</button><Drawer open label="詳細" onClose={close} minimized={min} peek={{ title: '対象', sub: '補足' }} onExpand={expand}><input /></Drawer></>;
    render(body(false));
    expect(el<HTMLElement>('.back').inert).toBe(true);
    expect(document.activeElement).toBe(el('.drawer'));
    click('.drawer-scrim');
    expect(close).toHaveBeenCalledOnce();
    render(body(true));
    expect(el<HTMLElement>('.back').inert).toBe(false);
    expect(el('.drawer').getAttribute('role')).toBe('region');
    click('.drawer-peek-open');
    expect(expand).toHaveBeenCalledOnce();
    event(el('.drawer-peek'), 'touchstart', { touches: [{ clientY: 100 }] });
    event(el('.drawer-peek'), 'touchend', { changedTouches: [{ clientY: 60 }] });
    expect(expand).toHaveBeenCalledTimes(2);
    click('.drawer-peek-x');
    expect(close).toHaveBeenCalledTimes(2);
});
it('常時表示のDrawerは畳んだ行に×を出さない', () => {
    render(<Drawer open pinned label="詳細" onClose={vi.fn()} minimized peek={{ title: '対象' }} onExpand={vi.fn()}><input /></Drawer>);
    expect(document.querySelector('.drawer-peek-open')).not.toBeNull();
    expect(document.querySelector('.drawer-peek-x')).toBeNull();
});
it('Dialogの取消・外クリックと内からのドラッグを区別し、閉鎖状態を後片付けする', () => {
    const close = vi.fn();
    const body = (open: boolean, dismissable = true) => <Dialog open={open} title="編集" onClose={close} dismissable={dismissable}><input data-autofocus/><span>内容</span></Dialog>;
    render(body(true));
    expect(el<HTMLDialogElement>('dialog').open).toBe(true);
    expect(document.activeElement).toBe(el('input'));
    event(el('dialog'), 'cancel');
    expect(close).toHaveBeenCalledOnce();
    event(el('input'), 'pointerdown');
    event(el('dialog'), 'pointerup');
    click('dialog');
    expect(close).toHaveBeenCalledOnce();
    event(el('dialog'), 'pointerdown');
    event(el('dialog'), 'pointerup');
    click('dialog');
    expect(close).toHaveBeenCalledTimes(2);
    render(body(true, false));
    event(el('dialog'), 'cancel');
    expect(close).toHaveBeenCalledTimes(2);
    el<HTMLDialogElement>('dialog').open = false;
    event(el('dialog'), 'close');
    expect(el<HTMLDialogElement>('dialog').open).toBe(true);
    render(body(false));
    expect(document.querySelector('dialog')).toBeNull();
});
it('破壊的確認は取消へフォーカスし、処理中は確定と取消を無効にする', () => {
    const confirm = vi.fn(), cancel = vi.fn();
    const view = (loading: boolean) => <ConfirmDialog open title="削除しますか" confirmLabel="削除する" danger loading={loading} onConfirm={confirm} onCancel={cancel}>本文</ConfirmDialog>;
    render(view(false));
    expect(document.activeElement?.textContent).toBe('やめる');
    click('.dlg-foot button:nth-child(2)');
    expect(confirm).toHaveBeenCalledOnce();
    render(view(true));
    expect([...document.querySelectorAll<HTMLButtonElement>('.dlg-foot button')].every(b => b.disabled || b.getAttribute('aria-disabled') === 'true')).toBe(true);
    event(el('dialog'), 'cancel');
    expect(cancel).not.toHaveBeenCalled();
});
it('危険な確認ダイアログは斜線帯と警告アイコンを持ち、confirmText の一致まで確定ボタンを無効化する', () => {
    const confirm = vi.fn(), cancel = vi.fn();
    const view = (open: boolean, confirmText?: string) => <ConfirmDialog open={open} danger confirmText={confirmText} title="このプロジェクトを削除しますか" confirmLabel="削除する" onConfirm={confirm} onCancel={cancel}>本文</ConfirmDialog>;
    render(view(true, 'ignite-web'));
    const dialog = el('dialog');
    expect(dialog.classList.contains('danger')).toBe(true);
    expect(dialog.querySelector('.danger-stripe')).not.toBeNull();
    expect(dialog.querySelector('.dlg-danger-ic')).not.toBeNull();
    expect(document.activeElement?.textContent).toBe('やめる');
    expect(el('dialog input').getAttribute('placeholder')).toBeNull();
    const ok = el<HTMLButtonElement>('.dlg-foot button:nth-child(2)');
    expect(ok.disabled).toBe(true);
    input('dialog input', 'ignite');
    expect(ok.disabled).toBe(true);
    input('dialog input', 'ignite-web');
    expect(ok.disabled).toBe(false);
    // 開いたまま confirmText が変わると入力をリセットし、再びロックする
    render(view(true, 'other-app'));
    expect(el<HTMLInputElement>('dialog input').value).toBe('');
    expect(el<HTMLButtonElement>('.dlg-foot button:nth-child(2)').disabled).toBe(true);
    input('dialog input', 'other-app');
    expect(el<HTMLButtonElement>('.dlg-foot button:nth-child(2)').disabled).toBe(false);
    click('.dlg-foot button:nth-child(2)');
    expect(confirm).toHaveBeenCalledOnce();
    render(view(false, 'other-app'));
    render(view(true, 'other-app'));
    expect(el<HTMLInputElement>('dialog input').value).toBe('');
    expect(el<HTMLButtonElement>('.dlg-foot button:nth-child(2)').disabled).toBe(true);
    // 空文字列や空白のみの confirmText ではロックを外さない
    for (const blank of ['', '   ']) {
        render(view(true, blank));
        expect(el<HTMLInputElement>('dialog input').disabled).toBe(true);
        expect(el<HTMLButtonElement>('.dlg-foot button:nth-child(2)').disabled).toBe(true);
        click('.dlg-foot button:nth-child(2)');
    }
    expect(confirm).toHaveBeenCalledOnce();
});
it('読み上げは最後の通知を使い、Dialogの開閉に合わせて置き場所を選ぶ', () => {
    announce('古い');
    announce('新しい', { assertive: true });
    advance(0);
    advance(60);
    expect(el('[aria-live]').textContent).toBe('新しい');
    expect(el('[aria-live]').getAttribute('aria-live')).toBe('assertive');
    document.body.insertAdjacentHTML('beforeend', '<dialog open class="closing"></dialog>');
    announce('完了');
    advance(0);
    advance(60);
    expect(el('[aria-live]').textContent).toBe('新しい');
    el('dialog').classList.remove('closing');
    advance(60);
    advance(60);
    expect(el('dialog [aria-live]').textContent).toBe('完了');
    expect(document.querySelectorAll('[aria-live]')).toHaveLength(1);
});
it('検証エラーのラジオへ移り、消えた操作の代わりへフォーカスを保つ', () => {
    host.innerHTML = '<div role="radiogroup" aria-invalid="true"><input type="radio" disabled><input class="valid" type="radio"></div><button class="fallback">戻る</button>';
    focusFirstInvalid(host);
    expect(document.activeElement).toBe(el('.valid'));
    el('.valid').remove();
    keepFocus('.missing', '.fallback');
    frame();
    expect(document.activeElement).toBe(el('.fallback'));
});
it('スクロール枠は必要なときだけTabで止まり、通知を解除する', () => {
    function Area() { const ref = useRef<HTMLDivElement>(null); useScrollFocus(ref, '内容'); return <div ref={ref} className="area"/>; }
    render(<Area />);
    const area = el('.area');
    expect(area.hasAttribute('tabindex')).toBe(false);
    Object.defineProperty(area, 'scrollHeight', { configurable: true, value: 100 });
    resize();
    expect(area.getAttribute('role')).toBe('region');
    expect(area.getAttribute('aria-label')).toBe('内容');
    Object.defineProperty(area, 'scrollHeight', { value: 0 });
    resize();
    expect(area.hasAttribute('tabindex')).toBe(false);
    unmount();
    expect(observers.every(o => o.disconnect.mock.calls.length)).toBe(true);
});
it('開いた元が消えても戻り先の操作へフォーカスを戻す', () => {
    function Focus({ open }: {
        open: boolean;
    }) { useReturnFocus(open, '.fallback'); return <>{!open && <button className="fallback">戻る</button>}</>; }
    const opener = document.body.appendChild(document.createElement('button'));
    opener.focus();
    render(<Focus open/>);
    opener.remove();
    render(<Focus open={false}/>);
    frame();
    expect(document.activeElement).toBe(el('.fallback'));
});
it('ファイルの種類・サイズ・個数で受理を分け、送信状態を描く', () => {
    const files = [new File(['a'], 'A.PDF', { type: 'application/pdf' }), new File(['xx'], 'large.pdf', { type: 'application/pdf' }), new File(['a'], 'bad.txt', { type: 'text/plain' })];
    expect(splitFiles(files, { accept: '.pdf', maxSize: 1, multiple: false })).toEqual({ accepted: [files[0]], rejected: files.slice(1) });
    expect(uploadPercent({ loaded: 120, total: 100 })).toBe(100);
    expect(uploadPercent({ loaded: 1, total: 0 })).toBeNull();
    expect(dragLabel(['image/png'])).toBe('画像');
    const take = vi.fn();
    render(<FileDrop label="添付" onFiles={take} accept=".pdf" maxSize={1}/>);
    Object.defineProperty(el('input'), 'files', { configurable: true, value: files });
    event(el('input'), 'change');
    expect(take).toHaveBeenCalledWith([files[0]], [files[1], files[2]]);
    render(<FileDrop onFiles={take} upload={{ name: 'a.pdf', loaded: 5, total: 10 }}/>);
    expect(el('.fd-zone').getAttribute('aria-disabled')).toBe('true');
    expect(host.textContent).toContain('50%');
    render(<FileDrop onFiles={take} upload={{ name: 'a.pdf', loaded: 10, total: 10, status: 'done' }}/>);
    expect(host.textContent).toContain('送信しました');
    render(<FileDrop onFiles={take} upload={{ name: 'a.pdf', loaded: 0, total: 10, status: 'error', error: '再試行' }}/>);
    expect(host.textContent).toContain('再試行');
});
it('ファイルのドラッグ入退出とdropはカード状態を後片付けする', () => {
    const take = vi.fn(), file = new File(['a'], 'a.png', { type: 'image/png' });
    render(<FileDrop onFiles={take}/>);
    const zone = el('.fd-zone');
    const dataTransfer = { types: ['Files'], items: [{ kind: 'file', type: 'image/png' }], files: [file], dropEffect: '' };
    event(zone, 'dragenter', { dataTransfer, clientX: 20, clientY: 20 });
    expect(el('.filedrop').classList.contains('over')).toBe(true);
    expect(el('.fd-chip').textContent).toContain('画像');
    event(zone, 'dragover', { dataTransfer, clientX: 30, clientY: 30 });
    expect(dataTransfer.dropEffect).toBe('copy');
    event(zone, 'drop', { dataTransfer });
    expect(take).toHaveBeenCalledWith([file], []);
    expect(el('.fd-chip').classList.contains('land')).toBe(true);
    advance(320);
    expect(document.querySelector('.fd-chip')).toBeNull();
    event(zone, 'dragenter', { dataTransfer });
    event(zone, 'dragleave');
    expect(el('.filedrop').classList.contains('over')).toBe(false);
});
it('グラフの吹き出しはフォーカスと更新に追随し、Escapeとresizeで閉じる', async () => {
    render(<ChartTooltip><span id="name">人数<span aria-hidden="true">装飾</span></span><button {...chartTip('値')} aria-labelledby="name">確認</button></ChartTooltip>);
    event(el('button'), 'focusin');
    expect(el('[role=tooltip]').textContent).toBe('人数');
    expect(el('button').hasAttribute('data-chart-on')).toBe(true);
    el('#name').textContent = '更新';
    await act(async () => { await Promise.resolve(); });
    expect(el('[role=tooltip]').textContent).toBe('更新');
    expect(event(document, 'keydown', { key: 'Escape' }).defaultPrevented).toBe(true);
    expect(document.querySelector('[role=tooltip]')).toBeNull();
    expect(el('button').hasAttribute('data-chart-on')).toBe(false);
    event(el('button'), 'mouseover');
    expect(document.querySelector('[role=tooltip]')).not.toBeNull();
    event(window, 'resize');
    expect(document.querySelector('[role=tooltip]')).toBeNull();
});
it('高さの開閉は縮小設定で中身を外し、Expandableは長い中身だけを開く', () => {
    render(<Collapse open><button>内容</button></Collapse>);
    expect(host.textContent).toBe('内容');
    render(<Collapse open={false}><button>新</button></Collapse>);
    expect(host.textContent).toBe('');
    render(<Expandable lines={2}><p>長い本文</p></Expandable>);
    const body = el('.expand-body');
    Object.defineProperty(body, 'scrollHeight', { configurable: true, value: 200 });
    resize();
    expect(el('button').textContent).toContain('続きを読む');
    click('button');
    expect(body.getAttribute('style')).toContain('max-height: none');
    expect(el('button').getAttribute('aria-expanded')).toBe('true');
    click('button');
    expect(el('button').getAttribute('aria-expanded')).toBe('false');
});
it('数字と文字の更新は読み上げに新しい値を出し、fadeは縮小時も実行する', () => {
    render(<><RollingNumber value={12.5} decimals={1}/><RollingWord>待機</RollingWord></>);
    render(<><RollingNumber value={3.2} decimals={1}/><RollingWord>完了</RollingWord></>);
    frame();
    advance(800);
    expect(el('.roll-sr').textContent).toBe('3.2');
    expect(host.textContent).toContain('完了');
    const apply = vi.fn();
    withFade(apply);
    expect(apply).toHaveBeenCalledOnce();
});
it('待ちの文は読み上げと装飾の 2 要素だけで描き、文字ごとの要素へ分けない', () => {
    render(<WaveText>読み込んでいます</WaveText>);
    const status = el('[role="status"]');
    expect(status.classList.contains('wave')).toBe(true);
    expect([...status.children].map((c) => [c.className, c.getAttribute('aria-hidden'), c.textContent])).toEqual([
        ['sr-only', null, '読み込んでいます'],
        ['wave-t', 'true', '読み込んでいます'],
    ]);
    expect(status.querySelectorAll('span')).toHaveLength(2);
});

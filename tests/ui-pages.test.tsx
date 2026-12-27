// @vitest-environment jsdom
import { act } from 'react';
import { expect, it, vi } from 'vitest';
import { AppShell, Brand, SideNav, SideStatus, SideAccount, SideIconButton, useShell, useShownMode } from '../src/ui/Shell';
import { AuthScreen, LoginForm, ProviderLogo, TwoFactorForm } from '../src/ui/Auth';
import { ThemeSettings, AssistSettings, SettingsScreen, SettingsButton, SettingGroup, SettingRow, SettingBody, SettingKey } from '../src/ui/Settings';
import { DEFAULT_ASSIST } from '../src/assist';
import { DatePicker } from '../src/ui/DatePicker';
import { PanelFrame, PanelHeader } from '../src/ui/Panel';
import { Accordion, Menu, Pagination } from '../src/ui/Navigation';
import { CopyText } from '../src/ui/CopyText';
import { Code, CodeBlock } from '../src/ui/Code';
import { Avatar, AvatarGroup, AvatarStack, IconBox } from '../src/ui/Avatar';
import { TipGroup } from '../src/ui/TipGroup';
import { FitBar, useFitCount } from '../src/ui/Fit';
import { DangerRow, DangerZone } from '../src/ui/Danger';
import { domSetup, render, el, event, click, input, key, frame, advance, resize, host } from './dom';
domSetup();
it('枠は広い窓で詳細を並べ、狭い窓ではメニューと詳細の開閉を扱う', () => {
    const collapse = vi.fn(), close = vi.fn();
    function Reveal() { const shell = useShell(); return <button className="reveal" onClick={shell.revealMain}>主役を見る</button>; }
    const view = () => <AppShell title="画面" collapse={{ collapsed: false, onChange: collapse }} side={(close, state) => <><Brand name="製品" small="補足" mark="印"/><SideNav items={[{ key: 'a', label: '項目', icon: '絵', group: '分類' }]} current="a" onSelect={close} collapsed={state.collapsed}/><SideStatus label="同期" value="今"/><SideAccount text="自分"/><SideIconButton label="追加">＋</SideIconButton></>} panel={{ open: true, onClose: close, id: 'a', peek: { title: '詳細' }, content: <Reveal /> }} tools="道具" search={<input />} aux="帯" foot="下"><button className="main-action">内容</button></AppShell>;
    vi.stubGlobal('innerWidth', 1440);
    render(view());
    expect(document.querySelector('.pslot')).not.toBeNull();
    click('.skip-link');
    expect(document.activeElement).toBe(el('.main-action'));
    click('.side-handle');
    expect(collapse).toHaveBeenCalledWith(true);
    event(window, 'keydown', { key: '[' });
    expect(collapse).toHaveBeenCalledTimes(2);
    vi.stubGlobal('innerWidth', 375);
    event(window, 'resize');
    frame();
    frame();
    expect(document.querySelector('.pslot')).toBeNull();
    expect(document.querySelector('.drawer')).not.toBeNull();
    click('.reveal');
    expect(el('.drawer').classList.contains('peek')).toBe(true);
    event(window, 'popstate');
    expect(el('.drawer').classList.contains('peek')).toBe(false);
    click('.ttl-menu');
    expect(el('aside').getAttribute('aria-modal')).toBe('true');
    expect(el<HTMLElement>('.mainwrap').inert).toBe(true);
    event(window, 'keydown', { key: 'Escape' });
    expect(el<HTMLElement>('aside').inert).toBe(true);
    event(window, 'pointermove');
    expect(document.documentElement.dataset.tips).toBeUndefined();
});
it('グローバルヘッダーの枠は左メニューを出さず、項目が入らないときだけ同じ項目をボタンの下に並べる', () => {
    const select = vi.fn();
    let avail = 1000;
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.className === 'ghead-nav' ? avail : 0; });
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.parentElement?.className === 'fit-measure' ? [400, 300, 100, 40][[...this.parentElement.children].indexOf(this)] : 0; });
    vi.stubGlobal('innerWidth', 1280);
    render(<AppShell title="画面" header={{ brand: <Brand name="製品" />, items: [{ key: 'a', label: '甲', icon: '絵' }, { key: 'b', label: '乙', icon: '絵' }], current: 'a', onSelect: select, end: <button className="end">設定</button> }}><button className="main-action">内容</button></AppShell>);
    expect(document.querySelector('.side-handle')).toBeNull();
    expect(document.querySelector('.ttl-menu')).toBeNull();
    expect(document.querySelector('.side')).toBeNull();
    expect(el('main h1').textContent).toBe('画面');
    expect(el('nav.ghead-items [aria-current="page"]').textContent).toContain('甲');
    click('nav.ghead-items button:last-child');
    expect(select).toHaveBeenLastCalledWith('b');
    avail = 200;
    resize();
    frame();
    expect(document.querySelector('nav.ghead-items')).toBeNull();
    click('.ghead-nav > .popover > .ghead-menu');
    expect(el('.ghead-nav .popover-body [aria-current="page"]').textContent).toContain('甲');
    expect(el<HTMLElement>('.mainwrap').inert).toBe(false);
    click('.ghead-nav .popover-body button:last-child');
    expect(select).toHaveBeenCalledTimes(2);
    expect(document.querySelector('.popover-body')).toBeNull();
    expect(document.activeElement).toBe(el('.ghead-nav > .popover > .ghead-menu'));
    // 開いたまま広がって横に並ぶ形に戻り、また狭まっても、閉じた姿から始める
    click('.ghead-nav > .popover > .ghead-menu');
    for (avail of [1000, 200]) {
        resize();
        frame();
        expect(document.querySelector('.popover-body')).toBeNull();
    }
});
it('常時表示の詳細は×を出さず、広い窓では並べ続け、狭い窓では閉じずに下の1行へ畳む', () => {
    function Reveal() { const shell = useShell(); return <button className="reveal" onClick={shell.revealMain}>主役を見る</button>; }
    const view = (id: string) => <AppShell title="画面" side={() => null} panel={{ pinned: true, id, peek: { title: '詳細' }, content: <PanelFrame><PanelHeader visual="顔" smallVisual="顔" title={`名前${id}`} /><Reveal /></PanelFrame> }}><button className="main-action">内容</button></AppShell>;
    vi.stubGlobal('innerWidth', 1440);
    render(view('a'));
    expect(document.querySelector('.pslot .panel')).not.toBeNull();
    expect(document.querySelector('.ph')).toBeNull();
    expect(host.querySelector('[aria-label="詳細を閉じる"]')).toBeNull();
    // 並べる形で別の中身を選んでも、狭めたときは1行から始める
    render(view('c'));
    render(view('a'));
    vi.stubGlobal('innerWidth', 375);
    event(window, 'resize');
    frame();
    frame();
    expect(document.querySelector('.pslot')).toBeNull();
    // はじめは1行に畳み、背面を操作できる。畳んだ行に×はない
    expect(el('.drawer').classList.contains('peek')).toBe(true);
    expect(document.querySelector('.drawer-peek-x')).toBeNull();
    expect(el<HTMLElement>('.app').inert).toBe(false);
    expect(el('.app').classList.contains('panel-peek')).toBe(true);
    click('.drawer-peek-open');
    expect(el('.drawer').classList.contains('peek')).toBe(false);
    expect(el<HTMLElement>('.app').inert).toBe(true);
    event(window, 'keydown', { key: 'Escape' });
    expect(el('.drawer').classList.contains('peek')).toBe(true);
    click('.drawer-peek-open');
    click('.drawer-scrim');
    expect(el('.drawer').classList.contains('peek')).toBe(true);
    click('.drawer-peek-open');
    click('.reveal');
    expect(el('.drawer').classList.contains('peek')).toBe(true);
    // 別の中身を選んだら広げる
    render(view('b'));
    expect(el('.drawer').classList.contains('peek')).toBe(false);
    expect(el('.prof-n').textContent).toBe('名前b');
});
it('幅を変えられる詳細は、つまみのキー操作で最低幅と主役の残る上限のあいだに幅を決める', () => {
    const change = vi.fn();
    const view = (width?: number) => <AppShell title="画面" side={() => null} panel={{ open: true, onClose: vi.fn(), resize: { width, onChange: change, min: 300 }, content: '中身' }}><button>内容</button></AppShell>;
    vi.stubGlobal('innerWidth', 1440);
    render(view(400));
    const handle = el('.pslot-handle');
    expect(handle.getAttribute('role')).toBe('separator');
    expect(handle.getAttribute('aria-valuenow')).toBe('400');
    expect(handle.getAttribute('aria-valuemin')).toBe('300');
    expect(handle.getAttribute('aria-valuemax')).toBe('774');
    key('.pslot-handle', 'ArrowLeft');
    expect(change).toHaveBeenLastCalledWith(416);
    key('.pslot-handle', 'ArrowRight', { shiftKey: true });
    expect(change).toHaveBeenLastCalledWith(336);
    key('.pslot-handle', 'Home');
    expect(change).toHaveBeenLastCalledWith(300);
    // 上限は主役に 400px が残る幅（窓 1440px・左メニューなしの計算でも、決めた幅を大きくした骨組みで測る）
    key('.pslot-handle', 'End');
    const max = change.mock.lastCall![0] as number;
    expect(max).toBe(774);
    render(view(max));
    expect(el('.pslot-handle').getAttribute('aria-valuenow')).toBe(String(max));
    expect(el('.pslot-handle').getAttribute('aria-valuemax')).toBe(String(max));
    key('.pslot-handle', 'ArrowLeft');
    expect(change).toHaveBeenLastCalledWith(max);
    // 制御モードで width を undefined に戻すと、窓に合わせた自動幅に戻る
    render(view(undefined));
    expect(el('.pslot-handle').getAttribute('aria-valuenow')).toBe('380');
    // 幅を変えない詳細（省略・false）にはつまみを出さない
    render(<AppShell title="画面" side={() => null} panel={{ open: true, onClose: vi.fn(), content: '中身' }}><button>内容</button></AppShell>);
    expect(document.querySelector('.pslot-handle')).toBeNull();
    render(<AppShell title="画面" side={() => null} panel={{ open: true, onClose: vi.fn(), resize: false, content: '中身' }}><button>内容</button></AppShell>);
    expect(document.querySelector('.pslot-handle')).toBeNull();
});
it('panel.resize の mainMin でコンテンツ側の最低幅を決め、非制御モードと実余白補正でも最低幅を守る', () => {
    const change = vi.fn();
    const withMainMin = (width?: number) => (
        <AppShell title="画面" collapse={{ collapsed: false, onChange: vi.fn() }} side={() => <span>メニュー</span>} panel={{ open: true, onClose: vi.fn(), resize: { width, onChange: change, min: 300, mainMin: 520 }, content: '中身' }}>
            <button>内容</button>
        </AppShell>
    );
    vi.stubGlobal('innerWidth', 1440);
    render(withMainMin(400));
    expect(el('.pslot-handle').getAttribute('aria-valuemax')).toBe('654');
    key('.pslot-handle', 'End');
    expect(change).toHaveBeenLastCalledWith(654);
    // mainMin=520 を守れない幅（1000px）では左メニューを畳み、畳んでも残らない幅（850px）では重ねる
    vi.stubGlobal('innerWidth', 1000);
    event(window, 'resize');
    expect(el('.app').classList.contains('side-min')).toBe(true);
    expect(document.querySelector('.pslot')).not.toBeNull();
    vi.stubGlobal('innerWidth', 850);
    event(window, 'resize');
    expect(document.querySelector('.pslot')).toBeNull();
    expect(document.querySelector('.drawer')).not.toBeNull();

    // 非制御モード（resize: true）: width・onChange なしでも操作で幅が変わる
    vi.stubGlobal('innerWidth', 1440);
    render(<AppShell title="画面" side={() => null} panel={{ open: true, onClose: vi.fn(), resize: true, content: '中身' }}><button>内容</button></AppShell>);
    expect(el('.pslot-handle').getAttribute('aria-valuenow')).toBe('380');
    expect(el('.pslot-handle').getAttribute('aria-valuemax')).toBe('774');
    key('.pslot-handle', 'ArrowLeft');
    expect(el('.pslot-handle').getAttribute('aria-valuenow')).toBe('396');
    expect(el<HTMLElement>('.pslot').style.getPropertyValue('--panel-w')).toBe('396px');
    key('.pslot-handle', 'Home');
    expect(el('.pslot-handle').getAttribute('aria-valuenow')).toBe('320');
    key('.pslot-handle', 'End');
    expect(el('.pslot-handle').getAttribute('aria-valuenow')).toBe('774');

    // 非制御モード（後から defaultWidth・onChange 付きへ切り替え）
    const notify = vi.fn();
    render(<AppShell title="画面" side={() => null} panel={{ open: true, onClose: vi.fn(), content: '中身' }}><button>内容</button></AppShell>);
    render(<AppShell title="画面" side={() => null} panel={{ open: true, onClose: vi.fn(), resize: { defaultWidth: 460, min: 300, mainMin: 480, onChange: notify }, content: '中身' }}><button>内容</button></AppShell>);
    expect(el('.pslot-handle').getAttribute('aria-valuenow')).toBe('460');
    expect(el('.pslot-handle').getAttribute('aria-valuemax')).toBe('694');
    key('.pslot-handle', 'ArrowLeft');
    expect(el('.pslot-handle').getAttribute('aria-valuenow')).toBe('476');
    expect(notify).toHaveBeenLastCalledWith(476);

    // 実余白（--shell-x / --shell-gap）が下限見積もりを超える広い窓では、超過分だけ上限と縮小時の幅を控える
    const rootStyle = document.documentElement.style;
    try {
        rootStyle.setProperty('--shell-x', '12px');
        rootStyle.setProperty('--shell-gap', '10px');
        const onChange = vi.fn();
        const wideView = (width: number) => <AppShell title="画面" side={() => null} panel={{ open: true, onClose: vi.fn(), resize: { width, onChange, min: 300 }, content: '中身' }}><button>内容</button></AppShell>;
        render(wideView(400));
        expect(el('.pslot-handle').getAttribute('aria-valuemax')).toBe('768');
        key('.pslot-handle', 'End');
        expect(onChange).toHaveBeenLastCalledWith(768);
        render(wideView(768));
        vi.stubGlobal('innerWidth', 1380);
        event(window, 'resize');
        expect(el<HTMLElement>('.pslot').style.getPropertyValue('--panel-w')).toBe('708px');
    } finally {
        rootStyle.removeProperty('--shell-x');
        rootStyle.removeProperty('--shell-gap');
    }
});
it('表示モードの監視はhtml属性の変更を反映する', async () => {
    function Mode() { return <b>{useShownMode()}</b>; }
    render(<Mode />);
    expect(host.textContent).toBe('light');
    await act(async () => { document.documentElement.dataset.mode = 'dark'; await Promise.resolve(); });
    expect(host.textContent).toBe('dark');
    delete document.documentElement.dataset.mode;
});
it('ログインは空と形式を検証し、有効な入力だけtrimして渡す', () => {
    const submit = vi.fn(), forgot = vi.fn();
    render(<AuthScreen name="製品" title="ログイン" footer="規約"><LoginForm onSubmit={submit} remember onForgot={forgot} alternatives={<ProviderLogo provider="google"/>}/></AuthScreen>);
    event(el('form'), 'submit');
    frame();
    expect(submit).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(el('[name=username]'));
    expect(host.textContent).toContain('メールアドレスを入れてください');
    input('[name=username]', 'bad');
    input('[name=password]', 'pass');
    event(el('form'), 'submit');
    expect(host.textContent).toContain('メールアドレスの形');
    input('[name=username]', ' person@example.com ');
    click('[type=checkbox]');
    event(el('form'), 'submit');
    expect(submit).toHaveBeenCalledExactlyOnceWith({ identifier: 'person@example.com', password: 'pass', remember: true });
    click('.login-forgot');
    expect(forgot).toHaveBeenCalledOnce();
    render(<LoginForm onSubmit={submit} error="認証できませんでした"/>);
    expect(document.activeElement).toBe(el('[name=password]'));
    expect(host.textContent).toContain('認証できませんでした');
});
it('確認コードは桁がそろうと送り、失敗で空にして欄へ戻り、送り直しは待つあいだ受けない', () => {
    const submit = vi.fn(), resend = vi.fn(), back = vi.fn();
    const view = (error?: string, loading = false) => <TwoFactorForm onSubmit={submit} loading={loading} error={error} onResend={resend} resendWait={2} onBack={back}/>;
    render(view());
    const code = '[autocomplete=one-time-code]';
    event(el('form'), 'submit');
    frame();
    expect(submit).not.toHaveBeenCalled();
    expect(host.textContent).toContain('確認コードを入れてください');
    input(code, '12');
    expect(host.textContent).not.toContain('確認コードを入れてください');
    event(el('form'), 'submit');
    expect(host.textContent).toContain('6 桁のコードを入れてください');
    input(code, '１２３ ４５６');
    expect(submit).toHaveBeenCalledExactlyOnceWith('123456');
    render(view(undefined, true));
    render(view('コードが違います'));
    expect(el<HTMLInputElement>(code).value).toBe('');
    expect(document.activeElement).toBe(el(code));
    expect(el(code).getAttribute('aria-invalid')).toBe('true');
    expect(host.textContent).toContain('コードが違います');
    input(code, '9');
    expect(host.textContent).not.toContain('コードが違います');
    const link = () => el('.login-forgot');
    click('.login-forgot');
    click('.login-forgot');
    expect(resend).toHaveBeenCalledOnce();
    expect(link().getAttribute('aria-disabled')).toBe('true');
    expect(link().textContent).toContain('2 秒後');
    advance(1000);
    advance(1000);
    expect(link().getAttribute('aria-disabled')).toBeNull();
    click('.login-forgot');
    expect(resend).toHaveBeenCalledTimes(2);
    click('.login-row .linkbtn:not(.login-forgot)');
    expect(back).toHaveBeenCalledOnce();
});
it('テーマと補助設定は押した選択を適用して通知する', () => {
    const theme = vi.fn(), assist = vi.fn();
    render(<SettingsScreen footer="保存先"><SettingsButton current onClick={vi.fn()}/><ThemeSettings value={{ skin: 'blue', mode: 'light' }} onChange={theme}/><AssistSettings value={DEFAULT_ASSIST} onChange={assist}/><SettingGroup title="独自"><SettingRow label="行" note="補足" onClick={vi.fn()}><SettingKey>値</SettingKey></SettingRow><SettingBody note="説明" actions="操作">本文</SettingBody></SettingGroup></SettingsScreen>);
    click('.swatch');
    expect(theme).toHaveBeenCalledWith(expect.objectContaining({ skin: expect.any(String) }));
    click('[aria-label="表示モード"] button:nth-of-type(2)');
    expect(theme).toHaveBeenLastCalledWith(expect.objectContaining({ mode: 'dark' }));
    for (const label of ['動きを減らす', 'コントラスト', '文字の大きさ', 'フォーカスの枠', 'リンクの下線', '1 文字のショートカット'])
        click(`[aria-label="${label}"] button:last-child`);
    expect(assist).toHaveBeenCalledTimes(6);
    expect(document.documentElement.dataset.motion).toBe('reduce');
    localStorage.clear();
});
it('日付選択は月末と上下限に収め、確定と選択解除を通知する', () => {
    const change = vi.fn();
    render(<DatePicker value="2026-01-31" today="2026-01-15" min="2026-01-01" max="2026-03-31" label="日付" clearable onChange={change}/>);
    click('.select-btn');
    expect(document.activeElement?.getAttribute('aria-label')).toContain('2026年1月31日');
    key('[role=grid]', 'PageDown');
    expect(document.activeElement?.getAttribute('aria-label')).toContain('2026年2月28日');
    key('[role=grid]', 'ArrowRight');
    expect(document.activeElement?.getAttribute('aria-label')).toContain('2026年3月1日');
    act(() => (document.activeElement as HTMLElement).click());
    expect(change).toHaveBeenLastCalledWith('2026-03-01');
    expect(document.activeElement).toBe(el('.select-btn'));
    click('.select-btn');
    click('.cal-foot button:last-child');
    expect(change).toHaveBeenLastCalledWith(null);
});
it('日付選択の「今日」は開いた時点と押した時点の日本時間の日付を使う', () => {
    const change = vi.fn();
    vi.setSystemTime(new Date('2026-11-28T14:59:00Z'));
    render(<DatePicker value="2026-11-01" label="日付" onChange={change}/>);
    vi.setSystemTime(new Date('2026-11-28T15:01:00Z'));
    click('.select-btn');
    expect(el('[aria-current="date"]').getAttribute('aria-label')).toContain('2026年11月29日');
    click('.cal-foot button');
    expect(change).toHaveBeenLastCalledWith('2026-11-29');

    vi.setSystemTime(new Date('2026-11-29T14:59:30Z'));
    click('.select-btn');
    vi.setSystemTime(new Date('2026-11-29T15:00:30Z'));
    click('.cal-foot button');
    expect(change).toHaveBeenLastCalledWith('2026-11-30');

    const limited = vi.fn();
    vi.setSystemTime(new Date('2026-11-29T14:59:30Z'));
    render(<DatePicker value="2026-11-01" max="2026-11-29" label="日付" onChange={limited}/>);
    click('.select-btn');
    vi.setSystemTime(new Date('2026-11-29T15:00:30Z'));
    click('.cal-foot button');
    expect(limited).not.toHaveBeenCalled();
});
it('メニューは無効項目を飛ばし、確定で元へ戻す', () => {
    const select = vi.fn();
    render(<Menu label="操作" iconOnly items={[{ key: 'off', label: '不可', disabled: true, onSelect: select }, { key: 'a', label: '実行', onSelect: select }, { key: 'b', label: '削除', danger: true, separator: true, onSelect: select }]}/>);
    click('[aria-haspopup=menu]');
    expect(document.activeElement?.textContent).toBe('実行');
    key('[role=menu]', 'ArrowUp');
    expect(document.activeElement?.textContent).toBe('削除');
    act(() => (document.activeElement as HTMLElement).click());
    expect(select).toHaveBeenCalledOnce();
    expect(el('[aria-haspopup=menu]').getAttribute('aria-expanded')).toBe('false');
});
it('ページ送りとアコーディオンは現在位置と排他開閉を守る', () => {
    const change = vi.fn();
    render(<><Pagination page={1} count={20} onChange={change}/><Accordion items={[{ key: 'a', title: 'A', meta: 1, children: '本文A' }, { key: 'b', title: 'B', children: '本文B' }]}/></>);
    expect(el<HTMLButtonElement>('[aria-label="前のページ"]').disabled).toBe(true);
    // 前後送りは記号で動作が明らかなので吹き出しを出さない
    expect(el('[aria-label="前のページ"]').hasAttribute('data-tip')).toBe(false);
    expect(el('[aria-label="次のページ"]').hasAttribute('data-tip')).toBe(false);
    click('[aria-label="次のページ"]');
    expect(change).toHaveBeenCalledWith(2);
    click('[aria-current=page]');
    expect(change).toHaveBeenCalledTimes(1);
    click('.ac-item:nth-child(1) button');
    expect(host.textContent).toContain('本文A');
    click('.ac-item:nth-child(2) button');
    expect(host.textContent).not.toContain('本文A');
    expect(host.textContent).toContain('本文B');
});
it('コピーは原文を渡し、成功と失敗を通知し、コードの表示は原文を保つ', async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: write } });
    render(<><CopyText text="a@example.com" label="アドレス"/><Code>const</Code><CodeBlock code={'const 名前 = 1\n// 次'} language="ts" title="a.ts" lineNumbers maxLines={2}/></>);
    click('.copytext');
    await act(async () => { await Promise.resolve(); });
    expect(write).toHaveBeenCalledWith('a@example.com');
    expect(el('.copytext').classList.contains('copied')).toBe(true);
    advance(1500);
    expect(el('.copytext').classList.contains('copied')).toBe(false);
    click('.cb button');
    await act(async () => { await Promise.resolve(); });
    expect(write).toHaveBeenLastCalledWith('const 名前 = 1\n// 次');
    expect(el('pre').textContent).toBe('const 名前 = 1\n// 次\n');
    write.mockRejectedValueOnce(new Error('拒否'));
    click('.copytext');
    await act(async () => { await Promise.resolve(); });
    advance(0);
    advance(60);
    expect(el('[aria-live]').textContent).toBe('コピーできませんでした');
});
it('見出しの名前は copyTitle を渡すとコピーのボタンになり、渡さないと文字のまま', async () => {
    const write = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: write } });
    render(<PanelFrame><PanelHeader visual="顔" smallVisual="顔" title="前田 詩織" copyTitle="氏名"/></PanelFrame>);
    const b = el('h2.prof-n > button.copytext');
    expect(b.getAttribute('aria-label')).toBe('前田 詩織 氏名をコピー');
    expect(b.getAttribute('data-tip')).toBe('コピー');
    // 固定ヘッダーの名前は文字のまま
    expect(el('.pstick-t b').querySelector('button')).toBeNull();
    click('h2.prof-n button');
    await act(async () => { await Promise.resolve(); });
    expect(write).toHaveBeenCalledWith('前田 詩織');
    expect(el('h2.prof-n button').getAttribute('data-tip')).toBe('コピーしました');
    render(<PanelFrame><PanelHeader visual="顔" smallVisual="顔" title="前田 詩織"/></PanelFrame>);
    expect(el('h2.prof-n').innerHTML).toBe('前田 詩織');
});
it('アバターは画像失敗で頭文字へ戻り、選択中の顔を省略から残す', () => {
    const pick = vi.fn();
    const items = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    render(<><Avatar initial="山" src="bad.png"/><IconBox>絵</IconBox><AvatarGroup label="顔の並び" items={[{ key: 'a', initial: 'A', tip: 'A' }, { key: 'b', initial: 'B', tip: 'B' }]} max={1}/><AvatarStack items={items} max={1} activeId="c" onPick={pick} render={it => <Avatar initial={it.id}/>} tip={it => it.id}/></>);
    event(el('img'), 'error');
    expect(document.querySelector('img')).toBeNull();
    expect(host.textContent).toContain('山');
    click('.avstack button');
    expect(pick).toHaveBeenCalledWith(items[2]);
    expect(host.textContent).toContain('+2');
});
it('まとめた吹き出しは待って開き、隣へ移り、Escapeで解除する', () => {
    render(<TipGroup label="道具"><button data-tip="一">1</button><button data-tip="二">2</button></TipGroup>);
    event(el('button'), 'pointerover', { pointerType: 'mouse' });
    expect(el('.tg-bubble').classList.contains('on')).toBe(false);
    advance(250);
    expect(el('.tg-bubble').classList.contains('on')).toBe(true);
    event(el('button:last-of-type'), 'pointerover', { pointerType: 'mouse' });
    expect(el('.tg-bubble').textContent).toBe('二');
    event(window, 'keydown', { key: 'Escape' });
    advance(120);
    expect(document.querySelector('.tg-bubble')).toBeNull();
});
it('幅に応じた段階と表示個数を監視結果から選ぶ', () => {
    let width = 150;
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => width);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) { return this.textContent === '長い' ? 200 : 100; });
    function Count() { const { ref, slots } = useFitCount(50, 'width'); return <div ref={ref} className="count">{slots}</div>; }
    render(<div style={{ padding: '0px' }}><FitBar steps={['長い', '短い']}>{(text, measuring) => <span className={measuring ? 'copy' : 'shown'}>{text}</span>}</FitBar><Count /></div>);
    expect(el('.shown').textContent).toBe('短い');
    expect(el('.count').textContent).toBe('3');
    width = 250;
    resize();
    frame();
    expect(el('.shown').textContent).toBe('長い');
    expect(el('.count').textContent).toBe('5');
});
it('DangerZoneは見出しをaria-labelledbyに結び、斜線帯とDangerRowの操作を描く', () => {
    render(<DangerZone><DangerRow label="削除する" note="元に戻せません"><button type="button">実行</button></DangerRow></DangerZone>);
    const zone = el('.danger-zone');
    const head = el('.danger-t');
    expect(head.tagName).toBe('H2');
    expect(head.textContent).toBe('危険な操作');
    expect(zone.getAttribute('aria-labelledby')).toBe(head.id);
    expect(zone.querySelector('.danger-stripe')).not.toBeNull();
    expect(el('.danger-row-t').textContent).toBe('削除する');
    expect(el('.danger-row-n').textContent).toBe('元に戻せません');
    render(<DangerZone title="危険領域" level={3}><DangerRow label="無効化"><button type="button">停止</button></DangerRow></DangerZone>);
    expect(el('.danger-t').tagName).toBe('H3');
    expect(el('.danger-t').textContent).toBe('危険領域');
});

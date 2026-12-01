// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { BellIcon, NotificationBell, notificationBadgeText, notificationLabel } from '../src/ui/NotificationBell';
import { domSetup, render, el, event, advance } from './dom';

domSetup();

it('通知バッジ文字列と読み上げラベルの境界値を正しく組み立てる', () => {
    expect(notificationBadgeText(0)).toBeNull();
    expect(notificationBadgeText(-3)).toBeNull();
    expect(notificationBadgeText(Number.NaN)).toBeNull();
    expect(notificationBadgeText(1)).toBe('1');
    expect(notificationBadgeText(99)).toBe('99');
    expect(notificationBadgeText(100)).toBe('99+');
    expect(notificationBadgeText(10, 9)).toBe('9+');
    expect(notificationBadgeText(3, 0)).toBe('3');
    expect(notificationLabel('通知')).toBe('通知');
    expect(notificationLabel('通知', 0, 99, true)).toBe('通知 未読あり');
    expect(notificationLabel('通知', 2, 99, true)).toBe('通知 2件');
    expect(notificationLabel('お知らせ', 120, 99)).toBe('お知らせ 99件以上');
});

it('BellIconは初回では鳴らず、ringKey変化で鳴り始めて終了処理で元に戻る', () => {
    delete document.documentElement.dataset.motion;
    render(<BellIcon ringKey={1}/>);
    expect(el('.bell-icon').classList.contains('ringing')).toBe(false);
    // 同じキー・空文字・undefined では鳴らない
    render(<BellIcon ringKey={1}/>);
    expect(el('.bell-icon').classList.contains('ringing')).toBe(false);
    render(<BellIcon ringKey=""/>);
    expect(el('.bell-icon').classList.contains('ringing')).toBe(false);
    render(<BellIcon ringKey={undefined}/>);
    expect(el('.bell-icon').classList.contains('ringing')).toBe(false);
    // キーの変化で鳴り始め、他要素や別名の animationend では終わらず bellSwing で終わる
    render(<BellIcon ringKey={2}/>);
    expect(el('.bell-icon').classList.contains('ringing')).toBe(true);
    const firstMotion = el('.bell-motion');
    event(el('.bell-clapper'), 'animationend', { animationName: 'bellClapper' });
    expect(el('.bell-icon').classList.contains('ringing')).toBe(true);
    event(el('.bell-swing'), 'webkitAnimationEnd', { animationName: 'otherAnim' });
    expect(el('.bell-icon').classList.contains('ringing')).toBe(true);
    event(el('.bell-swing'), 'animationend', { animationName: 'bellSwing' });
    expect(el('.bell-icon').classList.contains('ringing')).toBe(false);
    // 鳴動中の連続通知では .bell-motion を差し替えて先頭から鳴り直し、安全タイマーでも解除される
    render(<BellIcon ringKey={3}/>);
    expect(el('.bell-icon').classList.contains('ringing')).toBe(true);
    const secondMotion = el('.bell-motion');
    expect(secondMotion).not.toBe(firstMotion);
    render(<BellIcon ringKey={4}/>);
    expect(el('.bell-icon').classList.contains('ringing')).toBe(true);
    expect(el('.bell-motion')).not.toBe(secondMotion);
    advance(920);
    expect(el('.bell-icon').classList.contains('ringing')).toBe(false);
});

it('BellIconは動きを減らす設定で鳴らない', () => {
    // domSetup() 既定の data-motion="reduce"
    render(<BellIcon ringKey={1}/>);
    render(<BellIcon ringKey={2}/>);
    expect(el('.bell-icon').classList.contains('ringing')).toBe(false);
    // 端末の prefers-reduced-motion: reduce
    delete document.documentElement.dataset.motion;
    vi.stubGlobal('matchMedia', (query: string) => ({
        matches: query === '(prefers-reduced-motion: reduce)' || query === '(hover:hover)',
        media: query,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
    }));
    render(<BellIcon ringKey={3}/>);
    expect(el('.bell-icon').classList.contains('ringing')).toBe(false);
});

it('NotificationBellは件数増加・未読発生・ringKey変化で鳴り、初回や既読では鳴らない', () => {
    delete document.documentElement.dataset.motion;
    render(<NotificationBell count={2}/>);
    const btn = el<HTMLButtonElement>('.bell-btn');
    expect(btn.getAttribute('aria-label')).toBe('通知 2件');
    expect(btn.getAttribute('data-tip')).toBe('通知 2件');
    expect(el('.bell-count').textContent).toBe('2');
    expect(el('.bell-count').getAttribute('aria-hidden')).toBe('true');
    expect(el('.bell-icon').classList.contains('ringing')).toBe(false);
    expect(el('.bell-count').classList.contains('pop')).toBe(false);
    // 同じ件数や件数減少では鳴らない
    render(<NotificationBell count={2}/>);
    expect(el('.bell-icon').classList.contains('ringing')).toBe(false);
    render(<NotificationBell count={1}/>);
    expect(el('.bell-icon').classList.contains('ringing')).toBe(false);
    expect(el('.bell-count').textContent).toBe('1');
    // 同一更新で count と ringKey が同時に変わっても 1 回だけ鳴る
    render(<NotificationBell count={3} ringKey="n-3"/>);
    expect(el('.bell-icon').classList.contains('ringing')).toBe(true);
    expect(el('.bell-count').classList.contains('pop')).toBe(true);
    event(el('.bell-count'), 'animationend', { animationName: 'bellBadgePop' });
    expect(el('.bell-count').classList.contains('pop')).toBe(false);
    event(el('.bell-swing'), 'animationend', { animationName: 'bellSwing' });
    expect(el('.bell-icon').classList.contains('ringing')).toBe(false);
    // 件数が変わらなくても ringKey 変化で鳴る
    render(<NotificationBell count={3} ringKey="n-3b"/>);
    expect(el('.bell-icon').classList.contains('ringing')).toBe(true);
    advance(920);
    expect(el('.bell-icon').classList.contains('ringing')).toBe(false);
    expect(el('.bell-count').classList.contains('pop')).toBe(false);
    // 既読にして未読ドットを切り替え、false -> true だけ鳴る
    render(<NotificationBell count={0} unread={false} ringKey="n-3b"/>);
    expect(btn.getAttribute('aria-label')).toBe('通知');
    expect(document.querySelector('.bell-count')).toBeNull();
    expect(document.querySelector('.bell-dot')).toBeNull();
    expect(el('.bell-icon').classList.contains('ringing')).toBe(false);
    render(<NotificationBell count={0} unread ringKey="n-3b"/>);
    expect(btn.getAttribute('aria-label')).toBe('通知 未読あり');
    expect(el('.bell-dot').getAttribute('aria-hidden')).toBe('true');
    expect(el('.bell-icon').classList.contains('ringing')).toBe(true);
    expect(el('.bell-dot').classList.contains('pop')).toBe(true);
    advance(920);
    // true -> false では鳴らない
    render(<NotificationBell count={0} unread={false} ringKey="n-3b"/>);
    expect(el('.bell-icon').classList.contains('ringing')).toBe(false);
});

it('NotificationBellはsizeやtip={false}を受け継ぎ、動きを減らす設定で表示だけ更新する', () => {
    render(<NotificationBell size="lg" tip={false} count={1} label="お知らせ"/>);
    const btn = el<HTMLButtonElement>('.bell-btn');
    expect(btn.classList.contains('lg')).toBe(true);
    expect(btn.hasAttribute('data-no-tip')).toBe(true);
    expect(btn.hasAttribute('data-tip')).toBe(false);
    expect(el('.bell-icon').getAttribute('width')).toBe('18');
    // data-motion="reduce" のまま件数を増やしても鳴らずポップもしないが、ラベルとバッジは更新される
    render(<NotificationBell size="lg" tip={false} count={5} label="お知らせ"/>);
    expect(el('.bell-icon').classList.contains('ringing')).toBe(false);
    expect(el('.bell-count').classList.contains('pop')).toBe(false);
    expect(el('.bell-count').textContent).toBe('5');
    expect(btn.getAttribute('aria-label')).toBe('お知らせ 5件');
});

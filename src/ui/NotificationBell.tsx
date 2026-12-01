// 通知のベルアイコンとベルボタン。見た目は styles/components/bell.css。
// 通知が増えたときや未読が付いたときに、上部を軸にベルが揺れ、遅れて鳴り舌と音の波紋が続く。
// 動きを減らす設定（reducedMotion）では揺れず、表示だけを切り替える。

import { useEffect, useRef, useState, type ButtonHTMLAttributes } from 'react'
import { IconButton } from './Button'
import { reducedMotion } from './Motion'

const RING_FALLBACK_MS = 920
const RING_POP_FALLBACK_MS = 450

const normalizeCount = (count?: number) => (typeof count === 'number' && Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0)
const normalizeMax = (max?: number) => (typeof max === 'number' && Number.isFinite(max) && max >= 1 ? Math.floor(max) : 99)

/** バッジに出す文字列を返す（0 件は null、上限超えは「99+」） */
export function notificationBadgeText(count: number, max = 99): string | null {
  const n = normalizeCount(count)
  if (n <= 0) return null
  const limit = normalizeMax(max)
  return n > limit ? `${limit}+` : String(n)
}

/** 読み上げ・ツールチップ用の通知ラベルを組み立てる */
export function notificationLabel(label: string, count = 0, max = 99, unread = false): string {
  const n = normalizeCount(count)
  if (n > 0) {
    const limit = normalizeMax(max)
    return n > limit ? `${label} ${limit}件以上` : `${label} ${n}件`
  }
  return unread ? `${label} 未読あり` : label
}

export interface BellIconProps {
  /** 値が変わるとベルを 1 回鳴らす（undefined / 空文字、初回マウントでは鳴らさない） */
  ringKey?: string | number
  size?: number
  stroke?: number
  className?: string
}

/**
 * 通知ベルのアイコン。ringKey が変わるたびにベル本体が上部を軸に減衰振動し、
 * 舌の遅れ揺れと左右の音の波紋を重ねる。連続通知でも先頭から鳴り直す
 */
export function BellIcon({ ringKey, size = 18, stroke = 1.8, className = '' }: BellIconProps) {
  const prev = useRef(ringKey)
  const [ring, setRing] = useState({ run: 0, active: false })

  useEffect(() => {
    if (ringKey === prev.current) return
    prev.current = ringKey
    if (ringKey !== undefined && ringKey !== '' && !reducedMotion()) {
      setRing((s) => ({ run: s.run + 1, active: true }))
    }
  }, [ringKey])

  useEffect(() => {
    if (!ring.active) return
    // バックグラウンドタブ等で animationend が届かない場合でも鳴動状態を解除する
    const timer = window.setTimeout(() => setRing((s) => (s.active ? { ...s, active: false } : s)), RING_FALLBACK_MS)
    return () => window.clearTimeout(timer)
  }, [ring.active, ring.run])

  return (
    <svg
      className={`bell-icon${ring.active ? ' ringing' : ''}${className ? ` ${className}` : ''}`}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={stroke}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <g key={ring.run} className="bell-motion">
        <path className="bell-wave bell-wave-l" d="M3 6.727a11.05 11.05 0 0 1 2.792 -3.727" />
        <path className="bell-wave bell-wave-r" d="M21 6.727a11.05 11.05 0 0 0 -2.794 -3.727" />
        <g
          className="bell-swing"
          onAnimationEnd={(e) => {
            if (e.target === e.currentTarget && (!e.animationName || e.animationName === 'bellSwing')) {
              setRing((s) => (s.active ? { ...s, active: false } : s))
            }
          }}
        >
          <path className="bell-body" d="M10 5a2 2 0 1 1 4 0a7 7 0 0 1 4 6v3a4 4 0 0 0 2 3h-16a4 4 0 0 0 2 -3v-3a7 7 0 0 1 4 -6" />
          <path className="bell-clapper" d="M9 17v1a3 3 0 0 0 6 0v-1" />
        </g>
      </g>
    </svg>
  )
}

export type NotificationBellProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'children'> & {
  /** 未読件数（1 以上で件数バッジを表示し、増加時にベルを鳴らす） */
  count?: number
  /** 件数バッジの上限（超えると「上限+」） */
  max?: number
  /** 件数を出さずに未読ドットだけを示す印（count > 0 のときは件数バッジを優先） */
  unread?: boolean
  /** 件数不変の通知でも明示的に鳴らしたいときに変えるキー */
  ringKey?: string | number
  /** 読み上げ・吹き出しの基本ラベル */
  label?: string
  /** 吹き出しの文言。false で吹き出しを消す */
  tip?: string | false
  size?: 'md' | 'lg'
}

/**
 * 通知アイコンボタン。未読件数バッジ（または未読ドット）を備え、
 * 件数の増加・未読の発生・ringKey の変化でベルとバッジを 1 回鳴らす
 */
export function NotificationBell({
  count = 0,
  max = 99,
  unread = false,
  ringKey,
  label = '通知',
  tip,
  size = 'md',
  className = '',
  ...rest
}: NotificationBellProps) {
  const n = normalizeCount(count)
  const badge = notificationBadgeText(n, max)
  const hasUnread = Boolean(unread)
  const fullLabel = notificationLabel(label, n, max, hasUnread)

  const prevCount = useRef(n)
  const prevUnread = useRef(hasUnread)
  const prevKey = useRef(ringKey)
  const [ring, setRing] = useState({ seq: 0, pop: false })

  useEffect(() => {
    const countUp = n > prevCount.current
    const unreadOn = !prevUnread.current && hasUnread
    const keyChanged = ringKey !== undefined && ringKey !== '' && ringKey !== prevKey.current
    prevCount.current = n
    prevUnread.current = hasUnread
    prevKey.current = ringKey
    if (countUp || unreadOn || keyChanged) {
      setRing((r) => ({ seq: r.seq + 1, pop: !reducedMotion() }))
    }
  }, [n, hasUnread, ringKey])

  useEffect(() => {
    if (!ring.pop) return
    const timer = window.setTimeout(() => setRing((r) => (r.pop ? { ...r, pop: false } : r)), RING_POP_FALLBACK_MS)
    return () => window.clearTimeout(timer)
  }, [ring.pop, ring.seq])

  const endPop = (e: React.AnimationEvent<HTMLSpanElement>) => {
    if (e.target === e.currentTarget) {
      setRing((r) => (r.pop ? { ...r, pop: false } : r))
    }
  }

  return (
    <IconButton
      className={`bell-btn${className ? ` ${className}` : ''}`}
      size={size}
      label={fullLabel}
      tip={tip === undefined ? fullLabel : tip}
      {...rest}
    >
      <BellIcon size={size === 'lg' ? 18 : 16} ringKey={ring.seq || undefined} />
      {badge !== null ? (
        <span key={ring.seq} className={`bell-count num${ring.pop ? ' pop' : ''}`} aria-hidden="true" onAnimationEnd={endPop}>
          {badge}
        </span>
      ) : hasUnread ? (
        <span key={ring.seq} className={`bell-dot${ring.pop ? ' pop' : ''}`} aria-hidden="true" onAnimationEnd={endPop} />
      ) : null}
    </IconButton>
  )
}

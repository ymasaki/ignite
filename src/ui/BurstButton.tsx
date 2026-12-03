// いいね（HeartButton）とブックマーク（StarButton）。見た目は styles/components/burst.css。
// オフからオンへ切り替わったときだけ、アイコンが弾んで粒と輪が放射状に弾ける。

import { IconHeart, IconHeartFilled, IconStar, IconStarFilled } from '@tabler/icons-react'
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ButtonHTMLAttributes, type CSSProperties } from 'react'
import { reducedMotion, RollingNumber } from './Motion'

export type BurstButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'onChange' | 'children'> & {
  pressed: boolean
  onChange: (pressed: boolean) => void
  label?: string
  tip?: string | false
  count?: number
  size?: 'md' | 'lg'
}

type Particle = { x: number; y: number; r: number; delay: number; tone: 'a' | 'b' | 'c' }

const rad = (deg: number) => (deg * Math.PI) / 180
const pt = (deg: number, dist: number, r: number, delay: number, tone: 'a' | 'b' | 'c'): Particle => ({
  x: Math.round(Math.cos(rad(deg)) * dist * 10) / 10,
  y: Math.round(Math.sin(rad(deg)) * dist * 10) / 10,
  r,
  delay,
  tone,
})

// ハート: 7 方向×大小ペアの 14 粒で全周に有機的に散らす
const HEART_PARTICLES: readonly Particle[] = Array.from({ length: 7 }, (_, i) => {
  const base = -90 + (i * 360) / 7
  return [
    pt(base - 6, i % 2 === 0 ? 19 : 17.5, 2, 0, 'a'),
    pt(base + 11, 21.5, 1.25, 45, i % 2 === 0 ? 'b' : 'c'),
  ]
}).flat()

// スター: 星の 5 頂点に沿った主粒と、その間の副粒の 10 粒
const STAR_PARTICLES: readonly Particle[] = Array.from({ length: 5 }, (_, i) => {
  const base = -90 + i * 72
  return [
    pt(base, 20, 2.1, 0, 'a'),
    pt(base + 36, 16.5, 1.35, 40, i % 2 === 0 ? 'b' : 'c'),
  ]
}).flat()

// 押すたびに軌道を少しずつ変える。向き ±9°・距離と大きさ ±15%・遅れ +0〜30ms、
// 中心の周りに左右どちらかへ 5〜16° 回して、まっすぐな放射ではなく弧を描かせる
type Flight = Particle & { swirl: number }
const jitter = (rand: () => number, range: number) => (rand() * 2 - 1) * range
function scatter(particles: readonly Particle[], rand: () => number = Math.random): Flight[] {
  return particles.map((p) => {
    const turn = rad(jitter(rand, 9))
    const k = 1 + jitter(rand, 0.15)
    const x = (p.x * Math.cos(turn) - p.y * Math.sin(turn)) * k
    const y = (p.x * Math.sin(turn) + p.y * Math.cos(turn)) * k
    return {
      ...p,
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
      r: Math.round(p.r * (1 + jitter(rand, 0.15)) * 100) / 100,
      delay: p.delay + Math.round(rand() * 30),
      swirl: Math.round((rand() < 0.5 ? -1 : 1) * (5 + rand() * 11) * 10) / 10,
    }
  })
}

// 最大遅延 75ms + 粒アニメ 720ms の後に片づける
const BURST_MS = 840

function BurstButton({
  kind,
  particles,
  defaultLabel,
  pressed,
  onChange,
  label,
  tip,
  count,
  size = 'md',
  className = '',
  onClick,
  ...rest
}: BurstButtonProps & { kind: 'heart' | 'star'; particles: readonly Particle[]; defaultLabel: string }) {
  const seq = useRef(0)
  const prev = useRef(pressed)
  const [burst, setBurst] = useState(0)
  const flights = useMemo(() => (burst ? scatter(particles) : []), [burst, particles])

  useLayoutEffect(() => {
    const was = prev.current
    prev.current = pressed
    if (!was && pressed && !reducedMotion()) setBurst(++seq.current)
    else if (!pressed) setBurst(0)
  }, [pressed])

  useEffect(() => {
    if (!burst) return
    const t = window.setTimeout(() => setBurst(0), BURST_MS)
    return () => window.clearTimeout(t)
  }, [burst])

  const name = label ?? defaultLabel
  const shownCount = count == null ? null : Math.max(0, Math.round(count))
  const resolvedTip = tip === undefined ? name : tip
  const tipAttr = resolvedTip === false ? { 'data-no-tip': '' } : { 'data-tip': resolvedTip }
  const iconSize = size === 'lg' ? 18 : 16
  const icon =
    kind === 'heart'
      ? pressed
        ? <IconHeartFilled size={iconSize} aria-hidden="true" />
        : <IconHeart size={iconSize} stroke={1.8} aria-hidden="true" />
      : pressed
        ? <IconStarFilled size={iconSize} aria-hidden="true" />
        : <IconStar size={iconSize} stroke={1.8} aria-hidden="true" />

  return (
    <button
      type="button"
      className={`icon-btn burst-btn burst-${kind}${size === 'lg' ? ' lg' : ''}${shownCount != null ? ' has-count' : ''}${className ? ` ${className}` : ''}`}
      aria-label={shownCount == null ? name : `${name} ${shownCount}`}
      aria-pressed={pressed}
      {...tipAttr}
      onClick={(e) => {
        onClick?.(e)
        if (!e.defaultPrevented) onChange(!pressed)
      }}
      {...rest}
    >
      <span className={`burst-ic${burst ? ' pop' : ''}`} aria-hidden="true">
        {icon}
        {burst > 0 && (
          <svg key={burst} className="burst-fx" viewBox="-26 -26 52 52" width="52" height="52" aria-hidden="true">
            <circle className="burst-ring" cx="0" cy="0" r="11" />
            {flights.map((p, i) => (
              <g key={i} className="burst-pg" style={{ '--bx': `${p.x}px`, '--by': `${p.y}px`, '--bd': `${p.delay}ms`, '--bs': `${p.swirl}deg` } as CSSProperties}>
                <circle className={`burst-p p-${p.tone}`} cx="0" cy="0" r={p.r} />
              </g>
            ))}
          </svg>
        )}
      </span>
      {shownCount != null && (
        <span className="burst-n num">
          <RollingNumber value={shownCount} />
        </span>
      )}
    </button>
  )
}

/** いいね（ライク）用のハートボタン。オフからオンに切り替えられると粒が弾けてハートが弾む */
export function HeartButton(props: BurstButtonProps) {
  return <BurstButton kind="heart" particles={HEART_PARTICLES} defaultLabel="いいね" {...props} />
}

/** ブックマーク・お気に入り用のスターボタン。オフからオンに切り替えられると粒が弾けてスターが弾む */
export function StarButton(props: BurstButtonProps) {
  return <BurstButton kind="star" particles={STAR_PARTICLES} defaultLabel="ブックマーク" {...props} />
}

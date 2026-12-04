// いいね（HeartButton）とブックマーク（StarButton）。見た目は styles/components/burst.css。
// オフからオンへ切り替わったときだけ演出を出す。ハートはやわらかく脈打ち、小さなハートがふわふわ浮かぶ。
// スターは弾んで粒と輪が放射状に弾ける。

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

// sway: 浮かびながら左右へゆれる幅（px。符号で最初にゆれる向き）。ハートの粒だけが使う
type Particle = { x: number; y: number; r: number; delay: number; tone: 'a' | 'b' | 'c'; sway?: number }

const rad = (deg: number) => (deg * Math.PI) / 180
const pt = (deg: number, dist: number, r: number, delay: number, tone: 'a' | 'b' | 'c'): Particle => ({
  x: Math.round(Math.cos(rad(deg)) * dist * 10) / 10,
  y: Math.round(Math.sin(rad(deg)) * dist * 10) / 10,
  r,
  delay,
  tone,
})

// ハート: 上へ扇形に広がる 6 つの小さなハート。少しずつ遅れて浮かび、左右へゆれながら薄れる
const HEART_PARTICLES: readonly Particle[] = [
  { ...pt(-112, 21, 3, 0, 'a'), sway: 3.5 },
  { ...pt(-66, 22, 2.6, 70, 'b'), sway: -3.5 },
  { ...pt(-144, 18, 2.2, 140, 'c'), sway: -3 },
  { ...pt(-36, 18, 2.3, 110, 'a'), sway: 3 },
  { ...pt(-90, 25, 2.1, 200, 'b'), sway: 4 },
  { ...pt(-84, 14, 1.8, 40, 'c'), sway: -2.5 },
]

// 中心 (0,0)・半幅 r の小さなハートの形
const heartPath = (r: number) => {
  const f = (n: number) => Math.round(n * r * 100) / 100
  return `M0 ${f(0.95)}C${f(-0.45)} ${f(0.6)} ${f(-1.1)} ${f(0.15)} ${f(-1.1)} ${f(-0.35)}C${f(-1.1)} ${f(-0.85)} ${f(-0.45)} ${f(-1.05)} 0 ${f(-0.55)}C${f(0.45)} ${f(-1.05)} ${f(1.1)} ${f(-0.85)} ${f(1.1)} ${f(-0.35)}C${f(1.1)} ${f(0.15)} ${f(0.45)} ${f(0.6)} 0 ${f(0.95)}Z`
}

// スター: 星の 5 頂点に沿った主粒と、その間の副粒の 10 粒
const STAR_PARTICLES: readonly Particle[] = Array.from({ length: 5 }, (_, i) => {
  const base = -90 + i * 72
  return [
    pt(base, 20, 2.1, 0, 'a'),
    pt(base + 36, 16.5, 1.35, 40, i % 2 === 0 ? 'b' : 'c'),
  ]
}).flat()

// 押すたびに軌道を少しずつ変える。向き ±9°・距離と大きさ ±15%・遅れ +0〜30ms（軌道は曲げず、まっすぐ外へ飛ばす）
const jitter = (rand: () => number, range: number) => (rand() * 2 - 1) * range
function scatter(particles: readonly Particle[], rand: () => number = Math.random): Particle[] {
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
      ...(p.sway != null && { sway: Math.round(p.sway * (1 + jitter(rand, 0.3)) * 10) / 10 }),
    }
  })
}

// 最長の演出（ハート: 遅延 最大 230ms + 浮かぶ 1100ms）の後に片づける
const BURST_MS = 1400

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
            {kind === 'heart'
              ? <circle className="burst-glow" cx="0" cy="0" r="10" />
              : <circle className="burst-ring" cx="0" cy="0" r="11" />}
            {flights.map((p, i) => {
              const style = { '--bx': `${p.x}px`, '--by': `${p.y}px`, '--bd': `${p.delay}ms`, '--bs': `${p.sway ?? 0}px`, '--br': `${Math.round((p.sway ?? 0) * 30) / 10}deg` } as CSSProperties
              return kind === 'heart'
                ? <path key={i} className={`burst-p p-${p.tone}`} d={heartPath(p.r)} style={style} />
                : <circle key={i} className={`burst-p p-${p.tone}`} cx="0" cy="0" r={p.r} style={style} />
            })}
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

/** いいね（ライク）用のハートボタン。オフからオンに切り替えられるとハートがやわらかく脈打ち、小さなハートがふわふわ浮かぶ */
export function HeartButton(props: BurstButtonProps) {
  return <BurstButton kind="heart" particles={HEART_PARTICLES} defaultLabel="いいね" {...props} />
}

/** ブックマーク・お気に入り用のスターボタン。オフからオンに切り替えられると粒が弾けてスターが弾む */
export function StarButton(props: BurstButtonProps) {
  return <BurstButton kind="star" particles={STAR_PARTICLES} defaultLabel="ブックマーク" {...props} />
}

// いいね（HeartButton）・ブックマーク（StarButton）・焚き火（CampfireButton）。見た目は styles/components/burst.css。
// オフからオンへ切り替わったときだけ演出を出す。ハートはやわらかく脈打ち、小さなハートがふわふわ浮かぶ。
// スターは弾んで粒と輪が放射状に弾ける。焚き火は炎が燃え上がり、火の粉が上へ舞う。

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

// x・y は飛ぶ先（アイコンの中心から）。sway は浮かびながら左右へゆれる幅（px。符号で最初にゆれる向き。ハートの粒だけが使う）。
// ox・oy は飛び始める位置（省略時は中心。焚き火の火の粉だけが使う）
type Particle = { x: number; y: number; r: number; delay: number; tone: 'a' | 'b' | 'c'; sway?: number; ox?: number; oy?: number }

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

// 焚き火: 炎の根元から上へ舞う火の粉 9 粒。真上 ±45° に広げ、炎が伸びてから（120ms 後）出だしをずらして次々に昇らせる
const CAMPFIRE_PARTICLES: readonly Particle[] = (
  [
    [-90, 22, 1.6, 0, 'a', 0],
    [-70, 19, 1.3, 60, 'b', 2],
    [-110, 19, 1.3, 30, 'c', -2],
    [-55, 16, 1.1, 110, 'a', 3],
    [-125, 16, 1.1, 90, 'b', -3],
    [-82, 24, 1, 160, 'c', 1],
    [-98, 23, 1.2, 200, 'a', -1],
    [-63, 21, 0.9, 240, 'b', 2],
    [-117, 21, 0.9, 260, 'c', -2],
  ] as const
).map(([deg, dist, r, delay, tone, ox]) => ({ ...pt(deg, dist, r, delay + 120, tone), ox, oy: 2 }))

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

// 最長の演出（ハート: 遅延 最大 230ms + 浮かぶ 1100ms）の後に片づける（焚き火は最大遅延 410ms + 火の粉 950ms）
const BURST_MS = 1400
const CAMPFIRE_MS = 1420

type Kind = 'heart' | 'star' | 'campfire'

/** 火のついていない薪: 下で交差する 2 本の薪と、輪郭だけの炎（ハート・スターの輪郭と同じく、オンで塗りの炎になる） */
function CampfireOffIcon({ size }: { size: number }) {
  return (
    <svg className="fire-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2.5 21.5l19 -4.5" />
      <path d="M21.5 21.5l-19 -4.5" />
      <path d="M12 17.7c-3.5 0 -5.74 -1.92 -5.74 -4.44c0 -3.36 2.8 -5.76 5.32 -9.96c.7 2.16 1.68 3.24 2.8 4.56c1.26 1.32 3.36 2.88 3.36 5.4c0 2.52 -2.24 4.44 -5.74 4.44z" />
    </svg>
  )
}

/** 燃えている薪: 交差する薪の上に炎（外炎と明るい芯） */
function CampfireOnIcon({ size }: { size: number }) {
  return (
    <svg className="fire-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <g className="fire-logs">
        <path d="M2.5 21.5l19 -4.5" />
        <path d="M21.5 21.5l-19 -4.5" />
      </g>
      <path className="fire-flame" stroke="none" fill="currentColor" d="M12 18.6c-4.2 0 -7 -2.4 -7 -5.52c0 -3.96 3.36 -6.72 6.44 -11.88c.7 2.64 1.96 3.96 3.36 5.52c1.4 1.56 4.2 3.48 4.2 6.36c0 3.12 -2.8 5.52 -7 5.52z" />
      <path className="fire-core" stroke="none" d="M12 17.4c-2.1 0 -3.5 -1.2 -3.5 -2.76c0 -1.92 1.68 -3.12 3.36 -5.28c.7 1.68 3.64 2.88 3.64 5.28c0 1.56 -1.4 2.76 -3.5 2.76z" />
    </svg>
  )
}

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
}: BurstButtonProps & { kind: Kind; particles: readonly Particle[]; defaultLabel: string }) {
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
    const t = window.setTimeout(() => setBurst(0), kind === 'campfire' ? CAMPFIRE_MS : BURST_MS)
    return () => window.clearTimeout(t)
  }, [burst, kind])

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
      : kind === 'star'
        ? pressed
          ? <IconStarFilled size={iconSize} aria-hidden="true" />
          : <IconStar size={iconSize} stroke={1.8} aria-hidden="true" />
        : pressed
          ? <CampfireOnIcon size={iconSize} />
          : <CampfireOffIcon size={iconSize} />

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
              : kind === 'campfire'
                ? <circle className="fire-glow" cx="0" cy="1" r="8" />
                : <circle className="burst-ring" cx="0" cy="0" r="11" />}
            {flights.map((p, i) => {
              const style = { '--bx': `${p.x}px`, '--by': `${p.y}px`, '--bd': `${p.delay}ms`, '--bs': `${p.sway ?? 0}px`, '--br': `${Math.round((p.sway ?? 0) * 30) / 10}deg` } as CSSProperties
              return kind === 'heart'
                ? <path key={i} className={`burst-p p-${p.tone}`} d={heartPath(p.r)} style={style} />
                : <circle key={i} className={`burst-p p-${p.tone}`} cx={p.ox ?? 0} cy={p.oy ?? 0} r={p.r} style={style} />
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

/** 焚き火ボタン。輪郭の炎と薪（火のない状態）から、オンに切り替えられると炎が燃え上がって火の粉が舞い、燃えている薪に変わる */
export function CampfireButton(props: BurstButtonProps) {
  return <BurstButton kind="campfire" particles={CAMPFIRE_PARTICLES} defaultLabel="焚き火" {...props} />
}

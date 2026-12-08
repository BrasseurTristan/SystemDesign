import { useEffect, useRef, useState } from 'react'
import type { PacketKind } from './types'
import { pointAlong, polyLength, type XY } from './projection'

export const PACKET_COLORS: Record<PacketKind, { fill: string; ring?: boolean; diamond?: boolean; r?: number }> = {
  req: { fill: 'var(--fg)' },
  res: { fill: 'var(--fg)', ring: true },
  hs: { fill: 'var(--muted)', diamond: true, r: 5 },
  err: { fill: 'var(--danger)' },
  hit: { fill: 'var(--ok)' },
}

export interface PacketItem {
  key: string
  /** Segments (un par saut entre deux nœuds), en coordonnées écran. */
  hops: XY[][]
  start: number
  dur: number
  kind: PacketKind
  returnKind?: PacketKind
  stopAt?: number
}

/** Horloge en secondes, pausable, remise à zéro quand resetKey change. */
export function useClock(playing: boolean, resetKey: unknown, speed = 1): number {
  const [t, setT] = useState(0)
  const tRef = useRef(0)
  const last = useRef<number | null>(null)
  useEffect(() => {
    tRef.current = 0
    setT(0)
  }, [resetKey])
  useEffect(() => {
    if (!playing) {
      last.current = null
      return
    }
    let raf = 0
    const tick = (now: number) => {
      if (last.current !== null) {
        const dt = Math.min(0.1, (now - last.current) / 1000)
        tRef.current += dt * speed
        setT(tRef.current)
      }
      last.current = now
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(raf)
      last.current = null
    }
  }, [playing, speed])
  return t
}

export function PacketLayer({ items, t }: { items: PacketItem[]; t: number }) {
  return (
    <g style={{ pointerEvents: 'none' }}>
      {items.map((p) => {
        const local = (t - p.start) / p.dur
        if (local < 0 || local > 1) return null
        return <PacketDot key={p.key} item={p} progress={local} />
      })}
    </g>
  )
}

function PacketDot({ item, progress }: { item: PacketItem; progress: number }) {
  const lengths = item.hops.map(polyLength)
  const total = lengths.reduce((a, b) => a + b, 0) || 1
  const stop = item.stopAt ?? 1
  const at = (u: number) => {
    let d = Math.min(u, stop) * total
    for (let i = 0; i < item.hops.length; i++) {
      if (d <= lengths[i] || i === item.hops.length - 1) {
        return { pos: pointAlong(item.hops[i], lengths[i] ? d / lengths[i] : 1), hop: i }
      }
      d -= lengths[i]
    }
    return { pos: item.hops[0][0], hop: 0 }
  }
  const { pos, hop } = at(progress)
  const goingBack = item.returnKind && hop >= item.hops.length / 2
  const kind = goingBack ? item.returnKind! : item.kind
  const c = PACKET_COLORS[kind]
  const fade = Math.min(1, progress / 0.06, (1 - progress) / 0.08)
  const trail = [0.025, 0.05].map((d) => at(Math.max(0, progress - d)).pos)
  const lost = item.stopAt !== undefined && progress * 1 >= item.stopAt
  return (
    <g opacity={fade}>
      {!lost &&
        trail.map((p, i) => (
          <circle key={i} cx={p.x} cy={p.y} r={3 - i} fill={c.fill} opacity={0.25 - i * 0.1} />
        ))}
      {c.diamond ? (
        <rect
          x={pos.x - (c.r ?? 4.5) / Math.SQRT2}
          y={pos.y - (c.r ?? 4.5) / Math.SQRT2}
          width={((c.r ?? 4.5) * 2) / Math.SQRT2}
          height={((c.r ?? 4.5) * 2) / Math.SQRT2}
          transform={`rotate(45 ${pos.x} ${pos.y})`}
          fill={c.fill}
          stroke="var(--bg)"
          strokeWidth={1.5}
        />
      ) : c.ring ? (
        <circle cx={pos.x} cy={pos.y} r={c.r ?? 4.5} fill="var(--bg)" stroke={c.fill} strokeWidth={1.6} />
      ) : (
        <circle cx={pos.x} cy={pos.y} r={c.r ?? 4.5} fill={c.fill} stroke="var(--bg)" strokeWidth={1.5} />
      )}
      {lost && (
        <text
          x={pos.x}
          y={pos.y - 12}
          textAnchor="middle"
          fontSize={11}
          fill="var(--danger)"
          fontFamily="JetBrains Mono, monospace"
        >
          ✕
        </text>
      )}
    </g>
  )
}

import { motion } from 'framer-motion'
import type { IsoEdge, IsoNode } from './types'
import { edgeGroundPoints, iso, pts } from './projection'

interface Props {
  edge: IsoEdge
  from: IsoNode
  to: IsoNode
  dimmed?: boolean
}

export function EdgeView({ edge, from, to, dimmed }: Props) {
  const ground = edgeGroundPoints(from, to, edge.via)
  const screen = ground.map(([x, y]) => iso(x, y, 0))
  const dashed = edge.style === 'dashed'
  const arrow = edge.arrow ?? 'end'
  const color = dashed ? 'var(--muted)' : 'var(--fg)'
  const marker = dashed ? 'url(#arrow-muted)' : 'url(#arrow-ink)'
  return (
    <motion.polyline
      points={pts(screen)}
      fill="none"
      stroke={color}
      strokeWidth={dashed ? 1.2 : 1.4}
      strokeDasharray={dashed ? '4 5' : undefined}
      strokeLinejoin="round"
      strokeLinecap="round"
      markerEnd={arrow === 'end' || arrow === 'both' ? marker : undefined}
      markerStart={arrow === 'start' || arrow === 'both' ? marker : undefined}
      initial={{ pathLength: 0, opacity: 0 }}
      animate={{ pathLength: 1, opacity: dimmed ? 0.25 : dashed ? 0.9 : 0.85 }}
      exit={{ opacity: 0 }}
      transition={{ pathLength: { duration: 0.7, ease: 'easeInOut' }, opacity: { duration: 0.3 } }}
    />
  )
}

export function ArrowDefs() {
  return (
    <defs>
      {(['ink', 'muted'] as const).map((k) => (
        <marker
          key={k}
          id={`arrow-${k}`}
          viewBox="0 0 10 10"
          refX="8"
          refY="5"
          markerWidth="5"
          markerHeight="5"
          orient="auto-start-reverse"
        >
          <path d="M0,1 L9,5 L0,9" fill="none" stroke={k === 'ink' ? 'var(--fg)' : 'var(--muted)'} strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" />
        </marker>
      ))}
    </defs>
  )
}

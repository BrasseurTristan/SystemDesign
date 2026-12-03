import { motion } from 'framer-motion'
import type { IsoLabel } from './types'
import { monoWidth, type XY } from './projection'

const TONES = {
  default: { stroke: 'var(--line)', ink: 'var(--fg)', dash: undefined },
  note: { stroke: 'var(--muted)', ink: 'var(--fg)', dash: '3 3' },
  code: { stroke: 'var(--line)', ink: 'var(--muted)', dash: undefined },
  danger: { stroke: 'var(--danger)', ink: 'var(--danger)', dash: undefined },
  success: { stroke: 'var(--ok)', ink: 'var(--ok)', dash: undefined },
}

export function LabelView({ label, at, dimmed }: { label: IsoLabel; at: XY; dimmed?: boolean }) {
  const fs = 12
  const Icon = label.icon
  const textW = monoWidth(label.text, fs)
  const padX = 11
  const iconW = Icon ? 18 : 0
  const w = textW + padX * 2 + iconW
  const h = 24
  const tone = TONES[label.tone ?? 'default']
  return (
    <motion.g
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: dimmed ? 0.3 : 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={{ duration: 0.35 }}
    >
      <g transform={`translate(${at.x - w / 2}, ${at.y - h / 2})`}>
        <rect width={w} height={h} rx={h / 2} fill="var(--pill)" stroke={tone.stroke} strokeWidth={1} strokeDasharray={tone.dash} />
        {Icon && <Icon x={padX - 2} y={h / 2 - 7} width={14} height={14} color={tone.ink} strokeWidth={1.6} />}
        <text
          x={padX + iconW}
          y={h / 2 + 4}
          fontFamily="JetBrains Mono, monospace"
          fontSize={fs}
          fill={tone.ink}
          style={{ whiteSpace: 'pre' }}
        >
          {label.text}
        </text>
      </g>
    </motion.g>
  )
}

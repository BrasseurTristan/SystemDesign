import { AnimatePresence, motion } from 'framer-motion'
import { useAnimatedNumber } from '../iso/useAnimatedNumber'
import type { Metric } from './types'

const TONE: Record<NonNullable<Metric['tone']>, string> = {
  default: 'text-ink',
  danger: 'text-danger',
  success: 'text-ink',
  warn: 'text-ink',
}

export function MetricsBar({ metrics }: { metrics: Metric[] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      <AnimatePresence initial={false}>
        {metrics.map((m) => (
          <motion.div
            key={m.label}
            layout
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className={`min-w-[6.5rem] rounded-lg border bg-card/80 px-2.5 py-1.5 backdrop-blur ${
              m.highlight ? 'border-ink' : m.tone === 'danger' ? 'border-danger/50' : 'border-line'
            }`}
          >
            <div className="text-[0.7rem] text-muted">{m.label}</div>
            <MetricValue m={m} />
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  )
}

function MetricValue({ m }: { m: Metric }) {
  const v = useAnimatedNumber(m.value, 0.8)
  return (
    <div className={`font-mono text-sm tabular-nums ${TONE[m.tone ?? 'default']} ${m.highlight ? 'font-semibold' : ''}`}>
      {v.toFixed(m.decimals ?? 0).replace('.', ',')}
      {m.unit && <span className="ml-1 text-muted">{m.unit}</span>}
    </div>
  )
}

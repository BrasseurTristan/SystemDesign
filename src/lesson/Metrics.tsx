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
    <div className="no-scrollbar flex max-w-full gap-1 overflow-x-auto overscroll-x-contain md:max-w-none md:flex-wrap md:gap-1.5 md:overflow-visible">
      <AnimatePresence initial={false}>
        {metrics.map((m) => (
          <motion.div
            key={m.label}
            layout
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className={`flex shrink-0 items-baseline gap-1.5 whitespace-nowrap rounded-md border bg-card/80 px-1.5 py-0.5 backdrop-blur md:block md:min-w-[6.5rem] md:rounded-lg md:px-2.5 md:py-1.5 ${
              m.highlight ? 'border-ink max-md:order-first' : m.tone === 'danger' ? 'border-danger/50' : 'border-line'
            }`}
          >
            <div className="text-[0.6rem] text-muted md:text-[0.7rem]">{m.label}</div>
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
    <div className={`font-mono text-[0.68rem] tabular-nums md:text-sm ${TONE[m.tone ?? 'default']} ${m.highlight ? 'font-semibold' : ''}`}>
      {v.toFixed(m.decimals ?? 0).replace('.', ',')}
      {m.unit && <span className="ml-0.5 text-muted md:ml-1">{m.unit}</span>}
    </div>
  )
}

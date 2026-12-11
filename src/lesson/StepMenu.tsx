import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, ChevronDown } from 'lucide-react'
import type { Step } from './types'

interface Props {
  steps: Step[]
  current: number
  seen: number[]
  onSelect: (i: number) => void
}

/** Sélecteur d'étape « 04 Scale out ▾ » avec la liste déroulante des étapes. */
export function StepMenu({ steps, current, seen, onSelect }: Props) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('pointerdown', close)
    return () => window.removeEventListener('pointerdown', close)
  }, [open])
  const num = (i: number) => String(i + 1).padStart(2, '0')
  return (
    <div ref={ref} className="relative">
      <button className="btn whitespace-nowrap !py-1.5 !pl-3 !pr-2.5" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="font-mono text-xs text-muted">
          <span className="text-ink">{num(current)}</span>/{num(steps.length - 1)}
        </span>
        <span>{steps[current].short}</span>
        <ChevronDown size={14} className={`text-muted transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.ul
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.15 }}
            className="absolute left-0 top-full z-30 mt-1.5 max-h-[60vh] w-64 overflow-y-auto overscroll-contain rounded-xl border border-line bg-card p-1 shadow-[0_8px_30px_rgba(0,0,0,0.08)]"
          >
            {steps.map((s, i) => (
              <li key={i}>
                <button
                  onClick={() => {
                    onSelect(i)
                    setOpen(false)
                  }}
                  className={`flex w-full items-center gap-3 rounded-lg px-2.5 py-1.5 text-left text-sm hover:bg-subtle ${
                    i === current ? 'bg-subtle font-medium' : ''
                  }`}
                >
                  <span className="w-5 font-mono text-xs text-muted">{num(i)}</span>
                  <span className="flex-1">{s.short}</span>
                  {s.sandbox && <span className="font-mono text-[0.6rem] uppercase tracking-wider text-muted">défi</span>}
                  {s.quiz && <span className="font-mono text-[0.6rem] uppercase tracking-wider text-muted">quiz</span>}
                  {seen.includes(i) && i !== current && <Check size={13} className="text-muted" />}
                </button>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  )
}

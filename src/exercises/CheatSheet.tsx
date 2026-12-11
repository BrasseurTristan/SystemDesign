import { useState } from 'react'
import { motion } from 'framer-motion'
import { ChevronDown, Printer } from 'lucide-react'
import type { CheatSheet as Sheet } from '../lesson/types'
import { Rich } from '../lesson/Rich'

export function CheatSheet({ sheet }: { sheet: Sheet }) {
  const [open, setOpen] = useState<number | null>(null)
  return (
    <div className="h-full overflow-y-auto overscroll-contain bg-paper px-5 pb-32 pt-6 md:px-8 print:h-auto print:overflow-visible print:p-0">
      <div className="mx-auto max-w-3xl">
        <div className="mb-5 flex items-center justify-between gap-3">
          <div>
            <div className="eyebrow">Fiche entretien</div>
            <h2 className="text-3xl font-semibold tracking-tight">{sheet.title}</h2>
          </div>
          <button className="btn no-print" onClick={() => window.print()}>
            <Printer size={16} /> Imprimer
          </button>
        </div>
        <div className="grid gap-4 md:grid-cols-2">
          {sheet.sections.map((s, i) => (
            <motion.div
              key={s.heading}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.06 }}
              className="panel break-inside-avoid p-4"
            >
              <h3 className="eyebrow mb-3">{s.heading}</h3>
              <ul className="space-y-1.5 text-sm leading-relaxed text-muted">
                {s.items.map((it, k) => (
                  <li key={k} className="flex gap-2">
                    <span className="mt-[0.55rem] h-1 w-1 shrink-0 rounded-full bg-muted" />
                    <span className="prose-lesson">
                      <Rich text={it} />
                    </span>
                  </li>
                ))}
              </ul>
            </motion.div>
          ))}
        </div>
        <h3 className="eyebrow mb-3 mt-8 break-after-avoid">Questions d’entretien</h3>
        <div className="space-y-2">
          {sheet.questions.map((q, i) => (
            <div key={i} className="panel break-inside-avoid overflow-hidden">
              <button
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left font-medium"
                onClick={() => setOpen(open === i ? null : i)}
              >
                <Rich text={q.q} />
                <ChevronDown size={18} className={`no-print shrink-0 transition-transform ${open === i ? 'rotate-180' : ''}`} />
              </button>
              <motion.div
                initial={false}
                animate={{ height: open === i ? 'auto' : 0, opacity: open === i ? 1 : 0 }}
                className="overflow-hidden print:!h-auto print:!opacity-100"
              >
                <div className="prose-lesson border-t border-line px-4 py-3 text-sm leading-relaxed text-muted">
                  <Rich text={q.a} />
                </div>
              </motion.div>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

import { useState } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { BookOpen, Check, CircleCheck, Clock, Copy, Wrench } from 'lucide-react'
import type { Practice } from '../lesson/types'
import { Rich } from '../lesson/Rich'

/** Écran « Mettre en pratique » : un exercice à faire dans le labo Docker. */
export function PracticeSheet({ title, practice }: { title: string; practice: Practice }) {
  return (
    <div className="h-full overflow-y-auto bg-paper px-5 pb-32 pt-6 md:px-8">
      <div className="mx-auto max-w-3xl">
        <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="eyebrow">Mettre en pratique</div>
            <h2 className="text-3xl font-semibold tracking-tight">{title}</h2>
          </div>
          <Link to="/pratique" className="btn">
            <BookOpen size={16} /> Guide du labo
          </Link>
        </div>

        <p className="prose-lesson mb-4 text-[0.98rem] text-muted">
          <Rich text={practice.goal} />
        </p>
        <div className="mb-6 flex flex-wrap items-center gap-2">
          <span className="chip">
            <Clock size={12} /> {practice.minutes} min
          </span>
          {practice.needs.map((n) => (
            <span key={n} className="chip">
              <Wrench size={12} /> {n}
            </span>
          ))}
        </div>

        <h3 className="eyebrow mb-3">Étapes</h3>
        <ol className="space-y-3">
          {practice.steps.map((s, i) => (
            <motion.li
              key={i}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.04 }}
              className="panel p-4"
            >
              <div className="flex gap-3">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-line font-mono text-xs text-muted">
                  {i + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="prose-lesson text-sm leading-relaxed">
                    <Rich text={s.text} />
                  </div>
                  {s.code && <CodeBlock code={s.code} />}
                </div>
              </div>
            </motion.li>
          ))}
        </ol>

        <h3 className="eyebrow mb-3 mt-8">Comment vérifier</h3>
        <div className="panel p-4">
          <ul className="space-y-2 text-sm leading-relaxed">
            {practice.check.map((c, i) => (
              <li key={i} className="flex gap-2">
                <CircleCheck size={16} className="mt-0.5 shrink-0 text-ok" />
                <span className="prose-lesson">
                  <Rich text={c} />
                </span>
              </li>
            ))}
          </ul>
        </div>

        {practice.more && practice.more.length > 0 && (
          <>
            <h3 className="eyebrow mb-3 mt-8">Pour aller plus loin</h3>
            <ul className="space-y-1.5 text-sm leading-relaxed text-muted">
              {practice.more.map((m, i) => (
                <li key={i} className="flex gap-2">
                  <span className="mt-[0.55rem] h-1 w-1 shrink-0 rounded-full bg-muted" />
                  <span className="prose-lesson">
                    <Rich text={m} />
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  )
}

export function CodeBlock({ code }: { code: string }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    await navigator.clipboard.writeText(code)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  return (
    <div className="relative mt-2">
      <pre className="overflow-x-auto rounded-lg border border-line bg-card px-3 py-2.5 pr-11 font-mono text-[0.78rem] leading-relaxed">
        <code>{code}</code>
      </pre>
      <button
        className="absolute right-1.5 top-1.5 rounded-md p-1.5 text-muted transition-colors hover:bg-subtle hover:text-ink"
        onClick={copy}
        aria-label="Copier la commande"
        title="Copier"
      >
        {copied ? <Check size={14} className="text-ok" /> : <Copy size={14} />}
      </button>
    </div>
  )
}

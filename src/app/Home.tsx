import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { ArrowRight, Check, RotateCcw } from 'lucide-react'
import { chapters, lessons } from '../content'
import { SceneView, buildPackets } from '../iso/Scene'
import { useClock } from '../iso/Packets'
import type { Lesson, LessonStub } from '../lesson/types'
import { useProgress } from '../store/progress'

const LEVEL: Record<string, string> = { Débutant: 'Débutant', Intermédiaire: 'Intermédiaire', Avancé: 'Avancé' }

export function Home() {
  const seen = useProgress((s) => s.seen)
  const wins = useProgress((s) => s.wins)
  const reset = useProgress((s) => s.reset)
  const totalSteps = lessons.reduce((a, l) => a + l.steps.length, 0)
  const seenSteps = lessons.reduce((a, l) => a + (seen[l.id]?.length ?? 0), 0)
  const next = lessons.find((l) => (seen[l.id]?.length ?? 0) < l.steps.length) ?? lessons[0]
  const winCount = Object.keys(wins).length

  return (
    <div className="mx-auto max-w-6xl px-5 pb-20 pt-10 md:px-8">
      <section className="grid items-center gap-8 lg:grid-cols-[1fr_1.15fr]">
        <div>
          <div className="eyebrow mb-4">System Design</div>
          <h1 className="text-4xl font-semibold leading-[1.1] tracking-tight md:text-[2.75rem]">
            Comprendre pourquoi les systèmes cassent à grande échelle,
            <span className="text-muted"> puis construire ceux qui tiennent.</span>
          </h1>
          <p className="mt-5 max-w-md text-muted">
            Des schémas animés pas à pas, des quiz, et des défis où vous assemblez l’architecture qui survit au pic de trafic.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-4">
            <Link
              to={`/lecon/${next.id}/${Math.min(next.steps.length, (seen[next.id]?.length ?? 0) + 1)}`}
              className="btn btn-primary !px-5 !py-2.5"
            >
              {seenSteps ? 'Reprendre' : 'Commencer'} <ArrowRight size={15} />
            </Link>
            <span className="font-mono text-xs text-muted">
              {seenSteps}/{totalSteps} étapes · {winCount} défi{winCount > 1 ? 's' : ''} réussi{winCount > 1 ? 's' : ''}
            </span>
            {(seenSteps > 0 || winCount > 0) && (
              <button
                className="inline-flex items-center gap-1.5 font-mono text-xs text-muted underline-offset-4 hover:text-ink hover:underline"
                onClick={() => {
                  if (window.confirm('Effacer toute ta progression (étapes vues, réponses aux quiz et défis réussis) ? C’est définitif.')) reset()
                }}
              >
                <RotateCcw size={12} /> Tout recommencer
              </button>
            )}
          </div>
        </div>
        <HeroScene />
      </section>

      <div className="mt-20 space-y-14">
        {chapters.map((ch, ci) => (
          <section key={ch.title}>
            <div className="mb-5 flex items-baseline gap-3 border-b border-line pb-3">
              <span className="font-mono text-xs text-muted">{String(ci + 1).padStart(2, '0')}</span>
              <h2 className="text-xl font-semibold">{ch.title}</h2>
              <span className="hidden text-sm text-muted sm:inline">{ch.tagline}</span>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {ch.items.map((item, i) => (
                <motion.div
                  key={item.id}
                  initial={{ opacity: 0, y: 10 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true }}
                  transition={{ delay: i * 0.05 }}
                  className="h-full"
                >
                  {'soon' in item ? <SoonCard item={item} /> : <LessonCard lesson={item} />}
                </motion.div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}

function HeroScene() {
  const lesson = lessons[0]
  const step = lesson.steps.find((s) => s.short === 'Réponse') ?? lesson.steps[0]
  const packets = useMemo(() => buildPackets(lesson.scene, step.packets ?? [], 'hero'), [lesson, step])
  const loop = packets.reduce((m, p) => Math.max(m, p.start + p.dur), 0) + 1.2
  const t = useClock(true, 'hero')
  return (
    <div className="relative h-[340px] md:h-[400px]">
      <SceneView
        scene={lesson.scene}
        show={step.show}
        extraLabels={step.labels}
        packets={packets}
        t={t % loop}
        interactive={false}
        padding={30}
        className="!bg-transparent"
      />
    </div>
  )
}

function LessonCard({ lesson }: { lesson: Lesson }) {
  const seen = useProgress((s) => s.seen[lesson.id]?.length ?? 0)
  const wins = useProgress((s) => s.wins)
  const won = lesson.steps.some((s) => s.sandbox && wins[s.sandbox.id])
  const pct = seen / lesson.steps.length
  const thumbStep = [...lesson.steps].reverse().find((s) => s.show && !s.quiz) ?? lesson.steps[0]
  return (
    <Link
      to={`/lecon/${lesson.id}/1`}
      className="group flex h-full flex-col overflow-hidden rounded-xl border border-line bg-card transition hover:border-muted"
    >
      <div className="pointer-events-none h-40 shrink-0 border-b border-line">
        <SceneView scene={lesson.scene} show={thumbStep.show} interactive={false} padding={24} />
      </div>
      <div className="flex flex-1 flex-col p-4">
        <div className="mb-2 flex items-center gap-2">
          <span className="chip">{LEVEL[lesson.level]}</span>
          <span className="font-mono text-[0.68rem] text-muted">
            {lesson.minutes} min · {lesson.steps.length} étapes
          </span>
          {won && (
            <span className="ml-auto flex items-center gap-1 font-mono text-[0.68rem] text-ok">
              <Check size={12} /> défi
            </span>
          )}
        </div>
        <h3 className="font-semibold">{lesson.title}</h3>
        <p className="mt-1 text-sm text-muted">{lesson.summary}</p>
        <div className="mt-auto flex items-center gap-3 pt-4">
          <div className="h-[3px] flex-1 overflow-hidden rounded-full bg-line">
            <motion.div className="h-full bg-ink" initial={{ width: 0 }} animate={{ width: `${pct * 100}%` }} />
          </div>
          <span className="font-mono text-[0.68rem] text-muted">{Math.round(pct * 100)} %</span>
        </div>
        <div className="mt-3 flex items-center gap-1 text-sm font-medium opacity-0 transition group-hover:opacity-100">
          {pct > 0 ? 'Continuer' : 'Commencer'} <ArrowRight size={14} />
        </div>
      </div>
    </Link>
  )
}

function SoonCard({ item }: { item: LessonStub }) {
  return (
    <div className="flex h-full flex-col rounded-xl border border-dashed border-line p-4">
      <span className="chip mb-3 self-start">Bientôt</span>
      <h3 className="font-semibold text-muted">{item.title}</h3>
      <p className="mt-1 text-sm text-muted">{item.summary}</p>
    </div>
  )
}

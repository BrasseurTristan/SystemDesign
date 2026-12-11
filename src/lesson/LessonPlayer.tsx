import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { ArrowLeft, ArrowRight, Check, Pause, Play, RotateCcw } from 'lucide-react'
import { SceneView, buildPackets } from '../iso/Scene'
import { useClock, PACKET_COLORS } from '../iso/Packets'
import { lessons } from '../content'
import { useProgress } from '../store/progress'
import { MetricsBar } from './Metrics'
import { StepMenu } from './StepMenu'
import { Rich } from './Rich'
import { Quiz } from '../exercises/Quiz'
import { CheatSheet } from '../exercises/CheatSheet'
import { PracticeSheet } from '../exercises/PracticeSheet'
import { Sandbox } from '../exercises/sandbox/Sandbox'
import type { Lesson, Step } from './types'

const EMPTY: number[] = []

export function LessonPlayer() {
  const { id, step } = useParams()
  const lesson = lessons.find((l) => l.id === id)
  if (!lesson)
    return (
      <div className="p-10 text-center">
        Leçon introuvable. <Link to="/">Retour à l’accueil</Link>
      </div>
    )
  return <Player key={lesson.id} lesson={lesson} index={Math.max(0, Math.min(lesson.steps.length - 1, Number(step ?? 1) - 1))} />
}

function Player({ lesson, index }: { lesson: Lesson; index: number }) {
  const navigate = useNavigate()
  const step = lesson.steps[index]
  const seen = useProgress((s) => s.seen[lesson.id] ?? EMPTY)
  const markSeen = useProgress((s) => s.markSeen)
  const [playing, setPlaying] = useState(true)
  const [replay, setReplay] = useState(0)

  useEffect(() => {
    markSeen(lesson.id, index)
    setPlaying(true)
  }, [lesson.id, index, markSeen])

  const go = useCallback(
    (i: number) => {
      if (i < 0 || i >= lesson.steps.length) return
      navigate(`/lecon/${lesson.id}/${i + 1}`)
    },
    [lesson, navigate],
  )

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select')) return
      if (e.key === 'ArrowRight') go(index + 1)
      else if (e.key === 'ArrowLeft') go(index - 1)
      else if (e.key === ' ' && !step.sandbox) {
        e.preventDefault()
        setPlaying((p) => !p)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go, index, step.sandbox])

  const last = index === lesson.steps.length - 1
  const isScene = !step.sandbox && !step.cheatsheet && !step.practice

  return (
    <div className="relative h-full overflow-hidden bg-paper print:h-auto print:overflow-visible">
      {/* progression : un segment par étape */}
      <StepProgress steps={lesson.steps} current={index} seen={seen} onSelect={go} />

      {isScene && (
        <div className="absolute inset-x-0 top-0 h-[46%] md:inset-0 md:h-auto">
          <LessonScene lesson={lesson} step={step} index={index} playing={playing} replay={replay} />
        </div>
      )}

      {/* barre du haut */}
      <div className="no-print pointer-events-none absolute inset-x-0 top-0 z-20 px-4 pt-9">
        <div className="relative flex items-start justify-between gap-3">
          <div className="pointer-events-auto flex min-w-0 flex-1 flex-col gap-1.5 md:flex-none md:gap-2">
            <div className="flex items-center gap-2">
              <StepMenu steps={lesson.steps} current={index} seen={seen} onSelect={go} />
              <span className="chip max-sm:!hidden">{lesson.level}</span>
              {step.badge && <span className={`chip ${step.badge === 'PROBLÈME' ? '!border-danger/50 !text-danger' : ''}`}>{step.badge}</span>}
            </div>
            {isScene && step.metrics && step.metrics.length > 0 && <MetricsBar metrics={step.metrics} />}
          </div>
          <div className="absolute left-1/2 top-1.5 hidden -translate-x-1/2 text-center lg:block">
            <div className="text-[0.95rem] font-semibold">{lesson.title}</div>
          </div>
          <div className="pointer-events-auto flex shrink-0 items-center gap-1.5">
            {isScene && (
              <>
                <button className="btn btn-icon" onClick={() => setPlaying((p) => !p)} aria-label={playing ? 'Pause' : 'Lecture'}>
                  {playing ? <Pause size={14} /> : <Play size={14} />}
                </button>
                <button className="btn btn-icon" onClick={() => setReplay((r) => r + 1)} aria-label="Rejouer">
                  <RotateCcw size={14} />
                </button>
              </>
            )}
            {step.sandbox && <NavButtons index={index} last={last} go={go} compact />}
          </div>
        </div>
      </div>

      {/* exercices plein cadre */}
      {step.sandbox && (
        <div className="absolute inset-x-4 bottom-4 top-[5.75rem]">
          <Sandbox scenario={step.sandbox} />
        </div>
      )}
      {step.practice && (
        <div className="absolute inset-0 pt-20">
          <PracticeSheet title={step.title} practice={step.practice} />
        </div>
      )}
      {step.cheatsheet && (
        <div className="absolute inset-0 pt-20 print:static print:pt-0">
          <CheatSheet sheet={step.cheatsheet} />
        </div>
      )}

      {/* narration en bas à gauche */}
      {!step.sandbox && (
        <div
          className={`no-print pointer-events-none absolute inset-x-0 bottom-0 z-10 ${isScene ? 'max-md:top-[46%] max-md:flex max-md:flex-col' : ''}`}
        >
          {isScene && <div className="h-16 bg-gradient-to-t from-paper/80 to-transparent max-md:hidden" />}
          <div
            className={`flex items-end justify-between gap-6 px-6 pb-6 md:px-8 ${
              isScene
                ? 'bg-paper/80 max-md:min-h-0 max-md:flex-1 max-md:flex-col max-md:items-stretch max-md:gap-3 max-md:border-t max-md:border-line max-md:bg-paper max-md:px-4 max-md:pb-4'
                : 'max-md:px-4 max-md:pb-4'
            }`}
          >
            {isScene ? (
              <div className="pointer-events-auto max-h-[52vh] max-w-[40rem] overflow-y-auto overscroll-contain max-md:max-h-none max-md:min-h-0 max-md:flex-1 max-md:pt-4">
                <AnimatePresence mode="wait">
                  <motion.div
                    key={index}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.25 }}
                  >
                    <div className="eyebrow mb-2">
                      Étape {index + 1} / {lesson.steps.length}
                    </div>
                    <h2 className="mb-2 text-[1.45rem] font-semibold leading-tight tracking-tight sm:text-[1.75rem] md:text-[1.9rem]">{step.title}</h2>
                    <div className="prose-lesson text-[0.98rem] text-muted">
                      {step.body.map((p, i) => (
                        <p key={i}>
                          <Rich text={p} />
                        </p>
                      ))}
                    </div>
                    {step.quiz && (
                      <div className="mt-3">
                        <Quiz quiz={step.quiz} storeKey={`${lesson.id}:${index}`} />
                      </div>
                    )}
                  </motion.div>
                </AnimatePresence>
              </div>
            ) : (
              <div />
            )}
            <div className="pointer-events-auto flex shrink-0 flex-col items-end gap-2">
              <NavButtons index={index} last={last} go={go} />
              {isScene && (
                <div className="hidden items-center gap-2 lg:flex">
                  <Legend />
                  <span className="flex items-center gap-1 text-[0.7rem] text-muted">
                    <span className="kbd">←</span>
                    <span className="kbd">→</span>
                    <span className="kbd">espace</span>
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function StepProgress({ steps, current, seen, onSelect }: { steps: Step[]; current: number; seen: number[]; onSelect: (i: number) => void }) {
  return (
    <div className="no-print absolute inset-x-0 top-0 z-30 flex gap-[3px] px-4 pt-2" role="navigation" aria-label="Étapes de la leçon">
      {steps.map((s, i) => {
        const done = seen.includes(i)
        return (
          <button
            key={i}
            onClick={() => onSelect(i)}
            title={`${i + 1}. ${s.short}`}
            aria-label={`Étape ${i + 1} : ${s.short}`}
            aria-current={i === current ? 'step' : undefined}
            className="group flex-1 py-1"
          >
            <span
              className={`block h-[4px] rounded-full transition-colors ${
                i === current ? 'bg-ink' : done ? 'bg-ink/35 group-hover:bg-ink/60' : 'bg-line group-hover:bg-muted/50'
              }`}
            />
          </button>
        )
      })}
    </div>
  )
}

function NavButtons({ index, last, go, compact }: { index: number; last: boolean; go: (i: number) => void; compact?: boolean }) {
  const navigate = useNavigate()
  return (
    <div className="flex items-center gap-2">
      <button className="btn btn-icon" onClick={() => go(index - 1)} disabled={index === 0} aria-label="Étape précédente">
        <ArrowLeft size={15} />
      </button>
      {last ? (
        <button className={`btn btn-primary ${compact ? '' : '!px-5 !py-2.5'}`} onClick={() => navigate('/')} aria-label="Terminer">
          <span className={compact ? 'max-sm:hidden' : ''}>Terminer</span> <Check size={15} />
        </button>
      ) : (
        <button className={`btn btn-primary ${compact ? '' : '!px-5 !py-2.5'}`} onClick={() => go(index + 1)} aria-label="Étape suivante">
          <span className={compact ? 'max-sm:hidden' : ''}>Suivant</span> <ArrowRight size={15} />
        </button>
      )}
    </div>
  )
}

function LessonScene({
  lesson,
  step,
  index,
  playing,
  replay,
}: {
  lesson: Lesson
  step: Step
  index: number
  playing: boolean
  replay: number
}) {
  const packets = useMemo(() => buildPackets(lesson.scene, step.packets ?? [], `s${index}`), [lesson, step, index])
  const loop = useMemo(() => {
    if (step.loop) return step.loop
    const end = packets.reduce((m, p) => Math.max(m, p.start + p.dur), 0)
    return end ? end + 1.2 : 0
  }, [packets, step.loop])
  const t = useClock(playing, `${index}-${replay}`)
  const tl = loop ? t % loop : t
  return (
    <SceneView
      scene={lesson.scene}
      show={step.show}
      states={step.states}
      focus={step.focus}
      extraLabels={step.labels}
      packets={packets}
      t={tl}
      reserveTop={0.12}
      reserveBottom={step.quiz ? 0.4 : 0.28}
      padding={40}
    />
  )
}

function Legend() {
  const items: [keyof typeof PACKET_COLORS, string][] = [
    ['req', 'requête'],
    ['res', 'réponse'],
    ['hs', 'handshake'],
  ]
  return (
    <div className="flex items-center gap-3 text-[0.7rem] text-muted">
      {items.map(([k, label]) => {
        const c = PACKET_COLORS[k]
        return (
          <span key={k} className="flex items-center gap-1.5">
            <span
              className={c.diamond ? 'inline-block h-[7px] w-[7px] rotate-45' : 'inline-block h-2 w-2 rounded-full'}
              style={c.ring ? { border: `1.5px solid ${c.fill}` } : { background: c.fill }}
            />
            {label}
          </span>
        )
      })}
    </div>
  )
}

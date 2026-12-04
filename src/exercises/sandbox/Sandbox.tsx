import { useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { Check, Lightbulb, Play, RotateCcw, Server, Target, Trash2, X } from 'lucide-react'
import type { IsoNode, NodeState } from '../../iso/types'
import { SceneView, buildPackets } from '../../iso/Scene'
import { useClock } from '../../iso/Packets'
import { iso, nodeSize, pts } from '../../iso/projection'
import { PALETTE } from '../../iso/Node'
import { Rich } from '../../lesson/Rich'
import { useProgress } from '../../store/progress'
import type { SandboxScenario, SimConfig, SimResult } from './types'

type Phase = 'brief' | 'build' | 'running' | 'done'

function initialConfig(sc: SandboxScenario): SimConfig {
  const placed: Record<string, string> = {}
  for (const s of sc.slots) if (s.fixed) placed[s.id] = s.fixed.piece
  const settings: Record<string, string> = {}
  for (const s of sc.settings) settings[s.id] = s.default
  return { placed, settings }
}

export function Sandbox({ scenario }: { scenario: SandboxScenario }) {
  const [phase, setPhase] = useState<Phase>('brief')
  const [config, setConfig] = useState<SimConfig>(() => initialConfig(scenario))
  const [result, setResult] = useState<SimResult | null>(null)
  const [runKey, setRunKey] = useState(0)
  const [selected, setSelected] = useState<string | null>(null)
  const [drag, setDrag] = useState<{ piece: string; x: number; y: number; moved: boolean } | null>(null)
  const [hint, setHint] = useState(-1)
  const win = useProgress((s) => s.win)
  const t = useClock(phase === 'running', runKey, scenario.speed)

  useEffect(() => {
    setPhase('brief')
    setConfig(initialConfig(scenario))
    setResult(null)
  }, [scenario])

  // Fin de la simulation.
  useEffect(() => {
    if (phase === 'running' && result && t >= result.duration) {
      setPhase('done')
      if (result.pass) win(scenario.id)
    }
  }, [t, phase, result, scenario.id, win])

  const pieceById = useMemo(() => new Map(scenario.pieces.map((p) => [p.id, p])), [scenario])
  const used = (piece: string) =>
    Object.entries(config.placed).filter(([slot, p]) => p === piece && !scenario.slots.find((s) => s.id === slot)?.fixed)
      .length
  const remaining = (piece: string) => (pieceById.get(piece)?.count ?? 0) - used(piece)

  const scene = useMemo(() => {
    const nodes: IsoNode[] = [...scenario.fixedNodes]
    for (const slot of scenario.slots) {
      const p = config.placed[slot.id]
      if (slot.fixed) {
        const base = pieceById.get(slot.fixed.piece)
        nodes.push({
          id: slot.id,
          at: slot.at,
          shape: base?.shape ?? 'block',
          color: slot.fixed.color ?? base?.color ?? 'stone',
          icon: slot.fixed.icon ?? base?.icon ?? Server,
          title: slot.fixed.title ?? base?.title,
          subtitle: slot.fixed.subtitle ?? base?.subtitle,
        })
      } else if (p) {
        const piece = pieceById.get(p)!
        nodes.push({
          id: slot.id,
          at: slot.at,
          shape: piece.shape,
          color: piece.color,
          icon: piece.icon,
          title: piece.title,
          subtitle: piece.subtitle,
        })
      } else {
        nodes.push({ id: slot.id, at: slot.at, shape: 'ghost' })
      }
    }
    return { nodes, edges: scenario.edges(config), labels: scenario.labels ?? [] }
  }, [scenario, config, pieceById])

  const packets = useMemo(
    () =>
      result
        ? buildPackets(
            scene,
            result.events.map((e) => ({ path: e.path, kind: e.kind, delay: e.t, dur: e.dur, stopAt: e.stopAt })),
            `run${runKey}`,
          )
        : [],
    [result, scene, runKey],
  )

  const frame = result && phase !== 'build' && phase !== 'brief' ? result.frames[Math.min(result.frames.length - 1, Math.floor(t / 0.25))] : null

  const states: Record<string, NodeState> = {}
  if (frame) {
    for (const [id, load] of Object.entries(frame.load)) {
      if (config.placed[id] === 'cache') states[id] = { badge: `${Math.round(load * 100)} % hit`, status: 'ok' }
      else states[id] = { load, status: load > 0.9 ? 'hot' : undefined }
    }
    for (const id of frame.down) states[id] = { status: 'down' }
    for (const [id, b] of Object.entries(frame.badges ?? {})) states[id] = { ...states[id], badge: b.text, status: b.status }
  }
  const show = frame?.hidden?.length
    ? (() => {
        const hidden = new Set(frame.hidden)
        return [
          ...scene.nodes.filter((n) => !hidden.has(n.id)).map((n) => n.id),
          ...scene.edges.filter((e) => !hidden.has(e.from) && !hidden.has(e.to)).map((e) => e.id),
          ...scene.labels.filter((l) => !l.node || !hidden.has(l.node)).map((l) => l.id),
        ]
      })()
    : undefined

  const place = (slotId: string, piece: string) => {
    const slot = scenario.slots.find((s) => s.id === slotId)
    if (!slot || slot.fixed || !slot.accepts.includes(piece) || config.placed[slotId]) return
    if (remaining(piece) <= 0) return
    setConfig((c) => ({ ...c, placed: { ...c.placed, [slotId]: piece } }))
    setSelected(null)
  }
  const removeAt = (slotId: string) => {
    const slot = scenario.slots.find((s) => s.id === slotId)
    if (!slot || slot.fixed) return
    setConfig((c) => {
      const placed = { ...c.placed }
      delete placed[slotId]
      return { ...c, placed }
    })
  }

  // Glisser-déposer au pointeur.
  useEffect(() => {
    if (!drag) return
    const move = (e: PointerEvent) =>
      setDrag((d) => (d ? { ...d, x: e.clientX, y: e.clientY, moved: d.moved || Math.abs(e.movementX) + Math.abs(e.movementY) > 1 } : d))
    const up = (e: PointerEvent) => {
      const el = document.elementFromPoint(e.clientX, e.clientY)
      const slotEl = el?.closest('[data-slot]') as HTMLElement | null
      if (slotEl) place(slotEl.dataset.slot!, drag.piece)
      else if (!drag.moved) setSelected((s) => (s === drag.piece ? null : drag.piece))
      setDrag(null)
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
    }
  })

  const editing = phase === 'build'
  const activePiece = drag?.piece ?? selected

  const overlay = editing ? (
    <g data-interactive>
      {scenario.slots.map((slot) => {
        if (slot.fixed) return null
        const placed = config.placed[slot.id]
        const s = nodeSize({ id: '', shape: 'block', at: slot.at }) + 0.15
        const P = (dx: number, dy: number) => iso(slot.at[0] + dx, slot.at[1] + dy, 0)
        const accepts = activePiece ? slot.accepts.includes(activePiece) && !placed : false
        const top = iso(slot.at[0], slot.at[1], placed ? 1.6 : 0.2)
        return (
          <g key={slot.id}>
            <polygon
              data-slot={slot.id}
              points={pts([P(-s, -s), P(s, -s), P(s, s), P(-s, s)])}
              fill={accepts ? 'var(--fg)' : 'transparent'}
              fillOpacity={accepts ? 0.08 : 0}
              stroke={accepts ? 'var(--fg)' : 'none'}
              strokeWidth={1.4}
              strokeDasharray="5 4"
              style={{ cursor: placed ? 'pointer' : accepts ? 'copy' : 'default' }}
              onClick={() => (placed ? removeAt(slot.id) : selected && place(slot.id, selected))}
            />
            {placed && (
              <g
                transform={`translate(${top.x + 34}, ${top.y - 38})`}
                style={{ cursor: 'pointer' }}
                onClick={() => removeAt(slot.id)}
              >
                <circle r={9} fill="var(--bg)" stroke="var(--muted)" strokeWidth={1} />
                <X x={-5} y={-5} width={10} height={10} color="var(--muted)" strokeWidth={2} />
              </g>
            )}
          </g>
        )
      })}
    </g>
  ) : null

  const run = () => {
    setResult(scenario.simulate(config))
    setRunKey((k) => k + 1)
    setPhase('running')
  }
  const reset = () => {
    setPhase('build')
    setResult(null)
  }

  const metrics = scenario.metrics.map((m) => ({ ...m, value: frame?.metrics[m.key] ?? 0 }))
  const progress = result ? Math.min(1, t / result.duration) : 0

  return (
    <div className="flex h-full flex-col gap-3 lg:flex-row">
      {/* Plateau */}
      <div className="relative min-h-[420px] flex-1 overflow-hidden rounded-xl border border-line">
        <SceneView scene={scene} show={show} states={states} packets={phase === 'running' ? packets : []} t={t} overlay={overlay} padding={70} />
        {/* métriques en direct */}
        <div className="pointer-events-none absolute left-3 right-16 top-3 flex flex-wrap gap-2">
          {metrics.map((m) => {
            const danger = m.danger?.(m.value) && phase !== 'build'
            return (
              <div
                key={m.key}
                className={`min-w-[6.5rem] rounded-lg border bg-card/80 px-2.5 py-1.5 backdrop-blur ${danger ? 'border-danger/60' : 'border-line'}`}
              >
                <div className="text-[0.7rem] text-muted">{m.label}</div>
                <div className={`font-mono text-sm tabular-nums ${danger ? 'text-danger' : ''}`}>
                  {m.value.toFixed(m.unit === '%' && m.value < 10 && m.value > 0 ? 1 : 0).replace('.', ',')} <span className="text-muted">{m.unit}</span>
                </div>
              </div>
            )
          })}
          {(phase === 'running' || phase === 'done') && result && (
            <div className="chip self-center !normal-case !tracking-normal">
              {scenario.timeLabel
                ? scenario.timeLabel(Math.min(t, result.duration), result.duration)
                : `t = ${Math.min(t, result.duration).toFixed(1).replace('.', ',')} s / ${result.duration} s`}
            </div>
          )}
        </div>
        {/* barre de progression */}
        {result && phase !== 'build' && (
          <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-line">
            <div className="h-full bg-ink" style={{ width: `${progress * 100}%` }} />
          </div>
        )}
        {/* situation */}
        <AnimatePresence>
          {phase === 'brief' && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 flex items-center justify-center bg-paper/50 p-4 backdrop-blur-[2px]"
            >
              <motion.div
                initial={{ y: 20, scale: 0.97 }}
                animate={{ y: 0, scale: 1 }}
                className="max-w-lg rounded-xl border border-line bg-card p-6 shadow-[0_12px_40px_rgba(0,0,0,0.08)]"
              >
                <div className="eyebrow mb-3">La situation</div>
                <div className="prose-lesson text-[0.95rem] text-muted">
                  {scenario.situation.map((p, i) => (
                    <p key={i}>
                      <Rich text={p} />
                    </p>
                  ))}
                </div>
                <button className="btn btn-primary mt-1" onClick={() => setPhase('build')}>
                  Commencer à construire
                </button>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Colonne de droite */}
      <div className="flex w-full shrink-0 flex-col gap-3 lg:w-[20rem] lg:overflow-y-auto">
        <div className="panel px-4 py-3">
          <div className="eyebrow mb-1 flex items-center gap-1.5">
            <Target size={12} /> Objectif
          </div>
          <div className="text-sm font-medium">{scenario.goal}</div>
        </div>
        <div className="panel p-4">
          {phase === 'build' || phase === 'brief' ? (
            <div className="flex flex-col gap-2">
              <button className="btn btn-primary justify-center" onClick={run} disabled={phase === 'brief'}>
                <Play size={16} /> Lancer la simulation
              </button>
              <div className="flex gap-2">
                <button
                  className="btn flex-1 justify-center !text-xs"
                  onClick={() => setHint((h) => Math.min(scenario.hints.length - 1, h + 1))}
                >
                  <Lightbulb size={14} /> Indice
                </button>
                <button className="btn flex-1 justify-center !text-xs" onClick={() => setConfig(initialConfig(scenario))}>
                  <Trash2 size={14} /> Vider
                </button>
              </div>
              {hint >= 0 && (
                <ul className="mt-1 space-y-1 text-xs text-muted">
                  {scenario.hints.slice(0, hint + 1).map((h, i) => (
                    <li key={i}>— {h}</li>
                  ))}
                </ul>
              )}
            </div>
          ) : (
            <Verdict result={result!} done={phase === 'done'} onRetry={reset} />
          )}
        </div>
        {scenario.pieces.length > 0 && (
        <div className="panel p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="eyebrow">Pièces</span>
            {editing && <span className="text-[0.7rem] text-muted">glisse-les sur le plateau</span>}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {scenario.pieces.map((p) => {
              const left = remaining(p.id)
              const pal = PALETTE[p.color]
              const Icon = p.icon
              return (
                <button
                  key={p.id}
                  disabled={!editing || left <= 0}
                  onPointerDown={(e) => {
                    if (!editing || left <= 0) return
                    e.preventDefault()
                    setDrag({ piece: p.id, x: e.clientX, y: e.clientY, moved: false })
                  }}
                  className={`relative flex touch-none items-center gap-2 rounded-lg border bg-card px-2.5 py-2 text-left transition ${
                    selected === p.id ? 'border-ink' : 'border-line hover:border-muted'
                  } disabled:cursor-not-allowed disabled:opacity-40`}
                  style={{ cursor: editing && left > 0 ? 'grab' : undefined }}
                >
                  <span
                    className="flex h-8 w-8 items-center justify-center rounded-md border border-line"
                    style={{ background: pal.left, color: pal.ink }}
                  >
                    <Icon size={16} strokeWidth={1.6} />
                  </span>
                  <span className="text-sm leading-tight">{p.name}</span>
                  <span className="absolute right-1.5 top-1 font-mono text-[0.62rem] text-muted">×{left}</span>
                </button>
              )
            })}
          </div>
          {selected && editing && (
            <p className="mt-2 text-xs text-muted">Clique sur un emplacement libre pour poser la pièce.</p>
          )}
        </div>
        )}

        {scenario.settings.map((s) => (
          <div key={s.id} className="panel p-4">
            <div className="eyebrow mb-2">{s.label}</div>
            <div className="flex flex-col gap-1.5">
              {s.options.map((o) => {
                const on = config.settings[s.id] === o.value
                return (
                  <button
                    key={o.value}
                    disabled={!editing}
                    onClick={() => setConfig((c) => ({ ...c, settings: { ...c.settings, [s.id]: o.value } }))}
                    className={`rounded-lg border px-3 py-2 text-left transition disabled:cursor-not-allowed ${
                      on ? 'border-ink bg-card' : 'border-line hover:border-muted disabled:opacity-50'
                    }`}
                  >
                    <div className="text-sm font-medium">{o.label}</div>
                    {o.hint && <div className="text-xs text-muted">{o.hint}</div>}
                  </button>
                )
              })}
            </div>
          </div>
        ))}

      </div>

      {/* pièce en cours de glissement */}
      {drag && drag.moved && (
        <div
          className="pointer-events-none fixed z-50 -translate-x-1/2 -translate-y-1/2"
          style={{ left: drag.x, top: drag.y }}
        >
          {(() => {
            const p = pieceById.get(drag.piece)!
            const pal = PALETTE[p.color]
            const Icon = p.icon
            return (
              <span
                className="flex h-12 w-12 items-center justify-center rounded-lg border border-ink bg-card shadow-[0_8px_24px_rgba(0,0,0,0.12)]"
                style={{ background: pal.left, color: pal.ink }}
              >
                <Icon size={24} />
              </span>
            )
          })()}
        </div>
      )}
    </div>
  )
}

function Verdict({ result, done, onRetry }: { result: SimResult; done: boolean; onRetry: () => void }) {
  if (!done)
    return (
      <div className="flex items-center gap-3">
        <motion.span
          className="h-2 w-2 rounded-full bg-ink"
          animate={{ scale: [1, 1.5, 1] }}
          transition={{ repeat: Infinity, duration: 1 }}
        />
        <span className="text-sm">Simulation en cours…</span>
        <button className="btn btn-icon ml-auto" onClick={onRetry} aria-label="Arrêter">
          <RotateCcw size={14} />
        </button>
      </div>
    )
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-3">
      <div
        className={`flex items-center gap-2 text-lg font-semibold ${result.pass ? 'text-ok' : 'text-danger'}`}
      >
        {result.pass ? <Celebrate /> : null}
        {result.pass ? 'Système tenu !' : 'Le système a craqué'}
      </div>
      <ul className="space-y-1.5">
        {result.checks.map((c) => (
          <li key={c.label} className="flex items-start gap-2 text-sm">
            <span
              className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border ${c.ok ? 'border-ok text-ok' : 'border-danger text-danger'}`}
            >
              {c.ok ? <Check size={13} strokeWidth={3} /> : <X size={13} strokeWidth={3} />}
            </span>
            <span>
              <span className="font-medium">{c.label}</span>
              <span className="block font-mono text-xs text-muted">{c.detail}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="border-l-2 border-line pl-3 text-sm leading-relaxed text-muted">{result.insight}</p>
      <button className="btn w-full justify-center" onClick={onRetry}>
        <RotateCcw size={15} /> {result.pass ? 'Essayer autre chose' : 'Modifier et réessayer'}
      </button>
    </motion.div>
  )
}

function Celebrate() {
  return (
    <span className="relative inline-flex h-6 w-6 items-center justify-center">
      {Array.from({ length: 10 }).map((_, i) => {
        const a = (i / 10) * Math.PI * 2
        return (
          <motion.span
            key={i}
            className="absolute h-1.5 w-1.5 rounded-full"
            style={{ background: 'var(--fg)' }}
            initial={{ x: 0, y: 0, opacity: 1 }}
            animate={{ x: Math.cos(a) * 26, y: Math.sin(a) * 26, opacity: 0 }}
            transition={{ duration: 0.9, ease: 'easeOut' }}
          />
        )
      })}
      ✓
    </span>
  )
}

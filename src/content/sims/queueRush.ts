import { Inbox, Laptop, Mail, Server } from 'lucide-react'
import type { IsoEdge } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const DURATION = 30
const DT = 0.25
const CAP = 100 // e-mails / s par worker
const CRASH_AT = 12
const CRASH_LEN = 3
const IN_FLIGHT = 40 // messages qu'un worker tient en mémoire

export const WORKERS = ['w1', 'w2', 'w3']
const Y: Record<string, number> = { w1: -2.5, w2: 2, w3: 6.5 }

/** Commandes par seconde : 200, et une rafale à 500 entre 6 et 10 s. */
export const arrival = (t: number) => (t >= 6 && t < 10 ? 500 : 200)

const fr = (v: number, d = 0) => v.toFixed(d).replace('.', ',')

export function simulateQueue(config: SimConfig): SimResult {
  const hasQueue = config.placed.queue === 'queue'
  const workers = WORKERS.filter((w) => config.placed[w] === 'worker')
  const autoAck = config.settings.ack === 'auto'

  let backlog = 0
  let accepted = 0
  let rejected = 0
  let lost = 0
  let maxLag = 0
  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0

  for (let t = 0; t <= DURATION + 1e-9; t += DT) {
    const crashed = workers[0] && t >= CRASH_AT && t < CRASH_AT + CRASH_LEN ? workers[0] : null
    const up = workers.filter((w) => w !== crashed)
    const cap = up.length * CAP * DT
    const a = arrival(t) * DT
    if (Math.abs(t - CRASH_AT) < 1e-9 && crashed) {
      // Le worker meurt avec les messages qu'il traitait.
      // Avec un acquittement après envoi, la file redonne ces messages à un autre worker.
      if (!hasQueue) rejected += IN_FLIGHT
      else if (autoAck) lost += IN_FLIGHT
    }
    let done = 0
    if (!hasQueue) {
      done = Math.min(a, cap)
      accepted += done
      rejected += a - done
    } else {
      accepted += a
      backlog += a
      done = Math.min(backlog, cap)
      backlog -= done
    }
    const lag = up.length ? backlog / (up.length * CAP) : backlog > 0 ? Infinity : 0
    if (t < DURATION) maxLag = Math.max(maxLag, lag)

    const load: Record<string, number> = {}
    for (const w of up) load[w] = cap ? Math.min(1.5, (hasQueue ? done : a) / cap) : 0
    const badges: SimFrame['badges'] = {}
    if (hasQueue) badges.queue = { text: `${Math.round(backlog)} en attente`, status: backlog > 500 ? 'warn' : 'ok' }
    frames.push({
      t,
      load,
      down: crashed ? [crashed] : [],
      badges,
      metrics: {
        ok: accepted + rejected ? (accepted / (accepted + rejected)) * 100 : 100,
        backlog,
        lag: Number.isFinite(lag) ? lag : 99,
      },
    })

    // paquets dessinés : un pour 100 commandes
    const n = Math.round(arrival(t) / 100)
    for (let i = 0; i < n; i++) {
      const tt = t + (i / n) * DT * 4
      if (k++ % 4) continue
      const over = !hasQueue && i >= Math.round((up.length * CAP) / 100)
      if (!workers.length && !hasQueue) events.push({ t: tt, path: ['users', 'api'], kind: 'err', dur: 0.6, stopAt: 0.95 })
      else if (over) events.push({ t: tt, path: ['users', 'api', 'users'], kind: 'err', dur: 1 })
      else if (hasQueue) {
        events.push({ t: tt, path: ['users', 'api', 'queue'], kind: 'req', dur: 0.9 })
        if (up.length) events.push({ t: tt + 0.9 + Math.min(lag, 3) * 0.3, path: ['queue', up[i % up.length]], kind: 'hs', dur: 0.7 })
      } else events.push({ t: tt, path: ['users', 'api', up[i % up.length] ?? 'api'], kind: 'req', dur: 1 })
    }
  }

  const okPct = (accepted / (accepted + rejected)) * 100
  const drained = backlog < 1
  const checks = [
    { label: 'Commandes acceptées ≥ 99 %', ok: okPct >= 99, detail: `${fr(okPct, 1)} % acceptées` },
    { label: 'Aucun e-mail perdu', ok: lost === 0, detail: lost ? `${lost} e-mails perdus avec le worker` : 'tous envoyés ou en attente' },
    { label: 'Queue vidée avant la fin', ok: drained, detail: drained ? `retard max ${fr(Math.min(maxLag, 99), 0)} s` : `${Math.round(backlog)} messages encore en attente` },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: queueInsight({ hasQueue, n: workers.length, autoAck, okPct, lost, drained, pass }) }
}

function queueInsight(o: { hasQueue: boolean; n: number; autoAck: boolean; okPct: number; lost: number; drained: boolean; pass: boolean }) {
  if (o.pass)
    return 'Ça tient ! La queue encaisse la rafale, les workers rattrapent le retard en quelques secondes, et le worker tombé ne perd rien : ses messages sans ack sont redistribués.'
  if (!o.n) return 'Personne n’envoie les e-mails : place des workers.'
  if (!o.hasQueue)
    return 'Sans queue, la commande attend l’envoi de l’e-mail. Pendant la rafale, les workers sont débordés et des clients voient leur commande échouer… pour un simple e-mail. Place une queue entre l’API et les workers.'
  if (o.lost) return 'Le worker a acquitté les messages dès leur réception, puis il est mort avant de les envoyer : ils sont perdus. On n’acquitte qu’après avoir fini le travail.'
  if (!o.drained) return 'La queue absorbe la rafale, mais les workers ne font que suivre le rythme normal : le retard ne se résorbe jamais. Ajoute un worker.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

const edges = (config: SimConfig): IsoEdge[] => {
  const hasQueue = config.placed.queue === 'queue'
  const out: IsoEdge[] = [{ id: 'e-users-api', from: 'users', to: 'api' }]
  if (hasQueue) out.push({ id: 'e-api-queue', from: 'api', to: 'queue' })
  for (const w of WORKERS) {
    if (config.placed[w] !== 'worker') continue
    out.push({ id: `e-${w}`, from: hasQueue ? 'queue' : 'api', to: w, via: [[8, 2], [8, Y[w]]], style: hasQueue ? 'dashed' : 'solid' })
  }
  return out
}

export const queueRush: SandboxScenario = {
  id: 'queue-rush',
  title: 'Construis-le : les e-mails de confirmation',
  situation: [
    'Chaque commande déclenche un **e-mail de confirmation**. Le site reçoit **200 commandes/s**, avec une rafale à **500/s** pendant 4 secondes.',
    'Un worker envoie **100 e-mails/s**. À t = 12 s, l’un d’eux **plante** pendant 3 secondes avec les messages qu’il traitait.',
    'Place une **message queue** (file de messages) et des workers, et choisis quand le worker envoie l’**ack** (acquittement) d’un message.',
  ],
  goal: 'Commandes acceptées ≥ 99 %, aucun e-mail perdu, queue vidée avant la fin.',
  fixedNodes: [
    { id: 'users', shape: 'laptop', at: [-6, 2] },
    { id: 'api', shape: 'block', at: [0, 2], icon: Server, title: 'API', subtitle: 'commandes' },
  ],
  labels: [{ id: 'l-users', node: 'users', text: '200 commandes/s', icon: Laptop, dy: 88 }],
  slots: [
    { id: 'queue', at: [4.5, 2], accepts: ['queue'] },
    ...WORKERS.map((id) => ({ id, at: [11, Y[id]] as [number, number], accepts: ['worker'] })),
  ],
  pieces: [
    { id: 'queue', name: 'Message queue', icon: Inbox, color: 'stone', shape: 'slab', count: 1, title: 'Message queue (file)' },
    { id: 'worker', name: 'Worker', icon: Mail, color: 'sky', shape: 'block', count: 3, title: 'Worker', subtitle: '100/s' },
  ],
  settings: [
    {
      id: 'ack',
      label: 'Le worker envoie l’ack',
      default: 'auto',
      options: [
        { value: 'auto', label: 'Dès réception', hint: 'La queue l’oublie tout de suite.' },
        { value: 'after', label: 'Après l’envoi', hint: 'Sinon, la queue le redonne à un autre.' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'ok', label: 'Commandes OK', unit: '%', danger: (v) => v < 99 },
    { key: 'backlog', label: 'En attente', unit: 'msgs' },
    { key: 'lag', label: 'Retard', unit: 's', danger: (v) => v > 20 },
  ],
  simulate: simulateQueue,
  speed: 1.5,
  hints: ['Deux workers envoient 200 e-mails/s : exactement le rythme normal. Et le surplus de la rafale ?', 'Que devient un message acquitté par un worker qui plante ?'],
}

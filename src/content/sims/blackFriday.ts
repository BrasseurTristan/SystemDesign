import { Laptop, Server, Split } from 'lucide-react'
import type { IsoEdge } from '../../iso/types'
import { rng } from '../../exercises/sandbox/rng'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const RATE = 8 // requêtes / s
const DURATION = 30
const CRASH_AT = 12
const DETECT = 0.5 // délai du health check
const NEW_CAP = 3
const OLD_CAP = 2
const QUEUE_MAX = 3
const WINDOW = 3 // fenêtre glissante pour la charge (s)
const WARMUP = 3

const SERVER_SLOTS = ['s1', 's2', 's3', 's4', 's5']
const SLOT_Y: Record<string, number> = { s1: -5, s2: -1.5, s3: 2, s4: 5.5, s5: 9 }

interface Srv {
  id: string
  cap: number
  busyUntil: number
  queue: number[] // fins de service prévues
  alive: boolean
  detectedDead: boolean
  lastAssigned: number
  busyLog: [number, number][] // intervalles de service
  weight: number
  current: number // pour le round-robin pondéré « lisse »
}

export function simulateBlackFriday(config: SimConfig): SimResult {
  const rand = rng(42)
  const algo = config.settings.algo ?? 'rr'
  const hasLb = config.placed.lb === 'lb'
  const servers: Srv[] = SERVER_SLOTS.filter((s) => config.placed[s]).map((id) => {
    const cap = config.placed[id] === 'old' ? OLD_CAP : NEW_CAP
    return {
      id,
      cap,
      busyUntil: 0,
      queue: [],
      alive: true,
      detectedDead: false,
      lastAssigned: -1,
      busyLog: [],
      weight: cap,
      current: 0,
    }
  })
  // Le premier serveur neuf placé tombe en panne à t = 12 s.
  const victim = servers.find((s) => config.placed[s.id] === 'server')

  const events: SimEvent[] = []
  let total = 0
  let errors = 0
  let errorsAfterWarmup = 0
  let totalAfterWarmup = 0
  let rrIndex = 0

  const arrivals: number[] = []
  for (let t = 0.05; t < DURATION; ) {
    arrivals.push(t)
    t += (1 / RATE) * (0.7 + rand() * 0.6)
  }

  const pending = (s: Srv, t: number) => s.queue.filter((end) => end > t).length

  const pick = (t: number): Srv | undefined => {
    const healthy = servers.filter((s) => !s.detectedDead)
    if (!healthy.length) return undefined
    if (!hasLb) return servers[0]
    if (algo === 'rr') {
      const s = healthy[rrIndex % healthy.length]
      rrIndex++
      return s
    }
    if (algo === 'lc') {
      let best = healthy[0]
      for (const s of healthy) {
        const a = pending(s, t)
        const b = pending(best, t)
        if (a < b || (a === b && s.lastAssigned < best.lastAssigned)) best = s
      }
      return best
    }
    // round-robin pondéré « lisse » (à la nginx)
    const sum = healthy.reduce((a, s) => a + s.weight, 0)
    let best = healthy[0]
    for (const s of healthy) {
      s.current += s.weight
      if (s.current > best.current) best = s
    }
    best.current -= sum
    return best
  }

  let crashed = false
  for (const t of arrivals) {
    if (!crashed && victim && t >= CRASH_AT) {
      crashed = true
      victim.alive = false
      // les requêtes en cours sur la machine sont perdues
      const lost = pending(victim, CRASH_AT)
      errors += lost
      errorsAfterWarmup += lost
      victim.queue = []
      victim.busyLog = victim.busyLog.map(([a, b]) => [a, Math.min(b, CRASH_AT)] as [number, number])
    }
    if (victim && crashed && t >= CRASH_AT + DETECT) victim.detectedDead = true

    total++
    if (t >= WARMUP) totalAfterWarmup++
    const s = pick(t)
    const lbPath = hasLb ? ['client', 'lb'] : ['client']
    if (!s) {
      errors++
      if (t >= WARMUP) errorsAfterWarmup++
      events.push({ t, path: lbPath.length > 1 ? lbPath : ['client', 'lb'], kind: 'err', dur: 0.5, stopAt: 0.9 })
      continue
    }
    s.lastAssigned = t
    const path = [...lbPath, s.id]
    if (!s.alive || pending(s, t) > QUEUE_MAX) {
      errors++
      if (t >= WARMUP) errorsAfterWarmup++
      events.push({ t, path, kind: 'err', dur: 0.8, stopAt: 0.97 })
      continue
    }
    const start = Math.max(t, s.busyUntil)
    const end = start + 1 / s.cap
    s.busyUntil = end
    s.queue.push(end)
    s.busyLog.push([start, end])
    events.push({ t, path, kind: 'req', dur: 0.8 })
  }

  // Images (frames) toutes les 0,25 s : charge glissante par serveur.
  const frames: SimFrame[] = []
  let maxBusy = 0
  let maxBusyId = ''
  for (let t = 0; t <= DURATION + 1e-9; t += 0.25) {
    const load: Record<string, number> = {}
    const from = Math.max(0, t - WINDOW)
    const span = Math.max(0.5, t - from)
    for (const s of servers) {
      let busy = 0
      for (const [a, b] of s.busyLog) {
        const lo = Math.max(a, from)
        const hi = Math.min(b, t)
        if (hi > lo) busy += hi - lo
      }
      const dead = !s.alive && t >= CRASH_AT
      load[s.id] = dead ? 0 : busy / span
      if (!dead && t >= WARMUP && load[s.id] > maxBusy) {
        maxBusy = load[s.id]
        maxBusyId = s.id
      }
    }
    const done = arrivals.filter((a) => a <= t).length
    const errSoFar = events.filter((e) => e.t <= t && e.kind === 'err').length
    const recent = arrivals.filter((a) => a <= t && a > t - 1).length
    frames.push({
      t,
      load,
      down: victim && t >= CRASH_AT ? [victim.id] : [],
      metrics: {
        traffic: recent,
        errors: done ? (errSoFar / done) * 100 : 0,
        busiest: Math.max(0, ...Object.entries(load).map(([, v]) => v)) * 100,
      },
    })
  }

  const errRate = totalAfterWarmup ? (errorsAfterWarmup / totalAfterWarmup) * 100 : 100
  const checks = [
    {
      label: 'Erreurs < 2 %',
      ok: errRate < 2,
      detail: `${errRate.toFixed(1)} % de requêtes en erreur`,
    },
    {
      label: 'Aucun serveur au-dessus de 90 %',
      ok: maxBusy <= 0.9,
      detail: `pic à ${Math.round(maxBusy * 100)} %${maxBusyId ? ` (${slotName(config, maxBusyId)})` : ''}`,
    },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: insight(config, servers, pass, maxBusyId) }
}

function slotName(config: SimConfig, id: string) {
  return config.placed[id] === 'old' ? 'la vieille machine' : `serveur ${id.slice(1)}`
}

function insight(config: SimConfig, servers: Srv[], pass: boolean, hottest: string): string {
  const cap = servers.reduce((a, s) => a + s.cap, 0)
  const capAfter = cap - NEW_CAP
  if (config.placed.lb !== 'lb')
    return 'Sans load balancer, tout le trafic arrive sur une seule machine : elle sature immédiatement, quels que soient les serveurs posés à côté.'
  if (capAfter <= RATE)
    return `Après la panne, il ne reste que ${capAfter} req/s de capacité pour ${RATE} req/s de trafic. Aucun algorithme ne peut compenser : il faut plus de serveurs (on garde toujours une marge de « N+1 »).`
  if (pass)
    return config.settings.algo === 'rr'
      ? 'Ça tient — mais de justesse : le round-robin envoie autant à la vieille machine qu’aux autres.'
      : 'Ça tient ! L’algorithme tient compte de la vitesse réelle de chaque machine : la vieille reçoit moins de travail, et la panne est absorbée par les autres.'
  if (config.settings.algo === 'rr' && config.placed[hottest] === 'old')
    return 'Le round-robin distribue les requêtes à parts égales, sans regarder la vitesse des machines. La vieille machine, qui traite un tiers de requêtes en moins, déborde dès que la panne réduit le nombre de serveurs. Essaie un algorithme qui tient compte de la charge ou de la capacité.'
  if (config.settings.algo === 'lc')
    return 'Mieux ! Least connections évite les serveurs occupés. Mais quand tous ont autant de requêtes en cours, il les départage à tour de rôle : la vieille machine en reçoit encore trop. Un poids proportionnel à la capacité de chaque machine règle ce problème.'
  return 'La capacité est suffisante, mais la répartition n’est pas équilibrée : un serveur déborde. Change d’algorithme.'
}

const lbEdges = (config: SimConfig): IsoEdge[] => {
  const edges: IsoEdge[] = []
  const hasLb = config.placed.lb === 'lb'
  if (hasLb) edges.push({ id: 'e-client-lb', from: 'client', to: 'lb' })
  const servers = SERVER_SLOTS.filter((s) => config.placed[s])
  if (hasLb) {
    for (const s of servers) {
      edges.push({ id: `e-lb-${s}`, from: 'lb', to: s, via: [[8, 2], [8, SLOT_Y[s]]] })
    }
  } else if (servers.length) {
    edges.push({ id: `e-client-${servers[0]}`, from: 'client', to: servers[0], via: [[8, 2], [8, SLOT_Y[servers[0]]]] })
  }
  return edges
}

export const blackFriday: SandboxScenario = {
  id: 'black-friday',
  title: 'Construis-le : le rush du Black Friday',
  situation: [
    'C’est le Black Friday. Les clients envoient **8 requêtes par seconde**. Un serveur neuf en traite **3 par seconde**.',
    'Tu disposes d’un **load balancer** (répartiteur de charge) et de quatre serveurs neufs. Cinq emplacements sont prévus ; celui du milieu est déjà occupé par une **vieille machine**, plus lente (2 req/s).',
    'À **t = 12 s**, un des serveurs neufs tombe en panne. Ceux qui restent doivent tout encaisser.',
    'Ta mission : garder les erreurs sous 2 % et chaque serveur sous 90 % de charge, même après la panne. Le load balancer a un réglage pour choisir l’algorithme : essaie-les.',
  ],
  goal: 'Survivre à la panne : < 2 % d’erreurs et aucun serveur au-dessus de 90 %.',
  fixedNodes: [
    { id: 'client', shape: 'laptop', at: [0, 2], title: 'clients' },
  ],
  labels: [{ id: 'l-client', node: 'client', text: '8 req/s', icon: Laptop, dy: 70, tone: 'note' }],
  slots: [
    { id: 'lb', at: [4.5, 2], accepts: ['lb'] },
    { id: 's1', at: [12.5, SLOT_Y.s1], accepts: ['server'] },
    { id: 's2', at: [12.5, SLOT_Y.s2], accepts: ['server'] },
    { id: 's3', at: [12.5, 2], accepts: ['server'], fixed: { piece: 'old', title: 'Vieille', subtitle: '2 req/s', color: 'stone' } },
    { id: 's4', at: [12.5, SLOT_Y.s4], accepts: ['server'] },
    { id: 's5', at: [12.5, SLOT_Y.s5], accepts: ['server'] },
  ],
  pieces: [
    { id: 'lb', name: 'Load balancer', icon: Split, color: 'mint', shape: 'block', count: 1, title: 'Load balancer (répartiteur)' },
    { id: 'server', name: 'Serveur', icon: Server, color: 'sky', shape: 'block', count: 4, title: 'Serveur', subtitle: '3 req/s' },
  ],
  settings: [
    {
      id: 'algo',
      label: 'Algorithme du load balancer',
      default: 'rr',
      options: [
        { value: 'rr', label: 'Round-robin', hint: 'Chacun son tour, à parts égales.' },
        { value: 'lc', label: 'Least connections', hint: 'Moins de connexions : au serveur qui a le moins de requêtes en cours.' },
        { value: 'wrr', label: 'Weighted', hint: 'Pondéré : proportionnel à la capacité de chaque machine.' },
      ],
    },
  ],
  edges: lbEdges,
  metrics: [
    { key: 'traffic', label: 'Trafic', unit: 'req/s' },
    { key: 'errors', label: 'Erreurs', unit: '%', danger: (v) => v >= 2 },
    { key: 'busiest', label: 'Serveur le + chargé', unit: '%', danger: (v) => v > 90 },
  ],
  simulate: simulateBlackFriday,
  speed: 1.5,
  hints: [
    'Calcule la capacité qui reste après la panne : il en faut plus de 8 req/s, avec de la marge.',
    'Le round-robin ignore la vitesse des machines. Qui souffre le plus ?',
  ],
}

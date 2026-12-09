import { Laptop, Server, Split } from 'lucide-react'
import type { IsoEdge, IsoNode } from '../../iso/types'
import { rng } from '../../exercises/sandbox/rng'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const MINUTES = 24 * 60
const DURATION = 36 // secondes de lecture pour une journée
const CAP = 120 // req/s par serveur
const MAX = 8
const BOOT = 4 // minutes de démarrage
const COOLDOWN = 10 // minutes entre deux réductions
const SALE_AT = 20 * 60 // vente flash à 20 h
const SALE_LEN = 40
const BUDGET = 105 // heures-serveur
const PEAK_ERR = 2 // % d'erreurs max sur une minute

const fr = (v: number, d: number) => v.toFixed(d).replace('.', ',')

const SERVERS = Array.from({ length: MAX }, (_, i) => `s${i + 1}`)

/** Trafic de la journée (req/s) à la minute m : creux à 4 h, pic à 16 h, vente flash à 20 h. */
export function traffic(m: number): number {
  const base = 290 - 210 * Math.cos((2 * Math.PI * (m - 240)) / MINUTES)
  let sale = 0
  if (m >= SALE_AT && m < SALE_AT + SALE_LEN) sale = 400 * Math.min(1, (m - SALE_AT + 1) / 3)
  return base + sale
}

export function simulateAutoscale(config: SimConfig): SimResult {
  const target = Number(config.settings.target ?? 70) / 100
  const min = Number(config.settings.min ?? 1)
  const preheat = config.settings.preheat === 'yes'

  // Chaque serveur : prêt à partir de readyAt, ou absent.
  const servers: { readyAt: number }[] = []
  const initial = Math.max(min, Math.ceil(traffic(0) / (CAP * target)))
  for (let i = 0; i < initial; i++) servers.push({ readyAt: -1 })
  let lastScaleIn = -COOLDOWN
  let served = 0
  let dropped = 0
  let serverMinutes = 0
  let maxUtil = 0
  let worstErr = 0
  let minReady = Infinity
  const rand = rng(7)
  const perMinute: { m: number; lambda: number; ready: number; booting: number; util: number; dropped: number }[] = []

  for (let m = 0; m < MINUTES; m++) {
    // rafales : ±12 % d'une minute à l'autre
    const lambda = traffic(m) * (1 + (rand() - 0.5) * 0.24)
    // Mise à l'échelle programmée : 15 min avant la vente, on monte à 8 serveurs.
    const floor = preheat && m >= SALE_AT - 15 && m < SALE_AT + SALE_LEN ? MAX : min
    // Suivi de cible : nombre de serveurs pour que la charge vise `target`.
    const desired = Math.min(MAX, Math.max(floor, Math.ceil(lambda / (CAP * target))))
    if (desired > servers.length) {
      while (servers.length < desired) servers.push({ readyAt: m + BOOT })
    } else if (desired < servers.length && m - lastScaleIn >= COOLDOWN) {
      servers.pop()
      lastScaleIn = m
    }
    const ready = servers.filter((s) => s.readyAt <= m).length
    minReady = Math.min(minReady, ready)
    const capacity = ready * CAP
    const lost = Math.max(0, lambda - capacity)
    const util = capacity ? Math.min(1.5, lambda / capacity) : 1.5
    served += lambda - lost
    dropped += lost
    serverMinutes += servers.length
    if (util > maxUtil) maxUtil = util
    worstErr = Math.max(worstErr, (lost / lambda) * 100)
    perMinute.push({ m, lambda, ready, booting: servers.length - ready, util, dropped: lost })
  }

  const errPct = (dropped / (served + dropped)) * 100
  const hours = serverMinutes / 60

  // Images : une toutes les 0,25 s de lecture = 10 min simulées.
  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  const step = MINUTES / (DURATION / 0.25)
  for (let i = 0; i * 0.25 <= DURATION + 1e-9; i++) {
    const m = Math.min(MINUTES - 1, Math.round(i * step))
    // pire minute de la fenêtre, pour ne pas rater un pic
    const win = perMinute.slice(m, Math.min(MINUTES, m + step))
    const worst = win.reduce((a, b) => (b.util > a.util ? b : a), perMinute[m])
    const total = worst.ready + worst.booting
    const hidden = SERVERS.slice(total)
    const load: Record<string, number> = {}
    const badges: SimFrame['badges'] = {}
    SERVERS.slice(0, total).forEach((id, k) => {
      if (k < worst.ready) load[id] = worst.util
      else badges[id] = { text: 'démarrage…', status: 'warn' }
    })
    frames.push({
      t: i * 0.25,
      load,
      down: [],
      hidden,
      badges,
      metrics: {
        traffic: worst.lambda,
        servers: total,
        errors: worst.lambda ? (worst.dropped / worst.lambda) * 100 : 0,
      },
    })
    // quelques paquets vers les serveurs prêts
    const n = Math.max(1, Math.round(worst.lambda / 150))
    for (let k = 0; k < n; k++) {
      const t = i * 0.25 + (k / n) * 0.25
      const overflow = worst.dropped > 0 && k === n - 1
      const target = worst.ready ? SERVERS[(i * 3 + k) % worst.ready] : null
      events.push(
        target && !overflow
          ? { t, path: ['users', 'lb', target], kind: 'req', dur: 0.9 }
          : { t, path: ['users', 'lb'], kind: 'err', dur: 0.5, stopAt: 0.95 },
      )
    }
  }

  const checks = [
    {
      label: `Jamais plus de ${PEAK_ERR} % d’erreurs`,
      ok: worstErr <= PEAK_ERR,
      detail: `pire minute : ${fr(worstErr, 1)} % perdues (${fr(errPct, 2)} % sur la journée)`,
    },
    {
      label: 'Toujours au moins 2 serveurs',
      ok: minReady >= 2,
      detail: minReady >= 2 ? `au plus bas : ${minReady} serveurs prêts` : 'la nuit, un seul serveur : sa panne coupe tout',
    },
    { label: `Coût ≤ ${BUDGET} h-serveur`, ok: hours <= BUDGET, detail: `${Math.round(hours)} heures-serveur sur la journée` },
  ]
  const pass = checks.every((c) => c.ok)
  return {
    duration: DURATION,
    frames,
    events,
    checks,
    pass,
    insight: autoscaleInsight({ target, min, preheat, worstErr, hours, pass, minReady }),
  }
}

function autoscaleInsight(o: { target: number; min: number; preheat: boolean; worstErr: number; hours: number; pass: boolean; minReady: number }) {
  if (o.pass)
    return 'Ça tient ! L’autoscaling suit la courbe de la journée sans jamais descendre sous 2 serveurs, et le scheduled scaling absorbe la vente flash que les serveurs n’auraient pas eu le temps de démarrer.'
  if (o.hours > BUDGET && o.min >= 4)
    return `Un minimum de ${o.min} serveurs tourne aussi à 4 h du matin, quand le trafic est au plus bas : c’est de l’argent brûlé. Garde un minimum bas.`
  if (o.hours > BUDGET)
    return 'Viser une charge basse laisse beaucoup de marge… et coûte cher toute la journée. Monte la cible et traite le pic connu autrement.'
  if (o.minReady < 2 && o.worstErr <= PEAK_ERR)
    return 'Ça tient côté charge, mais à 4 h du matin il ne reste qu’un serveur : s’il tombe, le site est coupé le temps d’en démarrer un autre. Garde un minimum de 2, dans deux zones différentes.'
  if (!o.preheat)
    return 'À 20 h, le trafic double en 3 minutes. L’autoscaler réagit, mais un serveur met 4 minutes à démarrer : pendant ce temps, les requêtes débordent. Pour un pic prévu, on programme la montée en avance.'
  if (o.target >= 0.9)
    return 'Avec une cible à 90 %, il n’y a presque aucune marge : la moindre hausse déborde avant que les nouveaux serveurs soient prêts.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

const nodes: IsoNode[] = [
  { id: 'users', shape: 'laptop', at: [0, 2] },
  { id: 'lb', shape: 'block', at: [5, 2], icon: Split, title: 'Load balancer (répartiteur)', size: 1, height: 1 },
  ...SERVERS.map((id, i) => ({
    id,
    shape: 'block' as const,
    at: [11, -10.6 + i * 3.6] as [number, number],
    icon: Server,
    height: 1.2,
  })),
]

const edges = (): IsoEdge[] => [
  { id: 'e-users-lb', from: 'users', to: 'lb' },
  ...SERVERS.map((id, i) => ({ id: `e-lb-${id}`, from: 'lb', to: id, via: [[8, 2], [8, -10.6 + i * 3.6]] as [number, number][] })),
]

const hhmm = (t: number) => {
  const m = Math.min(MINUTES - 1, Math.round((t / DURATION) * MINUTES))
  return `${String(Math.floor(m / 60)).padStart(2, '0')} h ${String(m % 60).padStart(2, '0')}`
}

export const autoscaleDay: SandboxScenario = {
  id: 'autoscale-day',
  title: 'Construis-le : une journée de soldes',
  situation: [
    'Une journée complète en accéléré : le trafic est au plus bas à **4 h** (~80 req/s), monte jusqu’à **~500 req/s** l’après-midi, et une **vente flash** annoncée ajoute **+400 req/s d’un coup à 20 h**.',
    'Chaque serveur traite **120 req/s** et met **4 minutes à démarrer**. L’autoscaler en lance au maximum 8.',
    'Règle la cible de charge du **target tracking** (suivi de cible), le minimum de serveurs, et décide si tu programmes une montée avant la vente : le **scheduled scaling** (montée programmée).',
  ],
  goal: `Jamais plus de ${PEAK_ERR} % d’erreurs sur une minute, toujours au moins 2 serveurs, et au plus ${BUDGET} heures-serveur sur la journée.`,
  fixedNodes: nodes,
  labels: [{ id: 'l-users', node: 'users', text: 'clients', icon: Laptop, dy: 85 }],
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'target',
      label: 'Charge visée par serveur',
      default: '90',
      options: [
        { value: '50', label: '50 %', hint: 'Beaucoup de marge, beaucoup de serveurs.' },
        { value: '70', label: '70 %', hint: 'Un compromis entre marge et coût.' },
        { value: '90', label: '90 %', hint: 'Économe, sans filet.' },
      ],
    },
    {
      id: 'min',
      label: 'Minimum de serveurs',
      default: '1',
      options: [
        { value: '1', label: '1' },
        { value: '2', label: '2', hint: 'Survit à une panne la nuit.' },
        { value: '5', label: '5' },
      ],
    },
    {
      id: 'preheat',
      label: 'Scheduled scaling avant 20 h',
      default: 'no',
      options: [
        { value: 'no', label: 'Non', hint: 'On compte sur l’autoscaler.' },
        { value: 'yes', label: 'Oui, à 19 h 45', hint: '8 serveurs pendant la vente.' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'traffic', label: 'Trafic', unit: 'req/s' },
    { key: 'servers', label: 'Serveurs', unit: '' },
    { key: 'errors', label: 'Erreurs', unit: '%', danger: (v) => v > PEAK_ERR },
  ],
  simulate: simulateAutoscale,
  speed: 1,
  timeLabel: (t) => hhmm(t),
  hints: [
    'Un démarrage de 4 minutes, c’est long quand le trafic double en 3.',
    'Le minimum de serveurs se paie 24 heures sur 24.',
  ],
}

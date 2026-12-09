import { Laptop, Search, Server } from 'lucide-react'
import type { IsoEdge } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const DURATION = 12
const DT = 0.25
const SHARDS = 100
const SLOW = 0.01 // 1 requête sur 100 tombe sur une pause de ~1 s
const FAST_MS = 8 // latence du serveur le plus lent parmi 100, quand aucun n'a de pause
const SLOW_MS = 1000
const HEDGE_AT = 10 // p95 d'un serveur : on relance après 10 ms
const CUTOFF = 20 // réponse partielle : on n'attend pas au-delà
const MAX_P99 = 50
const MAX_EXTRA = 10
const MIN_COMPLETE = 99.9

export const SHARD_NODES = ['s1', 's2', 's3', 's4']
const Y: Record<string, number> = { s1: -6, s2: -2, s3: 2, s4: 6 }

/** Probabilité qu'une requête utilisateur attende une pause, et ce qui en résulte, pour chaque réglage. */
export function tailModel(wait: string, hedge: string) {
  // Probabilité qu'un serveur réponde lentement, après d'éventuelles relances.
  const perShard = hedge === 'none' ? SLOW : SLOW * SLOW // la copie relancée est lente seulement si l'autre machine l'est aussi
  const userSlow = 1 - (1 - perShard) ** SHARDS
  const extra = hedge === 'always' ? 100 : hedge === 'p95' ? 5 : 0
  let p99: number
  let complete: number
  if (wait === 'partial') {
    // On répond à 20 ms avec ce qui est arrivé : la latence est bornée, mais il manque des résultats.
    p99 = hedge === 'none' ? CUTOFF : HEDGE_AT + FAST_MS
    complete = (1 - userSlow) * 100
  } else {
    p99 = userSlow > 0.01 ? SLOW_MS : hedge === 'none' ? FAST_MS : HEDGE_AT + FAST_MS
    complete = 100
  }
  return { userSlow, p99, complete, extra }
}

const fr = (v: number, d = 1) => v.toFixed(d).replace('.', ',')

export function simulateTail(config: SimConfig): SimResult {
  const wait = config.settings.wait ?? 'all'
  const hedge = config.settings.hedge ?? 'none'
  const m = tailModel(wait, hedge)

  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    // Une requête utilisateur sur trois croise une pause, pour l'animation.
    const pause = k % 12 === 6
    const slowShard = SHARD_NODES[(k / 12) % 4 | 0]
    const badges: SimFrame['badges'] = {}
    if (pause) badges[slowShard] = { text: 'pause de 1 s', status: 'hot' }
    if (pause && hedge !== 'none') badges.agg = { text: hedge === 'always' ? 'chaque requête en double' : 'relance après 10 ms', status: hedge === 'always' ? 'warn' : 'ok' }
    else if (pause && wait === 'partial') badges.agg = { text: 'répond sans ce serveur', status: 'warn' }
    else if (pause) badges.agg = { text: 'attend le plus lent…', status: 'hot' }
    frames.push({
      t,
      load: Object.fromEntries(SHARD_NODES.map((s) => [s, (hedge === 'always' ? 0.7 : 0.35) + (hedge === 'p95' ? 0.02 : 0)])),
      down: [],
      hidden: [],
      badges,
      metrics: { p99: m.p99, extra: m.extra, complete: m.complete },
    })
    if (k % 6 === 0) {
      events.push({ t, path: ['users', 'agg'], kind: 'req', dur: 0.6 })
      SHARD_NODES.forEach((s, i) => {
        const slow = pause && s === slowShard
        events.push({ t: t + 0.6, path: ['agg', s, ...(slow ? [] : ['agg'])], kind: slow ? 'err' : 'req', dur: slow ? 2.4 : 1 + i * 0.05, stopAt: slow ? 0.95 : undefined })
        if (hedge === 'always' || (hedge === 'p95' && slow)) events.push({ t: t + (hedge === 'always' ? 0.6 : 1), path: ['agg', SHARD_NODES[(i + 1) % 4], 'agg'], kind: 'hs', dur: 1 })
      })
      events.push({ t: t + 1.8, path: ['agg', 'users'], kind: pause && wait === 'all' && hedge === 'none' ? 'err' : 'res', dur: 0.6 })
    }
    k++
  }

  const checks = [
    {
      label: `Réponse p99 ≤ ${MAX_P99} ms`,
      ok: m.p99 <= MAX_P99,
      detail: m.p99 > MAX_P99 ? `${fr(m.userSlow * 100)} % des requêtes attendent un serveur en pause` : `${m.p99} ms`,
    },
    { label: `Charge en plus ≤ ${MAX_EXTRA} %`, ok: m.extra <= MAX_EXTRA, detail: `${m.extra} % de requêtes envoyées en plus aux serveurs` },
    {
      label: `Réponses complètes ≥ ${fr(MIN_COMPLETE)} %`,
      ok: m.complete >= MIN_COMPLETE,
      detail: m.complete < 100 ? `${fr(100 - m.complete)} % des réponses manquent des résultats` : 'tous les serveurs ont répondu',
    },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: tailInsight(wait, hedge, pass) }
}

function tailInsight(wait: string, hedge: string, pass: boolean) {
  if (pass)
    return 'Ça tient ! Quand un serveur tarde au-delà de son p95, on renvoie la même requête à une autre copie. Il faudrait que les deux soient en pause pour attendre : la queue disparaît, pour 5 % de requêtes en plus.'
  if (wait === 'partial' && hedge === 'none')
    return 'Couper à 20 ms borne la latence, mais 63 % des réponses manquent les résultats d’un serveur. Relance plutôt les requêtes qui tardent.'
  if (wait === 'partial')
    return 'Avec les relances, presque tous les serveurs répondent à temps ; mais quand les deux copies sont en pause, la réponse partielle perd encore des résultats. Attendre tous les serveurs ne coûte plus rien, puisqu’on relance.'
  if (hedge === 'none')
    return 'Chaque serveur n’est lent qu’une fois sur 100. Mais une recherche en interroge 100 : 63 % des requêtes tombent sur au moins une pause et attendent une seconde.'
  if (hedge === 'always')
    return 'Doubler toutes les requêtes efface la queue, mais double aussi la charge de tous les serveurs. Il suffit de relancer celles qui tardent.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

const edges = (): IsoEdge[] => [
  { id: 'e-users', from: 'users', to: 'agg', arrow: 'both' },
  ...SHARD_NODES.map((s) => ({ id: `e-${s}`, from: 'agg', to: s, via: [[2, 0], [2, Y[s]]] as [number, number][], arrow: 'both' as const })),
]

export const tailNodes = [
  { id: 'users', shape: 'laptop' as const, at: [-10, 0] as [number, number] },
  { id: 'agg', shape: 'block' as const, at: [-3, 0] as [number, number], icon: Search, title: 'Recherche' },
  ...SHARD_NODES.map((s, i) => ({ id: s, shape: 'block' as const, at: [7, Y[s]] as [number, number], icon: Server, title: `Index ${i * 25 + 1}–${i * 25 + 25}` })),
]

export const tail: SandboxScenario = {
  id: 'tail',
  title: 'Construis-le : la recherche qui interroge 100 serveurs',
  situation: [
    'Une recherche interroge **100 serveurs d’index** en parallèle et attend leurs réponses. Chaque serveur répond en quelques millisecondes, mais **1 fois sur 100**, il marque une pause d’une seconde : garbage collector (ramasse-miettes), disque, noisy neighbor (voisin bruyant)…',
    'Chaque serveur a une copie sur une autre machine. Dans l’exercice, le p95 d’un serveur est de **10 ms**.',
    'Choisis si la recherche attend tout le monde, et si elle relance les requêtes.',
  ],
  goal: `Réponse p99 ≤ ${MAX_P99} ms, ≤ ${MAX_EXTRA} % de charge en plus, ≥ ${fr(MIN_COMPLETE)} % de réponses complètes.`,
  fixedNodes: tailNodes,
  labels: [{ id: 'l-users', node: 'users', text: 'utilisateurs', icon: Laptop, dy: 80 }, { id: 'l-shards', node: 's4', text: '× 25 serveurs chacun', tone: 'note', dy: 85 }],
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'wait',
      label: 'Attendre',
      default: 'all',
      options: [
        { value: 'all', label: 'Les 100 serveurs' },
        { value: 'partial', label: 'Au plus 20 ms', hint: 'On répond avec les résultats arrivés.' },
      ],
    },
    {
      id: 'hedge',
      label: 'Relancer',
      default: 'none',
      options: [
        { value: 'none', label: 'Jamais' },
        { value: 'always', label: 'Toujours, en double', hint: 'Chaque requête part vers les deux copies.' },
        { value: 'p95', label: 'Après le p95', hint: 'Une hedged request (requête relancée) : si pas de réponse en 10 ms, on demande à l’autre copie.' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'p99', label: 'Réponse p99', unit: 'ms', danger: (v) => v > MAX_P99 },
    { key: 'extra', label: 'Charge en plus', unit: '%', danger: (v) => v > MAX_EXTRA },
    { key: 'complete', label: 'Complètes', unit: '%', danger: (v) => v < MIN_COMPLETE },
  ],
  simulate: simulateTail,
  speed: 1,
  hints: ['Quelle est la probabilité qu’au moins un des 100 serveurs soit en pause ?', 'Faut-il doubler toutes les requêtes, ou seulement celles qui tardent ?'],
}

import { Database, Laptop, ListOrdered, Server, Star } from 'lucide-react'
import type { IsoEdge } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const DURATION = 16
const DT = 0.25
const POSTS = 2000 // publications / s
const FOLLOWERS = 200 // abonnés d'un compte ordinaire
const CELEB_FOLLOWERS = 50_000_000
const CELEB_AT = 5
const CACHE_WRITES = 1_000_000 // écritures / s dans les timelines en cache
const DB_WRITES = 50_000 // écritures / s si les timelines sont en base
const MAX_DELAY = 60 // s

const fr = (v: number, d = 0) => v.toFixed(d).replace('.', ',')

export function simulateFeed(config: SimConfig): SimResult {
  const cache = config.placed.timelines === 'timelines'
  const strategy = config.settings.strategy ?? 'read'
  const push = strategy !== 'read'
  const cap = cache ? CACHE_WRITES : DB_WRITES

  // Écritures de fan-out des comptes ordinaires.
  const normalWrites = push ? POSTS * FOLLOWERS : 0
  const spare = cap - normalWrites
  const fanoutOk = spare > 0
  // Délai avant que la publication d'une célébrité soit visible chez tous ses abonnés.
  const celebDelay = strategy === 'write' ? (spare > 0 ? CELEB_FOLLOWERS / spare : Infinity) : 2
  // Lecture du fil.
  const readP95 = strategy === 'read' ? 420 : strategy === 'hybrid' ? (cache ? 60 : 110) : cache ? 25 : 80
  const visibleDelay = fanoutOk ? celebDelay : Infinity

  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const celebBurst = strategy === 'write' && t >= CELEB_AT && fanoutOk
    const backlog = celebBurst ? Math.max(0, CELEB_FOLLOWERS - spare * (t - CELEB_AT)) : 0
    const writeLoad = push ? (normalWrites + (backlog > 0 ? spare : 0)) / cap : 0
    const badges: SimFrame['badges'] = {}
    if (t >= CELEB_AT) badges.celeb = { text: 'publie !', status: 'warn' }
    if (backlog > 0) badges.fanout = { text: `${fr(backlog / 1e6, 0)} M à écrire`, status: 'hot' }
    else if (push) badges.fanout = { text: `${Math.round(normalWrites / 1000)} k écritures/s`, status: fanoutOk ? 'ok' : 'hot' }
    frames.push({
      t,
      load: { fanout: Math.min(1.5, fanoutOk ? writeLoad : 1.5), posts: strategy === 'read' ? 0.95 : 0.2 },
      down: [],
      badges,
      metrics: { p95: readP95, writes: push ? Math.round(normalWrites / 1000) : 0, delay: Number.isFinite(visibleDelay) ? visibleDelay : 999 },
    })
    const store = cache ? 'timelines' : 'posts'
    if (k % 2 === 0) {
      // un lecteur charge son fil
      if (strategy === 'read') events.push({ t, path: ['reader', 'app', 'posts', 'app', 'reader'], kind: 'req', dur: 2.4 })
      else events.push({ t, path: ['reader', 'app', store, 'app', 'reader'], kind: 'hit', dur: 1.6 })
    }
    if (k % 3 === 1 && push) events.push({ t, path: ['app', 'fanout', store], kind: fanoutOk ? 'hs' : 'err', dur: 1.1 })
    if (t >= CELEB_AT && t < CELEB_AT + DT * 6 && k % 2 === 0)
      events.push({ t, path: ['celeb', 'app', strategy === 'write' ? 'fanout' : 'posts'], kind: 'req', dur: 1 })
    k++
  }

  const checks = [
    { label: 'Chargement du fil p95 ≤ 200 ms', ok: readP95 <= 200, detail: `p95 = ${readP95} ms` },
    { label: 'Fan-out tenable', ok: fanoutOk, detail: push ? `${Math.round(normalWrites / 1000)} k écritures/s pour ${Math.round(cap / 1000)} k de capacité` : 'pas de fan-out' },
    {
      label: `Publication visible en ≤ ${MAX_DELAY} s`,
      ok: visibleDelay <= MAX_DELAY,
      detail: Number.isFinite(visibleDelay) ? `${Math.round(visibleDelay)} s pour atteindre tous les abonnés` : 'jamais : le fan-out prend du retard',
    },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: feedInsight({ cache, strategy, readP95, fanoutOk, visibleDelay, pass }) }
}

function feedInsight(o: { cache: boolean; strategy: string; readP95: number; fanoutOk: boolean; visibleDelay: number; pass: boolean }) {
  if (o.pass)
    return 'Ça tient ! Les publications ordinaires sont poussées dans les timelines en cache, et celles des célébrités sont mêlées au moment de la lecture : un fil se charge en 60 ms et personne n’attend.'
  if (o.strategy === 'read')
    return 'Construire le fil à la lecture oblige à interroger les 300 comptes suivis et à fusionner : le p95 dépasse 400 ms, à chaque ouverture de l’app. Pré-calcule les fils.'
  if (!o.fanoutOk)
    return '2 000 publications/s × 200 abonnés = 400 000 écritures/s : la base de l’exercice n’en encaisse que 50 000. Les timelines pré-calculées vivent dans un cache en mémoire (Redis).'
  if (o.strategy === 'write')
    return 'Une célébrité publie, et il faut écrire dans 50 millions de timelines : plus d’une minute de travail pendant laquelle ses abonnés ne voient rien, et toutes les autres timelines prennent du retard. Les célébrités se lisent à la demande.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

const edges = (config: SimConfig): IsoEdge[] => {
  const cache = config.placed.timelines === 'timelines'
  return [
    { id: 'e-reader-app', from: 'reader', to: 'app', arrow: 'both' },
    { id: 'e-celeb-app', from: 'celeb', to: 'app' },
    { id: 'e-app-posts', from: 'app', to: 'posts', arrow: 'both' },
    { id: 'e-app-fanout', from: 'app', to: 'fanout' },
    ...(cache
      ? [
          { id: 'e-fanout-tl', from: 'fanout', to: 'timelines', style: 'dashed' as const },
          { id: 'e-app-tl', from: 'app', to: 'timelines', via: [[1, -5]] as [number, number][], arrow: 'both' as const },
        ]
      : [{ id: 'e-fanout-posts', from: 'fanout', to: 'posts', style: 'dashed' as const }]),
  ]
}

export const feedFanout: SandboxScenario = {
  id: 'feed-fanout',
  title: 'Construis-le : le news feed',
  situation: [
    'Le réseau reçoit **2 000 publications/s**. Un compte ordinaire a **200 abonnés** ; un lecteur suit **300 comptes**.',
    'À t = 5 s, une **célébrité** suivie par **50 millions** de personnes publie.',
    'Un cache en mémoire encaisse **1 million d’écritures/s** ; la base, **50 000**. Choisis comment construire les fils.',
  ],
  goal: 'Fil en ≤ 200 ms (p95), fan-out tenable, publication visible en ≤ 1 min.',
  fixedNodes: [
    { id: 'reader', shape: 'laptop', at: [-6, 4] },
    { id: 'celeb', shape: 'block', at: [-6, -3], icon: Star, title: 'Célébrité', size: 1, height: 0.9 },
    { id: 'app', shape: 'block', at: [1, 1], icon: Server, title: 'App' },
    { id: 'fanout', shape: 'block', at: [7, -2], icon: ListOrdered, title: 'Fan-out', subtitle: 'workers', size: 1, height: 1 },
    { id: 'posts', shape: 'cylinder', at: [7, 5], icon: Database, title: 'Publications' },
  ],
  labels: [{ id: 'l-reader', node: 'reader', text: 'suit 300 comptes', icon: Laptop, dy: 88 }],
  slots: [{ id: 'timelines', at: [7, -7], accepts: ['timelines'] }],
  pieces: [{ id: 'timelines', name: 'Timelines en cache', icon: ListOrdered, color: 'rose', shape: 'cylinder', count: 1, title: 'Timelines (fils)', subtitle: 'Redis' }],
  settings: [
    {
      id: 'strategy',
      label: 'Construire les fils',
      default: 'read',
      options: [
        { value: 'read', label: 'Fan-out on read (pull)', hint: 'Fan-out à la lecture : fusionner les comptes suivis à chaque ouverture.' },
        { value: 'write', label: 'Fan-out on write (push)', hint: 'Fan-out à l’écriture : copier chaque publication dans la timeline (fil pré-calculé) de chaque abonné.' },
        { value: 'hybrid', label: 'Hybride', hint: 'Push pour tous, sauf les célébrités, lues à la demande.' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'p95', label: 'Fil p95', unit: 'ms', danger: (v) => v > 200 },
    { key: 'writes', label: 'Fan-out', unit: 'k écr./s' },
    { key: 'delay', label: 'Visibilité', unit: 's', danger: (v) => v > 60 },
  ],
  simulate: simulateFeed,
  speed: 1,
  hints: ['Combien d’écritures pour une seule publication d’un compte à 50 millions d’abonnés ?', 'Les célébrités sont peu nombreuses : un lecteur en suit au plus quelques-unes.'],
}

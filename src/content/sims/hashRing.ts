import { Database, HardDrive, Server } from 'lucide-react'
import type { IsoEdge } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const DURATION = 14
const DT = 0.25
const ADD_AT = 5 // s : on ajoute un 5e serveur de cache
const KEYS = 10_000
const DB_CAP = 0.3 // la base encaisse que 30 % des lectures ratent le cache
const MAX_SKEW = 1.25

/** FNV-1a 32 bits : déterministe, suffisant pour répartir des clés. */
export function fnv(s: string) {
  let h = 0x811c9dc5
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  // mélange final pour mieux étaler les clés proches
  h ^= h >>> 16
  h = Math.imul(h, 0x85ebca6b) >>> 0
  h ^= h >>> 13
  return h >>> 0
}

function placer(method: string, vnodes: number, servers: string[]) {
  if (method === 'modulo') return (key: string) => servers[fnv(key) % servers.length]
  const ring = servers.flatMap((s) => Array.from({ length: vnodes }, (_, i) => ({ h: fnv(`${s}#${i}`), s }))).sort((a, b) => a.h - b.h)
  return (key: string) => {
    const h = fnv(key)
    let lo = 0
    let hi = ring.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (ring[mid].h < h) lo = mid + 1
      else hi = mid
    }
    return ring[lo % ring.length].s
  }
}

export const CACHES = ['c1', 'c2', 'c3', 'c4', 'c5']

export function distribute(method: string, vnodes: number) {
  const before = placer(method, vnodes, CACHES.slice(0, 4))
  const after = placer(method, vnodes, CACHES)
  const load: Record<string, number> = Object.fromEntries(CACHES.map((c) => [c, 0]))
  let moved = 0
  for (let i = 0; i < KEYS; i++) {
    const k = `produit:${i}`
    const a = after(k)
    load[a]++
    if (before(k) !== a) moved++
  }
  const avg = KEYS / CACHES.length
  const skew = Math.max(...Object.values(load)) / avg
  return { moved: moved / KEYS, load, skew, avg }
}

const fr = (v: number, d = 0) => v.toFixed(d).replace('.', ',')

export function simulateHashRing(config: SimConfig): SimResult {
  const method = config.settings.method ?? 'modulo'
  const vnodes = method === 'ring' ? Number(config.settings.vnodes ?? '1') : 1
  const d = distribute(method, vnodes)

  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const added = t >= ADD_AT
    // Juste après l'ajout, les clés déplacées ratent le cache, puis se réchauffent en ~4 s.
    const missing = added ? d.moved * Math.max(0, 1 - (t - ADD_AT) / 4) : 0
    const miss = 0.02 + missing
    const load: Record<string, number> = { db: miss / DB_CAP }
    for (const c of CACHES) load[c] = added ? (d.load[c] / d.avg) * 0.55 : c === 'c5' ? 0 : 0.55
    const badges: SimFrame['badges'] = {}
    if (added && t < ADD_AT + 1.5) badges.c5 = { text: 'nouveau', status: 'ok' }
    if (miss > DB_CAP) badges.db = { text: `${fr(miss * 100)} % des lectures`, status: 'hot' }
    if (added) for (const c of CACHES) if (d.load[c] / d.avg > MAX_SKEW) badges[c] = { text: `${fr((d.load[c] / d.avg) * 100)} %`, status: 'hot' }
    frames.push({
      t,
      load,
      down: [],
      hidden: added ? [] : ['c5'],
      badges,
      metrics: { moved: added ? d.moved * 100 : 0, miss: miss * 100, skew: added ? d.skew * 100 : 100 },
    })
    const servers = added ? CACHES : CACHES.slice(0, 4)
    const target = servers[k % servers.length]
    if (k % 2 === 0) {
      const isMiss = missing > 0.1 ? k % 4 === 0 : missing > 0 && k % 12 === 0
      events.push({ t, path: ['app', target, 'app'], kind: isMiss ? 'err' : 'hit', dur: 1.4 })
      if (isMiss) events.push({ t: t + 0.6, path: ['app', 'db', 'app'], kind: 'req', dur: 1.4 })
    }
    k++
  }

  const peakMiss = 0.02 + d.moved
  const checks = [
    { label: 'La base tient pendant l’ajout', ok: peakMiss <= DB_CAP, detail: `${fr(d.moved * 100)} % des clés changent de serveur et ratent le cache` },
    { label: `Aucun cache à plus de ${fr(MAX_SKEW * 100)} % de la moyenne`, ok: d.skew <= MAX_SKEW, detail: `le plus chargé reçoit ${fr(d.skew * 100)} % de la moyenne` },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: hashInsight(method, vnodes, d, pass) }
}

function hashInsight(method: string, vnodes: number, d: { moved: number; skew: number }, pass: boolean) {
  if (pass)
    return `Ça tient ! Avec le hash ring, seules les clés qui tombent sur le nouveau serveur changent de place (~${fr(d.moved * 100)} %, soit environ 1/5). Et avec ${vnodes} points par serveur, chacun reçoit une part presque égale.`
  if (method === 'modulo')
    return `Avec hash(clé) % N, passer de 4 à 5 serveurs change le résultat pour presque toutes les clés : ${fr(d.moved * 100)} % ratent le cache en même temps et tombent sur la base.`
  return `Le hash ring ne déplace que ~${fr(d.moved * 100)} % des clés, mais avec un seul point par serveur, les arcs sont très inégaux : un serveur reçoit ${fr(d.skew * 100)} % de la moyenne. Place chaque serveur à de nombreux endroits du hash ring (virtual nodes).`
}

const Y: Record<string, number> = { c1: -6, c2: -2, c3: 2, c4: 6, c5: 10 }
const edges = (): IsoEdge[] => [
  ...CACHES.map((c) => ({ id: `e-${c}`, from: 'app', to: c, via: [[0, 2], [0, Y[c]]] as [number, number][], arrow: 'both' as const })),
  { id: 'e-db', from: 'app', to: 'db', arrow: 'both', style: 'dashed' },
]

export const hashNodes = [
  { id: 'app', shape: 'block' as const, at: [-4, 2] as [number, number], icon: Server, title: 'App' },
  { id: 'db', shape: 'cylinder' as const, at: [-4, -5] as [number, number], icon: Database, title: 'Database (base)' },
  ...CACHES.map((c, i) => ({ id: c, shape: 'block' as const, at: [5, Y[c]] as [number, number], icon: HardDrive, title: `Cache ${i + 1}`, size: 0.8, height: 0.7 })),
]

export const hashRing: SandboxScenario = {
  id: 'hash-ring',
  title: 'Construis-le : ajouter un serveur de cache',
  situation: [
    'Le catalogue est mis en cache sur **4 serveurs** : chaque clé (`produit:812`) va toujours sur le même. À t = 5 s, on ajoute un **5e serveur**.',
    'Une clé qui change de serveur rate le cache : la lecture tombe sur la base, qui ne supporte pas plus de **30 %** de lectures ratées.',
    'Choisis comment répartir les clés : `hash(clé) % N`, ou un **hash ring** (anneau de hachage) avec ou sans **virtual nodes** (nœuds virtuels).',
  ],
  goal: 'La base tient pendant l’ajout, et aucun cache n’est surchargé.',
  fixedNodes: hashNodes,
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'method',
      label: 'Répartition des clés',
      default: 'modulo',
      options: [
        { value: 'modulo', label: 'hash(clé) % N' },
        { value: 'ring', label: 'Hash ring', hint: 'La clé va au premier serveur rencontré sur le hash ring.' },
      ],
    },
    {
      id: 'vnodes',
      label: 'Points par serveur sur le hash ring',
      default: '1',
      options: [
        { value: '1', label: '1' },
        { value: '200', label: '200 (virtual nodes)' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'moved', label: 'Clés déplacées', unit: '%', danger: (v) => v > 28 },
    { key: 'miss', label: 'Cache misses', unit: '%', danger: (v) => v > DB_CAP * 100 },
    { key: 'skew', label: 'Cache le plus chargé', unit: '%', danger: (v) => v > MAX_SKEW * 100 },
  ],
  simulate: simulateHashRing,
  speed: 1,
  hints: ['Avec % N, que devient hash(clé) % 5 par rapport à hash(clé) % 4 ?', 'Cinq points au hasard sur un cercle découpent-ils des arcs égaux ?'],
}

import { Copy, Database, Server, Zap } from 'lucide-react'
import type { IsoEdge } from '../../iso/types'
import { rng, zipfSampler } from '../../exercises/sandbox/rng'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const READS = 100 // lectures / s
const WRITES = 5 // écritures / s
const KEYS = 400
const DURATION = 30
const WARMUP = 5 // cache froid : on mesure après la chauffe
const DB_CAP = 45 // opérations / s par base
const LAG = 1 // retard de réplication (s)
const HIT_MS = 2
const DB_MS = 15
const SAMPLE = 6 // on dessine 1 paquet sur 6

const TTL: Record<string, number> = { '2s': 2, '30s': 30, '10m': 600 }

export function simulateCacheRush(config: SimConfig): SimResult {
  const rand = rng(7)
  const key = zipfSampler(KEYS, 1.1, rand)
  const hasCache = config.placed.cache === 'cache'
  const replicas = ['r1', 'r2'].filter((r) => config.placed[r] === 'replica')
  const ttl = TTL[config.settings.ttl ?? '30s'] ?? 30
  const invalidate = config.settings.invalidation === 'delete'

  // État : version en base, date de la dernière écriture, contenu du cache.
  const version = new Int32Array(KEYS)
  const lastWrite = new Float64Array(KEYS).fill(-100)
  const cache = new Map<number, { v: number; exp: number }>()

  type Op = { t: number; kind: 'r' | 'w' }
  const ops: Op[] = []
  for (let i = 0; i < READS * DURATION; i++) ops.push({ t: rand() * DURATION, kind: 'r' })
  for (let i = 0; i < WRITES * DURATION; i++) ops.push({ t: rand() * DURATION, kind: 'w' })
  ops.sort((a, b) => a.t - b.t)

  // Charge par base et par seconde (pour latence et saturation).
  const dbNodes = ['db', ...replicas]
  const perSecond: Record<string, number[]> = {}
  for (const n of dbNodes) perSecond[n] = new Array(DURATION + 1).fill(0)

  const events: SimEvent[] = []
  const reads: { t: number; node: string; hit: boolean; stale: boolean }[] = []
  let rr = 0
  let sampleCounter = 0

  for (const op of ops) {
    const sec = Math.floor(op.t)
    // Lectures : produits vedettes (Zipf). Écritures : n'importe quel produit.
    const k = op.kind === 'r' ? key() : Math.floor(rand() * KEYS)
    if (op.kind === 'w') {
      version[k]++
      lastWrite[k] = op.t
      perSecond.db[sec]++
      if (hasCache && invalidate) cache.delete(k)
      if (sampleCounter++ % 2 === 0) events.push({ t: op.t, path: ['app', 'db'], kind: 'hs', dur: 0.7 })
      continue
    }
    const draw = sampleCounter++ % SAMPLE === 0
    if (hasCache) {
      const c = cache.get(k)
      if (c && c.exp > op.t) {
        reads.push({ t: op.t, node: 'cache', hit: true, stale: c.v < version[k] })
        if (draw) events.push({ t: op.t, path: ['app', 'cache', 'app'], kind: 'hit', dur: 0.7 })
        continue
      }
    }
    // Lecture en base : réplicas s'il y en a, sinon la base principale.
    const node = replicas.length ? replicas[rr++ % replicas.length] : 'db'
    perSecond[node][sec]++
    const lagging = node !== 'db' && op.t - lastWrite[k] < LAG
    const seen = lagging ? version[k] - 1 : version[k]
    reads.push({ t: op.t, node, hit: false, stale: seen < version[k] })
    if (hasCache) cache.set(k, { v: seen, exp: op.t + ttl })
    if (draw) {
      events.push({
        t: op.t,
        path: hasCache ? ['app', 'cache', 'app', node, 'app'] : ['app', node, 'app'],
        kind: 'req',
        dur: hasCache ? 1.6 : 1,
      })
    }
  }

  // Saturation : au-delà de la capacité, les requêtes échouent ; la latence explose avant.
  const loadAt = (node: string, sec: number) => perSecond[node][Math.min(sec, DURATION)] / DB_CAP
  const latencies: number[] = []
  let errors = 0
  let staleCount = 0
  let measured = 0
  let hits = 0
  for (const r of reads) {
    if (r.t < WARMUP) continue
    measured++
    if (r.hit) {
      hits++
      latencies.push(HIT_MS)
      if (r.stale) staleCount++
      continue
    }
    const rho = loadAt(r.node, Math.floor(r.t))
    const lat = rho >= 1 ? 1000 : Math.min(1000, DB_MS / (1 - rho))
    if (rho > 1) errors += 1 - 1 / rho // part excédentaire
    latencies.push(lat)
    if (r.stale) staleCount++
  }
  latencies.sort((a, b) => a - b)
  const p95 = latencies.length ? latencies[Math.floor(latencies.length * 0.95)] : 0
  const stalePct = measured ? (staleCount / measured) * 100 : 0
  const errPct = measured ? (errors / measured) * 100 : 0

  // Charge glissante (3 s) par base.
  const frames: SimFrame[] = []
  let maxLoad = 0
  let maxNode = 'db'
  for (let t = 0; t <= DURATION + 1e-9; t += 0.25) {
    const load: Record<string, number> = {}
    const s = Math.floor(t)
    for (const n of dbNodes) {
      const from = Math.max(0, s - 2)
      let sum = 0
      for (let i = from; i <= Math.min(s, DURATION - 1); i++) sum += perSecond[n][i]
      load[n] = sum / (Math.min(s, DURATION - 1) - from + 1) / DB_CAP
      if (t >= WARMUP && load[n] > maxLoad) {
        maxLoad = load[n]
        maxNode = n
      }
    }
    const window = reads.filter((r) => r.t <= t && r.t > t - 3)
    const hitRatio = window.length ? window.filter((r) => r.hit).length / window.length : 0
    if (hasCache) load.cache = hitRatio
    frames.push({
      t,
      load,
      down: [],
      metrics: {
        hit: hitRatio * 100,
        dbload: Math.max(...dbNodes.map((n) => load[n])) * 100,
        stale: window.length ? (window.filter((r) => r.stale).length / window.length) * 100 : 0,
      },
    })
  }

  const checks = [
    {
      label: 'Aucune base au-dessus de 80 %',
      ok: maxLoad <= 0.8,
      detail: `pic à ${Math.round(maxLoad * 100)} % (${maxNode === 'db' ? 'base principale' : 'replica ' + maxNode.slice(1)})`,
    },
    { label: 'Latence p95 ≤ 50 ms', ok: p95 <= 50, detail: `p95 = ${Math.round(p95)} ms` },
    { label: 'Données périmées ≤ 1 %', ok: stalePct <= 1, detail: `${stalePct.toFixed(1)} % des lectures` },
  ]
  if (errPct > 0) checks[1].detail += ` · ${errPct.toFixed(1)} % d’échecs`
  const pass = checks.every((c) => c.ok)
  const hitRate = measured ? hits / measured : 0
  return {
    duration: DURATION,
    frames,
    events,
    checks,
    pass,
    insight: cacheInsight({ hasCache, replicas: replicas.length, ttl, invalidate, maxLoad, stalePct, hitRate, pass }),
  }
}

function cacheInsight(o: {
  hasCache: boolean
  replicas: number
  ttl: number
  invalidate: boolean
  maxLoad: number
  stalePct: number
  hitRate: number
  pass: boolean
}): string {
  const hr = `${Math.round(o.hitRate * 100)} %`
  if (o.pass)
    return `Ça tient ! ${hr} des lectures sont servies par le cache, et l’invalidation à l’écriture garantit qu’on ne sert pas de vieux prix.${o.replicas ? ' Les replicas ajoutent de la marge… mais attention au replication lag.' : ''}`
  if (!o.hasCache && o.replicas)
    return 'Les replicas répartissent les lectures, mais chacun en reçoit encore trop : ajouter des bases coûte cher et ne règle pas le problème de fond. Les mêmes produits sont lus encore et encore : c’est exactement le cas où un cache brille.'
  if (!o.hasCache) return 'Chaque lecture frappe la base : 100 lectures/s pour 45 de capacité. Elle s’écroule.'
  if (o.maxLoad > 0.8 && o.ttl <= 2)
    return `Avec un TTL de 2 s, les entrées expirent avant d’être réutilisées : seulement ${hr} de hits. La base reçoit encore trop de lectures.`
  if (o.stalePct > 1 && !o.invalidate)
    return `Le cache soulage la base (${hr} de hits) mais sert des prix périmés : quand un produit change, l’ancienne valeur reste en cache jusqu’à expiration du TTL. Invalide l’entrée à chaque écriture.`
  if (o.stalePct > 1 && o.replicas)
    return 'Piège classique : après une écriture, le cache est vidé, la lecture suivante part sur une replica… qui n’a pas encore reçu la mise à jour. Le cache se remplit alors avec l’ancienne valeur. Retire les replicas, ou lis la base principale juste après une écriture.'
  return 'Presque ! Regarde quelle vérification échoue et ajuste le TTL ou les pièces.'
}

const cacheEdges = (config: SimConfig): IsoEdge[] => {
  const edges: IsoEdge[] = [{ id: 'e-app-db', from: 'app', to: 'db', arrow: 'both' }]
  if (config.placed.cache === 'cache') edges.push({ id: 'e-app-cache', from: 'app', to: 'cache', arrow: 'both' })
  for (const r of ['r1', 'r2']) {
    if (config.placed[r] === 'replica') {
      edges.push({ id: `e-db-${r}`, from: 'db', to: r, style: 'dashed' })
      edges.push({ id: `e-app-${r}`, from: 'app', to: r, arrow: 'both', via: [[3, r === 'r1' ? -3 : 7]] })
    }
  }
  return edges
}

export const cacheRush: SandboxScenario = {
  id: 'cache-rush',
  title: 'Construis-le : la base des soldes',
  situation: [
    'Une boutique en ligne : **100 lectures/s** de fiches produit, et **5 mises à jour de prix/s**. Quelques produits vedettes concentrent l’essentiel des lectures.',
    'La base principale tient **45 opérations/s**. Tu peux poser un **cache** à côté du serveur, et jusqu’à deux **read replicas** (réplicas de lecture : 45 lectures/s chacun, avec 1 s de **replication lag**, retard de réplication).',
    'Règle aussi le **TTL** du cache et ce qu’on fait quand un prix change.',
    'Ta mission : aucune base au-dessus de 80 %, une latence p95 sous 50 ms, et presque aucun prix périmé (≤ 1 %). Les mesures commencent après 5 s, le temps que le cache se remplisse.',
  ],
  goal: 'Base ≤ 80 %, p95 ≤ 50 ms et ≤ 1 % de lectures périmées.',
  fixedNodes: [
    { id: 'app', shape: 'block', at: [0, 2], color: 'sky', icon: Server, title: 'App' },
    { id: 'db', shape: 'cylinder', at: [7, 2], color: 'lilac', icon: Database, title: 'Database (base)' },
  ],
  labels: [],
  slots: [
    { id: 'cache', at: [0, -3.5], accepts: ['cache'] },
    { id: 'r1', at: [7, -3], accepts: ['replica'] },
    { id: 'r2', at: [7, 7], accepts: ['replica'] },
  ],
  pieces: [
    { id: 'cache', name: 'Cache', icon: Zap, color: 'rose', shape: 'block', count: 1, title: 'Cache' },
    { id: 'replica', name: 'Read replica', icon: Copy, color: 'lilac', shape: 'cylinder', count: 2, title: 'Read replica (réplique de lecture)' },
  ],
  settings: [
    {
      id: 'ttl',
      label: 'TTL (durée de vie)',
      default: '2s',
      options: [
        { value: '2s', label: '2 s' },
        { value: '30s', label: '30 s' },
        { value: '10m', label: '10 min' },
      ],
    },
    {
      id: 'invalidation',
      label: 'Quand un prix change',
      default: 'none',
      options: [
        { value: 'none', label: 'Attendre le TTL', hint: 'On laisse l’entrée expirer toute seule.' },
        { value: 'delete', label: 'Invalider', hint: 'On supprime l’entrée du cache à chaque écriture.' },
      ],
    },
  ],
  edges: cacheEdges,
  metrics: [
    { key: 'hit', label: 'Hit ratio', unit: '%' },
    { key: 'dbload', label: 'Charge base', unit: '%', danger: (v) => v > 80 },
    { key: 'stale', label: 'Périmées', unit: '%', danger: (v) => v > 1 },
  ],
  simulate: simulateCacheRush,
  speed: 1.5,
  hints: [
    'Un TTL trop court = des entrées qui expirent avant d’être réutilisées.',
    'Un TTL long sans invalidation = des prix périmés.',
  ],
}

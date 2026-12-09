import { Database, Laptop, Layers, Server } from 'lucide-react'
import type { IsoEdge } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const DURATION = 12
const DT = 0.25
const INSTANCES = 20
const PER_INSTANCE = 10 // requêtes simultanées par instance : 100 req/s × 100 ms (loi de Little)
const REQUEST_MS = 100 // dont 8 ms de transaction en base
const DB_BUSY = 16 // transactions simultanées en base : 2 000 req/s × 8 ms
const MAX_CONN = 100 // max_connections de PostgreSQL (valeur par défaut)
const CONNECT_MS = 15 // ouvrir une connexion : TCP, TLS, authentification (hypothèse de l'exercice)
const BOUNCER_POOL = 20
const MAX_P95 = 110

export const APPS = ['a1', 'a2', 'a3', 'a4']
const Y: Record<string, number> = { a1: -6, a2: -2, a3: 2, a4: 6 }

export function simulatePool(config: SimConfig): SimResult {
  const connect = config.settings.connect ?? 'per-request'
  const size = Number(config.settings.size ?? '20')
  const proxy = config.settings.proxy ?? 'none'
  const pooled = connect === 'pool'
  const bouncer = proxy === 'bouncer'

  // Connexions demandées côté application, puis côté base.
  const appConns = pooled ? INSTANCES * size : INSTANCES * PER_INSTANCE
  const dbConns = bouncer ? BOUNCER_POOL : appConns
  const refused = Math.max(0, dbConns - MAX_CONN) / dbConns
  // Une connexion du pool applicatif est gardée pendant toute la requête : il en faut une par requête en cours.
  const appWait = pooled && size < PER_INSTANCE
  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    // La file d'attente dans le pool trop petit grossit avec le temps.
    const queued = appWait ? Math.min(900, 60 * t) : 0
    const p95 = REQUEST_MS + (pooled ? 0 : CONNECT_MS) + queued
    const badges: SimFrame['badges'] = {
      db: { text: `${dbConns} connexions / ${MAX_CONN}`, status: refused ? 'hot' : 'ok' },
    }
    if (bouncer) badges.bouncer = { text: `${BOUNCER_POOL} connexions vers la base`, status: 'ok' }
    for (const a of APPS)
      badges[a] = appWait
        ? { text: `${size} connexions, ${PER_INSTANCE} requêtes : file d’attente`, status: 'hot' }
        : { text: pooled ? `pool de ${size}` : 'connexion à chaque requête', status: pooled ? 'ok' : 'warn' }
    frames.push({
      t,
      load: { db: Math.min(1.4, (bouncer ? DB_BUSY : Math.min(dbConns, MAX_CONN)) / 20), bouncer: bouncer ? 0.4 : 0 },
      down: [],
      hidden: bouncer ? [] : ['bouncer'],
      badges,
      metrics: { p95, refused: refused * 100, conns: Math.min(dbConns, MAX_CONN) },
    })
    if (k % 3 === 0)
      APPS.forEach((a, i) => {
        const at = t + i * 0.2
        const path = bouncer ? [a, 'bouncer', 'db'] : [a, 'db']
        if (!pooled) events.push({ t: at, path, kind: 'hs', dur: 1 })
        const fail = refused > 0 && (k + i) % 4 === 0
        events.push(
          fail
            ? { t: at + 0.4, path, kind: 'err', dur: 1.2, stopAt: 0.9 }
            : { t: at + (pooled ? 0 : 0.6), path: [...path, ...[...path].reverse().slice(1)], kind: 'req', dur: 1.6 },
        )
      })
    k++
  }

  const p95 = REQUEST_MS + (pooled ? 0 : CONNECT_MS) + (appWait ? 900 : 0)
  const checks = [
    {
      label: `Temps de réponse p95 ≤ ${MAX_P95} ms`,
      ok: p95 <= MAX_P95,
      detail: appWait
        ? `les requêtes attendent une connexion libre : ${size} pour ${PER_INSTANCE} requêtes en cours`
        : pooled
          ? `${p95} ms`
          : `${p95} ms : ${CONNECT_MS} ms pour ouvrir une connexion à chaque requête`,
    },
    {
      label: 'Aucune connexion refusée par la base',
      ok: refused === 0,
      detail: refused ? `${dbConns} connexions demandées pour ${MAX_CONN} autorisées` : `${dbConns} connexions ouvertes sur la base`,
    },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: poolInsight(connect, size, proxy, pass) }
}

function poolInsight(connect: string, size: number, proxy: string, pass: boolean) {
  if (pass)
    return 'Ça tient ! Chaque instance garde 20 connexions vers PgBouncer, qui n’en ouvre que 20 vers la base : une connexion serveur n’est prise que le temps d’une transaction de 8 ms. La base travaille avec peu de connexions, et personne n’attend.'
  if (connect === 'per-request')
    return 'Ouvrir une connexion à chaque requête coûte cher : handshake, authentification, et côté PostgreSQL un processus à démarrer. Garde des connexions ouvertes dans un pool.'
  if (size < PER_INSTANCE)
    return `Chaque instance a ${PER_INSTANCE} requêtes en cours, mais seulement ${size} connexions : une connexion du pool est gardée toute la requête, alors les autres attendent. Le pool de l’application doit couvrir ses requêtes simultanées.`
  if (proxy === 'none')
    return '20 instances × 20 connexions = 400 connexions, pour 100 autorisées par la base. Un pooler comme PgBouncer, en mode transaction, partage quelques connexions serveur entre toutes les instances.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

const edges = (config: SimConfig): IsoEdge[] => {
  const bouncer = config.settings.proxy === 'bouncer'
  const out: IsoEdge[] = APPS.map((a) =>
    bouncer
      ? { id: `e-${a}`, from: a, to: 'bouncer', via: [[0, Y[a]], [0, 0]] as [number, number][], arrow: 'both' as const }
      : { id: `e-${a}`, from: a, to: 'db', via: [[0, Y[a]], [0, 0]] as [number, number][], arrow: 'both' as const },
  )
  if (bouncer) out.push({ id: 'e-bouncer', from: 'bouncer', to: 'db', arrow: 'both' })
  out.push({ id: 'e-users', from: 'users', to: 'a2', via: [[-10, -2]], style: 'dashed', arrow: 'none' })
  return out
}

export const poolNodes = [
  { id: 'users', shape: 'laptop' as const, at: [-12, 2] as [number, number] },
  ...APPS.map((a, i) => ({ id: a, shape: 'block' as const, at: [-5, Y[a]] as [number, number], icon: Server, title: 'App', subtitle: `× 5 · ${['A', 'B', 'C', 'D'][i]}` })),
  { id: 'bouncer', shape: 'slab' as const, at: [3, 0] as [number, number], icon: Layers, title: 'PgBouncer' },
  { id: 'db', shape: 'cylinder' as const, at: [9, 0] as [number, number], icon: Database, title: 'PostgreSQL' },
]

export const pool: SandboxScenario = {
  id: 'pool',
  title: 'Construis-le : trop de connexions',
  situation: [
    'Au pic, **20 instances** de l’application reçoivent chacune 100 requêtes par seconde. Une requête dure **100 ms**, dont **8 ms** de transaction en base : chaque instance a donc ~10 requêtes en cours.',
    'La base PostgreSQL accepte au plus **100 connexions** (sa valeur par défaut). Dans l’exercice, ouvrir une connexion coûte **15 ms**.',
    'Choisis comment l’application obtient ses connexions, la taille de son pool, et s’il y a un pooler devant la base.',
  ],
  goal: `Temps de réponse p95 ≤ ${MAX_P95} ms, aucune connexion refusée.`,
  fixedNodes: poolNodes,
  labels: [{ id: 'l-users', node: 'users', text: '2 000 requêtes/s', icon: Laptop, dy: 80 }],
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'connect',
      label: 'Connexions',
      default: 'per-request',
      options: [
        { value: 'per-request', label: 'Une nouvelle à chaque requête' },
        { value: 'pool', label: 'Un pool dans chaque instance', hint: 'Un connection pool (pool de connexions) : des connexions gardées ouvertes et réutilisées.' },
      ],
    },
    {
      id: 'size',
      label: 'Taille du pool par instance',
      default: '20',
      options: [
        { value: '4', label: '4 connexions' },
        { value: '20', label: '20 connexions' },
      ],
    },
    {
      id: 'proxy',
      label: 'Devant la base',
      default: 'none',
      options: [
        { value: 'none', label: 'Rien' },
        { value: 'bouncer', label: 'PgBouncer, mode transaction', hint: 'max_client_conn relevé à 1 000 ; 20 connexions vers la base, partagées.' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'p95', label: 'Réponse p95', unit: 'ms', danger: (v) => v > MAX_P95 },
    { key: 'refused', label: 'Refusées', unit: '%', danger: (v) => v > 0 },
    { key: 'conns', label: 'Connexions base', unit: '' },
  ],
  simulate: simulatePool,
  speed: 1,
  hints: ['Combien de connexions la base voit-elle si chaque instance en garde 20 ?', 'Une connexion doit-elle rester prise pendant les 92 ms où la requête ne touche pas la base ?'],
}

import { Database, Laptop, Server } from 'lucide-react'
import type { IsoEdge } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const DURATION = 12
const DT = 0.25
const ROWS = 50_000_000 // commandes
const BY_CUSTOMER = 500 // req/s « les 20 dernières commandes du client X »
const BY_ID = 1000 // req/s « la commande 812 »
const WRITES = 300 // insertions / s
const WRITE_CAP = 1500 // mises à jour d'index / s que le disque encaisse

/** Latence de « WHERE customer_id = ? ORDER BY created_at DESC LIMIT 20 » selon l'index. */
const CUSTOMER_MS: Record<string, number> = {
  none: 4000, // parcours complet de 50 M de lignes
  customer: 25, // trouve les ~200 commandes du client, puis les trie
  customer_date: 2, // lit directement les 20 premières dans l'ordre
  date_customer: 4000, // la première colonne ne correspond pas : inutilisable
}

export function simulateIndex(config: SimConfig): SimResult {
  const idx = config.settings.idx ?? 'none'
  const extra = config.settings.extra === 'all'
  const ms = CUSTOMER_MS[idx] ?? 4000
  const indexes = 1 + (idx === 'none' ? 0 : 1) + (extra ? 6 : 0) // la clé primaire + les autres
  const writeLoad = (WRITES * indexes) / WRITE_CAP
  const writeMs = writeLoad > 1 ? 200 : 2 + indexes * 0.8
  // p95 sur toutes les lectures : 1/3 par client, 2/3 par id (clé primaire, 1 ms)
  const readP95 = BY_CUSTOMER / (BY_CUSTOMER + BY_ID) > 0.05 ? ms : 1
  const cpu = ms >= 1000 ? 1.4 : Math.min(1.4, 0.2 + ms / 100)

  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    frames.push({
      t,
      load: { db: Math.max(cpu, writeLoad) },
      down: [],
      badges: { db: { text: `${indexes} index`, status: writeLoad > 1 ? 'hot' : 'ok' } },
      metrics: { read: readP95, write: writeMs, idx: indexes },
    })
    if (k % 3 === 0) events.push({ t, path: ['users', 'app', 'db', 'app', 'users'], kind: ms > 20 ? 'err' : 'req', dur: ms > 20 ? 2.8 : 2 })
    else if (k % 3 === 1) events.push({ t, path: ['users', 'app', 'db', 'app', 'users'], kind: 'hit', dur: 1.8 })
    else events.push({ t, path: ['app', 'db'], kind: writeLoad > 1 ? 'err' : 'hs', dur: 1 })
    k++
  }

  const checks = [
    { label: 'Lecture p95 ≤ 20 ms', ok: readP95 <= 20, detail: readP95 >= 1000 ? `${(readP95 / 1000).toFixed(0)} s : full scan des ${ROWS / 1e6} M de lignes` : `p95 = ${readP95} ms` },
    { label: 'Écritures tenables', ok: writeLoad <= 0.8, detail: `${WRITES} insertions × ${indexes} index = ${WRITES * indexes} mises à jour/s (capacité ${WRITE_CAP})` },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: indexInsight(idx, extra, pass) }
}

function indexInsight(idx: string, extra: boolean, pass: boolean) {
  if (pass)
    return 'Ça tient ! L’index (customer_id, created_at) range les commandes de chaque client déjà triées par date : la base lit les 20 premières et s’arrête. Et un seul index de plus coûte peu à l’écriture.'
  if (idx === 'none') return 'Sans index, la base fait un full scan (parcours complet) des 50 millions de commandes pour trouver celles d’un client : plusieurs secondes par requête.'
  if (idx === 'date_customer')
    return 'L’ordre des colonnes compte. Un index (created_at, customer_id) est trié d’abord par date : les commandes d’un client sont éparpillées partout. La colonne filtrée par égalité vient en premier.'
  if (extra) return 'Chaque index se met à jour à chaque insertion. Avec 7 index, 300 insertions deviennent 2 100 écritures : le disque sature. N’indexe que ce que tes requêtes utilisent.'
  if (idx === 'customer')
    return 'L’index trouve les ~200 commandes du client, mais la base doit encore les trier par date à chaque requête. Ajoute la date dans l’index : les lignes sortent déjà dans l’ordre.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

const edges = (): IsoEdge[] => [
  { id: 'e-users-app', from: 'users', to: 'app', arrow: 'both' },
  { id: 'e-app-db', from: 'app', to: 'db', arrow: 'both' },
]

export const indexTuning: SandboxScenario = {
  id: 'index-tuning',
  title: 'Construis-le : l’historique des commandes',
  situation: [
    'La table `orders` contient **50 millions** de lignes. La page « Mes commandes » exécute **500 fois par seconde** : `WHERE customer_id = ? ORDER BY created_at DESC LIMIT 20`.',
    'On lit aussi **1 000 commandes/s par leur id** (la **primary key** (clé primaire), déjà indexée), et on en **insère 300/s**.',
    'Le disque encaisse **1 500 mises à jour d’index par seconde**. Choisis les index.',
  ],
  goal: 'Lecture p95 ≤ 20 ms, écritures ≤ 80 % de la capacité.',
  fixedNodes: [
    { id: 'users', shape: 'laptop', at: [-6, 2] },
    { id: 'app', shape: 'block', at: [0, 2], icon: Server, title: 'App' },
    { id: 'db', shape: 'cylinder', at: [6, 2], icon: Database, title: 'orders', subtitle: '50 M lignes', height: 1.9, size: 1.2 },
  ],
  labels: [{ id: 'l-users', node: 'users', text: 'Mes commandes', icon: Laptop, dy: 88 }],
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'idx',
      label: 'Index pour « Mes commandes »',
      default: 'none',
      options: [
        { value: 'none', label: 'Aucun' },
        { value: 'customer', label: '(customer_id)' },
        { value: 'customer_date', label: '(customer_id, created_at)' },
        { value: 'date_customer', label: '(created_at, customer_id)' },
      ],
    },
    {
      id: 'extra',
      label: 'Autres index',
      default: 'none',
      options: [
        { value: 'none', label: 'Aucun' },
        { value: 'all', label: 'Un index sur chaque colonne (6)', hint: '« Au cas où. »' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'read', label: 'Lecture p95', unit: 'ms', danger: (v) => v > 20 },
    { key: 'write', label: 'Insertion', unit: 'ms', danger: (v) => v > 50 },
    { key: 'idx', label: 'Index', unit: '' },
  ],
  simulate: simulateIndex,
  speed: 1,
  hints: ['Dans un annuaire trié par (nom, prénom), peut-on trouver vite tous les « Julie » ?', 'Que coûte un index à chaque INSERT ?'],
}

import { Database, Laptop, Search, Server, Workflow } from 'lucide-react'
import type { IsoEdge } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const DURATION = 14
const DT = 0.25
const CRASH_AT = 7 // l'API plante entre l'écriture en base et l'écriture dans l'index
const P95: Record<string, number> = { like: 2400, dbfts: 60, engine: 18 }
const DB_LOAD: Record<string, number> = { like: 1.6, dbfts: 1.3, engine: 0.35 }
const MAX_P95 = 100
const MAX_DB = 0.7

export function simulateSearch(config: SimConfig): SimResult {
  const method = config.settings.method ?? 'like'
  const sync = config.settings.sync ?? 'dual'
  const analyzer = config.settings.analyzer ?? 'exact'
  const engine = method === 'engine'

  const p95 = P95[method] ?? 2400
  const dbLoad = DB_LOAD[method] ?? 1.6
  // « velo electrique » ne trouve « Vélos électriques » qu'après normalisation (minuscules, accents, pluriels).
  const found = analyzer === 'normalized' ? 100 : 31
  const lost = engine && sync === 'dual' ? 1200 : 0

  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const badges: SimFrame['badges'] = {}
    if (dbLoad > 1) badges.db = { text: method === 'like' ? 'lit 20 M de lignes' : 'recherche + commandes', status: 'hot' }
    if (engine && t >= CRASH_AT) badges.es = lost ? { text: `${lost} produits manquants`, status: 'hot' } : { text: 'à jour', status: 'ok' }
    if (engine && Math.abs(t - CRASH_AT) < 1) badges.api = { text: 'plantage', status: 'hot' }
    frames.push({
      t,
      load: { db: dbLoad, ...(engine ? { es: 0.5 } : {}) },
      down: [],
      hidden: engine ? (sync === 'cdc' ? [] : ['cdc']) : ['es', 'cdc'],
      badges,
      metrics: { p95, found, lost: t >= CRASH_AT ? lost : 0 },
    })
    if (k % 2 === 0) {
      if (engine) events.push({ t, path: ['users', 'api', 'es', 'api', 'users'], kind: analyzer === 'normalized' ? 'hit' : 'req', dur: 1.8 })
      else events.push({ t, path: ['users', 'api', 'db', 'api', 'users'], kind: p95 > MAX_P95 ? 'err' : 'req', dur: p95 > MAX_P95 ? 3 : 2 })
    } else if (k % 4 === 1) {
      events.push({ t, path: ['api', 'db'], kind: 'req', dur: 0.9 })
      if (engine && sync === 'cdc') events.push({ t: t + 0.9, path: ['db', 'cdc', 'es'], kind: 'hs', dur: 1.4 })
      if (engine && sync === 'dual') events.push({ t: t + 0.3, path: ['api', 'es'], kind: Math.abs(t - CRASH_AT) < 1 ? 'err' : 'hs', dur: 0.9, stopAt: Math.abs(t - CRASH_AT) < 1 ? 0.4 : undefined })
    }
    k++
  }

  const checks = [
    { label: `Recherche p95 ≤ ${MAX_P95} ms`, ok: p95 <= MAX_P95, detail: `p95 = ${p95.toLocaleString('fr-FR')} ms` },
    { label: 'Base principale ≤ 70 % de charge', ok: dbLoad <= MAX_DB, detail: `${Math.round(dbLoad * 100)} %` },
    { label: '« velo electrique » trouve les vélos électriques', ok: found === 100, detail: found === 100 ? 'tous les résultats attendus' : `${found} % des produits attendus seulement` },
    { label: 'Index complet après un plantage', ok: engine && lost === 0, detail: !engine ? 'pas d’index séparé' : lost ? `${lost} produits jamais indexés` : 'le CDC rattrape tout' },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: searchInsight(method, sync, analyzer, pass) }
}

function searchInsight(method: string, sync: string, analyzer: string, pass: boolean) {
  if (pass)
    return 'Ça tient ! Le search engine répond en quelques millisecondes grâce à son inverted index (index inversé), sans toucher la base des commandes. Les mots sont normalisés à l’indexation comme à la recherche, et le change data capture (CDC) de la base garantit qu’aucun produit n’est oublié.'
  if (method === 'like') return '`LIKE \'%velo%\'` ne peut pas utiliser un index B-tree classique : la base lit les 20 millions de produits à chaque recherche.'
  if (method === 'dbfts')
    return 'La full-text search de la base est rapide, mais 3 000 recherches par seconde sur la base principale font monter sa charge au-dessus de 100 % : les commandes ralentissent. Déporte la recherche sur un search engine dédié.'
  if (analyzer === 'exact')
    return '« velo electrique » ne correspond pas à « Vélos électriques » : majuscule, accents, pluriel. L’analyzer doit normaliser les mots (minuscules, sans accents, racine) à l’indexation et à la recherche.'
  if (sync === 'dual')
    return 'L’API écrit en base puis dans l’index : si elle plante entre les deux, le produit n’est jamais indexé. Fais suivre l’index par le change data capture (CDC) de la base, qui reprend là où il s’était arrêté.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

const edges = (config: SimConfig): IsoEdge[] => {
  const list: IsoEdge[] = [
    { id: 'e-users', from: 'users', to: 'api', arrow: 'both' },
    { id: 'e-db', from: 'api', to: 'db', arrow: 'both' },
  ]
  if (config.settings.method === 'engine') {
    list.push({ id: 'e-es', from: 'api', to: 'es', arrow: 'both' })
    if (config.settings.sync === 'cdc') list.push({ id: 'e-cdc', from: 'db', to: 'cdc', style: 'dashed', arrow: 'end' }, { id: 'e-cdc-es', from: 'cdc', to: 'es', style: 'dashed', arrow: 'end' })
  }
  return list
}

export const searchNodes = [
  { id: 'users', shape: 'laptop' as const, at: [-9, 1] as [number, number] },
  { id: 'api', shape: 'block' as const, at: [-3, 1] as [number, number], icon: Server, title: 'API' },
  { id: 'db', shape: 'cylinder' as const, at: [4, 6] as [number, number], icon: Database, title: 'Produits', subtitle: '20 M' },
  { id: 'es', shape: 'cylinder' as const, at: [4, -5] as [number, number], icon: Search, title: 'Search engine (moteur de recherche)' },
  { id: 'cdc', shape: 'slab' as const, at: [9, 0.5] as [number, number], icon: Workflow, title: 'CDC (capture de changements)', size: 0.9 },
]

export const searchSim: SandboxScenario = {
  id: 'search',
  title: 'Construis-le : la barre de recherche',
  situation: [
    'Le catalogue compte **20 millions** de produits. La barre de recherche reçoit **3 000 requêtes par seconde**, en plus des commandes sur la même base.',
    'Les clients tapent vite et sans accents : « velo electrique ». À t = 7 s, l’API **plante** pendant qu’elle enregistre de nouveaux produits.',
    'Choisis comment chercher, comment analyser les mots, et comment garder l’index à jour.',
  ],
  goal: 'Rapide, sans surcharger la base, des résultats pertinents, un index complet.',
  fixedNodes: searchNodes,
  labels: [{ id: 'l-users', node: 'users', text: '« velo electrique »', icon: Laptop, dy: 88 }],
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'method',
      label: 'Chercher',
      default: 'like',
      options: [
        { value: 'like', label: 'LIKE \'%mot%\' en SQL' },
        { value: 'dbfts', label: 'Full-text search de la base', hint: 'Index full-text (plein texte) sur la base principale.' },
        { value: 'engine', label: 'Search engine (moteur de recherche) dédié', hint: 'Elasticsearch, OpenSearch…' },
      ],
    },
    {
      id: 'analyzer',
      label: 'Analyse des mots',
      default: 'exact',
      options: [
        { value: 'exact', label: 'Mots tels quels' },
        { value: 'normalized', label: 'Normalisés', hint: 'Minuscules, sans accents, stemming (racine des mots).' },
      ],
    },
    {
      id: 'sync',
      label: 'Mettre l’index à jour',
      default: 'dual',
      options: [
        { value: 'dual', label: 'L’API écrit dans les deux (dual write)' },
        { value: 'cdc', label: 'Suivre les changements de la base', hint: 'Change data capture (CDC).' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'p95', label: 'Recherche p95', unit: 'ms', danger: (v) => v > MAX_P95 },
    { key: 'found', label: 'Résultats trouvés', unit: '%', danger: (v) => v < 100 },
    { key: 'lost', label: 'Produits non indexés', unit: '', danger: (v) => v > 0 },
  ],
  simulate: simulateSearch,
  speed: 1,
  hints: ['Un index B-tree peut-il servir à trouver un mot au milieu d’un texte ?', 'Si l’API plante entre deux écritures, laquelle est perdue ?'],
}

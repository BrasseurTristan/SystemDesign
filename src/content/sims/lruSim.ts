import { Box, Database, Laptop, List, Search, Zap } from 'lucide-react'
import type { IsoEdge, IsoNode } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'
import { rng, zipfSampler } from '../../exercises/sandbox/rng'

// Hypothèses de l'exercice : un cache de 50 résultats de recherche, 2 000 requêtes sur 500 requêtes possibles (loi de Zipf).
const CAPACITY = 50
const OPS = 2_000
const QUERIES = 500
const MAX_STEPS = 5 // opérations élémentaires au pire pour un get ou un set
const DURATION = 16
const DT = 0.25

const fr = (v: number, d = 0) => v.toFixed(d).replace('.', ',')

export function lruTrace(): number[] {
  const rand = rng(7)
  const pick = zipfSampler(QUERIES, 1, rand)
  return Array.from({ length: OPS }, pick)
}

export interface LruRun {
  hits: number
  evictions: number
  /** Évictions qui n'ont pas retiré l'entrée la moins récemment utilisée. */
  wrong: number
  maxSteps: number
  avgSteps: number
  trace: { hits: number; wrong: number; maxSteps: number; size: number }[]
}

/**
 * structure : 'list' (liste seule), 'dict' (dict seul, horodatage), 'dictlist' (dict + liste doublement chaînée)
 * evict : 'tail' (la queue, la moins récente) ou 'head' (la tête, la plus récente)
 * touch : 'move' (get remet l'entrée en tête) ou 'set' (seul set la remet en tête)
 */
export function runLru(structure: string, evict: string, touch: string): LruRun {
  // order[0] = tête (la plus récente selon le cache), order[n-1] = queue.
  const order: number[] = []
  const lastUse = new Map<number, number>() // vraie date du dernier accès (get ou set)
  let hits = 0
  let evictions = 0
  let wrong = 0
  let maxSteps = 0
  let total = 0
  const trace: LruRun['trace'] = []

  const count = (s: number) => {
    maxSteps = Math.max(maxSteps, s)
    total += s
  }

  lruTrace().forEach((q, t) => {
    // get(query)
    const pos = order.indexOf(q)
    let steps = structure === 'list' ? (pos >= 0 ? pos + 1 : order.length + 1) : 1
    if (pos >= 0) {
      hits++
      lastUse.set(q, t)
      if (touch === 'move') {
        order.splice(pos, 1)
        order.unshift(q)
        steps += structure === 'dictlist' ? 2 : 1
      }
      count(steps)
    } else {
      count(steps)
      // miss : on interroge le service de recherche, puis set(results, query)
      let s = structure === 'list' ? order.length + 1 : 1
      if (order.length === CAPACITY) {
        const victim = evict === 'tail' ? order.pop()! : order.shift()!
        evictions++
        let lru = victim
        for (const k of order) if (lastUse.get(k)! < lastUse.get(lru)!) lru = k
        if (lru !== victim) wrong++
        lastUse.delete(victim)
        s += structure === 'dict' ? CAPACITY : 2
      }
      order.unshift(q)
      lastUse.set(q, t)
      s += 1
      count(s)
    }
    trace.push({ hits, wrong, maxSteps, size: order.length })
  })

  return { hits, evictions, wrong, maxSteps, avgSteps: total / (OPS + (OPS - hits)), trace }
}

export function simulateLru(config: SimConfig): SimResult {
  const structure = config.settings.structure ?? 'list'
  const evict = config.settings.evict ?? 'head'
  const touch = config.settings.touch ?? 'set'
  const run = runLru(structure, evict, touch)
  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  const hidden = structure === 'list' ? ['lookup'] : structure === 'dict' ? ['list', 'head', 'tail'] : []
  const store = structure === 'dict' ? 'lookup' : 'list'
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const i = Math.min(OPS - 1, Math.floor((t / DURATION) * OPS))
    const s = run.trace[i]
    const ratio = s.hits / (i + 1)
    const badges: SimFrame['badges'] = {
      cache: { text: `${s.size}/${CAPACITY} · hit ${fr(ratio * 100)} %`, status: s.wrong ? 'warn' : 'ok' },
    }
    if (s.wrong) badges[structure === 'dict' ? 'lookup' : evict === 'tail' ? 'tail' : 'head'] = { text: `${s.wrong} mauvaises évictions`, status: 'hot' }
    if (s.maxSteps > MAX_STEPS) badges[store] = { text: `jusqu’à ${s.maxSteps} étapes`, status: 'hot' }
    frames.push({
      t,
      load: { cache: Math.min(1.2, s.size / CAPACITY), [store]: Math.min(1.5, s.maxSteps / (MAX_STEPS * 2)) },
      down: [],
      hidden,
      badges,
      metrics: { hit: ratio * 100, steps: s.maxSteps, wrong: s.wrong },
    })
    if (k % 2 === 0) {
      const via = structure === 'dict' ? ['cache', 'lookup', 'cache'] : structure === 'list' ? ['cache', 'list', 'cache'] : ['cache', 'lookup', 'head', 'cache']
      if (k % 6 === 4) {
        events.push({ t, path: ['client', ...via, 'search', 'cache'], kind: 'req', dur: 1.8 })
        const out = structure === 'dict' ? 'lookup' : evict === 'tail' ? 'tail' : 'head'
        events.push({ t: t + 1.6, path: ['cache', out], kind: s.wrong ? 'err' : 'hs', dur: 0.7 })
      } else events.push({ t, path: ['client', ...via, 'client'], kind: 'hit', dur: 1.6 })
    }
    k++
  }

  const checks = [
    {
      label: 'Chaque éviction retire l’entrée la moins récemment utilisée',
      ok: run.wrong === 0,
      detail: run.wrong ? `${run.wrong} évictions sur ${run.evictions} ont retiré une autre entrée` : `${run.evictions} évictions, toutes conformes à LRU`,
    },
    {
      label: `get et set en O(1) : ≤ ${MAX_STEPS} étapes au pire`,
      ok: run.maxSteps <= MAX_STEPS,
      detail: `jusqu’à ${run.maxSteps} étapes pour une opération, ${fr(run.avgSteps, 1)} en moyenne`,
    },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: lruInsight(structure, evict, touch, run, pass) }
}

function lruInsight(structure: string, evict: string, touch: string, run: LruRun, pass: boolean) {
  if (pass)
    return `Ça tient ! Le dict trouve le nœud d’une requête en une étape, la liste doublement chaînée le décroche et le remet en tête sans rien parcourir, et la queue est toujours l’entrée la moins récente. Hit ratio : ${fr((run.hits / OPS) * 100)} %.`
  if (evict === 'head')
    return 'La tête de la liste, c’est l’entrée qu’on vient de toucher : l’évincer, c’est jeter la plus récente, l’inverse de LRU. Les requêtes populaires sortent du cache à chaque miss. On évince la queue.'
  if (touch === 'set')
    return `Si \`get\` ne remet pas l’entrée en tête, l’ordre de la liste est l’ordre d’insertion : le cache devient un FIFO. Une requête lue sans arrêt depuis son insertion est évincée quand même (${run.wrong} fois ici). Un accès en lecture compte comme une utilisation.`
  if (structure === 'list')
    return `L’ordre est juste, mais une liste seule doit être parcourue pour trouver une requête : jusqu’à ${run.maxSteps} étapes avec ${CAPACITY} entrées. C’est O(n). Ajoute un dict qui pointe vers chaque nœud.`
  if (structure === 'dict')
    return `Le dict trouve une requête en O(1), mais pour savoir laquelle est la plus ancienne il faut comparer les ${CAPACITY} dates à chaque éviction : O(n). La liste doublement chaînée garde cet ordre à jour, et la plus ancienne est toujours en queue.`
  return 'Presque ! Regarde la vérification qui échoue.'
}

export const lruNodes: IsoNode[] = [
  { id: 'client', shape: 'laptop', at: [-11, 1] },
  { id: 'cache', shape: 'block', at: [-4.5, 1], icon: Zap, title: 'Cache', subtitle: 'MAX_SIZE · size' },
  { id: 'lookup', shape: 'block', at: [1.5, -4], icon: Search, title: 'Lookup (dict)', subtitle: 'query → Node', size: 1, height: 0.9 },
  { id: 'list', shape: 'block', at: [1.5, 5], icon: List, title: 'LinkedList (liste chaînée)', subtitle: 'head · tail', size: 1, height: 0.9 },
  { id: 'head', shape: 'block', at: [7.5, -1], icon: Box, title: 'Node', subtitle: 'tête · récent', size: 0.8, height: 0.7 },
  { id: 'tail', shape: 'block', at: [7.5, 5], icon: Box, title: 'Node', subtitle: 'queue · ancien', size: 0.8, height: 0.7 },
  { id: 'search', shape: 'cylinder', at: [-4.5, -5.5], icon: Database, title: 'Search service (recherche)', subtitle: 'en cas de miss', size: 1 },
]

export const lruEdges: IsoEdge[] = [
  { id: 'e-client-cache', from: 'client', to: 'cache', arrow: 'both' },
  { id: 'e-cache-lookup', from: 'cache', to: 'lookup', arrow: 'end' },
  { id: 'e-cache-list', from: 'cache', to: 'list', arrow: 'end' },
  { id: 'e-lookup-head', from: 'lookup', to: 'head', arrow: 'end' },
  { id: 'e-list-head', from: 'list', to: 'head', arrow: 'end' },
  { id: 'e-list-tail', from: 'list', to: 'tail', arrow: 'end' },
  { id: 'e-head-tail', from: 'head', to: 'tail', arrow: 'both', style: 'dashed' },
  { id: 'e-cache-search', from: 'cache', to: 'search', arrow: 'both', style: 'dashed' },
]

export const lruSim: SandboxScenario = {
  id: 'ood-lru-cache',
  title: 'Construis-le : un LRU cache',
  situation: [
    'Dans l’exercice, ton `Cache` garde **50 résultats** de requêtes web. Il reçoit **2 000 requêtes** tirées parmi 500, quelques-unes très populaires. Sur un miss, on interroge le service de recherche puis on appelle `set`.',
    'Le cache doit être un vrai **LRU** (Least Recently Used, le moins récemment utilisé) : plein, il retire l’entrée touchée il y a le plus longtemps. Et `get` comme `set` doivent rester en **O(1)**.',
  ],
  goal: `Zéro mauvaise éviction, et ≤ ${MAX_STEPS} étapes au pire pour chaque get et chaque set.`,
  fixedNodes: lruNodes,
  labels: [{ id: 'l-client', node: 'client', text: 'get(query) · set(results, query)', icon: Laptop, tone: 'code', dy: 88 }],
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'structure',
      label: 'Structure de données',
      default: 'list',
      options: [
        { value: 'list', label: 'Liste seule, dans l’ordre d’usage', hint: 'L’ordre est là, mais pour trouver une requête ?' },
        { value: 'dict', label: 'Dict seul, avec la date du dernier accès', hint: 'Recherche directe par requête.' },
        { value: 'dictlist', label: 'Dict + doubly linked list (liste doublement chaînée)', hint: 'Le dict pointe vers les nœuds de la liste.' },
      ],
    },
    {
      id: 'evict',
      label: 'Cache plein : on évince',
      default: 'head',
      options: [
        { value: 'head', label: 'La tête de la liste', hint: 'Là où arrivent les entrées touchées.' },
        { value: 'tail', label: 'La queue de la liste', hint: 'Là où finissent les entrées oubliées.' },
      ],
    },
    {
      id: 'touch',
      label: 'Qui remet une entrée en tête',
      default: 'set',
      options: [
        { value: 'set', label: 'Seulement set', hint: 'get ne modifie rien : une lecture pure.' },
        { value: 'move', label: 'get et set', hint: 'move_to_front à chaque accès.' },
      ],
    },
  ],
  edges: (config: SimConfig) => {
    const s = config.settings.structure ?? 'list'
    if (s === 'dict') return lruEdges.filter((e) => ['e-client-cache', 'e-cache-lookup', 'e-cache-search'].includes(e.id))
    if (s === 'list') return lruEdges.filter((e) => !['e-cache-lookup', 'e-lookup-head'].includes(e.id))
    return lruEdges
  },
  metrics: [
    { key: 'hit', label: 'Hit ratio', unit: '%' },
    { key: 'steps', label: 'Étapes au pire', unit: '', danger: (v) => v > MAX_STEPS },
    { key: 'wrong', label: 'Mauvaises évictions', unit: '', danger: (v) => v > 0 },
  ],
  simulate: simulateLru,
  speed: 1,
  hints: [
    'Une requête lue 100 fois depuis son insertion est-elle « récemment utilisée » ?',
    'Trouver un nœud, le décrocher, trouver le plus ancien : quelle structure fait chacune de ces trois choses en O(1) ?',
  ],
}

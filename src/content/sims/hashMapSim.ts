import { Hash, Laptop, List, Table } from 'lucide-react'
import type { IsoEdge, IsoNode } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'
import { rng } from '../../exercises/sandbox/rng'

// Hypothèses de l'exercice : 200 clés entières tirées au hasard (graine fixe), une table qui démarre à 8 buckets.
const N = 200
const START_SIZE = 8
const MAX_LOAD = 2 / 3 // le seuil de CPython (USABLE_FRACTION)
const MAX_COMPARES = 2 // comparaisons moyennes par get
const MAX_COST = 1_500 // opérations élémentaires pour les 200 set (comparaisons + déplacements de rehash)
const DURATION = 16
const DT = 0.25

const fr = (v: number, d = 0) => v.toFixed(d).replace('.', ',')

export function hashKeys(): number[] {
  const rand = rng(42)
  const keys = new Set<number>()
  while (keys.size < N) keys.add(Math.floor(rand() * 100_000))
  return [...keys]
}

interface Item {
  key: number
  value: number
}

export interface HashRun {
  lost: number
  avgCompares: number
  setCost: number
  finalSize: number
  maxChain: number
  /** Après chaque set : load factor, coût cumulé, plus longue chaîne, taille. */
  trace: { load: number; cost: number; chain: number; size: number; lost: number }[]
}

export function runHashMap(collision: string, resize: string): HashRun {
  let size = START_SIZE
  let table: Item[][] = Array.from({ length: size }, () => [])
  let count = 0
  let cost = 0
  const trace: HashRun['trace'] = []
  const keys = hashKeys()

  const insert = (t: Item[][], item: Item, s: number) => {
    const bucket = t[item.key % s]
    if (collision === 'overwrite') {
      cost += 1
      if (bucket.length && bucket[0].key !== item.key) {
        bucket[0] = item // une case par bucket : l'ancienne clé est perdue
        return 'replaced'
      }
      if (bucket.length) {
        bucket[0].value = item.value
        return 'updated'
      }
      bucket.push(item)
      return 'added'
    }
    for (const it of bucket) {
      cost += 1
      if (it.key === item.key) {
        it.value = item.value
        return 'updated'
      }
    }
    cost += 1
    bucket.push(item)
    return 'added'
  }

  const rehash = (newSize: number) => {
    const next: Item[][] = Array.from({ length: newSize }, () => [])
    let kept = 0
    for (const b of table)
      for (const it of b) {
        cost += 1 // un déplacement
        const r = insert(next, it, newSize)
        if (r === 'added') kept++
      }
    table = next
    size = newSize
    count = kept
  }

  keys.forEach((key, i) => {
    const r = insert(table, { key, value: i }, size)
    if (r === 'added') count++
    if (resize === 'loadfactor' && count / size > MAX_LOAD) rehash(size * 2)
    if (resize === 'plusone') rehash(size + 1)
    const stored = table.reduce((s, b) => s + b.length, 0)
    trace.push({
      load: stored / size,
      cost,
      chain: Math.max(...table.map((b) => b.length)),
      size,
      lost: i + 1 - stored,
    })
  })

  // Lecture des 200 clés.
  let compares = 0
  let lost = 0
  keys.forEach((key, i) => {
    const bucket = table[key % size]
    let found = false
    for (const it of bucket) {
      compares += 1
      if (it.key === key) {
        found = it.value === i
        break
      }
    }
    if (!bucket.length) compares += 1
    if (!found) lost++
  })

  return {
    lost,
    avgCompares: compares / N,
    setCost: cost,
    finalSize: size,
    maxChain: Math.max(...table.map((b) => b.length)),
    trace,
  }
}

const BUCKETS = ['b0', 'b1', 'b2', 'b3']

export function simulateHashMap(config: SimConfig): SimResult {
  const collision = config.settings.collision ?? 'overwrite'
  const resize = config.settings.resize ?? 'none'
  const run = runHashMap(collision, resize)
  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  const half = DURATION / 2
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const writing = t < half
    const idx = writing ? Math.min(N - 1, Math.floor((t / half) * N)) : N - 1
    const s = run.trace[idx]
    const chainLoad = Math.min(1.5, s.chain / 8)
    const load: Record<string, number> = { table: Math.min(1.5, s.load) }
    BUCKETS.forEach((b, j) => (load[b] = Math.max(0, chainLoad - j * 0.15)))
    const badges: SimFrame['badges'] = {
      table: { text: `${s.size} buckets · load ${fr(s.load, 2)}`, status: s.load > 1 ? 'hot' : 'ok' },
    }
    if (s.lost > 0) badges.b0 = { text: `${s.lost} clés écrasées`, status: 'hot' }
    else if (s.chain > 4) badges.b0 = { text: `chaîne de ${s.chain}`, status: 'warn' }
    if (!writing) badges.client = { text: 'get(key) × 200', status: 'ok' }
    frames.push({
      t,
      load,
      down: [],
      badges,
      metrics: {
        load: s.load,
        compares: writing ? 0 : run.avgCompares,
        cost: s.cost,
        lost: writing ? s.lost : run.lost,
      },
    })
    if (k % 2 === 0) {
      const b = BUCKETS[k % 8 === 0 ? 0 : (k / 2) % 4]
      const bad = run.lost > 0 && b === 'b0'
      events.push({ t, path: ['client', 'table', 'hash', 'table', b], kind: writing ? 'hs' : 'req', dur: 1.4 })
      if (!writing) events.push({ t: t + 1.3, path: [b, 'table', 'client'], kind: bad ? 'err' : 'res', dur: 1 })
    }
    k++
  }

  const checks = [
    {
      label: 'get retrouve les 200 clés',
      ok: run.lost === 0,
      detail: run.lost ? `${run.lost} clés introuvables ou avec la valeur d’une autre` : 'chaque get renvoie la bonne valeur',
    },
    {
      label: `≤ ${MAX_COMPARES} comparaisons en moyenne par get`,
      ok: run.avgCompares <= MAX_COMPARES,
      detail: `${fr(run.avgCompares, 1)} comparaisons par get, chaîne la plus longue : ${run.maxChain}`,
    },
    {
      label: `Les 200 set coûtent ≤ ${fr(MAX_COST)} opérations`,
      ok: run.setCost <= MAX_COST,
      detail: `${fr(run.setCost)} opérations (comparaisons et déplacements de rehash)`,
    },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: hashInsight(collision, resize, run, pass) }
}

function hashInsight(collision: string, resize: string, run: HashRun, pass: boolean) {
  if (pass)
    return `Ça tient ! Le chaînage garde toutes les clés qui tombent dans le même bucket, et doubler la table dès que le load factor dépasse 2/3 garde les chaînes courtes : ${fr(run.avgCompares, 1)} comparaison par get. Chaque doublement déplace toutes les clés, mais il arrive de plus en plus rarement : le coût est amorti.`
  if (collision === 'overwrite')
    return `Deux clés différentes peuvent donner le même \`key % size\` : c’est une collision. Avec une seule case par bucket, la seconde écrase la première, et ${run.lost} clés disparaissent. Range une liste d’items dans chaque bucket et compare les clés : c’est le chaînage.`
  if (resize === 'none')
    return `Avec 8 buckets pour 200 clés, le load factor monte à 25 : chaque bucket porte une chaîne d’environ 25 items, et un get en compare ${fr(run.avgCompares, 1)} en moyenne. Le O(1) promis devient un parcours de liste. Il faut agrandir la table quand elle se remplit.`
  if (resize === 'plusone')
    return `Les chaînes restent courtes, mais ajouter un seul bucket à chaque insertion oblige à re-hacher toute la table à chaque set : ${fr(run.setCost)} opérations. En doublant la taille, chaque rehash coûte cher mais arrive deux fois moins souvent : le coût total reste proportionnel au nombre de clés.`
  return 'Presque ! Regarde la vérification qui échoue.'
}

export const hashNodes: IsoNode[] = [
  { id: 'client', shape: 'laptop', at: [-10, 1] },
  { id: 'table', shape: 'block', at: [-3.5, 1], icon: Table, title: 'HashTable', subtitle: 'size · table[]' },
  { id: 'hash', shape: 'block', at: [-3.5, -5], icon: Hash, title: 'Hash function (fonction de hachage)', subtitle: 'key % size', size: 1, height: 0.8 },
  { id: 'b0', shape: 'slab', at: [3.5, -4.5], icon: List, title: 'Bucket 0', subtitle: 'list[Item]', size: 1 },
  { id: 'b1', shape: 'slab', at: [3.5, -1], icon: List, title: 'Bucket 1', subtitle: 'list[Item]', size: 1 },
  { id: 'b2', shape: 'slab', at: [3.5, 2.5], icon: List, title: 'Bucket 2', subtitle: 'list[Item]', size: 1 },
  { id: 'b3', shape: 'slab', at: [3.5, 6], icon: List, title: 'Bucket 3', subtitle: 'list[Item]', size: 1 },
]

export const hashEdges: IsoEdge[] = [
  { id: 'e-client-table', from: 'client', to: 'table', arrow: 'both' },
  { id: 'e-table-hash', from: 'table', to: 'hash', arrow: 'both' },
  ...BUCKETS.map((b) => ({ id: `e-table-${b}`, from: 'table', to: b, arrow: 'none' as const })),
]

export const hashMapSim: SandboxScenario = {
  id: 'ood-hash-map',
  title: 'Construis-le : une hash map',
  situation: [
    'Dans l’exercice, ta `HashTable` démarre avec **8 buckets** et reçoit **200 clés entières** tirées au hasard, puis un `get` pour chacune. La **hash function** (fonction de hachage) est celle du Primer : `key % size`.',
    'Choisis comment un bucket gère les **collisions**, et quand la table grandit. On compte les comparaisons de clés et les déplacements d’items.',
  ],
  goal: `Retrouver les 200 clés, avec ≤ ${MAX_COMPARES} comparaisons par get en moyenne et ≤ ${fr(MAX_COST)} opérations pour les set.`,
  fixedNodes: hashNodes,
  labels: [{ id: 'l-client', node: 'client', text: 'set(key, value)', icon: Laptop, tone: 'code', dy: 88 }],
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'collision',
      label: 'Contenu d’un bucket',
      default: 'overwrite',
      options: [
        { value: 'overwrite', label: 'Une seule case : la dernière clé arrivée', hint: 'Simple et rapide : un accès direct.' },
        { value: 'chain', label: 'Une liste d’Item(key, value) : chaining (chaînage)', hint: 'On compare les clés dans la liste.' },
      ],
    },
    {
      id: 'resize',
      label: 'Agrandir la table',
      default: 'none',
      options: [
        { value: 'none', label: 'Jamais : 8 buckets', hint: 'Comme le Primer, qui ignore le load factor.' },
        { value: 'plusone', label: 'Un bucket de plus à chaque insertion', hint: 'Le load factor ne dépasse jamais 1.' },
        { value: 'loadfactor', label: 'Doubler quand le load factor dépasse 2/3', hint: 'Le seuil de CPython.' },
      ],
    },
  ],
  edges: () => hashEdges,
  metrics: [
    { key: 'load', label: 'Load factor', unit: '' },
    { key: 'compares', label: 'Comparaisons par get', unit: '', danger: (v) => v > MAX_COMPARES },
    { key: 'cost', label: 'Coût des set', unit: 'op', danger: (v) => v > MAX_COST },
    { key: 'lost', label: 'Clés perdues', unit: '', danger: (v) => v > 0 },
  ],
  simulate: simulateHashMap,
  speed: 1,
  hints: ['Que devient la clé 13 si la clé 21 tombe dans le même bucket d’une table de 8 ?', 'Re-hacher toute la table, c’est cher : combien de fois le fais-tu ?'],
}

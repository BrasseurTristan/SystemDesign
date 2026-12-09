import { Database, Laptop, Route } from 'lucide-react'
import type { IsoEdge } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const OPS = 2000 // opérations / s
const READ_SHARE = 0.8 // « les messages de l'utilisateur X »
const CAP = 800 // opérations / s par shard
const DURATION = 16

export const SHARDS = ['s1', 's2', 's3', 's4']
const Y: Record<string, number> = { s1: -5.4, s2: -1.8, s3: 1.8, s4: 5.4 }

/** Part du trafic reçue par chaque shard, et part des requêtes qui touchent plusieurs shards. */
export function distribution(key: string, n: number): { shares: number[]; multi: number; labels: string[] } {
  if (key === 'date') {
    // Les messages récents sont presque tous sur le dernier shard.
    const shares = Array.from({ length: n }, (_, i) => (i === n - 1 ? 0.9 : 0.1 / Math.max(1, n - 1)))
    if (n === 1) shares[0] = 1
    const labels = Array.from({ length: n }, (_, i) => (i === n - 1 ? 'ce mois-ci' : `il y a ${n - 1 - i} mois`))
    return { shares, multi: 0.3, labels }
  }
  if (key === 'country') {
    const pays = [
      { name: 'FR', w: 0.55 },
      { name: 'BE', w: 0.2 },
      { name: 'CA', w: 0.15 },
      { name: 'CH', w: 0.1 },
    ]
    const shares = new Array(n).fill(0)
    const labels: string[][] = Array.from({ length: n }, () => [])
    pays.forEach((p, i) => {
      shares[i % n] += p.w
      labels[i % n].push(p.name)
    })
    return { shares, multi: 0, labels: labels.map((l) => l.join(' + ')) }
  }
  if (key === 'msg') {
    // Écritures réparties, mais chaque lecture interroge tous les shards.
    const share = (1 - READ_SHARE) / n + READ_SHARE
    return { shares: new Array(n).fill(share), multi: n > 1 ? READ_SHARE : 0, labels: new Array(n).fill('hash(msg) % ' + n) }
  }
  // hash(user_id) : réparti, et tous les messages d'un utilisateur au même endroit.
  return { shares: new Array(n).fill(1 / n), multi: 0, labels: Array.from({ length: n }, (_, i) => `hash % ${n} = ${i}`) }
}

export function simulateSharding(config: SimConfig): SimResult {
  const shards = SHARDS.filter((s) => config.placed[s] === 'shard')
  const n = shards.length
  const key = config.settings.key ?? 'date'
  const { shares, multi, labels } = n ? distribution(key, n) : { shares: [], multi: 0, labels: [] }
  const loads = shares.map((s) => (s * OPS) / CAP)
  const maxLoad = n ? Math.max(...loads) : Infinity

  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  // tirage déterministe des shards pour les paquets, pondéré par les parts
  const pick = (u: number) => {
    let acc = 0
    for (let i = 0; i < n; i++) {
      acc += key === 'msg' ? 1 / n : shares[i]
      if (u < acc) return i
    }
    return n - 1
  }
  let k = 0
  for (let t = 0; t <= DURATION + 1e-9; t += 0.25) {
    const load: Record<string, number> = {}
    const badges: SimFrame['badges'] = {}
    shards.forEach((s, i) => {
      load[s] = loads[i]
      badges[s] = { text: labels[i] }
    })
    frames.push({ t, load, down: [], badges, metrics: { max: n ? maxLoad * 100 : 0, multi: multi * 100 } })
    if (n) {
      const scatter = multi > 0 && k % 3 === 0
      if (scatter) for (const s of shards) events.push({ t, path: ['app', 'router', s], kind: 'req', dur: 1 })
      else {
        const s = shards[pick(((k * 0.618) % 1 + 1) % 1)]
        events.push({ t, path: ['app', 'router', s, 'router', 'app'], kind: 'req', dur: 1.4 })
      }
    } else events.push({ t, path: ['app', 'router'], kind: 'err', dur: 0.6, stopAt: 0.95 })
    k++
  }

  const checks = [
    { label: 'Aucun shard > 80 %', ok: maxLoad <= 0.8, detail: n ? `shard le plus chargé : ${Math.round(maxLoad * 100)} %` : 'aucun shard placé' },
    { label: 'Requêtes multi-shards ≤ 10 %', ok: n > 0 && multi <= 0.1, detail: `${Math.round(multi * 100)} % des requêtes interrogent plusieurs shards` },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: shardingInsight({ n, key, maxLoad, multi, pass }) }
}

function shardingInsight(o: { n: number; key: string; maxLoad: number; multi: number; pass: boolean }) {
  if (o.pass)
    return 'Ça tient ! hash(user_id) répartit les utilisateurs uniformément, et tous les messages d’un utilisateur vivent sur le même shard : une seule base à interroger.'
  if (!o.n) return 'Place au moins un shard derrière le router.'
  if (o.key === 'date')
    return 'Clé par date : tous les nouveaux messages tombent sur le shard « ce mois-ci ». Il prend 90 % du trafic pendant que les autres dorment. C’est un hot spot.'
  if (o.key === 'country')
    return 'Clé par pays : la France représente 55 % des utilisateurs, son shard sature. Une clé doit avoir beaucoup de valeurs, réparties uniformément.'
  if (o.key === 'msg')
    return 'hash(message_id) répartit bien les écritures… mais « les messages de l’utilisateur X » sont éparpillés partout : chaque lecture interroge tous les shards (scatter-gather).'
  if (o.maxLoad > 0.8) return `Avec ${o.n} shard${o.n > 1 ? 's' : ''}, chacun reçoit ${Math.round((2000 / o.n))} opérations/s pour 800 de capacité. Ajoutes-en.`
  return 'Presque ! Regarde la vérification qui échoue.'
}

const edges = (config: SimConfig): IsoEdge[] => [
  { id: 'e-app-router', from: 'app', to: 'router' },
  ...SHARDS.filter((s) => config.placed[s] === 'shard').map((s) => ({
    id: `e-router-${s}`,
    from: 'router',
    to: s,
    via: [[8, 0], [8, Y[s]]] as [number, number][],
  })),
]

export const shardKey: SandboxScenario = {
  id: 'shard-key',
  title: 'Construis-le : découper la messagerie',
  situation: [
    'Ta messagerie reçoit **2 000 opérations/s** : 20 % d’envois de messages, 80 % de « affiche les messages de l’utilisateur X ».',
    'Une base encaisse **800 opérations/s**. Un **router** (routeur) envoie chaque requête au bon shard selon la **shard key** (clé de partitionnement).',
    'Utilisateurs : 55 % en France, 20 % en Belgique, 15 % au Canada, 10 % en Suisse.',
  ],
  goal: 'Aucun shard > 80 %, et au plus 10 % de requêtes qui interrogent plusieurs shards.',
  fixedNodes: [
    { id: 'app', shape: 'laptop', at: [0, 0], title: 'App' },
    { id: 'router', shape: 'block', at: [5, 0], icon: Route, title: 'Router (routeur)', size: 1, height: 1 },
  ],
  labels: [{ id: 'l-app', node: 'app', text: '2 000 ops/s', icon: Laptop, dy: 85 }],
  slots: SHARDS.map((id) => ({ id, at: [11, Y[id]] as [number, number], accepts: ['shard'] })),
  pieces: [{ id: 'shard', name: 'Shard', icon: Database, color: 'sky', shape: 'cylinder', count: 4, title: 'Shard' }],
  settings: [
    {
      id: 'key',
      label: 'Shard key',
      default: 'date',
      options: [
        { value: 'date', label: 'Date du message', hint: 'Un shard par période.' },
        { value: 'country', label: 'Pays de l’utilisateur' },
        { value: 'msg', label: 'hash(message_id)' },
        { value: 'user', label: 'hash(user_id)' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'max', label: 'Shard le plus chargé', unit: '%', danger: (v) => v > 80 },
    { key: 'multi', label: 'Multi-shards', unit: '%', danger: (v) => v > 10 },
  ],
  simulate: simulateSharding,
  speed: 1,
  hints: [
    'Une bonne clé a beaucoup de valeurs possibles, et la requête la plus fréquente n’en touche qu’une.',
    '2 000 ÷ 800 : combien de shards au minimum, avec 20 % de marge ?',
  ],
}

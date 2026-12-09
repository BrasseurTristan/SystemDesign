import { Boxes, Database, Laptop, Network, Package, Search, ShoppingCart, Workflow } from 'lucide-react'
import type { IsoEdge } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const DURATION = 16
const DT = 0.25
const OUTAGE = { from: 6, to: 10 } // le catalogue plante (fuite mémoire)
export const SERVICES = ['cat', 'cart', 'order', 'search']
const Y: Record<string, number> = { cat: -8, cart: -3, order: 2, search: 7 }
const DEPLOYS: Record<string, number> = { monolith: 1, modular: 2, shared: 4, own: 30 }
const P95: Record<string, number> = { monolith: 120, modular: 120, fine: 420, domainSync: 260, domainAsync: 180 }

export function simulateSplit(config: SimConfig): SimResult {
  const archi = config.settings.archi ?? 'monolith'
  const db = config.settings.db ?? 'shared'
  const comm = config.settings.comm ?? 'sync'
  const micro = archi === 'fine' || archi === 'domain'

  const deploys = micro ? DEPLOYS[db === 'own' ? 'own' : 'shared'] : DEPLOYS[archi]
  const p95 = archi === 'fine' ? P95.fine : archi === 'domain' ? (comm === 'async' ? P95.domainAsync : P95.domainSync) : P95[archi]
  // Pendant la panne du catalogue : le monolithe tombe en entier ; en synchrone, la commande attend le catalogue.
  const survives = micro && comm === 'async'

  let ok = 0
  let total = 0
  const hidden = micro
    ? ['mono', 'db', ...(db === 'own' ? [] : SERVICES.map((s) => `db-${s}`)), ...(comm === 'async' ? [] : ['bus'])]
    : [...SERVICES, ...SERVICES.map((s) => `db-${s}`), 'bus']
  if (micro && db !== 'own') hidden.splice(hidden.indexOf('db'), 1)
  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const outage = t >= OUTAGE.from && t < OUTAGE.to
    total += 1
    if (!outage || survives) ok += 1
    const badges: SimFrame['badges'] = {}
    if (micro && archi === 'fine') for (const s of SERVICES) badges[s] = { text: '×8 services', status: 'warn' }
    if (outage) {
      if (micro) badges.cat = { text: 'en panne', status: 'hot' }
      else badges.mono = { text: 'tout est tombé', status: 'hot' }
      if (micro && !survives) badges.order = { text: 'attend le catalogue', status: 'hot' }
      if (survives) badges.order = { text: 'copie locale des prix', status: 'ok' }
    }
    const down = outage ? (micro ? ['cat'] : ['mono']) : []
    frames.push({
      t,
      load: micro ? { order: 0.5, cart: 0.4, cat: outage ? 0 : 0.4, search: 0.5 } : { mono: outage ? 0 : 0.6 },
      down,
      hidden,
      badges,
      metrics: { deploys, p95, orders: (ok / total) * 100 },
    })
    if (k % 2 === 0) {
      if (!micro) events.push({ t, path: ['users', 'gw', 'mono', 'db', 'mono', 'gw', 'users'], kind: outage ? 'err' : 'req', dur: 2.4 })
      else {
        const target = db === 'own' ? `db-order` : 'db'
        if (outage && !survives) events.push({ t, path: ['users', 'gw', 'order', 'gw', 'users'], kind: 'err', dur: 2 })
        else events.push({ t, path: ['users', 'gw', 'order', target, 'order', 'gw', 'users'], kind: 'req', dur: 2.6 })
        if (comm === 'sync' && !outage && k % 4 === 0) events.push({ t: t + 0.6, path: ['order', 'gw', 'cat', 'gw', 'order'], kind: 'hs', dur: 1.6 })
        if (comm === 'async' && k % 6 === 0) events.push({ t: t + 0.4, path: ['cat', 'bus', 'order'], kind: 'hs', dur: 1.6 })
      }
    }
    k++
  }

  const avail = (ok / total) * 100
  const checks = [
    { label: 'Chaque équipe déploie seule (≥ 20 mises en prod/jour)', ok: deploys >= 20, detail: `${deploys} mise${deploys > 1 ? 's' : ''} en production par jour` },
    { label: 'Commande p95 ≤ 300 ms', ok: p95 <= 300, detail: `p95 = ${p95} ms` },
    { label: 'Commandes acceptées pendant la panne du catalogue', ok: avail >= 99, detail: `${Math.round(avail)} % des commandes acceptées` },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: splitInsight(archi, db, comm, pass) }
}

function splitInsight(archi: string, db: string, comm: string, pass: boolean) {
  if (pass)
    return 'Ça tient ! Un service par business domain, chacun avec sa base : chaque équipe livre quand elle veut. Les commandes gardent une copie des prix, mise à jour par les événements du catalogue : sa panne ne les arrête pas.'
  if (archi === 'monolith' || archi === 'modular')
    return '60 développeurs dans un seul déployable : chaque mise en production attend tout le monde, et un memory leak dans le catalogue fait tomber le site entier. Le modular monolith range bien le code, mais ne règle ni l’un ni l’autre ici.'
  if (archi === 'fine')
    return 'Un service par fonction, c’est 30 services : une commande traverse 8 appels réseau et le p95 dépasse 400 ms. Découpe par business domain, pas par fonction.'
  if (db === 'shared')
    return 'Les services partagent une base : changer une table oblige à coordonner toutes les équipes, et les déploiements redeviennent groupés. Chaque service possède ses données.'
  if (comm === 'sync')
    return 'La commande appelle le catalogue à chaque fois : quand il tombe, elle tombe aussi. Les disponibilités se multiplient. Avec des événements, la commande garde une copie des prix et continue.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

const edges = (config: SimConfig): IsoEdge[] => {
  const micro = config.settings.archi === 'fine' || config.settings.archi === 'domain'
  const own = config.settings.db === 'own'
  const list: IsoEdge[] = [{ id: 'e-users', from: 'users', to: 'gw', arrow: 'both' }]
  if (!micro) return [...list, { id: 'e-mono', from: 'gw', to: 'mono', arrow: 'both' }, { id: 'e-mono-db', from: 'mono', to: 'db', arrow: 'both' }]
  for (const s of SERVICES) {
    list.push({ id: `e-${s}`, from: 'gw', to: s, via: [[-2, 0], [-2, Y[s]]], arrow: 'both' })
    list.push(own ? { id: `e-db-${s}`, from: s, to: `db-${s}`, arrow: 'both' } : { id: `e-sh-${s}`, from: s, to: 'db', via: [[5, Y[s]], [5, 0]], arrow: 'both' })
  }
  if (config.settings.comm === 'async') list.push({ id: 'e-bus-cat', from: 'cat', to: 'bus', style: 'dashed' }, { id: 'e-bus-order', from: 'bus', to: 'order', style: 'dashed' })
  return list
}

export const splitNodes = [
  { id: 'users', shape: 'laptop' as const, at: [-10, 0] as [number, number] },
  { id: 'gw', shape: 'block' as const, at: [-6, 0] as [number, number], icon: Network, title: 'API gateway (passerelle)' },
  { id: 'mono', shape: 'block' as const, at: [1, 0] as [number, number], icon: Boxes, title: 'Monolith (monolithe)', size: 1.4, height: 1.4 },
  { id: 'db', shape: 'cylinder' as const, at: [8, 0] as [number, number], icon: Database, title: 'Shared DB (base commune)', size: 1.2 },
  { id: 'cat', shape: 'block' as const, at: [2, Y.cat] as [number, number], icon: Package, title: 'Catalogue' },
  { id: 'cart', shape: 'block' as const, at: [2, Y.cart] as [number, number], icon: ShoppingCart, title: 'Panier' },
  { id: 'order', shape: 'block' as const, at: [2, Y.order] as [number, number], icon: Workflow, title: 'Commandes' },
  { id: 'search', shape: 'block' as const, at: [2, Y.search] as [number, number], icon: Search, title: 'Recherche' },
  ...SERVICES.map((s) => ({ id: `db-${s}`, shape: 'cylinder' as const, at: [8, Y[s]] as [number, number], icon: Database, size: 0.7, height: 0.8 })),
  { id: 'bus', shape: 'slab' as const, at: [-3, 11] as [number, number], icon: Workflow, title: 'Event bus (bus d’événements)' },
]

export const splitMonolith: SandboxScenario = {
  id: 'split-monolith',
  title: 'Construis-le : découper la boutique',
  situation: [
    'La boutique a grandi : **60 développeurs**, répartis en 6 équipes, travaillent sur le même code. Une mise en production par jour, et tout le monde attend tout le monde.',
    'À t = 6 s, le **catalogue** plante pendant 4 s à cause d’un **memory leak** (fuite mémoire).',
    'Choisis comment découper le système, où vivent les données et comment les parties se parlent.',
  ],
  goal: 'Des équipes autonomes, une commande rapide, et des commandes qui survivent à la panne du catalogue.',
  fixedNodes: splitNodes,
  labels: [{ id: 'l-users', node: 'users', text: 'clients', icon: Laptop, dy: 88 }],
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'archi',
      label: 'Découpage',
      default: 'monolith',
      options: [
        { value: 'monolith', label: 'Monolith (monolithe)' },
        { value: 'modular', label: 'Modular monolith (monolithe modulaire)', hint: 'Modules aux frontières strictes, un seul déployable.' },
        { value: 'fine', label: 'Un service par fonction (~30)' },
        { value: 'domain', label: 'Un service par business domain (domaine métier)' },
      ],
    },
    {
      id: 'db',
      label: 'Données',
      default: 'shared',
      options: [
        { value: 'shared', label: 'Une base commune' },
        { value: 'own', label: 'Une base par service' },
      ],
    },
    {
      id: 'comm',
      label: 'Communication',
      default: 'sync',
      options: [
        { value: 'sync', label: 'Appels synchrones (HTTP)' },
        { value: 'async', label: 'Événements', hint: 'Chacun garde une copie de ce dont il a besoin.' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'deploys', label: 'Mises en prod/jour', unit: '', danger: (v) => v < 20 },
    { key: 'p95', label: 'Commande p95', unit: 'ms', danger: (v) => v > 300 },
    { key: 'orders', label: 'Commandes OK', unit: '%', danger: (v) => v < 99 },
  ],
  simulate: simulateSplit,
  speed: 1,
  hints: ['Qui doit se coordonner pour changer une table partagée ?', 'Si la commande appelle le catalogue à chaque fois, que se passe-t-il quand il tombe ?'],
}

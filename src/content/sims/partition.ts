import { Database, Laptop, Unplug } from 'lucide-react'
import type { IsoEdge } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const DURATION = 20
const DT = 0.25
const CUT_START = 6
const CUT_END = 14
const LAST_ITEM_RACE = 2 // acheteurs du dernier article, un de chaque côté de la coupure

const fr = (v: number, d = 1) => v.toFixed(d).replace('.', ',')

export function simulatePartition(config: SimConfig): SimResult {
  const cart = config.settings.cart ?? 'cp'
  const merge = config.settings.merge ?? 'lww'
  const stock = config.settings.stock ?? 'ap'

  let cartOps = 0
  let cartRefused = 0
  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const cut = t >= CUT_START && t < CUT_END
    // En CP, le côté minoritaire (l'Europe, avec 40 % des clients) refuse d'écrire.
    const n = 100 * DT
    cartOps += n
    if (cut && cart === 'cp') cartRefused += n * 0.4
    const badges: SimFrame['badges'] = {}
    if (cut) {
      badges.eu = { text: cart === 'cp' ? 'minoritaire : refuse' : 'accepte seul', status: cart === 'cp' ? 'hot' : 'warn' }
      badges.us = { text: 'majoritaire', status: 'ok' }
    } else if (t >= CUT_END && t < CUT_END + 1.5) {
      badges.eu = { text: 'reconciliation…', status: 'warn' }
      badges.us = { text: 'reconciliation…', status: 'warn' }
    }
    frames.push({
      t,
      load: {},
      down: cut ? ['link'] : [],
      badges,
      metrics: {
        avail: (1 - cartRefused / cartOps) * 100,
        lost: !cut && t >= CUT_END && cart === 'ap' && merge === 'lww' ? 3 : 0,
        oversold: t >= CUT_END && stock === 'ap' ? 1 : 0,
      },
    })
    if (k % 2 === 0) {
      events.push({ t, path: ['u-us', 'us'], kind: 'req', dur: 0.8 })
      if (cut && cart === 'cp') events.push({ t: t + 0.1, path: ['u-eu', 'eu', 'u-eu'], kind: 'err', dur: 1 })
      else events.push({ t: t + 0.1, path: ['u-eu', 'eu'], kind: 'req', dur: 0.8 })
      if (!cut && k % 4 === 0) events.push({ t: t + 0.4, path: ['eu', 'link', 'us'], kind: 'hs', dur: 1.2 })
    }
    k++
  }

  const availPct = (1 - cartRefused / cartOps) * 100
  const lostItems = cart === 'ap' && merge === 'lww'
  const oversold = stock === 'ap' ? LAST_ITEM_RACE - 1 : 0
  const checks = [
    { label: 'Panier disponible ≥ 99,9 %', ok: availPct >= 99.9, detail: `${fr(availPct)} % des ajouts acceptés` },
    { label: 'Aucun article perdu du panier', ok: !lostItems, detail: lostItems ? '3 articles disparus à la réconciliation' : 'tous les ajouts conservés' },
    { label: 'Pas de survente', ok: oversold === 0, detail: oversold ? 'le dernier vélo vendu 2 fois' : 'le dernier vélo vendu une seule fois' },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: partitionInsight({ cart, merge, stock, pass }) }
}

function partitionInsight(o: { cart: string; merge: string; stock: string; pass: boolean }) {
  if (o.pass)
    return 'Ça tient ! Le panier reste disponible des deux côtés et les deux versions sont fusionnées par union : rien n’est perdu. Le stock, lui, refuse d’écrire du côté minoritaire : mieux vaut un « réessayez » qu’un vélo vendu deux fois.'
  if (o.stock === 'ap')
    return 'Pendant la coupure, chaque côté croit avoir le dernier vélo en stock et le vend. À la réconciliation, il y a un client de trop. Pour un stock, on préfère la consistency (CP) : le côté minoritaire refuse la vente.'
  if (o.cart === 'cp')
    return 'Le côté européen, minoritaire, refuse toutes les modifications de panier pendant 8 secondes : des clients ne peuvent plus rien ajouter. Pour un panier, mieux vaut rester disponible (AP) et réconcilier ensuite.'
  if (o.merge === 'lww')
    return '« Last write wins » garde une version entière du panier et jette l’autre : les articles ajoutés de l’autre côté disparaissent. Un panier se fusionne par union.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

const edges = (): IsoEdge[] => [
  { id: 'e-ueu', from: 'u-eu', to: 'eu', arrow: 'both' },
  { id: 'e-uus', from: 'u-us', to: 'us', arrow: 'both' },
  { id: 'e-eu-link', from: 'eu', to: 'link', style: 'dashed' },
  { id: 'e-link-us', from: 'link', to: 'us', style: 'dashed' },
]

export const partition: SandboxScenario = {
  id: 'partition',
  title: 'Construis-le : la coupure transatlantique',
  situation: [
    'La boutique est répliquée entre un datacenter en **Europe** (40 % des clients) et un aux **États-Unis** (60 %).',
    'À t = 6 s, le câble entre les deux **est coupé pendant 8 secondes**. Chaque côté continue de recevoir des clients… et il ne reste **qu’un seul** vélo électrique en stock.',
    'Choisis le comportement du panier et du stock pendant la coupure, une **network partition** (partition réseau), et la façon de réconcilier les paniers.',
  ],
  goal: 'Panier disponible, aucun article perdu, aucune survente.',
  fixedNodes: [
    { id: 'u-eu', shape: 'laptop', at: [-7, -3] },
    { id: 'u-us', shape: 'laptop', at: [11, 7] },
    { id: 'eu', shape: 'cylinder', at: [-1, -3], icon: Database, title: 'Europe' },
    { id: 'us', shape: 'cylinder', at: [5, 7], icon: Database, title: 'États-Unis' },
    { id: 'link', shape: 'block', at: [2, 2], icon: Unplug, title: 'Câble', size: 0.7, height: 0.5 },
  ],
  labels: [
    { id: 'l-eu', node: 'u-eu', text: '40 % des clients', icon: Laptop, dy: 88 },
    { id: 'l-us', node: 'u-us', text: '60 % des clients', icon: Laptop, dy: 88 },
  ],
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'cart',
      label: 'Panier pendant la coupure',
      default: 'cp',
      options: [
        { value: 'cp', label: 'Consistency (CP)', hint: 'Seul le côté majoritaire accepte les écritures.' },
        { value: 'ap', label: 'Availability (AP)', hint: 'Chaque côté accepte, on réconcilie après.' },
      ],
    },
    {
      id: 'merge',
      label: 'Réconcilier deux paniers',
      default: 'lww',
      options: [
        { value: 'lww', label: 'Last write wins (la dernière écriture gagne)' },
        { value: 'union', label: 'Union des articles' },
      ],
    },
    {
      id: 'stock',
      label: 'Stock pendant la coupure',
      default: 'ap',
      options: [
        { value: 'cp', label: 'Consistency (CP)', hint: 'Le côté minoritaire refuse de vendre.' },
        { value: 'ap', label: 'Availability (AP)', hint: 'Chaque côté vend sur sa copie.' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'avail', label: 'Panier dispo', unit: '%', danger: (v) => v < 99.9 },
    { key: 'lost', label: 'Articles perdus', unit: '', danger: (v) => v > 0 },
    { key: 'oversold', label: 'Survente', unit: '', danger: (v) => v > 0 },
  ],
  simulate: simulatePartition,
  speed: 1,
  hints: ['Pendant une coupure, on choisit entre répondre (availability) et répondre juste (consistency). Le bon choix dépend de la donnée.', 'Si deux versions d’un panier divergent, que veut le client ?'],
}

import { CreditCard, Laptop, Package, ShoppingCart, Truck } from 'lucide-react'
import type { IsoEdge } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const DURATION = 16
const DT = 0.25
const RATE = 20 // commandes/s
const SHIP_DOWN = { from: 5, to: 10 } // la livraison refuse les commandes (zone non desservie, panne…)
const LOST_REPLY = 7 // une réponse du paiement se perd : la commande relance le débit
const MIN_DONE = 95

export function simulateSaga(config: SimConfig): SimResult {
  const approach = config.settings.approach ?? '2pc'
  const comp = config.settings.comp ?? 'none'
  const idem = config.settings.idem ?? 'none'

  let total = 0
  let handled = 0 // commandes menées à une issue cohérente (livrée ou annulée proprement)
  let orphanCharges = 0 // débité sans commande
  let refunds = 0
  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const down = t >= SHIP_DOWN.from && t < SHIP_DOWN.to
    const n = RATE * DT
    total += n
    if (approach === '2pc') {
      // Le coordinateur attend le vote de tous : stock et paiement restent verrouillés tant que la livraison ne répond pas.
      if (!down) handled += n
    } else if (down) {
      // La saga avance : paiement, stock… puis la livraison échoue.
      if (comp === 'refund') {
        refunds += n
        handled += n
      } else orphanCharges += n
    } else handled += n
    const badges: SimFrame['badges'] = {}
    if (down) {
      badges.ship = { text: 'indisponible', status: 'hot' }
      if (approach === '2pc') {
        badges.pay = { text: 'verrouillé…', status: 'warn' }
        badges.stock = { text: 'verrouillé…', status: 'warn' }
      } else if (comp === 'refund') badges.pay = { text: 'rembourse', status: 'warn' }
      else badges.pay = { text: 'débité, sans commande', status: 'hot' }
    }
    if (Math.abs(t - LOST_REPLY) < DT / 2) badges.pay = idem === 'key' ? { text: 'déjà débité : ignoré', status: 'ok' } : { text: 'débité 2 fois', status: 'hot' }
    frames.push({
      t,
      load: { orders: 0.4, pay: down && approach === '2pc' ? 1 : 0.35, stock: down && approach === '2pc' ? 1 : 0.35 },
      down: down ? ['ship'] : [],
      badges,
      metrics: { done: (handled / total) * 100, orphans: Math.round(orphanCharges), double: t >= LOST_REPLY && idem === 'none' ? 1 : 0 },
    })
    if (k % 2 === 0) {
      if (approach === '2pc' && down) {
        events.push({ t, path: ['client', 'orders', 'pay', 'orders'], kind: 'hs', dur: 1.6 })
        events.push({ t: t + 0.2, path: ['orders', 'ship'], kind: 'err', dur: 0.8, stopAt: 0.6 })
      } else {
        events.push({ t, path: ['client', 'orders', 'pay', 'orders', 'stock', 'orders', 'ship'], kind: down ? 'err' : 'req', dur: 2.8 })
        if (down && comp === 'refund') events.push({ t: t + 2.8, path: ['ship', 'orders', 'stock', 'orders', 'pay'], kind: 'hs', dur: 2 })
      }
    }
    if (Math.abs(t - LOST_REPLY) < DT / 2) {
      events.push({ t, path: ['orders', 'pay'], kind: 'req', dur: 0.8 })
      events.push({ t: t + 0.8, path: ['pay', 'orders'], kind: 'err', dur: 0.8, stopAt: 0.5 })
      events.push({ t: t + 1.8, path: ['orders', 'pay'], kind: idem === 'key' ? 'hit' : 'err', dur: 0.8 })
    }
    k++
  }

  const done = (handled / total) * 100
  const checks = [
    { label: `Commandes menées à terme ≥ ${MIN_DONE} %`, ok: done >= MIN_DONE, detail: `${Math.round(done)} % ${approach === '2pc' ? '(bloquées pendant la panne)' : ''}`.trim() },
    { label: 'Aucun client débité sans commande', ok: orphanCharges === 0, detail: orphanCharges ? `${Math.round(orphanCharges)} clients débités` : `${Math.round(refunds)} remboursements automatiques` },
    { label: 'Aucun double débit', ok: idem === 'key', detail: idem === 'key' ? 'le retry porte la même clé : ignoré' : 'le retry a débité une deuxième fois' },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: sagaInsight(approach, comp, idem, pass) }
}

function sagaInsight(approach: string, comp: string, idem: string, pass: boolean) {
  if (pass)
    return 'Ça tient ! Chaque service valide sa propre transaction, sans attendre les autres. Quand la livraison échoue, la saga déroule les compensating transactions : remettre le stock, rembourser. Et l’idempotency key fait que le retry du paiement ne débite pas deux fois.'
  if (approach === '2pc')
    return 'Le two-phase commit garantit que tout ou rien n’est validé, mais il verrouille paiement et stock jusqu’à ce que tous répondent. La livraison en panne bloque donc toutes les commandes pendant 5 secondes.'
  if (comp === 'none')
    return 'Sans compensating transaction, une saga qui échoue à la livraison laisse le client débité pour une commande qui n’existera jamais. Chaque étape doit avoir son action inverse.'
  if (idem === 'none')
    return 'La réponse du paiement s’est perdue : la commande relance… et le client est débité deux fois. Envoie une idempotency key (l’id de commande) : le paiement reconnaît le retry et renvoie le premier résultat.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

const edges = (): IsoEdge[] => [
  { id: 'e-client', from: 'client', to: 'orders', arrow: 'both' },
  { id: 'e-pay', from: 'orders', to: 'pay', via: [[1, 2], [1, -4]], arrow: 'both' },
  { id: 'e-stock', from: 'orders', to: 'stock', arrow: 'both' },
  { id: 'e-ship', from: 'orders', to: 'ship', via: [[1, 2], [1, 8]], arrow: 'both' },
]

export const sagaNodes = [
  { id: 'client', shape: 'laptop' as const, at: [-8, 2] as [number, number] },
  { id: 'orders', shape: 'block' as const, at: [-3, 2] as [number, number], icon: ShoppingCart, title: 'Commandes' },
  { id: 'pay', shape: 'block' as const, at: [5, -4] as [number, number], icon: CreditCard, title: 'Paiement' },
  { id: 'stock', shape: 'block' as const, at: [5, 2] as [number, number], icon: Package, title: 'Stock' },
  { id: 'ship', shape: 'block' as const, at: [5, 8] as [number, number], icon: Truck, title: 'Livraison' },
]

export const saga: SandboxScenario = {
  id: 'saga',
  title: 'Construis-le : une commande, trois services',
  situation: [
    'Passer une commande, c’est **débiter** (Paiement), **réserver** (Stock) et **planifier** (Livraison). Chaque service a sa propre base.',
    'De t = 5 à 10 s, la Livraison **refuse** les commandes. À t = 7 s, une réponse du Paiement **se perd** et la commande relance.',
    'Choisis comment coordonner les trois services.',
  ],
  goal: '≥ 95 % des commandes menées à terme, aucun client débité à tort.',
  fixedNodes: sagaNodes,
  labels: [{ id: 'l-client', node: 'client', text: '20 commandes/s', icon: Laptop, dy: 88 }],
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'approach',
      label: 'Coordination',
      default: '2pc',
      options: [
        { value: '2pc', label: 'Two-phase commit (commit en deux phases)', hint: 'Tous votent, puis tous valident.' },
        { value: 'saga', label: 'Saga', hint: 'Une local transaction (transaction locale) par service, l’une après l’autre.' },
      ],
    },
    {
      id: 'comp',
      label: 'Si une étape échoue',
      default: 'none',
      options: [
        { value: 'none', label: 'Abandonner' },
        { value: 'refund', label: 'Compenser', hint: 'Une compensating transaction (transaction compensatoire) : remettre le stock, rembourser.' },
      ],
    },
    {
      id: 'idem',
      label: 'Retry (nouvelle tentative) du paiement',
      default: 'none',
      options: [
        { value: 'none', label: 'Renvoyer la demande' },
        { value: 'key', label: 'Avec une idempotency key (clé d’idempotence)' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'done', label: 'Menées à terme', unit: '%', danger: (v) => v < MIN_DONE },
    { key: 'orphans', label: 'Débités sans commande', unit: '', danger: (v) => v > 0 },
    { key: 'double', label: 'Doubles débits', unit: '', danger: (v) => v > 0 },
  ],
  simulate: simulateSaga,
  speed: 1,
  hints: ['Que devient le paiement si la livraison échoue après coup ?', 'Comment le paiement peut-il reconnaître une demande qu’il a déjà traitée ?'],
}

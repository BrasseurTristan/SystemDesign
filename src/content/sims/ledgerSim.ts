import { BookOpen, Landmark, Laptop, Server, Store, Wallet } from 'lucide-react'
import type { IsoEdge, IsoNode } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const DURATION = 12
const DT = 0.25
const SALES = 1_000_000 // ventes de 0,10 € dans la journée (hypothèse de l'exercice)
const BUG_FROM = 5 // un déploiement fautif, de 5 s à 7 s de lecture
const BUG_TO = 7
const BUG_SALES = 2_000 // ventes touchées : le vendeur est crédité, le client n'est pas débité

export const ACCOUNTS = ['acc-client', 'acc-seller', 'acc-fees']

const fr = (v: number, d = 0) =>
  v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }).replace(/ /g, ' ')

/** Cumule 1 000 000 × 0,10 € pour de vrai, en flottants (float64) ou en centimes entiers. */
export function ledgerTotal(amount: string): number {
  if (amount === 'cents') {
    let c = 0
    for (let i = 0; i < SALES; i++) c += 10
    return c / 100
  }
  let f = 0
  for (let i = 0; i < SALES; i++) f += 0.1
  return f
}

export function simulateLedger(config: SimConfig): SimResult {
  const amount = config.settings.amount ?? 'float'
  const model = config.settings.model ?? 'balance'
  const check = config.settings.check ?? 'none'
  const entries = model === 'entries'
  const guarded = entries && check === 'balanced'

  const total = ledgerTotal(amount)
  const exact = total === 100_000
  const created = guarded ? 0 : (BUG_SALES * 10) / 100 // 0,10 € par vente touchée

  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const bug = t >= BUG_FROM && t < BUG_TO
    const done = Math.round((SALES * (t + DT)) / DURATION)
    const soFar = bug ? ((t - BUG_FROM) / (BUG_TO - BUG_FROM)) * created : t >= BUG_TO ? created : 0
    const badges: SimFrame['badges'] = {
      ledger: entries
        ? { text: `${fr(done * 3)} écritures`, status: 'ok' }
        : { text: 'UPDATE solde', status: 'warn' },
      api: bug ? { text: 'version 2.4 : débit oublié', status: 'hot' } : { text: 'version 2.3', status: 'ok' },
    }
    if (soFar > 0) badges['acc-seller'] = { text: `+${fr(soFar)} € venus de nulle part`, status: 'hot' }
    if (bug && guarded) badges.ledger = { text: 'transaction déséquilibrée : refusée', status: 'warn' }
    frames.push({
      t,
      load: { api: 0.5, ledger: 0.5 },
      down: [],
      badges,
      metrics: { sales: done / 1000, created: soFar, gap: exact ? 0 : Math.abs(total - 100_000) * 1e6 * ((t + DT) / DURATION) },
    })
    if (k % 2 === 0) {
      const at = t
      events.push({ t: at, path: ['users', 'api', 'ledger'], kind: bug && guarded ? 'err' : 'req', dur: 1.2, stopAt: bug && guarded ? 0.95 : undefined })
      if (!(bug && guarded)) {
        if (!bug) events.push({ t: at + 1.2, path: ['ledger', 'acc-client'], kind: 'hs', dur: 0.6 })
        events.push({ t: at + 1.2, path: ['ledger', 'acc-seller'], kind: bug ? 'err' : 'hs', dur: 0.6 })
        if (!bug) events.push({ t: at + 1.3, path: ['ledger', 'acc-fees'], kind: 'hs', dur: 0.6 })
      }
    }
    k++
  }

  const checks = [
    {
      label: 'Le total tombe juste, au centime',
      ok: exact,
      detail: exact ? 'total : 100 000,00 €, égal au relevé de la banque' : `total : ${total} €, différent des 100 000 € de la banque`,
    },
    {
      label: 'Chaque solde s’explique ligne à ligne',
      ok: entries,
      detail: entries ? 'un solde = la somme de ses écritures' : 'le solde a été écrasé 1 000 000 de fois : impossible de rejouer un litige',
    },
    {
      label: 'Aucun euro créé ni perdu',
      ok: created === 0,
      detail: created ? `${fr(created)} € crédités aux vendeurs sans débit en face` : 'les 2 000 transactions fautives ont été refusées',
    },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: ledgerInsight(amount, model, check, pass) }
}

function ledgerInsight(amount: string, model: string, check: string, pass: boolean) {
  if (pass)
    return 'Ça tient ! Les montants sont des entiers en centimes, donc exacts. Chaque vente ajoute des écritures sans rien écraser, et le ledger refuse toute transaction dont les débits ne compensent pas les crédits : le bug de la version 2.4 n’a rien créé.'
  if (amount === 'float')
    return 'Un nombre flottant ne sait pas représenter 0,1 exactement. Additionné un million de fois, il donne 100 000,0000013 € : presque juste, mais jamais égal au relevé de la banque. Compte en centimes entiers.'
  if (model === 'balance')
    return 'Avec un simple solde qu’on met à jour, il ne reste que le dernier chiffre : impossible de dire d’où vient un euro ni de rejouer un litige. Et quand la version 2.4 oublie le débit, rien ne le remarque. Note des écritures, sans jamais les modifier.'
  if (check === 'none')
    return 'Les écritures gardent l’historique, mais rien ne vérifie qu’une transaction est équilibrée : la version 2.4 crédite les vendeurs sans débiter les clients, et 200 € apparaissent. Refuse toute transaction dont la somme des débits n’égale pas celle des crédits.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

export const ledgerNodes: IsoNode[] = [
  { id: 'users', shape: 'laptop', at: [-12, 0] },
  { id: 'api', shape: 'block', at: [-5, 0], icon: Server, title: 'API' },
  { id: 'ledger', shape: 'cylinder', at: [2, 0], icon: BookOpen, title: 'Ledger (grand livre)' },
  { id: 'acc-client', shape: 'slab', at: [10, -6], icon: Wallet, title: 'Clients' },
  { id: 'acc-seller', shape: 'slab', at: [10, 0], icon: Store, title: 'Vendeurs' },
  { id: 'acc-fees', shape: 'slab', at: [10, 6], icon: Landmark, title: 'Commissions' },
]

export const ledgerEdges: IsoEdge[] = [
  { id: 'e-users', from: 'users', to: 'api', arrow: 'end' },
  { id: 'e-ledger', from: 'api', to: 'ledger', arrow: 'end' },
  ...ACCOUNTS.map((a) => ({ id: `e-${a}`, from: 'ledger', to: a, via: [[6, ledgerNodes.find((n) => n.id === a)!.at[1]]] as [number, number][], arrow: 'end' as const })),
]

export const ledger: SandboxScenario = {
  id: 'ledger',
  title: 'Construis-le : les comptes d’une marketplace',
  situation: [
    'Ta marketplace vend des autocollants à **0,10 €**. Aujourd’hui : **1 000 000 de ventes**, soit 100 000 € que la banque te versera au centime près.',
    'Chaque vente débite le client, crédite le vendeur et prélève une commission. En milieu de journée, la **version 2.4** part en production avec un bug : pendant 2 000 ventes, elle crédite le vendeur **sans débiter le client**.',
    'Choisis comment tu stockes les montants, comment tu tiens les comptes, et ce que vérifie le ledger (grand livre).',
  ],
  goal: 'Un total exact au centime, des soldes qui s’expliquent, aucun euro créé ni perdu.',
  fixedNodes: ledgerNodes,
  labels: [{ id: 'l-users', node: 'users', text: '1 000 000 de ventes', icon: Laptop, dy: 80 }],
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'amount',
      label: 'Les montants',
      default: 'float',
      options: [
        { value: 'float', label: 'Nombres à virgule (0.1)', hint: 'Le type « number » ou « double » habituel.' },
        { value: 'cents', label: 'Entiers en centimes (10)', hint: 'La plus petite unité de la devise.' },
      ],
    },
    {
      id: 'model',
      label: 'Les comptes',
      default: 'balance',
      options: [
        { value: 'balance', label: 'Une colonne solde, mise à jour', hint: 'UPDATE comptes SET solde = solde + 10' },
        { value: 'entries', label: 'Des écritures, jamais modifiées', hint: 'Le solde est la somme des écritures.' },
      ],
    },
    {
      id: 'check',
      label: 'À chaque transaction',
      default: 'none',
      options: [
        { value: 'none', label: 'Aucune vérification' },
        { value: 'balanced', label: 'Débits = crédits, sinon refus', hint: 'Ne s’applique qu’aux écritures.' },
      ],
    },
  ],
  edges: () => ledgerEdges,
  metrics: [
    { key: 'sales', label: 'Ventes', unit: 'k' },
    { key: 'gap', label: 'Écart', unit: 'µ€', danger: (v) => v > 0 },
    { key: 'created', label: 'Créés', unit: '€', danger: (v) => v > 0 },
  ],
  simulate: simulateLedger,
  speed: 1,
  hints: ['Combien vaut 0,1 + 0,2 dans ton langage ?', 'Si un solde est faux, comment retrouves-tu l’opération qui l’a faussé ?'],
}

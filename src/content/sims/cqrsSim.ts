import { Cog, Database, Laptop, Server, ScrollText, LayoutDashboard } from 'lucide-react'
import type { IsoEdge } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const DURATION = 14
const DT = 0.25
const MAX_READ = 50
const MAX_WRITE = 20

export function simulateCqrs(config: SimConfig): SimResult {
  const model = config.settings.model ?? 'crud'
  const storage = config.settings.storage ?? 'state'
  const update = config.settings.update ?? 'sync'
  const split = model === 'cqrs'

  // Un seul modèle : le tableau de bord fait 6 jointures et des agrégats sur la table des écritures.
  const readMs = split ? 4 : 800
  const writeMs = split ? (update === 'sync' ? 60 : 9) : 8
  const lagMs = split && update === 'async' ? 200 : 0
  const audit = storage === 'events'

  const hidden = split ? ['db'] : ['store', 'proj', 'read']
  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const badges: SimFrame['badges'] = {}
    if (!split) badges.db = { text: 'écritures + 6 joins', status: 'hot' }
    else {
      badges.store = { text: audit ? 'event log' : 'état courant', status: audit ? 'ok' : 'warn' }
      badges.proj = update === 'sync' ? { text: 'dans la transaction', status: 'hot' } : { text: `en retard de ${lagMs} ms`, status: 'ok' }
    }
    frames.push({
      t,
      load: split ? { store: 0.4, read: 0.3, proj: update === 'sync' ? 0.9 : 0.4 } : { db: 1.2 },
      down: [],
      hidden,
      badges,
      metrics: { read: readMs, write: writeMs, lag: lagMs },
    })
    if (k % 2 === 0) {
      if (split) {
        events.push({ t, path: ['users', 'api', 'store'], kind: 'req', dur: update === 'sync' ? 1.8 : 1.2 })
        events.push({ t: t + 1.2, path: ['store', 'proj', 'read'], kind: 'hs', dur: 1.4 })
      } else events.push({ t, path: ['users', 'api', 'db', 'api', 'users'], kind: 'req', dur: 1.8 })
    } else if (k % 4 === 1) {
      if (split) events.push({ t, path: ['dash', 'api', 'read', 'api', 'dash'], kind: 'hit', dur: 1.6 })
      else events.push({ t, path: ['dash', 'api', 'db', 'api', 'dash'], kind: 'err', dur: 3 })
    }
    k++
  }

  const checks = [
    { label: `Tableau de bord ≤ ${MAX_READ} ms`, ok: readMs <= MAX_READ, detail: split ? `${readMs} ms : la vue est déjà calculée` : `${readMs} ms : 6 joins à chaque affichage` },
    { label: 'Historique complet pour l’audit', ok: audit, detail: audit ? 'chaque changement est un événement conservé' : 'seul l’état actuel est gardé : le passé est écrasé' },
    { label: `Écriture ≤ ${MAX_WRITE} ms`, ok: writeMs <= MAX_WRITE, detail: split && update === 'sync' ? `${writeMs} ms : 4 vues mises à jour dans la transaction` : `${writeMs} ms` },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: cqrsInsight(model, storage, update, pass) }
}

function cqrsInsight(model: string, storage: string, update: string, pass: boolean) {
  if (pass)
    return 'Ça tient ! Les écritures ajoutent des événements à un event log, rapide et complet pour l’audit. Des projections construisent en arrière-plan les vues dont le tableau de bord a besoin : 200 ms de retard ici, mais une lecture instantanée.'
  if (model === 'crud')
    return 'Une seule table sert à la fois aux écritures et aux tableaux de bord : chaque affichage refait 6 joins sur des millions de lignes. Sépare le write model du read model.'
  if (storage === 'state')
    return 'On ne garde que le solde actuel : impossible de dire à l’auditeur comment on y est arrivé. Enregistre chaque changement comme un événement, et déduis l’état de l’event log.'
  if (update === 'sync')
    return 'Mettre à jour les 4 vues dans la même transaction que l’écriture rend chaque écriture 7 fois plus lente. Les projections peuvent suivre l’event log en arrière-plan.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

const edges = (config: SimConfig): IsoEdge[] => {
  const base: IsoEdge[] = [
    { id: 'e-users', from: 'users', to: 'api', arrow: 'both' },
    { id: 'e-dash', from: 'dash', to: 'api', arrow: 'both' },
  ]
  if (config.settings.model !== 'cqrs') return [...base, { id: 'e-db', from: 'api', to: 'db', arrow: 'both' }]
  return [
    ...base,
    { id: 'e-store', from: 'api', to: 'store', via: [[-1, 2], [-1, -4]], arrow: 'end' },
    { id: 'e-proj', from: 'store', to: 'proj', arrow: 'end', style: 'dashed' },
    { id: 'e-read-proj', from: 'proj', to: 'read', arrow: 'end' },
    { id: 'e-read', from: 'api', to: 'read', via: [[-1, 2], [-1, 8]], arrow: 'both' },
  ]
}

export const cqrsNodes = [
  { id: 'users', shape: 'laptop' as const, at: [-12, -4] as [number, number] },
  { id: 'dash', shape: 'laptop' as const, at: [-12, 7] as [number, number] },
  { id: 'api', shape: 'block' as const, at: [-5, 2] as [number, number], icon: Server, title: 'API' },
  { id: 'db', shape: 'cylinder' as const, at: [3, 2] as [number, number], icon: Database, title: 'Database (base)', subtitle: 'un seul modèle', size: 1.2 },
  { id: 'store', shape: 'cylinder' as const, at: [3, -4] as [number, number], icon: ScrollText, title: 'Write model (écritures)' },
  { id: 'proj', shape: 'block' as const, at: [9, 2] as [number, number], icon: Cog, title: 'Projections', size: 0.8, height: 0.7 },
  { id: 'read', shape: 'cylinder' as const, at: [3, 8] as [number, number], icon: LayoutDashboard, title: 'Read model (vues de lecture)' },
]

export const cqrsSim: SandboxScenario = {
  id: 'cqrs',
  title: 'Construis-le : le portefeuille et son tableau de bord',
  situation: [
    'Une application de portefeuille électronique enregistre **2 000 opérations par seconde**. Le tableau de bord du client affiche soldes, dépenses par catégorie et graphiques.',
    'Le régulateur exige de pouvoir **retracer chaque changement** de solde, depuis l’ouverture du compte.',
    'Choisis le modèle de données, ce qu’on conserve, et quand mettre à jour les vues.',
  ],
  goal: 'Tableau de bord ≤ 50 ms, historique complet, écriture ≤ 20 ms.',
  fixedNodes: cqrsNodes,
  labels: [
    { id: 'l-users', node: 'users', text: 'opérations', icon: Laptop, dy: 88 },
    { id: 'l-dash', node: 'dash', text: 'tableau de bord', icon: Laptop, dy: 88 },
  ],
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'model',
      label: 'Modèle',
      default: 'crud',
      options: [
        { value: 'crud', label: 'Un seul modèle pour tout' },
        { value: 'cqrs', label: 'Write model et read model séparés (CQRS)', hint: 'Un modèle d’écriture et un modèle de lecture distincts.' },
      ],
    },
    {
      id: 'storage',
      label: 'Ce qu’on enregistre',
      default: 'state',
      options: [
        { value: 'state', label: 'L’état actuel (le solde)' },
        { value: 'events', label: 'Chaque événement (event sourcing)', hint: 'Un event log (journal d’événements) en ajout seul.' },
      ],
    },
    {
      id: 'update',
      label: 'Mise à jour des vues',
      default: 'sync',
      options: [
        { value: 'sync', label: 'Dans la transaction d’écriture' },
        { value: 'async', label: 'En arrière-plan', hint: 'Les vues suivent l’event log.' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'read', label: 'Tableau de bord', unit: 'ms', danger: (v) => v > MAX_READ },
    { key: 'write', label: 'Écriture', unit: 'ms', danger: (v) => v > MAX_WRITE },
    { key: 'lag', label: 'Retard des vues', unit: 'ms' },
  ],
  simulate: simulateCqrs,
  speed: 1,
  hints: ['Les écritures et le tableau de bord ont-ils besoin de la même forme de données ?', 'Si on écrase le solde à chaque opération, que reste-t-il du passé ?'],
}

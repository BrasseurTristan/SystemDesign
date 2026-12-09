import { Database, Laptop, Network, Server } from 'lucide-react'
import type { IsoEdge } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const DURATION = 16
const DT = 0.25
const MIN_PER_S = 4
const DEPLOY = 8 // minutes
const HOUR = 60
const BUG = 0.3 // la v2 échoue sur 30 % de ses requêtes
const DOWNTIME = 2 // minutes d'arrêt pour un déploiement d'un bloc
const DETECT: Record<string, number> = { auto: 2, manual: 20 }
const SHARE: Record<string, number> = { bigbang: 1, bluegreen: 1, canary: 0.05 }

const fr = (v: number, d = 2) => v.toFixed(d).replace('.', ',')

export function simulateDeploy(config: SimConfig): SimResult {
  const strategy = config.settings.strategy ?? 'bigbang'
  const rollback = config.settings.rollback ?? 'manual'
  const migration = config.settings.migration ?? 'breaking'

  const share = SHARE[strategy] ?? 1
  const down = strategy === 'bigbang' ? DOWNTIME : 0
  const live = DEPLOY + down
  const decided = live + (DETECT[rollback] ?? 20)
  // Si la v2 a renommé une colonne, la v1 ne sait plus lire la base : impossible de revenir.
  const canRollback = migration === 'expand'
  const backAt = canRollback ? decided : HOUR
  const errMinutes = share * BUG * (backAt - live) + down
  const errPct = (errMinutes / HOUR) * 100

  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  let acc = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const m = t * MIN_PER_S
    const isDown = m >= DEPLOY && m < live
    const onV2 = m >= live && m < backAt
    const s = onV2 ? share : 0
    const errNow = isDown ? 100 : s * BUG * 100
    acc += (errNow / 100) * DT * MIN_PER_S
    const badges: SimFrame['badges'] = {}
    if (isDown) badges.v1 = { text: 'redémarre…', status: 'hot' }
    if (onV2) badges.v2 = { text: `${Math.round(s * 100)} % · erreurs 30 %`, status: 'hot' }
    else if (m >= backAt) badges.v2 = { text: 'retirée', status: 'ok' }
    if (onV2 && m >= decided && !canRollback) badges.v1 = { text: 'ne lit plus la base', status: 'hot' }
    frames.push({
      t,
      load: { v1: isDown ? 0 : 0.5 * (1 - s) + 0.05, v2: s * 0.5 },
      down: isDown ? ['v1'] : [],
      hidden: m < DEPLOY - 1 ? ['v2'] : [],
      badges,
      metrics: { err: errNow, total: (acc / HOUR) * 100, share: s * 100 },
    })
    const toV2 = onV2 && (k % 20) / 20 < s
    const fail = (toV2 && k % 3 === 0) || isDown
    const srv = toV2 ? 'v2' : 'v1'
    events.push(
      fail
        ? { t, path: ['users', 'lb', srv, 'lb', 'users'], kind: 'err', dur: 2 }
        : { t, path: ['users', 'lb', srv, 'db', srv, 'lb', 'users'], kind: 'req', dur: 2.6 },
    )
    k++
  }

  const checks = [
    { label: 'Requêtes en erreur ≤ 0,1 % sur l’heure', ok: errPct <= 0.1, detail: `${fr(errPct)} % des requêtes de l’heure` },
    { label: 'Aucun downtime (coupure)', ok: down === 0, detail: down ? `${DOWNTIME} min d’arrêt pendant le remplacement` : 'les anciens serveurs tournent jusqu’à la bascule du trafic' },
    { label: 'Rollback possible', ok: canRollback, detail: canRollback ? 'la v1 lit toujours la base' : 'la v1 ne connaît pas la colonne renommée' },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: deployInsight(strategy, rollback, migration, pass) }
}

function deployInsight(strategy: string, rollback: string, migration: string, pass: boolean) {
  if (pass)
    return 'Ça tient ! Seuls 5 % des clients voient la v2. Le taux d’erreur du canary dépasse celui des anciens serveurs : rollback automatique en 2 minutes. Et comme la migration ne casse rien, la v1 relit la base sans problème.'
  if (migration === 'breaking')
    return 'La v2 a renommé une colonne : la v1 ne sait plus lire la base, rollback impossible. Migration en deux temps (expand / contract) : ajouter la nouvelle colonne et écrire dans les deux, puis supprimer l’ancienne quand plus personne ne la lit.'
  if (strategy === 'bigbang') return 'Arrêter tous les serveurs pour installer la v2 coupe le site, puis envoie tout le monde sur la version boguée.'
  if (strategy === 'bluegreen')
    return 'Le blue-green évite la coupure et permet de rebasculer d’un coup, mais 100 % des clients découvrent le bug en même temps. Commence par une petite fraction du trafic.'
  if (rollback === 'manual')
    return 'Le canary limite les dégâts, mais il faut 20 minutes pour qu’un humain remarque et décide. Compare automatiquement le canary aux anciens serveurs et fais le rollback sans attendre.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

const edges = (): IsoEdge[] => [
  { id: 'e-users-lb', from: 'users', to: 'lb', arrow: 'both' },
  { id: 'e-lb-v1', from: 'lb', to: 'v1', via: [[0, 2], [0, -2]], arrow: 'both' },
  { id: 'e-lb-v2', from: 'lb', to: 'v2', via: [[0, 2], [0, 6]], arrow: 'both' },
  { id: 'e-v1-db', from: 'v1', to: 'db', via: [[7, -2], [7, 2]], arrow: 'both' },
  { id: 'e-v2-db', from: 'v2', to: 'db', via: [[7, 6], [7, 2]], arrow: 'both' },
]

export const deployNodes = [
  { id: 'users', shape: 'laptop' as const, at: [-8, 2] as [number, number] },
  { id: 'lb', shape: 'block' as const, at: [-4, 2] as [number, number], icon: Network, title: 'Load balancer (répartiteur)' },
  { id: 'v1', shape: 'block' as const, at: [3, -2] as [number, number], icon: Server, title: 'v1', subtitle: 'en service' },
  { id: 'v2', shape: 'block' as const, at: [3, 6] as [number, number], icon: Server, title: 'v2', subtitle: 'nouvelle' },
  { id: 'db', shape: 'cylinder' as const, at: [10, 2] as [number, number], icon: Database, title: 'Database (base)' },
]

export const deploy: SandboxScenario = {
  id: 'deploy',
  title: 'Construis-le : la mise en production du vendredi',
  situation: [
    'La **v2** part en production à 8 min. Elle contient un bug que les tests n’ont pas vu : **30 %** de ses requêtes échouent.',
    'Elle **renomme** aussi une colonne de la base (`adresse` → `adresse_livraison`).',
    'Choisis comment déployer, comment faire le **rollback** (retour arrière), et comment migrer la base.',
  ],
  goal: '≤ 0,1 % d’erreurs sur l’heure, aucune coupure, rollback possible.',
  fixedNodes: deployNodes,
  labels: [{ id: 'l-users', node: 'users', text: 'clients', icon: Laptop, dy: 88 }],
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'strategy',
      label: 'Déploiement',
      default: 'bigbang',
      options: [
        { value: 'bigbang', label: 'Big bang (tout remplacer d’un coup)', hint: 'Arrêt, installation, redémarrage.' },
        { value: 'bluegreen', label: 'Blue-green (bleu-vert)', hint: 'Une copie complète, puis bascule du trafic.' },
        { value: 'canary', label: 'Canary (canari) 5 %', hint: 'Une petite part du trafic d’abord.' },
      ],
    },
    {
      id: 'rollback',
      label: 'Rollback',
      default: 'manual',
      options: [
        { value: 'manual', label: 'Manuel', hint: 'Quelqu’un remarque et décide.' },
        { value: 'auto', label: 'Automatique', hint: 'Si les erreurs dépassent celles de la v1.' },
      ],
    },
    {
      id: 'migration',
      label: 'Migration de la base',
      default: 'breaking',
      options: [
        { value: 'breaking', label: 'Renommer la colonne' },
        { value: 'expand', label: 'Expand / contract (en deux temps)', hint: 'Ajouter, écrire dans les deux, supprimer plus tard.' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'err', label: 'Erreurs', unit: '%', danger: (v) => v > 1 },
    { key: 'total', label: 'Sur l’heure', unit: '%', danger: (v) => v > 0.1 },
    { key: 'share', label: 'Trafic v2', unit: '%' },
  ],
  simulate: simulateDeploy,
  speed: 1,
  timeLabel: (t, d) => `${Math.round(t * MIN_PER_S)} min / ${d * MIN_PER_S} min`,
  hints: ['Et si seuls quelques clients essayaient la v2 d’abord ?', 'Après un rollback, la v1 sait-elle lire ce que la v2 a écrit ?'],
}

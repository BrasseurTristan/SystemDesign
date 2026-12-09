import { Archive, Database, Globe, Laptop, Server } from 'lucide-react'
import type { IsoEdge } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const DURATION = 16
const DT = 0.25
const MIN_PER_S = 4 // 16 s de simulation = 64 minutes
const INCIDENT = 8 // minute où la région Paris est perdue
const MAX_RTO = 15 // minutes
const MAX_RPO = 1 // minute
const MAX_COST = 150 // % du coût d'une seule région

/** Hypothèses de l'exercice, dans l'ordre de grandeur du pilier Fiabilité d'AWS Well-Architected (REL13-BP02). */
const STRATEGY: Record<string, { rto: number; cost: number; label: string }> = {
  backup: { rto: 360, cost: 105, label: 'le backup and restore' },
  pilot: { rto: 40, cost: 115, label: 'le pilot light' },
  warm: { rto: 8, cost: 140, label: 'le warm standby' },
  active: { rto: 0, cost: 200, label: 'l’active-active' },
}
const UNTESTED_PENALTY = 120 // la procédure jamais jouée casse : script obsolète, droits manquants…
const RPO_MIN: Record<string, number> = { daily: 18 * 60, continuous: 1 / 60 }

const fmtMin = (m: number) => (m >= 60 ? `${Math.round(m / 6) / 10} h`.replace('.', ',') : m < 1 ? `${Math.round(m * 60)} s` : `${Math.round(m)} min`)

export function simulateDisasterRecovery(config: SimConfig): SimResult {
  const strategy = config.settings.strategy ?? 'backup'
  const data = config.settings.data ?? 'daily'
  const drills = config.settings.drills ?? 'never'
  const s = STRATEGY[strategy] ?? STRATEGY.backup
  // L'actif-actif sert du trafic en permanence dans les deux régions : sa bascule est exercée tous les jours.
  const rto = s.rto + (drills === 'never' && strategy !== 'active' ? UNTESTED_PENALTY : 0)
  const rpo = RPO_MIN[data] ?? RPO_MIN.daily
  const backAt = INCIDENT + rto

  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const m = t * MIN_PER_S
    const lostA = m >= INCIDENT
    const recovered = m >= backAt
    const outage = lostA && !recovered
    const badges: SimFrame['badges'] = {}
    if (lostA) badges['app-a'] = { text: 'région perdue', status: 'hot' }
    if (outage)
      badges['app-b'] = {
        text: drills === 'never' && strategy !== 'active' && m >= INCIDENT + s.rto ? 'la procédure échoue…' : strategy === 'backup' ? 'restauration…' : 'démarrage…',
        status: 'warn',
      }
    else if (recovered && lostA) badges['app-b'] = { text: strategy === 'active' ? 'absorbe tout le trafic' : 'a pris le relais', status: 'ok' }
    if (lostA && recovered) badges['db-b'] = { text: `${fmtMin(rpo)} de données perdues`, status: rpo <= MAX_RPO ? 'ok' : 'hot' }
    // Ce qui existe dans la région de secours avant l'incident.
    const hidden: string[] = []
    const preB = strategy === 'backup' ? [] : strategy === 'pilot' ? ['db-b'] : ['app-b', 'db-b']
    for (const id of ['app-b', 'db-b']) if (!preB.includes(id) && !recovered) hidden.push(id)
    frames.push({
      t,
      load: {
        'app-a': lostA ? 0 : strategy === 'active' ? 0.35 : 0.6,
        'app-b': recovered && lostA ? 0.7 : strategy === 'active' ? 0.35 : strategy === 'warm' ? 0.1 : 0,
      },
      down: lostA ? ['app-a', 'db-a'] : [],
      hidden,
      badges,
      metrics: { up: outage ? 0 : 100, rpo: lostA && recovered ? rpo : 0, cost: s.cost },
    })
    if (k % 3 === 0) {
      const toB = (strategy === 'active' && !lostA && k % 6 === 0) || (lostA && recovered)
      if (outage) events.push({ t, path: ['users', 'dns', 'app-a'], kind: 'err', dur: 1.6, stopAt: 0.85 })
      else {
        const [app, db] = toB ? ['app-b', 'db-b'] : ['app-a', 'db-a']
        events.push({ t, path: ['users', 'dns', app, db, app, 'dns', 'users'], kind: 'req', dur: 2.6 })
      }
    }
    if (!lostA && k % 8 === 0) {
      if (data === 'continuous' && strategy !== 'backup') events.push({ t: t + 0.5, path: ['db-a', 'db-b'], kind: 'hs', dur: 1.2 })
      else events.push({ t: t + 0.5, path: ['db-a', 'bk'], kind: 'hs', dur: 1.2 })
    }
    k++
  }

  const checks = [
    {
      label: `Service rétabli en ≤ ${MAX_RTO} min (RTO)`,
      ok: rto <= MAX_RTO,
      detail:
        drills === 'never' && strategy !== 'active'
          ? `${fmtMin(rto)} : la procédure n’avait jamais été jouée`
          : `${fmtMin(rto)} avec ${s.label}`,
    },
    {
      label: `Données perdues ≤ ${MAX_RPO} min (RPO)`,
      ok: rpo <= MAX_RPO,
      detail: data === 'daily' ? 'le dernier backup date de la nuit : 18 h d’écritures perdues' : 'la réplication continue n’a qu’une seconde de replication lag',
    },
    { label: `Coût ≤ ${MAX_COST} % d’une seule région`, ok: s.cost <= MAX_COST, detail: `${s.cost} %` },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: drInsight(strategy, data, drills, pass) }
}

function drInsight(strategy: string, data: string, drills: string, pass: boolean) {
  if (pass)
    return 'Ça tient ! Une copie réduite de la production tourne déjà à Francfort et reçoit les données en continu. Quand Paris disparaît, on l’agrandit et on y bascule le trafic en quelques minutes, avec une procédure répétée à chaque exercice.'
  if (strategy === 'active')
    return 'L’active-active ne perd presque rien et bascule instantanément, mais tu paies deux régions complètes en permanence : au-delà du budget. Un warm standby suffit pour un RTO de 15 min.'
  if (strategy === 'backup')
    return 'Tout reconstruire à partir des backups prend des heures : créer l’infrastructure, restaurer la base, vérifier. C’est la stratégie la moins chère, pour les systèmes qui peuvent attendre.'
  if (strategy === 'pilot')
    return 'Le pilot light garde les données à jour, mais les serveurs d’application sont éteints : les démarrer et les dimensionner prend des dizaines de minutes. Garde une petite copie qui tourne déjà.'
  if (data === 'daily')
    return 'Les serveurs de secours sont prêts, mais la base vient du backup de la nuit : toutes les écritures de la journée sont perdues. Réplique les données en continu.'
  if (drills === 'never')
    return 'Sur le papier, le failover prend 8 minutes. Mais personne ne l’a jamais faite : le script référence un serveur supprimé, un droit manque, et il faut deux heures pour s’en sortir. Une reprise qu’on n’a pas testée ne marche pas.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

const edges = (config: SimConfig): IsoEdge[] => {
  const strategy = config.settings.strategy ?? 'backup'
  const out: IsoEdge[] = [
    { id: 'e-users-dns', from: 'users', to: 'dns', arrow: 'both' },
    { id: 'e-dns-a', from: 'dns', to: 'app-a', via: [[-3, -5]], arrow: 'both' },
    { id: 'e-dns-b', from: 'dns', to: 'app-b', via: [[-3, 5]], arrow: 'both' },
    { id: 'e-a', from: 'app-a', to: 'db-a', arrow: 'both' },
    { id: 'e-b', from: 'app-b', to: 'db-b', arrow: 'both' },
    { id: 'e-bk-a', from: 'db-a', to: 'bk', via: [[15, -5]], style: 'dashed', arrow: 'end' },
    { id: 'e-bk-b', from: 'bk', to: 'db-b', via: [[15, 5]], style: 'dashed', arrow: 'end' },
  ]
  if (config.settings.data === 'continuous' && strategy !== 'backup') out.push({ id: 'e-rep', from: 'db-a', to: 'db-b', style: 'dashed', arrow: 'end' })
  return out
}

export const drNodes = [
  { id: 'users', shape: 'laptop' as const, at: [-10, 0] as [number, number] },
  { id: 'dns', shape: 'slab' as const, at: [-3, 0] as [number, number], icon: Globe, title: 'DNS' },
  { id: 'app-a', shape: 'block' as const, at: [3, -5] as [number, number], icon: Server, title: 'App', subtitle: 'Paris' },
  { id: 'db-a', shape: 'cylinder' as const, at: [9, -5] as [number, number], icon: Database, title: 'Database (base)', subtitle: 'Paris' },
  { id: 'app-b', shape: 'block' as const, at: [3, 5] as [number, number], icon: Server, title: 'App', subtitle: 'Francfort' },
  { id: 'db-b', shape: 'cylinder' as const, at: [9, 5] as [number, number], icon: Database, title: 'Database (base)', subtitle: 'Francfort' },
  { id: 'bk', shape: 'slab' as const, at: [15, 0] as [number, number], icon: Archive, title: 'Backups (sauvegardes)' },
]

export const disasterRecovery: SandboxScenario = {
  id: 'disaster-recovery',
  title: 'Construis-le : la région qui disparaît',
  situation: [
    'Ta boutique tourne dans la région **Paris**. À la **minute 8**, la région entière devient inaccessible ; elle ne reviendra pas de la journée.',
    'Le contrat avec tes clients impose un **RTO** (objectif de temps de reprise) **de 15 min** et un **RPO** (objectif de point de reprise) **d’une minute**. Le budget accepte **+50 %** par rapport à une seule région.',
    'Les durées et les coûts de chaque stratégie sont des hypothèses de l’exercice. Choisis la stratégie de **disaster recovery** (reprise après sinistre) à **Francfort**, la façon de copier les données, et si l’équipe s’entraîne.',
  ],
  goal: `RTO ≤ ${MAX_RTO} min, RPO ≤ ${MAX_RPO} min, coût ≤ ${MAX_COST} %.`,
  fixedNodes: drNodes,
  labels: [{ id: 'l-users', node: 'users', text: 'clients', icon: Laptop, dy: 80 }],
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'strategy',
      label: 'Stratégie de reprise',
      default: 'backup',
      options: [
        { value: 'backup', label: 'Backup and restore (sauvegarde et restauration)', hint: 'Rien ne tourne à Francfort ; on reconstruit tout.' },
        { value: 'pilot', label: 'Pilot light (veilleuse)', hint: 'La base est copiée, les serveurs sont éteints.' },
        { value: 'warm', label: 'Warm standby (standby tiède)', hint: 'Une copie réduite tourne déjà.' },
        { value: 'active', label: 'Active-active (actif-actif)', hint: 'Les deux régions servent les clients.' },
      ],
    },
    {
      id: 'data',
      label: 'Copie des données',
      default: 'daily',
      options: [
        { value: 'daily', label: 'Backup chaque nuit' },
        { value: 'continuous', label: 'Réplication continue', hint: 'Asynchrone, environ une seconde de retard.' },
      ],
    },
    {
      id: 'drills',
      label: 'DR drills (exercices de reprise)',
      default: 'never',
      options: [
        { value: 'never', label: 'Jamais', hint: 'La procédure est écrite dans le wiki.' },
        { value: 'quarterly', label: 'Chaque trimestre', hint: 'On bascule pour de vrai et on corrige ce qui casse.' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'up', label: 'Service', unit: '%', danger: (v) => v < 100 },
    { key: 'rpo', label: 'Données perdues', unit: 'min', danger: (v) => v > MAX_RPO },
    { key: 'cost', label: 'Coût', unit: '%', danger: (v) => v > MAX_COST },
  ],
  simulate: simulateDisasterRecovery,
  speed: 1,
  timeLabel: (t, d) => `${Math.round(t * MIN_PER_S)} min / ${d * MIN_PER_S} min`,
  hints: ['Qu’est-ce qui doit déjà tourner à Francfort pour repartir en quelques minutes ?', 'Une procédure qu’on n’a jamais jouée marche-t-elle le jour J ?'],
}

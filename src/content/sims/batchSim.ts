import { Cpu, Database, HardDrive, LayoutDashboard, Laptop } from 'lucide-react'
import type { IsoEdge } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const DURATION = 16 // de 1 h à 9 h du matin, 1 s = 30 min
const DT = 0.25
const START_H = 1
const DEADLINE_H = 6
const HOURS: Record<string, number> = { 'single-json': 40, 'single-parquet': 9, 'cluster-json': 7, 'cluster-parquet': 1.2 }
export const MACHINES = ['m1', 'm2', 'm3']
const MY: Record<string, number> = { m1: -5, m2: 1, m3: 7 }
const MAX_P99 = 300

const hourOf = (t: number) => START_H + t / 2

export function simulateBatch(config: SimConfig): SimResult {
  const source = config.settings.source ?? 'prod'
  const engine = config.settings.engine ?? 'single'
  const format = config.settings.format ?? 'json'
  const cluster = engine === 'cluster'
  const hours = HOURS[`${engine}-${format}`] ?? 40
  const end = START_H + hours
  const onProd = source === 'prod'

  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const h = hourOf(t)
    const running = h < end
    const progress = Math.min(100, ((h - START_H) / hours) * 100)
    const p99 = onProd && running ? 2400 : 120
    const badges: SimFrame['badges'] = {}
    const machines = cluster ? MACHINES : ['m1']
    for (const m of machines) badges[m] = running ? { text: `${Math.round(progress)} %`, status: h > DEADLINE_H ? 'hot' : 'warn' } : { text: 'terminé', status: 'ok' }
    if (onProd) badges.prod = running ? { text: 'full scan en cours', status: 'hot' } : { text: 'libre', status: 'ok' }
    else badges.lake = { text: format === 'parquet' ? 'columnar · par date' : 'JSON brut', status: format === 'parquet' ? 'ok' : 'warn' }
    badges.report = h >= end ? { text: `prêt à ${fmtH(end)}`, status: end <= DEADLINE_H ? 'ok' : 'hot' } : { text: 'en attente', status: h > DEADLINE_H ? 'hot' : 'warn' }
    frames.push({
      t,
      load: { ...(onProd && running ? { prod: 1.2 } : {}), ...Object.fromEntries(machines.map((m) => [m, running ? 0.9 : 0.05])) },
      down: [],
      hidden: [...(cluster ? [] : ['m2', 'm3']), ...(onProd ? ['lake'] : [])],
      badges,
      metrics: { progress: Math.round(progress), p99: h >= 7 ? p99 : 0 },
    })
    if (k % 4 === 0) {
      if (h >= 7) events.push({ t, path: ['users', 'prod', 'users'], kind: onProd && running ? 'err' : 'req', dur: 1.4 })
      if (running) for (const m of machines) events.push({ t: t + 0.2, path: [onProd ? 'prod' : 'lake', m], kind: 'hs', dur: 1.2 })
      if (!onProd && k % 16 === 0) events.push({ t: t + 0.4, path: ['prod', 'lake'], kind: 'hs', dur: 1.2 })
      if (!running && h - end < 1) for (const m of machines) events.push({ t: t + 0.4, path: [m, 'report'], kind: 'hit', dur: 1 })
    }
    k++
  }

  const checks = [
    { label: `Rapport prêt avant ${DEADLINE_H} h`, ok: end <= DEADLINE_H, detail: `calcul de ${fmtDur(hours)} : prêt à ${end > 24 ? 'J+1' : fmtH(end)}` },
    // Même fini avant 7 h, un scan complet de la production est un risque (retards, sauvegardes, clients de nuit) : refusé.
    { label: `Clients à ≤ ${MAX_P99} ms, production jamais scannée`, ok: !onProd, detail: onProd ? 'le calcul relit toute la base de production : clients à 2,4 s' : 'le calcul lit une copie, jamais la production' },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: batchInsight(source, engine, format, pass) }
}

function fmtH(h: number) {
  const hh = Math.floor(h)
  const mm = Math.round((h - hh) * 60)
  return `${hh} h${mm ? String(mm).padStart(2, '0') : ''}`
}
function fmtDur(h: number) {
  return h >= 2 ? `${Math.round(h)} h` : `${Math.round(h * 60)} min`
}

function batchInsight(source: string, engine: string, format: string, pass: boolean) {
  if (pass)
    return 'Ça tient ! La production exporte ses données dans le data lake chaque nuit ; le calcul lit ces copies en columnar format, uniquement les colonnes et les jours utiles, réparti sur des dizaines de machines. Le rapport est prêt avant 2 h 30 et les clients ne voient rien.'
  if (source === 'prod')
    return 'Le calcul lit 2 To directement dans la base de production : elle passe la nuit à servir ce scan, et les premiers clients du matin attendent. Les calculs lourds lisent une copie, dans un data lake (lac de données).'
  if (engine === 'single')
    return 'Une seule machine doit lire 2 To, puis tout décoder et calculer : des heures, même dans un bon format. Découpe les données en blocs traités en parallèle sur un cluster (map), puis regroupe les résultats (reduce).'
  if (format === 'json')
    return 'Le JSON brut oblige à lire et décoder chaque ligne entière, pour toutes les dates. Un columnar format (format en colonnes : Parquet), compressé et rangé par date, ne lit que les colonnes et les jours utiles : bien moins d’octets.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

const edges = (config: SimConfig): IsoEdge[] => {
  const onProd = (config.settings.source ?? 'prod') === 'prod'
  const machines = config.settings.engine === 'cluster' ? MACHINES : ['m1']
  return [
    { id: 'e-users', from: 'users', to: 'prod', arrow: 'both' },
    ...(onProd ? [] : [{ id: 'e-export', from: 'prod', to: 'lake', arrow: 'end' as const, style: 'dashed' as const }]),
    ...machines.map((m) => ({ id: `${onProd ? 'p' : 'l'}-${m}`, from: onProd ? 'prod' : 'lake', to: m, via: [[0, onProd ? -6 : 6], [0, MY[m]]] as [number, number][], arrow: 'end' as const })),
    ...machines.map((m) => ({ id: `r-${m}`, from: m, to: 'report', via: [[9, MY[m]], [9, 1]] as [number, number][], arrow: 'end' as const })),
  ]
}

export const batchNodes = [
  { id: 'users', shape: 'laptop' as const, at: [-12, -6] as [number, number] },
  { id: 'prod', shape: 'cylinder' as const, at: [-5, -6] as [number, number], icon: Database, title: 'Prod DB (base de prod)' },
  { id: 'lake', shape: 'cylinder' as const, at: [-5, 6] as [number, number], icon: HardDrive, title: 'Data lake (lac de données)' },
  ...MACHINES.map((m) => ({ id: m, shape: 'block' as const, at: [4, MY[m]] as [number, number], icon: Cpu, title: 'Compute (calcul)', size: 0.8 })),
  { id: 'report', shape: 'slab' as const, at: [12, 1] as [number, number], icon: LayoutDashboard, title: 'Rapport' },
]

export const batchLabels = [{ id: 'l-users', node: 'users', text: 'clients', icon: Laptop, dy: 88 }]

export const batchSim: SandboxScenario = {
  id: 'batch',
  title: 'Construis-le : le rapport de la nuit',
  situation: [
    'Chaque nuit, la direction veut le chiffre d’affaires par produit et par pays, calculé sur **2 To** d’historique de commandes. Le calcul démarre à **1 h** ; le rapport doit être prêt à **6 h**.',
    'Les premiers clients arrivent vers **7 h** et la base de production doit leur répondre vite.',
    'Choisis où lire les données, avec quoi calculer, et dans quel format les ranger.',
  ],
  goal: 'Rapport avant 6 h, clients jamais ralentis.',
  fixedNodes: batchNodes,
  labels: batchLabels,
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'source',
      label: 'Lire les données',
      default: 'prod',
      options: [
        { value: 'prod', label: 'Dans la base de production' },
        { value: 'lake', label: 'Dans un data lake (lac de données)', hint: 'Une copie exportée chaque nuit dans un object storage (stockage objet).' },
      ],
    },
    {
      id: 'engine',
      label: 'Calcul',
      default: 'single',
      options: [
        { value: 'single', label: 'Un gros script sur une machine' },
        { value: 'cluster', label: 'Réparti sur un cluster (Spark)', hint: 'Map sur chaque bloc, puis reduce.' },
      ],
    },
    {
      id: 'format',
      label: 'Format des données',
      default: 'json',
      options: [
        { value: 'json', label: 'JSON, une ligne par commande' },
        { value: 'parquet', label: 'Parquet, columnar format (format en colonnes), rangé par date' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'progress', label: 'Avancement', unit: '%' },
    { key: 'p99', label: 'Clients p99', unit: 'ms', danger: (v) => v > MAX_P99 },
  ],
  simulate: simulateBatch,
  speed: 1,
  timeLabel: (t) => fmtH(Math.min(9, hourOf(t))),
  hints: ['Le calcul a-t-il besoin de la base de production, ou d’une copie ?', 'Faut-il lire toutes les colonnes de toutes les années pour un rapport par produit ?'],
}

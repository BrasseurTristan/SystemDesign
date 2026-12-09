import { Database, Laptop } from 'lucide-react'
import type { IsoEdge } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'
import { RTT, ZONES } from './geoRoute'

type Zone = (typeof ZONES)[number]
const DURATION = 12
const DT = 0.25
const MAX_P95 = 50
const SHARED_EVERY = 8 // une note partagée Europe–Amérique est modifiée des deux côtés tous les 8 pas

const fr = (v: number) => Math.round(v).toLocaleString('fr-FR')

export function simulateMultiRegion(config: SimConfig): SimResult {
  const writes = config.settings.writes ?? 'primary'
  const replication = config.settings.replication ?? 'async'
  const shared = config.settings.shared ?? 'local'
  const sync = replication === 'sync'
  /** Région qui reçoit l'écriture d'un utilisateur de la zone z sur une note dont la région d'attache est home. */
  const regionFor = (z: Zone, home: Zone): Zone => {
    if (writes === 'primary') return 'us'
    if (writes === 'home' && shared === 'home') return home
    return z
  }
  const cost = (z: Zone, r: Zone) => RTT[z][r] + (sync ? Math.max(...ZONES.filter((o) => o !== r).map((o) => RTT[r][o])) : 0)

  const lat: number[] = []
  let lost = 0
  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const badges: SimFrame['badges'] = {}
    for (const z of ZONES) lat.push(cost(z, regionFor(z, z)))
    const sharedNow = k % SHARED_EVERY === 4
    if (sharedNow) {
      // La note appartient à l'Amérique ; un collègue européen la modifie au même moment.
      const rEu = regionFor('eu', 'us')
      lat.push(cost('eu', rEu))
      if (rEu !== 'us') {
        lost++
        badges['r-us'] = { text: 'conflit : une modification écrasée', status: 'hot' }
      } else badges['r-us'] = { text: 'note partagée : un seul rédacteur', status: 'ok' }
    }
    const sorted = [...lat].sort((a, b) => a - b)
    const p95 = sorted[Math.ceil(sorted.length * 0.95) - 1]
    if (sync) for (const r of ZONES) badges[`r-${r}`] ??= { text: 'attend les 2 autres régions', status: 'warn' }
    const load: Record<string, number> = {}
    for (const r of ZONES) load[`r-${r}`] = ZONES.filter((z) => regionFor(z, z) === r).length * 0.3
    frames.push({ t, load, down: [], hidden: [], badges, metrics: { p95, lost } })

    if (k % 4 === 0)
      ZONES.forEach((z, i) => {
        const r = regionFor(z, z)
        events.push({ t: t + i * 0.3, path: [`u-${z}`, `r-${r}`, `u-${z}`], kind: 'req', dur: 0.8 + cost(z, r) / 120 })
        if (k % 8 === 0) for (const o of ZONES) if (o !== r) events.push({ t: t + i * 0.3 + 0.6, path: [`r-${r}`, `r-${o}`], kind: 'hs', dur: 1.2 })
      })
    if (sharedNow) {
      const rEu = regionFor('eu', 'us')
      events.push({ t: t + 0.2, path: ['u-eu', `r-${rEu}`, 'u-eu'], kind: 'req', dur: 0.8 + cost('eu', rEu) / 120 })
      events.push({ t: t + 0.2, path: ['u-us', 'r-us', 'u-us'], kind: 'req', dur: 1 })
      if (rEu !== 'us') events.push({ t: t + 1.2, path: ['r-eu', 'r-us'], kind: 'err', dur: 1.2 })
    }
    k++
  }

  const sorted = [...lat].sort((a, b) => a - b)
  const p95 = sorted[Math.ceil(sorted.length * 0.95) - 1]
  const checks = [
    {
      label: `Écriture p95 ≤ ${MAX_P95} ms`,
      ok: p95 <= MAX_P95,
      detail: sync
        ? `${fr(p95)} ms : chaque écriture attend la région la plus lointaine`
        : writes === 'primary'
          ? `${fr(p95)} ms : l’Asie écrit en Virginie`
          : `${fr(p95)} ms : chacun écrit près de chez lui`,
    },
    {
      label: 'Aucune modification écrasée',
      ok: lost === 0,
      detail: lost ? `${lost} modifications perdues : last write wins` : 'chaque note n’a qu’une région qui l’écrit',
    },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: multiRegionInsight(writes, replication, shared, pass) }
}

function multiRegionInsight(writes: string, replication: string, shared: string, pass: boolean) {
  if (pass)
    return 'Ça tient ! Chaque utilisateur écrit dans sa région, en ~20 ms, et la réplication asynchrone copie ses données ailleurs. Une note n’a qu’une home region : le collègue européen paie un aller-retour vers l’Amérique, mais rien n’est jamais écrasé.'
  if (replication === 'sync')
    return 'En synchrone, chaque écriture attend que la région la plus lointaine confirme : plus de 200 ms, quelle que soit l’organisation. Entre continents, la vitesse de la lumière ne se négocie pas : réplique en asynchrone.'
  if (writes === 'primary')
    return 'Une seule région écrit : pas de conflit, mais les clients d’Asie et d’Europe traversent un océan à chaque écriture. Rapproche les écritures des utilisateurs.'
  if (writes === 'everywhere')
    return 'Chaque région accepte tout : quand deux collègues modifient la même note des deux côtés de l’Atlantique, le last write wins (la dernière écriture gagne) et l’autre disparaît. Donne à chaque note une seule région qui l’écrit.'
  if (shared === 'local')
    return 'La note partagée est écrite à la fois en Europe et en Amérique : deux rédacteurs, donc des conflits. Les écritures sur une note doivent partir vers sa home region, même si c’est loin.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

const Y: Record<Zone, number> = { eu: -6, us: 0, as: 6 }

const edges = (config: SimConfig): IsoEdge[] => {
  const writes = config.settings.writes ?? 'primary'
  const out: IsoEdge[] = []
  for (const z of ZONES) {
    if (writes === 'primary') out.push({ id: `e-${z}`, from: `u-${z}`, to: 'r-us', via: z === 'us' ? undefined : [[-2, Y[z]], [-2, 0]], arrow: 'both' })
    else out.push({ id: `e-${z}`, from: `u-${z}`, to: `r-${z}`, arrow: 'both' })
  }
  if (writes === 'home' && config.settings.shared === 'home')
    out.push({ id: 'e-shared', from: 'u-eu', to: 'r-us', via: [[-2, -6], [-2, -3], [1, -3], [1, 0]], style: 'dashed', arrow: 'both' })
  out.push({ id: 'rep-eu-us', from: 'r-eu', to: 'r-us', via: [[10, -6], [10, 0]], style: 'dashed', arrow: 'both' })
  out.push({ id: 'rep-us-as', from: 'r-us', to: 'r-as', via: [[10, 0], [10, 6]], style: 'dashed', arrow: 'both' })
  out.push({ id: 'rep-eu-as', from: 'r-eu', to: 'r-as', via: [[12, -6], [12, 6]], style: 'dashed', arrow: 'both' })
  return out
}

export const multiRegionNodes = [
  { id: 'u-eu', shape: 'laptop' as const, at: [-8, -6] as [number, number] },
  { id: 'u-us', shape: 'laptop' as const, at: [-8, 0] as [number, number] },
  { id: 'u-as', shape: 'laptop' as const, at: [-8, 6] as [number, number] },
  { id: 'r-eu', shape: 'cylinder' as const, at: [5, -6] as [number, number], icon: Database, title: 'Paris' },
  { id: 'r-us', shape: 'cylinder' as const, at: [5, 0] as [number, number], icon: Database, title: 'Virginie' },
  { id: 'r-as', shape: 'cylinder' as const, at: [5, 6] as [number, number], icon: Database, title: 'Singapour' },
]

export const multiRegionLabels = [
  { id: 'l-eu', node: 'u-eu', text: 'utilisateurs · Europe', icon: Laptop, dy: 80 },
  { id: 'l-us', node: 'u-us', text: 'utilisateurs · Amérique', icon: Laptop, dy: 80 },
  { id: 'l-as', node: 'u-as', text: 'utilisateurs · Asie', icon: Laptop, dy: 80 },
]

export const multiRegion: SandboxScenario = {
  id: 'multi-region',
  title: 'Construis-le : des notes sur trois continents',
  situation: [
    'Une application de notes a des utilisateurs en **Europe**, en **Amérique** et en **Asie**, et une base dans chaque région. Les allers-retours sont les mêmes que dans l’exercice précédent : ~20 ms sur son continent, 90 à 210 ms ailleurs.',
    'Quelques notes sont **partagées** entre collègues d’Europe et d’Amérique, qui les modifient parfois **au même moment**.',
    'Choisis où partent les écritures, comment les régions se répliquent, et où vont les écritures sur une note partagée : vers l’auteur ou vers sa **home region** (région d’attache).',
  ],
  goal: `Écriture p95 ≤ ${MAX_P95} ms, aucune modification écrasée.`,
  fixedNodes: multiRegionNodes,
  labels: multiRegionLabels,
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'writes',
      label: 'Où écrire',
      default: 'primary',
      options: [
        { value: 'primary', label: 'Tout en Virginie', hint: 'Une primary (base principale), des read replicas (répliques en lecture) ailleurs.' },
        { value: 'everywhere', label: 'Dans chaque région', hint: 'Active-active (actif-actif) ; en cas de conflit, last write wins (la dernière écriture gagne).' },
        { value: 'home', label: 'Dans la home region (région d’attache)', hint: 'Chaque utilisateur et ses notes ont une région.' },
      ],
    },
    {
      id: 'replication',
      label: 'Réplication entre régions',
      default: 'async',
      options: [
        { value: 'sync', label: 'Synchrone', hint: 'L’écriture attend la copie dans les autres régions.' },
        { value: 'async', label: 'Asynchrone', hint: 'Copie quelques instants plus tard.' },
      ],
    },
    {
      id: 'shared',
      label: 'Écrire sur une note d’un autre continent',
      default: 'local',
      options: [
        { value: 'local', label: 'Dans la région de l’auteur' },
        { value: 'home', label: 'Dans la home region de la note' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'p95', label: 'Écriture p95', unit: 'ms', danger: (v) => v > MAX_P95 },
    { key: 'lost', label: 'Écrasées', unit: '', danger: (v) => v > 0 },
  ],
  simulate: simulateMultiRegion,
  speed: 1,
  hints: ['Qui peut écrire une même note, et depuis où ?', 'Combien de temps faut-il pour qu’une écriture traverse le Pacifique ?'],
}

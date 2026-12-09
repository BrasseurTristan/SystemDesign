import { Bus, Car, Layers, Warehouse } from 'lucide-react'
import type { IsoEdge, IsoNode } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

// Hypothèses de l'exercice : 2 niveaux ; par niveau, une rangée de 10 places larges
// (près de l'entrée, parcourue d'abord) puis une rangée de 2 places moto et 8 compactes.
type Size = 0 | 1 | 2 // MOTORCYCLE, COMPACT, LARGE
type Kind = 'moto' | 'car' | 'bus'

interface Spot {
  level: number
  row: number
  number: number
  size: Size
  vehicle: string | null
}

const DT = 0.5
const LEVELS = 2
const PER_ROW = 10

export function buildLot(): Spot[] {
  const spots: Spot[] = []
  for (let level = 0; level < LEVELS; level++) {
    for (let n = 0; n < PER_ROW; n++) spots.push({ level, row: 0, number: n, size: 2, vehicle: null })
    for (let n = 0; n < PER_ROW; n++) spots.push({ level, row: 1, number: n, size: n < 2 ? 0 : 1, vehicle: null })
  }
  return spots
}

const minSize = (kind: Kind): Size => (kind === 'moto' ? 0 : kind === 'car' ? 1 : 2)

type Step = { arrive: string; kind: Kind } | { leave: string }

const arrive = (id: string, kind: Kind): Step => ({ arrive: id, kind })
const leave = (id: string): Step => ({ leave: id })

/** Le scénario de la journée (hypothèse d'exercice). */
export const SCRIPT: Step[] = [
  ...['m1', 'm2', 'm3'].map((id) => arrive(id, 'moto')),
  ...Array.from({ length: 12 }, (_, i) => arrive(`c${i + 1}`, 'car')),
  arrive('b1', 'bus'),
  ...['c13', 'c14', 'c15', 'c16', 'c17', 'c18'].map((id) => arrive(id, 'car')),
  arrive('b2', 'bus'),
  leave('b1'),
  leave('c18'),
  arrive('c19', 'car'),
  arrive('b3', 'bus'),
  leave('b2'),
  arrive('b4', 'bus'),
]

function findSpots(spots: Spot[], kind: Kind, bus: string, fit: string): Spot[] | null {
  const free = spots.filter((s) => s.vehicle === null)
  if (kind === 'bus') {
    const large = free.filter((s) => s.size === 2)
    if (bus === 'one') return large.length ? [large[0]] : null
    if (bus === 'any5') return large.length >= 5 ? large.slice(0, 5) : null
    // 5 places larges consécutives, dans la même rangée du même niveau.
    for (const start of large) {
      const run = [0, 1, 2, 3, 4].map((k) =>
        large.find((s) => s.level === start.level && s.row === start.row && s.number === start.number + k),
      )
      if (run.every(Boolean)) return run as Spot[]
    }
    return null
  }
  const fitting = free.filter((s) => s.size >= minSize(kind))
  if (!fitting.length) return null
  if (fit === 'first') return [fitting[0]]
  const smallest = Math.min(...fitting.map((s) => s.size))
  return [fitting.find((s) => s.size === smallest)!]
}

const isConsecutiveRun = (taken: Spot[]) =>
  taken.length === 5 &&
  taken.every((s) => s.size === 2 && s.level === taken[0].level && s.row === taken[0].row && s.number === taken[0].number + taken.indexOf(s))

export function simulateParking(config: SimConfig): SimResult {
  const bus = config.settings.bus ?? 'one'
  const fit = config.settings.fit ?? 'first'
  const leaving = config.settings.leave ?? 'forget'
  const spots = buildLot()
  const taken = new Map<string, Spot[]>()
  let parked = 0
  let refused = 0
  let misparked = 0
  const refusedIds: string[] = []

  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  SCRIPT.forEach((step, i) => {
    const t = i * DT
    if ('leave' in step) {
      const mine = taken.get(step.leave) ?? []
      // clear_spots() : chaque place est rendue. Sinon, elle reste occupée par un véhicule parti.
      if (leaving === 'clear') for (const s of mine) s.vehicle = null
      taken.delete(step.leave)
      const level = mine[0]?.level ?? 0
      events.push({ t, path: [`level${level}`, 'lot', 'gate'], kind: 'res', dur: 0.4 })
    } else {
      const found = findSpots(spots, step.kind, bus, fit)
      if (!found) {
        refused++
        refusedIds.push(step.arrive)
        events.push({ t, path: ['gate', 'lot', 'level0'], kind: 'err', dur: 0.45, stopAt: 0.6 })
      } else {
        for (const s of found) s.vehicle = step.arrive
        taken.set(step.arrive, found)
        parked++
        if (step.kind === 'bus' && !isConsecutiveRun(found)) misparked++
        events.push({ t, path: ['gate', 'lot', `level${found[0].level}`], kind: step.kind === 'bus' ? 'hit' : 'req', dur: 0.45 })
      }
    }
    const badges: SimFrame['badges'] = {}
    const load: Record<string, number> = { gate: 0.3, lot: 0.4 }
    for (let level = 0; level < LEVELS; level++) {
      const mine = spots.filter((s) => s.level === level)
      const used = mine.filter((s) => s.vehicle !== null).length
      const ghosts = mine.filter((s) => s.vehicle !== null && !taken.has(s.vehicle)).length
      load[`level${level}`] = used / mine.length
      badges[`level${level}`] = {
        text: ghosts ? `${used}/${mine.length} · ${ghosts} fantômes` : `${used}/${mine.length}`,
        status: ghosts ? 'hot' : used === mine.length ? 'warn' : 'ok',
      }
    }
    if (refused) badges.gate = { text: `refusés : ${refusedIds.join(', ')}`, status: 'hot' }
    frames.push({ t, load, down: [], badges, metrics: { parked, refused, misparked } })
  })

  const checks = [
    {
      label: 'Aucun véhicule refusé',
      ok: refused === 0,
      detail: refused ? `refusés : ${refusedIds.join(', ')}` : 'chaque véhicule trouve une place',
    },
    {
      label: 'Chaque bus occupe 5 places larges consécutives',
      ok: misparked === 0,
      detail: misparked ? `${misparked} bus garés en travers` : 'chaque bus tient dans une seule rangée',
    },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: SCRIPT.length * DT, frames, events, checks, pass, insight: parkingInsight(bus, fit, leaving, pass) }
}

function parkingInsight(bus: string, fit: string, leaving: string, pass: boolean) {
  if (pass)
    return 'Ça tient ! Les voitures et les motos prennent la plus petite place qui leur convient : les places larges restent libres pour les bus. Chaque bus cherche 5 places larges à la suite, dans la même rangée. Et `clear_spots()` rend les places au départ.'
  if (bus === 'one') return 'Un bus sur une seule place large déborde sur les voisines : la règle du Primer demande 5 places larges consécutives.'
  if (bus === 'any5') return 'Cinq places larges éparpillées ne font pas une place de bus : le bus b3 se retrouve à cheval sur des places séparées. Il faut 5 places à la suite, dans la même rangée.'
  if (leaving === 'forget')
    return 'Les véhicules partent, mais leurs places restent marquées occupées : des « fantômes ». Au départ, `clear_spots()` doit appeler `remove_vehicle()` sur chaque place prise.'
  if (fit === 'first')
    return 'Au premier emplacement venu, motos et voitures remplissent la rangée des places larges, près de l’entrée. Plus de 5 places larges à la suite : les bus repartent. Donne à chacun la plus petite place qui lui convient.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

export const parkingNodes: IsoNode[] = [
  { id: 'gate', shape: 'block', at: [-12, 0], icon: Car, title: 'Entrée', subtitle: 'motos · voitures · bus' },
  { id: 'lot', shape: 'block', at: [-3, 0], icon: Warehouse, title: 'ParkingLot', subtitle: 'park_vehicle()' },
  { id: 'level0', shape: 'slab', at: [6, -4], size: 2.5, icon: Layers, title: 'Level 0 (niveau 0)', subtitle: '10 L · 2 M · 8 C' },
  { id: 'level1', shape: 'slab', at: [6, 4], size: 2.5, icon: Layers, title: 'Level 1 (niveau 1)', subtitle: '10 L · 2 M · 8 C' },
]

export const parkingEdges: IsoEdge[] = [
  { id: 'e-gate', from: 'gate', to: 'lot', arrow: 'end' },
  { id: 'e-l0', from: 'lot', to: 'level0', arrow: 'end' },
  { id: 'e-l1', from: 'lot', to: 'level1', arrow: 'end' },
]

export const parkingSandbox: SandboxScenario = {
  id: 'ood-parking-lot',
  title: 'Construis-le : le parking à deux niveaux',
  situation: [
    'Dans l’exercice, chaque niveau a une rangée de **10 places larges**, près de l’entrée, puis une rangée de **2 places moto et 8 compactes**.',
    'Dans la journée arrivent 3 motos, 19 voitures et 4 bus ; certains repartent. Un bus a besoin de **5 places larges consécutives**.',
    'Règle comment `Level` choisit une place, comment un bus se gare, et ce qui se passe au départ.',
  ],
  goal: 'Aucun véhicule refusé, et chaque bus sur 5 places larges consécutives.',
  fixedNodes: parkingNodes,
  labels: [{ id: 'l-bus', node: 'gate', text: '4 bus', icon: Bus, dy: 80 }],
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'fit',
      label: 'Place d’une moto ou d’une voiture',
      default: 'first',
      options: [
        { value: 'first', label: 'La première qui convient', hint: 'Dans l’ordre de parcours : les larges d’abord.' },
        { value: 'smallest', label: 'La plus petite qui convient', hint: 'Moto → moto, voiture → compacte, sinon plus grand.' },
      ],
    },
    {
      id: 'bus',
      label: 'Place d’un bus',
      default: 'one',
      options: [
        { value: 'one', label: 'Une place large' },
        { value: 'any5', label: '5 places larges libres, où qu’elles soient' },
        { value: 'consecutive5', label: '5 places larges consécutives, même rangée' },
      ],
    },
    {
      id: 'leave',
      label: 'Au départ d’un véhicule',
      default: 'forget',
      options: [
        { value: 'forget', label: 'Rien : le véhicule s’en va' },
        { value: 'clear', label: 'clear_spots() libère chaque place prise' },
      ],
    },
  ],
  edges: () => parkingEdges,
  metrics: [
    { key: 'parked', label: 'Garés', unit: '' },
    { key: 'refused', label: 'Refusés', unit: '', danger: (v) => v > 0 },
    { key: 'misparked', label: 'Bus en travers', unit: '', danger: (v) => v > 0 },
  ],
  simulate: simulateParking,
  speed: 1,
  hints: ['Si une voiture prend une place large, qui en manquera ?', 'Quand un bus part, qui rend ses 5 places ?'],
}

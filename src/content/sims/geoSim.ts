import { Database, Grid3x3, Laptop, Server } from 'lucide-react'
import type { IsoEdge } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const DURATION = 12
const DT = 0.25
const MAX_P95 = 50
/** Restaurants examinés pour un rayon de 1 km, et coût par requête. */
const PLAN: Record<string, { candidates: number; cells: number; ms: number }> = {
  bbox: { candidates: 180_000, cells: 0, ms: 420 }, // deux index séparés : toute la bande de latitude
  '4': { candidates: 22_000, cells: 9, ms: 160 }, // cellules de ~39 km
  '6': { candidates: 140, cells: 9, ms: 6 }, // cellules de ~1,2 km × 0,6 km
  '8': { candidates: 120, cells: 2_700, ms: 95 }, // cellules de ~38 m : des milliers de cellules à lire
}

export function simulateGeo(config: SimConfig): SimResult {
  const index = config.settings.index ?? 'bbox'
  const precision = config.settings.precision ?? '4'
  const border = config.settings.border ?? 'own'
  const geo = index === 'geohash'
  const plan = geo ? PLAN[precision] : PLAN.bbox
  const missed = geo && border === 'own' ? 38 : 0 // % des restaurants proches situés dans une cellule voisine

  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const badges: SimFrame['badges'] = {
      db: { text: `${plan.candidates.toLocaleString('fr-FR')} restaurants lus`, status: plan.ms > MAX_P95 ? 'hot' : 'ok' },
    }
    if (geo) badges.geo = { text: border === 'own' ? '1 cellule' : `${plan.cells.toLocaleString('fr-FR')} cellules`, status: missed ? 'warn' : 'ok' }
    frames.push({
      t,
      load: { db: Math.min(1.5, 0.2 + plan.ms / 150) },
      down: [],
      hidden: geo ? [] : ['geo'],
      badges,
      metrics: { p95: plan.ms, read: plan.candidates, missed },
    })
    if (k % 2 === 0) {
      const slow = plan.ms > MAX_P95
      if (geo) {
        events.push({ t, path: ['phone', 'api', 'geo'], kind: 'req', dur: 1 })
        events.push({ t: t + 1, path: ['geo', 'db', 'api', 'phone'], kind: slow ? 'err' : missed && k % 4 === 0 ? 'err' : 'res', dur: slow ? 2 : 1.4 })
      } else events.push({ t, path: ['phone', 'api', 'db', 'api', 'phone'], kind: slow ? 'err' : 'req', dur: 3 })
    }
    k++
  }

  const checks = [
    { label: `Recherche p95 ≤ ${MAX_P95} ms`, ok: plan.ms <= MAX_P95, detail: `${plan.ms} ms, ${plan.candidates.toLocaleString('fr-FR')} restaurants examinés` },
    { label: 'Aucun restaurant proche oublié', ok: missed === 0, detail: missed ? `${missed} % des restaurants à moins d’1 km sont dans une cellule voisine` : 'la cellule et ses 8 voisines couvrent le rayon' },
  ]
  if (!geo) checks[1] = { label: checks[1].label, ok: true, detail: 'le rectangle couvre tout le rayon' }
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: geoInsight(index, precision, border, pass) }
}

function geoInsight(index: string, precision: string, border: string, pass: boolean) {
  if (pass)
    return 'Ça tient ! Des cellules d’environ 1 km, à peu près la taille du rayon cherché : la cellule de l’utilisateur et ses 8 voisines contiennent une centaine de restaurants, qu’on trie ensuite par distance exacte.'
  if (index === 'bbox')
    return 'Deux index séparés sur la latitude et la longitude : la base utilise l’un, et lit toute la bande de latitude de 2 km de large, qui traverse le pays. Il faut un index qui découpe le plan en deux dimensions.'
  if (precision === '4') return 'Des cellules de 39 km pour un rayon d’1 km : chaque recherche lit des dizaines de milliers de restaurants pour en garder une centaine.'
  if (precision === '8') return 'Des cellules de 38 m : il en faut des milliers pour couvrir 1 km, et chacune est une lecture. Choisis une cellule de la taille du rayon cherché.'
  if (border === 'own')
    return 'L’utilisateur est près du bord de sa cellule : le restaurant à 200 m de l’autre côté de la frontière est oublié. Cherche aussi dans les 8 cellules voisines.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

const edges = (config: SimConfig): IsoEdge[] => [
  { id: 'e-phone', from: 'phone', to: 'api', arrow: 'both' },
  { id: 'e-db', from: 'api', to: 'db', arrow: 'both' },
  ...(config.settings.index === 'geohash' ? [{ id: 'e-geo', from: 'api', to: 'geo', arrow: 'both' as const }, { id: 'e-geo-db', from: 'geo', to: 'db', style: 'dashed' as const }] : []),
]

export const geoNodes = [
  { id: 'phone', shape: 'laptop' as const, at: [-8, 2] as [number, number] },
  { id: 'api', shape: 'block' as const, at: [-2, 2] as [number, number], icon: Server, title: 'API' },
  { id: 'db', shape: 'cylinder' as const, at: [5, 2] as [number, number], icon: Database, title: 'Restaurants', subtitle: '5 M', height: 1.7, size: 1.1 },
  { id: 'geo', shape: 'slab' as const, at: [5, -5] as [number, number], icon: Grid3x3, title: 'Geo index (index géo)', subtitle: 'geohash', size: 1.1 },
]

export const geoSim: SandboxScenario = {
  id: 'geo',
  title: 'Construis-le : les restaurants autour de moi',
  situation: [
    'L’application référence **5 millions** de restaurants. Chaque recherche demande ceux situés à **moins d’1 km** de l’utilisateur, **10 000 fois par seconde**.',
    'Beaucoup d’utilisateurs se trouvent près d’une frontière de cellule : le restaurant le plus proche est parfois juste de l’autre côté.',
    'Choisis l’index, la taille des cellules, et les cellules à consulter.',
  ],
  goal: 'p95 ≤ 50 ms, aucun restaurant proche oublié.',
  fixedNodes: geoNodes,
  labels: [{ id: 'l-phone', node: 'phone', text: 'autour de moi · 1 km', icon: Laptop, dy: 88 }],
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'index',
      label: 'Index',
      default: 'bbox',
      options: [
        { value: 'bbox', label: 'Index sur latitude et sur longitude' },
        { value: 'geohash', label: 'Geohash', hint: 'Le plan découpé en cellules imbriquées.' },
      ],
    },
    {
      id: 'precision',
      label: 'Taille des cellules (geohash)',
      default: '4',
      options: [
        { value: '4', label: '4 caractères · ~39 km' },
        { value: '6', label: '6 caractères · ~1,2 km' },
        { value: '8', label: '8 caractères · ~38 m' },
      ],
    },
    {
      id: 'border',
      label: 'Cellules consultées',
      default: 'own',
      options: [
        { value: 'own', label: 'Celle de l’utilisateur' },
        { value: 'neighbors', label: 'Elle et ses 8 voisines' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'p95', label: 'Recherche p95', unit: 'ms', danger: (v) => v > MAX_P95 },
    { key: 'read', label: 'Restaurants lus', unit: '' },
    { key: 'missed', label: 'Restaurants oubliés', unit: '%', danger: (v) => v > 0 },
  ],
  simulate: simulateGeo,
  speed: 1,
  hints: ['Un index trié par latitude aide-t-il à filtrer la longitude ?', 'Un restaurant à 200 m peut-il être dans une autre cellule ?'],
}

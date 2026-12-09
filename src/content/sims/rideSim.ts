import { Car, Laptop, MemoryStick, Route } from 'lucide-react'
import type { IsoEdge, IsoNode } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

// Hypothèses de l'exercice (aucune n'est un chiffre réel d'une entreprise).
const DURATION = 16
const DT = 0.25
const PEAK_FROM = 6 // la sortie du concert, en temps de lecture
const PEAK_TO = 11
const POSITIONS = 10_000 // 40 000 chauffeurs, une position toutes les 4 s
const DEMAND = 10_000 // recherches, offres et suivi de course, en opérations/s
const CONCERT = 30_000 // opérations/s en plus, toutes à Saint-Denis, au pic
const MEM_CAP = 25_000 // opérations/s qu'un nœud en mémoire encaisse
const SQL_CAP = 1_500 // UPDATE de position/s qu'un nœud SQL encaisse (journal, index)
const RIDES = 12_000 // demandes de course pendant la soirée
const IGNORED = 0.08 // offres ignorées : téléphone dans la poche, chauffeur qui conduit
const RACE = 0.04 // demandes où deux matchers visent le même chauffeur au même instant
const MIN_SERVED = 95

/** Part de chaque ville, pour le découpage par ville. */
const CITY: { id: string; name: string; share: number }[] = [
  { id: 's1', name: 'Paris', share: 0.6 },
  { id: 's2', name: 'Lyon', share: 0.25 },
  { id: 's3', name: 'Marseille', share: 0.15 },
]
const SHARDS = ['s1', 's2', 's3', 's4']

const fr = (v: number, d = 0) => v.toFixed(d).replace('.', ',')

/** Charge de chaque nœud (0..n) à l'instant t. */
function nodeLoads(store: string, shard: string, peak: boolean): Record<string, number> {
  const memory = store === 'memory'
  const extra = peak ? CONCERT : 0
  // En SQL, ce sont les écritures de position qui saturent le nœud.
  const cap = memory ? MEM_CAP : SQL_CAP
  const work = (share: number, concert: number) => (memory ? (POSITIONS + DEMAND) * share + concert : POSITIONS * share)
  const loads: Record<string, number> = {}
  if (shard === 'single') loads.s1 = work(1, extra) / cap
  else if (shard === 'city') for (const c of CITY) loads[c.id] = work(c.share, c.id === 's1' ? extra : 0) / cap
  else for (const s of SHARDS) loads[s] = work(0.25, extra / 4) / cap
  return loads
}

export function simulateRide(config: SimConfig): SimResult {
  const store = config.settings.store ?? 'sql'
  const assign = config.settings.assign ?? 'first'
  const shard = config.settings.shard ?? 'single'
  const used = shard === 'single' ? ['s1'] : shard === 'city' ? ['s1', 's2', 's3'] : SHARDS
  const hidden = SHARDS.filter((s) => !used.includes(s))

  let maxLoad = 0
  let hotNode = 's1'
  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  let doubles = 0
  let served = 0
  let seen = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const peak = t >= PEAK_FROM && t < PEAK_TO
    const loads = nodeLoads(store, shard, peak)
    for (const [id, l] of Object.entries(loads))
      if (l > maxLoad) {
        maxLoad = l
        hotNode = id
      }
    const saturated = Math.max(...Object.values(loads)) > 1
    // Une position en file d'attente vieillit : au-delà de 100 %, l'âge grimpe.
    const age = 4 + Math.max(0, Math.max(...Object.values(loads)) - 1) * 6

    // Courses de cette tranche de temps.
    const rides = (RIDES * DT) / DURATION
    seen += rides
    if (assign === 'first') doubles += rides * RACE
    let ok = rides
    if (assign === 'lock') ok -= rides * IGNORED // le chauffeur qui ignore l'offre reste réservé, le passager attend
    if (saturated) ok -= rides * 0.15 // positions périmées : on envoie des chauffeurs déjà partis
    served += ok

    const badges: SimFrame['badges'] = {}
    for (const id of used) {
      const name = shard === 'city' ? (CITY.find((c) => c.id === id)?.name ?? '') : shard === 'single' ? 'tout' : `bloc ${id.slice(1)}`
      badges[id] = { text: `${name} · ${Math.round(loads[id] * 100)} %`, status: loads[id] > 1 ? 'hot' : loads[id] > 0.8 ? 'warn' : 'ok' }
    }
    badges.match = {
      text: assign === 'first' ? 'lire puis écrire' : assign === 'lock' ? 'SET NX, sans expiration' : 'SET NX EX 15',
      status: assign === 'exclusive' ? 'ok' : 'warn',
    }
    frames.push({
      t,
      load: Object.fromEntries(used.map((id) => [id, Math.min(1.6, loads[id])])),
      down: [],
      hidden,
      badges,
      metrics: { age, doubles: Math.round(doubles), served: (served / seen) * 100 },
    })

    // Positions des chauffeurs.
    if (k % 2 === 0) {
      const target = used[(k / 2) % used.length]
      events.push({ t, path: ['drivers', 'match', target], kind: loads[target] > 1 ? 'err' : 'hs', dur: 1.1 })
    }
    // Demandes de course.
    if (k % 3 === 1) {
      const target = shard === 'city' && peak ? 's1' : used[k % used.length]
      const bad = loads[target] > 1
      events.push({ t, path: ['riders', 'match', target, 'match', 'riders'], kind: bad ? 'err' : 'req', dur: 2.2 })
      if (assign === 'first' && k % 12 === 1) events.push({ t: t + 0.6, path: ['match', 'drivers'], kind: 'err', dur: 0.9 })
      else if (assign === 'lock' && k % 12 === 7) events.push({ t: t + 0.6, path: ['match', 'drivers'], kind: 'err', dur: 0.9, stopAt: 0.8 })
      else events.push({ t: t + 0.6, path: ['match', 'drivers'], kind: 'res', dur: 0.9 })
    }
    k++
  }

  const servedPct = (served / seen) * 100
  const totalDoubles = Math.round(doubles)
  const hotName = shard === 'city' ? (CITY.find((c) => c.id === hotNode)?.name ?? '') : shard === 'single' ? 'Le nœud unique' : `Le bloc ${hotNode.slice(1)}`
  const checks = [
    {
      label: 'Positions à jour : aucun nœud saturé',
      ok: maxLoad <= 1,
      detail: saturationDetail(store, shard, maxLoad, hotName),
    },
    {
      label: 'Aucun chauffeur attribué à deux passagers',
      ok: totalDoubles === 0,
      detail: totalDoubles ? `${totalDoubles} chauffeurs reçoivent deux passagers à la fois` : 'une seule réservation peut réussir par chauffeur',
    },
    {
      label: `≥ ${MIN_SERVED} % des passagers ont un chauffeur`,
      ok: servedPct >= MIN_SERVED,
      detail: `${fr(servedPct, 1)} % servis`,
    },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: rideInsight(store, assign, shard, pass) }
}

function saturationDetail(store: string, shard: string, maxLoad: number, hotName: string) {
  const pct = Math.round(maxLoad * 100)
  if (maxLoad <= 1) return `nœud le plus chargé : ${pct} %`
  if (store === 'sql') {
    const share = shard === 'single' ? 1 : shard === 'city' ? 0.6 : 0.25
    return `${hotName} à ${pct} % : ${(POSITIONS * share).toLocaleString('fr-FR')} UPDATE/s pour ${SQL_CAP.toLocaleString('fr-FR')} possibles`
  }
  return `${hotName} à ${pct} % au pic du concert`
}

function rideInsight(store: string, assign: string, shard: string, pass: boolean) {
  if (pass)
    return 'Ça tient ! Les positions vivent en mémoire, dans un geo index découpé en blocs de cellules répartis selon la charge : la foule du concert se partage entre les nœuds. Et chaque offre réserve le chauffeur de façon atomique, avec une expiration : jamais deux passagers pour un chauffeur, et une offre ignorée passe au suivant après 15 s.'
  if (store === 'sql')
    return 'Une position a 4 secondes de vie, mais la base SQL l’écrit dans son journal et met à jour ses index comme une donnée précieuse : 10 000 UPDATE/s, même répartis sur 4 nœuds, dépassent ce qu’elle encaisse. Les positions s’empilent et vieillissent. Garde-les en mémoire, dans un geo index.'
  if (shard === 'single')
    return 'Un seul nœud tient la soirée ordinaire, mais pas la sortie du concert : 50 000 opérations/s pour 25 000 possibles. Découpe par zone géographique.'
  if (shard === 'city')
    return 'Découper par ville semble naturel, mais le concert est à Saint-Denis : toute la foule tombe sur le nœud de Paris, qui sature, pendant que Lyon et Marseille s’ennuient. C’est un hot spot (zone chaude). Découpe plus fin, en blocs de cellules H3, et répartis les blocs selon la charge.'
  if (assign === 'first')
    return 'Deux matchers lisent « disponible » pour le même chauffeur au même instant, puis écrivent chacun « pris » : c’est une race condition (accès concurrent). Le chauffeur reçoit deux passagers. La réservation doit être une seule opération atomique : SET … NX.'
  if (assign === 'lock')
    return 'La réservation atomique évite les doublons, mais sans expiration, un chauffeur qui ne répond pas reste réservé pour toujours, et son passager attend. Donne une durée de vie à l’offre (EX 15) : passé ce délai, on propose la course au chauffeur suivant.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

export const rideNodes: IsoNode[] = [
  { id: 'drivers', shape: 'laptop', at: [-10, -4], title: 'Chauffeurs' },
  { id: 'riders', shape: 'laptop', at: [-10, 5], title: 'Passagers' },
  { id: 'match', shape: 'block', at: [-2, 0], icon: Route, title: 'Matching', subtitle: 'offres' },
  { id: 's1', shape: 'cylinder', at: [7, -6], icon: MemoryStick, title: 'Shard 1', subtitle: 'positions', size: 1, height: 1 },
  { id: 's2', shape: 'cylinder', at: [7, -2], icon: MemoryStick, title: 'Shard 2', subtitle: 'positions', size: 1, height: 1 },
  { id: 's3', shape: 'cylinder', at: [7, 2], icon: MemoryStick, title: 'Shard 3', subtitle: 'positions', size: 1, height: 1 },
  { id: 's4', shape: 'cylinder', at: [7, 6], icon: MemoryStick, title: 'Shard 4', subtitle: 'positions', size: 1, height: 1 },
]

const edges = (config: SimConfig): IsoEdge[] => {
  const shard = config.settings.shard ?? 'single'
  const used = shard === 'single' ? ['s1'] : shard === 'city' ? ['s1', 's2', 's3'] : SHARDS
  return [
    { id: 'e-drivers', from: 'drivers', to: 'match', arrow: 'both' },
    { id: 'e-riders', from: 'riders', to: 'match', arrow: 'both' },
    ...used.map((id) => ({ id: `e-${id}`, from: 'match', to: id, via: [[3, 0], [3, rideNodes.find((n) => n.id === id)!.at[1]]] as [number, number][], arrow: 'both' as const })),
  ]
}

export const rideSim: SandboxScenario = {
  id: 'ride-hailing',
  title: 'Construis-le : le matching d’une app de VTC',
  situation: [
    'Samedi soir. Dans l’exercice, **40 000 chauffeurs** envoient leur position toutes les **4 s** (10 000 écritures/s), et **12 000 passagers** demandent une course dans la soirée, à Paris (60 % de l’activité), Lyon et Marseille.',
    'À la sortie d’un grand concert à Saint-Denis, **30 000 opérations/s** de plus arrivent d’un coup sur la même zone. Tu as **4 nœuds**. On suppose qu’un nœud en mémoire encaisse **25 000 opérations/s**, et qu’un nœud SQL encaisse **1 500 UPDATE de position/s**. Et 8 % des chauffeurs ne répondent pas à une offre.',
    'Choisis où vivent les positions, comment le **matching** (attribution) réserve un chauffeur, et comment découper les données.',
  ],
  goal: `Aucun nœud saturé, aucun chauffeur pour deux passagers, ≥ ${MIN_SERVED} % des passagers servis.`,
  fixedNodes: rideNodes,
  labels: [
    { id: 'l-drivers', node: 'drivers', text: '1 position / 4 s', icon: Car, dy: 80 },
    { id: 'l-riders', node: 'riders', text: '12 000 demandes', icon: Laptop, dy: 80 },
  ],
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'store',
      label: 'Où garder les positions',
      default: 'sql',
      options: [
        { value: 'sql', label: 'Base SQL, une ligne par chauffeur', hint: 'Durable, avec un index sur la latitude et la longitude.' },
        { value: 'memory', label: 'Magasin en mémoire avec geo index (index géographique)', hint: 'Redis GEOADD / GEOSEARCH. Rien n’est écrit sur disque à chaque position.' },
      ],
    },
    {
      id: 'assign',
      label: 'Réserver un chauffeur',
      default: 'first',
      options: [
        { value: 'first', label: 'Lire « disponible », puis écrire « pris »', hint: 'Deux requêtes séparées, sans lock (verrou).' },
        { value: 'lock', label: 'Réservation atomique, sans expiration', hint: 'SET chauffeur:42 course-981 NX' },
        { value: 'exclusive', label: 'Offre exclusive atomique, expire après 15 s', hint: 'SET chauffeur:42 course-981 NX EX 15' },
      ],
    },
    {
      id: 'shard',
      label: 'Découpage',
      default: 'single',
      options: [
        { value: 'single', label: 'Un seul nœud' },
        { value: 'city', label: 'Un nœud par ville', hint: 'Paris, Lyon, Marseille.' },
        { value: 'cells', label: 'Blocs de cellules H3, répartis selon la charge', hint: 'Une zone très demandée peut être redécoupée.' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'age', label: 'Âge des positions', unit: 's', danger: (v) => v > 8 },
    { key: 'doubles', label: 'Doubles attributions', unit: '', danger: (v) => v > 0 },
    { key: 'served', label: 'Passagers servis', unit: '%', danger: (v) => v < MIN_SERVED },
  ],
  simulate: simulateRide,
  speed: 1,
  hints: [
    'Une position vit 4 secondes : a-t-elle besoin d’être durable ?',
    'Entre « lire disponible » et « écrire pris », un autre matcher peut passer.',
    'Où tombe toute la foule du concert si on découpe par ville ?',
  ],
}

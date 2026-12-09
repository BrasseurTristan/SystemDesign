import { Globe, Laptop, Server } from 'lucide-react'
import type { IsoEdge } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const DURATION = 15
const DT = 0.25
const MIN_PER_S = 4 // 15 s de simulation = 1 heure
const HOUR = 60
const OUTAGE = 20 // minute où la région Virginie tombe
const MAX_P95 = 60
const MAX_ERR = 2

export const ZONES = ['eu', 'us', 'as'] as const
type Zone = (typeof ZONES)[number]
/** Aller-retour (ms) entre les clients d'une zone et une région, hypothèses de l'exercice. */
export const RTT: Record<Zone, Record<Zone, number>> = {
  eu: { eu: 20, us: 90, as: 170 },
  us: { eu: 90, us: 20, as: 210 },
  as: { eu: 170, us: 210, as: 25 },
}
const DETECT = 1.5 // 3 contrôles ratés, toutes les 30 s
const TTL_MIN: Record<string, number> = { '3600': 60, '60': 1 }

const fr = (v: number, d = 1) => v.toFixed(d).replace('.', ',')

export function simulateGeoRoute(config: SimConfig): SimResult {
  const routing = config.settings.routing ?? 'single'
  const health = config.settings.health ?? 'none'
  const ttl = config.settings.ttl ?? '3600'
  const single = routing === 'single'
  const checks = health === 'checks'
  /** Minute où les clients de Virginie atteignent une autre région (Infinity : jamais). */
  const movedAt = !single && checks ? OUTAGE + DETECT + (TTL_MIN[ttl] ?? 60) : Infinity
  const target = (z: Zone, m: number): Zone | null => {
    const r: Zone = single ? 'us' : z
    if (r !== 'us' || m < OUTAGE) return r
    return m >= movedAt ? 'eu' : null // null : la requête part vers la région en panne
  }

  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let failed = 0
  let total = 0
  let k = 0
  const normalP95 = Math.max(...ZONES.map((z) => RTT[z][single ? 'us' : z]))
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const m = t * MIN_PER_S
    const down = m >= OUTAGE
    let failNow = 0
    let worst = 0
    for (const z of ZONES) {
      const r = target(z, m)
      total++
      if (r === null) {
        failed++
        failNow++
      } else worst = Math.max(worst, RTT[z][r])
    }
    const badges: SimFrame['badges'] = {}
    if (down) badges['r-us'] = { text: 'région en panne', status: 'hot' }
    if (checks) badges.dns = { text: down && m >= OUTAGE + DETECT ? 'Virginie retirée' : 'health checks · 30 s', status: down && m >= OUTAGE + DETECT ? 'warn' : 'ok' }
    if (down && failNow && !single && checks && m >= OUTAGE + DETECT) badges['u-us'] = { text: `ancienne réponse en cache · TTL ${ttl} s`, status: 'hot' }
    else if (down && m >= movedAt) badges['u-us'] = { text: 'servis par Paris', status: 'warn' }
    const load: Record<string, number> = {}
    for (const r of ZONES) {
      const n = ZONES.filter((z) => target(z, m) === r).length
      load[`r-${r}`] = n * 0.3
    }
    frames.push({
      t,
      load,
      down: down ? ['r-us'] : [],
      hidden: [],
      badges,
      metrics: { p95: worst, err: (failNow / ZONES.length) * 100, total: (failed / ((DURATION / DT) * ZONES.length)) * 100 },
    })
    if (k % 4 === 0)
      ZONES.forEach((z, i) => {
        const r = target(z, m)
        const at = t + i * 0.3
        if (r === null) events.push({ t: at, path: [`u-${z}`, 'r-us'], kind: 'err', dur: 1.2, stopAt: 0.9 })
        else events.push({ t: at, path: [`u-${z}`, `r-${r}`, `u-${z}`], kind: 'req', dur: 0.8 + RTT[z][r] / 120 })
      })
    if (k % 12 === 0) ZONES.forEach((z, i) => events.push({ t: t + 0.1 + i * 0.2, path: [`u-${z}`, 'dns', `u-${z}`], kind: 'hs', dur: 1 }))
    k++
  }

  const errPct = (failed / total) * 100
  const back = movedAt - OUTAGE
  const checksOut = [
    {
      label: `Latence p95 ≤ ${MAX_P95} ms pour tous, hors panne`,
      ok: normalP95 <= MAX_P95,
      detail: single ? `les clients d’Asie font ${RTT.as.us} ms jusqu’en Virginie` : `chacun sert sa zone : ${normalP95} ms au pire`,
    },
    {
      label: `Erreurs ≤ ${MAX_ERR} % sur l’heure`,
      ok: errPct <= MAX_ERR,
      detail: `${fr(errPct)} % des requêtes de l’heure`,
    },
    {
      label: 'Service rétabli en ≤ 5 min après la panne',
      ok: back <= 5,
      detail: Number.isFinite(back) && back <= HOUR - OUTAGE ? `les clients de Virginie arrivent à Paris après ${fr(back)} min` : 'les clients de Virginie restent sans service',
    },
  ]
  const pass = checksOut.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks: checksOut, pass, insight: geoRouteInsight(routing, health, ttl, pass) }
}

function geoRouteInsight(routing: string, health: string, ttl: string, pass: boolean) {
  if (pass)
    return 'Ça tient ! Chacun est servi par la région la plus proche. Quand la Virginie tombe, les health checks la retirent du DNS en 1,5 min, et avec un TTL de 60 s les clients reçoivent la nouvelle réponse une minute plus tard.'
  if (routing === 'single')
    return 'Une seule région : l’Asie paie 210 ms à chaque aller-retour, et quand la Virginie tombe il n’y a nulle part où aller. Déploie dans plusieurs régions et envoie chacun vers la plus proche.'
  if (health === 'none')
    return 'Le DNS continue d’envoyer les clients américains vers une région morte : il ne sait pas qu’elle est en panne. Des health checks lui permettent de la retirer.'
  if (ttl === '3600')
    return 'Le DNS a bien retiré la Virginie, mais les resolvers gardent l’ancienne réponse pendant tout le TTL : une heure. Avec un TTL court, le failover des clients prend une minute.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

const Y: Record<Zone, number> = { eu: -6, us: 0, as: 6 }

const edges = (config: SimConfig): IsoEdge[] => {
  const single = (config.settings.routing ?? 'single') === 'single'
  const out: IsoEdge[] = ZONES.map((z) => ({ id: `e-dns-${z}`, from: 'dns', to: `u-${z}`, via: [[-12, 0], [-12, Y[z]]], style: 'dashed', arrow: 'none' }))
  for (const z of ZONES) {
    if (single) out.push({ id: `e-${z}`, from: `u-${z}`, to: 'r-us', via: z === 'us' ? undefined : [[-2, Y[z]], [-2, 0]], arrow: 'both' })
    else out.push({ id: `e-${z}`, from: `u-${z}`, to: `r-${z}`, arrow: 'both' })
  }
  if (!single && config.settings.health === 'checks')
    out.push({ id: 'e-failover', from: 'u-us', to: 'r-eu', via: [[-2, 0], [-2, -3], [1, -3], [1, -6]], style: 'dashed', arrow: 'end' })
  return out
}

export const geoRouteNodes = [
  { id: 'dns', shape: 'slab' as const, at: [-15, 0] as [number, number], icon: Globe, title: 'DNS' },
  { id: 'u-eu', shape: 'laptop' as const, at: [-8, -6] as [number, number] },
  { id: 'u-us', shape: 'laptop' as const, at: [-8, 0] as [number, number] },
  { id: 'u-as', shape: 'laptop' as const, at: [-8, 6] as [number, number] },
  { id: 'r-eu', shape: 'block' as const, at: [5, -6] as [number, number], icon: Server, title: 'Paris', subtitle: 'région' },
  { id: 'r-us', shape: 'block' as const, at: [5, 0] as [number, number], icon: Server, title: 'Virginie', subtitle: 'région' },
  { id: 'r-as', shape: 'block' as const, at: [5, 6] as [number, number], icon: Server, title: 'Singapour', subtitle: 'région' },
]

export const geoRouteLabels = [
  { id: 'l-eu', node: 'u-eu', text: 'clients · Europe', icon: Laptop, dy: 80 },
  { id: 'l-us', node: 'u-us', text: 'clients · Amérique', icon: Laptop, dy: 80 },
  { id: 'l-as', node: 'u-as', text: 'clients · Asie', icon: Laptop, dy: 80 },
]

export const geoRoute: SandboxScenario = {
  id: 'geo-route',
  title: 'Construis-le : un site sur trois continents',
  situation: [
    'Tes clients sont répartis à parts égales entre l’**Europe**, l’**Amérique** et l’**Asie**. L’application tourne dans trois régions : Paris, Virginie et Singapour.',
    'Dans l’exercice, un aller-retour vers une région de son continent coûte ~**20 ms**, vers un autre continent de **90 à 210 ms**.',
    'À la **minute 20**, la région Virginie tombe. Choisis comment le DNS répartit les clients (**geo-routing**, routage géographique), s’il surveille les régions, et le TTL de ses réponses.',
  ],
  goal: `Latence p95 ≤ ${MAX_P95} ms hors panne, ≤ ${MAX_ERR} % d’erreurs sur l’heure, service rétabli en ≤ 5 min.`,
  fixedNodes: geoRouteNodes,
  labels: geoRouteLabels,
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'routing',
      label: 'Répartition DNS',
      default: 'single',
      options: [
        { value: 'single', label: 'Tout vers la Virginie', hint: 'Une seule adresse pour tout le monde.' },
        { value: 'latency', label: 'Latency-based routing (vers la région la plus rapide)', hint: 'Le DNS répond selon la position du client.' },
      ],
    },
    {
      id: 'health',
      label: 'Surveillance',
      default: 'none',
      options: [
        { value: 'none', label: 'Aucune' },
        { value: 'checks', label: 'Health checks (contrôles de santé)', hint: 'Toutes les 30 s ; région retirée après 3 échecs.' },
      ],
    },
    {
      id: 'ttl',
      label: 'TTL des réponses DNS',
      default: '3600',
      options: [
        { value: '3600', label: '1 heure', hint: 'Moins de requêtes DNS.' },
        { value: '60', label: '60 secondes' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'p95', label: 'Latence p95', unit: 'ms', danger: (v) => v > MAX_P95 },
    { key: 'err', label: 'Erreurs', unit: '%', danger: (v) => v > 0 },
    { key: 'total', label: 'Sur l’heure', unit: '%', danger: (v) => v > MAX_ERR },
  ],
  simulate: simulateGeoRoute,
  speed: 1,
  timeLabel: (t, d) => `${Math.round(t * MIN_PER_S)} min / ${d * MIN_PER_S} min`,
  hints: ['Comment le DNS saurait-il qu’une région ne répond plus ?', 'Combien de temps un résolveur garde-t-il une réponse DNS ?'],
}

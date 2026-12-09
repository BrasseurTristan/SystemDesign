import { Laptop, Radio, Server } from 'lucide-react'
import type { IsoEdge } from '../../iso/types'
import { rng } from '../../exercises/sandbox/rng'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const TOTAL = 1000 // requêtes / s
const DURATION = 20
const ORIGIN_CAP = 600
const EDGE_RTT = 10
const SERVER_MS = 20
const SAMPLE = 100 // un paquet dessiné pour 100 requêtes

export const REGIONS = [
  { id: 'eu', name: 'Europe', share: 0.4, rtt: 90, user: [-5, 4] as [number, number], slot: [0, 4] as [number, number] },
  { id: 'na', name: 'Amérique du Nord', share: 0.3, rtt: 20, user: [5, 14] as [number, number], slot: [5, 9] as [number, number] },
  { id: 'as', name: 'Asie', share: 0.2, rtt: 160, user: [5, -6] as [number, number], slot: [5, -1] as [number, number] },
  { id: 'oc', name: 'Océanie', share: 0.1, rtt: 200, user: [15, 4] as [number, number], slot: [10, 4] as [number, number] },
]

const HIT: Record<string, number> = { none: 0, static: 0.7, pages: 0.88, all: 0.97 }

export function simulateCdn(config: SimConfig): SimResult {
  const rand = rng(11)
  const policy = config.settings.policy ?? 'none'
  const hit = HIT[policy] ?? 0
  const latencies: number[] = []
  let originReqs = 0
  let hits = 0
  let total = 0
  const events: SimEvent[] = []
  const perRegion: Record<string, { hits: number; n: number }> = {}

  const n = TOTAL * DURATION
  for (let i = 0; i < n; i++) {
    const t = (i / n) * DURATION
    const r = rand()
    let acc = 0
    let region = REGIONS[0]
    for (const g of REGIONS) {
      acc += g.share
      if (r <= acc) {
        region = g
        break
      }
    }
    const edge = config.placed[`edge-${region.id}`] === 'edge'
    const pr = (perRegion[region.id] ??= { hits: 0, n: 0 })
    pr.n++
    total++
    const draw = i % SAMPLE === 0
    if (!edge) {
      latencies.push(3 * region.rtt + SERVER_MS)
      originReqs++
      if (draw) events.push({ t, path: [`u-${region.id}`, 'origin', `u-${region.id}`], kind: 'req', dur: 0.6 + region.rtt / 120 })
      continue
    }
    if (rand() < hit) {
      hits++
      pr.hits++
      latencies.push(3 * EDGE_RTT + 2)
      if (draw) events.push({ t, path: [`u-${region.id}`, `edge-${region.id}`, `u-${region.id}`], kind: 'hit', dur: 0.7 })
    } else {
      originReqs++
      latencies.push(3 * EDGE_RTT + region.rtt + SERVER_MS)
      if (draw)
        events.push({
          t,
          path: [`u-${region.id}`, `edge-${region.id}`, 'origin', `edge-${region.id}`, `u-${region.id}`],
          kind: 'req',
          dur: 1.2 + region.rtt / 120,
        })
    }
  }
  latencies.sort((a, b) => a - b)
  const p95 = latencies[Math.floor(latencies.length * 0.95)]
  const originLoad = originReqs / DURATION / ORIGIN_CAP
  const hitRate = total ? hits / total : 0

  const frames: SimFrame[] = []
  for (let t = 0; t <= DURATION + 1e-9; t += 0.25) {
    const badges: SimFrame['badges'] = {}
    for (const g of REGIONS) {
      const pr = perRegion[g.id]
      if (config.placed[`edge-${g.id}`] === 'edge' && pr) badges[`edge-${g.id}`] = { text: `${Math.round((pr.hits / pr.n) * 100)} % hit`, status: 'ok' }
    }
    frames.push({
      t,
      load: { origin: originLoad },
      down: [],
      badges,
      metrics: { p95, origin: originLoad * 100, hit: hitRate * 100 },
    })
  }

  const fresh = policy !== 'all'
  const checks = [
    { label: 'Latence p95 ≤ 150 ms', ok: p95 <= 150, detail: `p95 = ${Math.round(p95)} ms` },
    { label: 'Origin ≤ 80 %', ok: originLoad <= 0.8, detail: `${Math.round(originLoad * 100)} % de sa capacité` },
    { label: 'Pages à jour', ok: fresh, detail: fresh ? 'prix et stocks frais' : 'pages servies jusqu’à 1 jour en retard' },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: cdnInsight(config, p95, originLoad, policy, pass) }
}

function cdnInsight(config: SimConfig, p95: number, load: number, policy: string, pass: boolean): string {
  const missing = REGIONS.filter((g) => config.placed[`edge-${g.id}`] !== 'edge')
  if (pass)
    return 'Ça tient ! Les régions lointaines passent par un edge proche, et l’Amérique du Nord, voisine de l’origin, s’en passe très bien.'
  if (policy === 'all') return 'Tout mettre en cache un jour soulage l’origin… mais les clients voient de vieux prix. Les pages dynamiques ne se cachent que quelques secondes ou minutes.'
  if (p95 > 150) {
    const far = missing.filter((g) => g.rtt >= 90).map((g) => g.name)
    if (far.length) return `Les utilisateurs d’${far.join(', ')} font encore le handshake jusqu’en Virginie : 3 allers-retours de ${far.length > 1 ? 'plus de 90' : 'plusieurs dizaines de'} ms. Place un edge près d’eux.`
    return 'Trop de requêtes ratent le cache et repartent jusqu’à l’origin. Cache aussi les pages, quelques instants.'
  }
  if (policy === 'none') return 'Sans rien mettre en cache, l’edge ne fait que relayer : l’origin reçoit toujours tout le trafic.'
  if (load > 0.8) return 'Les fichiers statiques seuls ne suffisent pas : les pages HTML représentent encore beaucoup de requêtes. Un cache court (1 min) sur les pages absorbe la majorité des lectures.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

const cdnEdges = (config: SimConfig): IsoEdge[] => {
  const out: IsoEdge[] = []
  for (const g of REGIONS) {
    if (config.placed[`edge-${g.id}`] === 'edge') {
      out.push({ id: `e-u-${g.id}`, from: `u-${g.id}`, to: `edge-${g.id}`, arrow: 'both' })
      out.push({ id: `e-edge-${g.id}`, from: `edge-${g.id}`, to: 'origin', arrow: 'both', style: 'dashed' })
    } else {
      out.push({ id: `e-direct-${g.id}`, from: `u-${g.id}`, to: 'origin', arrow: 'both' })
    }
  }
  return out
}

export const cdnWorld: SandboxScenario = {
  id: 'cdn-world',
  title: 'Construis-le : une boutique mondiale',
  situation: [
    'Ta boutique est hébergée en **Virginie**. Ses clients viennent d’Europe (40 %), d’Amérique du Nord (30 %), d’Asie (20 %) et d’Océanie (10 %) : **1 000 requêtes/s** en tout.',
    'L’**origin** (origine) encaisse **600 req/s**. Tu as le budget pour **3 edge servers** (serveurs de périphérie) et tu choisis ce qu’ils mettent en cache.',
    'Les pages contiennent des prix : elles peuvent être un peu en retard, mais pas d’une journée entière.',
  ],
  goal: 'p95 ≤ 150 ms, origin ≤ 80 %, pages à jour.',
  fixedNodes: [
    { id: 'origin', shape: 'block', at: [5, 4], icon: Server, title: 'Origin (origine)', subtitle: 'Virginie', height: 1.6 },
    ...REGIONS.map((g) => ({ id: `u-${g.id}`, shape: 'laptop' as const, at: g.user })),
  ],
  labels: REGIONS.map((g) => ({
    id: `l-${g.id}`,
    node: `u-${g.id}`,
    text: `${g.name} · ${Math.round(g.share * 100)} % · ${g.rtt} ms`,
    icon: Laptop,
    dy: 88,
  })),
  slots: REGIONS.map((g) => ({ id: `edge-${g.id}`, at: g.slot, accepts: ['edge'] })),
  pieces: [{ id: 'edge', name: 'Edge', icon: Radio, color: 'mint', shape: 'block', count: 3, title: 'Edge', subtitle: '10 ms' }],
  settings: [
    {
      id: 'policy',
      label: 'Ce que l’edge met en cache',
      default: 'none',
      options: [
        { value: 'none', label: 'Rien', hint: 'Il relaie tout vers l’origin.' },
        { value: 'static', label: 'Fichiers statiques', hint: 'Images, CSS, JS versionnés.' },
        { value: 'pages', label: 'Statiques + pages 1 min', hint: 'Les pages HTML restent 1 minute.' },
        { value: 'all', label: 'Tout, 1 jour', hint: 'Le maximum de hits.' },
      ],
    },
  ],
  edges: cdnEdges,
  metrics: [
    { key: 'p95', label: 'Latence p95', unit: 'ms', danger: (v) => v > 150 },
    { key: 'origin', label: 'Charge origin', unit: '%', danger: (v) => v > 80 },
    { key: 'hit', label: 'Hit ratio', unit: '%' },
  ],
  simulate: simulateCdn,
  speed: 1.5,
  hints: [
    'Une région proche de l’origin a-t-elle vraiment besoin d’un edge ?',
    'Le p95 regarde les 5 % de requêtes les plus lentes : une région de 10 % très lointaine suffit à le faire exploser.',
  ],
}


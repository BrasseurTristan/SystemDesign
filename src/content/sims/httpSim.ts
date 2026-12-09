import { Globe, Smartphone } from 'lucide-react'
import type { IsoEdge } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const DURATION = 14
const DT = 0.25
const MS_PER_S = 250 // 14 s d'animation = 3,5 s de chargement
const RTT = 100
const RESOURCES = 80
const MAX_LOAD = 1400
const MAX_MB = 2

/** Hypothèses de l'exercice, en millisecondes. */
const HANDSHAKE: Record<string, number> = { h1: 2 * RTT, h2: 2 * RTT, h3: RTT } // TCP + TLS 1.3, ou QUIC
const LOSS: Record<string, number> = { h1: 150, h2: 600, h3: 100 } // effet de 2 % de pertes
const SIZE_MB: Record<string, number> = { none: 3, brotli: 1.8 } // seul le texte se compresse
const BANDWIDTH_MBPS = 20

export const DOMAINS = ['d1', 'd2', 'd3', 'd4']
const Y: Record<string, number> = { d1: -7, d2: -3, d3: 3, d4: 7 }

export function httpModel(protocol: string, domains: string, compression: string) {
  const shard = domains === 'shard'
  const handshake = HANDSHAKE[protocol] ?? HANDSHAKE.h1
  let rounds: number
  let extra = 0
  if (protocol === 'h1') {
    // 6 connexions par domaine, une requête à la fois sur chacune.
    rounds = Math.ceil(RESOURCES / (6 * (shard ? DOMAINS.length : 1)))
    extra = shard ? RTT : 0 // résolutions DNS en plus
  } else {
    rounds = 2 // tout est multiplexé sur une connexion
    extra = shard ? 400 : 0 // une connexion par domaine : poignées de main, démarrage lent, priorités perdues
  }
  const mb = SIZE_MB[compression] ?? SIZE_MB.none
  const transfer = ((mb * 8) / BANDWIDTH_MBPS) * 1000
  const loss = LOSS[protocol] ?? LOSS.h1
  const total = handshake + extra + rounds * RTT + transfer + loss
  return { handshake, rounds, extra, transfer, loss, total, mb }
}

const fr = (v: number, d = 1) => v.toFixed(d).replace('.', ',')

export function simulateHttp(config: SimConfig): SimResult {
  const protocol = config.settings.protocol ?? 'h1'
  const domains = config.settings.domains ?? 'one'
  const compression = config.settings.compression ?? 'none'
  const m = httpModel(protocol, domains, compression)
  const targets = domains === 'shard' ? DOMAINS : ['www']

  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const ms = t * MS_PER_S
    const done = ms >= m.total
    const badges: SimFrame['badges'] = {}
    if (done) badges.phone = { text: `page chargée en ${fr(m.total / 1000)} s`, status: m.total <= MAX_LOAD ? 'ok' : 'hot' }
    else if (protocol === 'h2' && k % 16 >= 8) badges.phone = { text: 'paquet perdu : tous les flux attendent', status: 'hot' }
    else if (protocol === 'h1') badges.phone = { text: `${6 * targets.length} connexions, 1 requête chacune`, status: 'warn' }
    else badges.phone = { text: protocol === 'h3' ? 'QUIC : flux indépendants' : 'une connexion multiplexée', status: 'ok' }
    frames.push({
      t,
      load: Object.fromEntries(targets.map((d) => [d, done ? 0.05 : protocol === 'h1' ? 0.5 : 0.35])),
      down: [],
      hidden: domains === 'shard' ? ['www'] : DOMAINS,
      badges,
      metrics: { ms: Math.min(ms, m.total), loaded: Math.min(100, (ms / m.total) * 100), kb: m.mb * 1000 },
    })
    if (!done && k % 2 === 0)
      targets.forEach((d, i) => {
        const lanes = protocol === 'h1' ? 2 : 3
        for (let l = 0; l < lanes; l++) {
          const at = t + i * 0.1 + l * (protocol === 'h1' ? 0.25 : 0.08)
          const lost = protocol !== 'h3' && (k + l + i) % 14 === 0
          events.push({ t: at, path: ['phone', d, ...(lost ? [] : ['phone'])], kind: lost ? 'err' : 'req', dur: protocol === 'h1' ? 1.4 : 1, stopAt: lost ? 0.6 : undefined })
        }
        if (k === 0) events.push({ t: 0, path: ['phone', d, 'phone'], kind: 'hs', dur: protocol === 'h3' ? 0.8 : 1.4 })
      })
    k++
  }

  const checks = [
    {
      label: `Page chargée en ≤ ${fr(MAX_LOAD / 1000)} s sur mobile`,
      ok: m.total <= MAX_LOAD,
      detail: `${fr(m.total / 1000, 2)} s : connexion ${m.handshake} ms, ${m.rounds} allers-retours de requêtes${m.extra ? `, +${m.extra} ms de domaines en plus` : ''}, pertes +${m.loss} ms`,
    },
    { label: `Poids ≤ ${MAX_MB} Mo`, ok: m.mb <= MAX_MB, detail: `${fr(m.mb)} Mo transférés` },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: httpInsight(protocol, domains, compression, pass) }
}

function httpInsight(protocol: string, domains: string, compression: string, pass: boolean) {
  if (pass)
    return 'Ça tient ! HTTP/3 ouvre sa connexion en un aller-retour et multiplexe toutes les ressources. Ses flux QUIC sont indépendants : un paquet perdu ne bloque que le sien. Et Brotli réduit le texte avant même qu’il parte.'
  if (compression === 'none')
    return 'Le HTML, le CSS et le JavaScript partent sans compression : 3 Mo sur un réseau mobile. Brotli réduit fortement le texte (les images, déjà compressées, ne gagnent rien).'
  if (protocol === 'h1')
    return domains === 'shard'
      ? 'Répartir les ressources sur 4 domaines contourne la limite de 6 connexions par domaine, mais chaque connexion ne porte toujours qu’une requête à la fois. HTTP/2 et HTTP/3 multiplexent tout sur une seule connexion.'
      : 'En HTTP/1.1, le navigateur ouvre au plus 6 connexions par domaine, et chacune attend la réponse avant la requête suivante : 80 ressources, 14 allers-retours.'
  if (domains === 'shard')
    return 'Avec HTTP/2 ou HTTP/3, découper sur plusieurs domaines devient contre-productif : une connexion de plus par domaine, chacune avec son handshake (poignée de main) et son slow start (démarrage lent). Garde un seul domaine.'
  if (protocol === 'h2')
    return 'HTTP/2 multiplexe tout sur une seule connexion TCP. Mais avec 2 % de pertes, chaque paquet perdu bloque tous les flux le temps de la retransmission. QUIC rend les flux indépendants.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

const edges = (config: SimConfig): IsoEdge[] =>
  config.settings.domains === 'shard'
    ? DOMAINS.map((d) => ({ id: `e-${d}`, from: 'phone', to: d, via: [[-2, 0], [-2, Y[d]]] as [number, number][], arrow: 'both' as const }))
    : [{ id: 'e-www', from: 'phone', to: 'www', arrow: 'both' }]

export const httpNodes = [
  { id: 'phone', shape: 'laptop' as const, at: [-9, 0] as [number, number] },
  { id: 'www', shape: 'block' as const, at: [4, 0] as [number, number], icon: Globe, title: 'shop.example' },
  ...DOMAINS.map((d, i) => ({ id: d, shape: 'block' as const, at: [12, Y[d]] as [number, number], icon: Globe, title: `static${i + 1}`, subtitle: '.shop.example' })),
]

export const http: SandboxScenario = {
  id: 'http',
  title: 'Construis-le : la page d’accueil sur mobile',
  situation: [
    'La page d’accueil charge **80 ressources** : HTML, CSS, scripts, images. Au total **3 Mo**, dont 2 Mo d’images déjà compressées.',
    'Dans l’exercice, le réseau mobile a **100 ms** d’aller-retour, un débit de 20 Mb/s et **2 %** de paquets perdus.',
    'Choisis le protocole, le nombre de domaines, et la compression du texte.',
  ],
  goal: `Page chargée en ≤ ${fr(MAX_LOAD / 1000)} s, ≤ ${MAX_MB} Mo transférés.`,
  fixedNodes: httpNodes,
  labels: [{ id: 'l-phone', node: 'phone', text: 'mobile · 4G', icon: Smartphone, dy: 80 }],
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'protocol',
      label: 'Protocole',
      default: 'h1',
      options: [
        { value: 'h1', label: 'HTTP/1.1', hint: '6 connexions par domaine, une requête à la fois.' },
        { value: 'h2', label: 'HTTP/2', hint: 'Une connexion TCP, plusieurs flux.' },
        { value: 'h3', label: 'HTTP/3', hint: 'Sur QUIC, au-dessus d’UDP.' },
      ],
    },
    {
      id: 'domains',
      label: 'Domaines',
      default: 'one',
      options: [
        { value: 'one', label: 'Un seul domaine' },
        { value: 'shard', label: 'Répartir sur 4 domaines', hint: 'Le domain sharding (répartition sur plusieurs domaines) : l’astuce classique de l’époque HTTP/1.1.' },
      ],
    },
    {
      id: 'compression',
      label: 'Compression du texte',
      default: 'none',
      options: [
        { value: 'none', label: 'Aucune' },
        { value: 'brotli', label: 'Brotli' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'ms', label: 'Temps', unit: 'ms', danger: (v) => v > MAX_LOAD },
    { key: 'loaded', label: 'Chargé', unit: '%' },
    { key: 'kb', label: 'Poids', unit: 'Ko', danger: (v) => v > MAX_MB * 1000 },
  ],
  simulate: simulateHttp,
  speed: 1,
  timeLabel: (t, d) => `${fr((t * MS_PER_S) / 1000, 2)} s / ${fr((d * MS_PER_S) / 1000)} s`,
  hints: ['Combien de requêtes une connexion HTTP/1.1 porte-t-elle à la fois ?', 'Que devient un flux HTTP/2 quand un paquet TCP d’un autre flux est perdu ?'],
}

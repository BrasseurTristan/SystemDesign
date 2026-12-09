import { Globe, HardDrive, Laptop } from 'lucide-react'
import type { IsoEdge } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const DURATION = 16
const DT = 0.25
export const VIEWERS = ['fibre', 'mobile', 'train']
const VY: Record<string, number> = { fibre: -5, mobile: 2, train: 9 }
const MAX_START = 2000
const MAX_REBUF = 1
const ORIGIN_CAP = 40 // Gb/s

export function simulateStream(config: SimConfig): SimResult {
  const format = config.settings.format ?? 'mp4'
  const ladder = config.settings.ladder ?? 'single'
  const delivery = config.settings.delivery ?? 'origin'
  const hls = format === 'hls'
  const abr = hls && ladder === 'abr' // sans segments, impossible de changer de qualité en cours de lecture
  const cdn = delivery === 'cdn'

  const start = !hls ? 6000 : abr ? 900 : 2800
  const rebuf = abr ? 0.3 : 9
  const originPeak = cdn ? 3 : 5000 // 1 million de spectateurs × ~5 Mb/s

  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const ramp = Math.min(1, t / 4)
    const origin = Math.round(originPeak * ramp)
    const badges: SimFrame['badges'] = {}
    badges.fibre = { text: '1080p', status: 'ok' }
    badges.mobile = abr ? { text: '720p', status: 'ok' } : { text: '1080p · saccadé', status: 'warn' }
    badges.train = abr ? { text: '360p, sans coupure', status: 'ok' } : { text: 'chargement…', status: 'hot' }
    if (!cdn && origin > ORIGIN_CAP) badges.origin = { text: `${origin} Gb/s · saturée`, status: 'hot' }
    else if (cdn) badges.cdn = { text: '99 % servis ici', status: 'ok' }
    frames.push({
      t,
      load: { origin: origin / ORIGIN_CAP / (cdn ? 1 : 8), cdn: cdn ? 0.5 * ramp : 0 },
      down: [],
      hidden: cdn ? [] : ['cdn'],
      badges,
      metrics: { start, rebuf, origin },
    })
    if (k % 4 === 0)
      VIEWERS.forEach((v, i) => {
        const path = cdn ? [v, 'cdn', ...(k % 16 === 0 ? ['origin', 'cdn'] : []), v] : [v, 'origin', v]
        const stalled = v === 'train' && !abr && k % 8 === 0
        events.push({ t: t + i * 0.3, path, kind: stalled ? 'err' : cdn && k % 16 !== 0 ? 'hit' : 'req', dur: path.length > 3 ? 2.4 : 1.6 })
      })
    k++
  }

  const checks = [
    { label: `Démarrage ≤ ${MAX_START / 1000} s`, ok: start <= MAX_START, detail: !hls ? 'il faut charger le début du gros fichier : 6 s' : abr ? 'premier segment en basse qualité : 0,9 s' : 'premier segment en 1080p sur un réseau lent : 2,8 s' },
    { label: `Chargements ≤ ${MAX_REBUF} % du temps`, ok: rebuf <= MAX_REBUF, detail: abr ? 'chaque lecteur suit son débit' : !hls ? 'un seul fichier, une seule qualité : le train coupe' : 'une seule qualité : 1080p ne passe pas dans le train' },
    { label: `Origin ≤ ${ORIGIN_CAP} Gb/s`, ok: originPeak <= ORIGIN_CAP, detail: cdn ? '3 Gb/s : le CDN sert presque tout' : '5 000 Gb/s (5 Tb/s) demandés à l’origin' },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: streamInsight(format, ladder, delivery, pass) }
}

function streamInsight(format: string, ladder: string, delivery: string, pass: boolean) {
  if (pass)
    return 'Ça tient ! La vidéo est découpée en segments de quelques secondes, en plusieurs qualités. Chaque lecteur choisit la qualité du segment suivant selon son débit, et le CDN sert ces petits fichiers immuables à presque tout le monde.'
  if (format === 'mp4')
    return 'Un seul gros fichier MP4 : le lecteur doit en charger un bon morceau avant de démarrer, et ne peut pas changer de qualité en route. Découpe la vidéo en segments (HLS ou DASH).'
  if (ladder === 'single')
    return 'Tout le monde reçoit du 1080p : la fibre est contente, mais le train n’a pas le débit et passe son temps à charger. Encode un bitrate ladder (plusieurs qualités) et laisse chaque lecteur s’adapter.'
  if (delivery === 'origin')
    return 'Un million de spectateurs tirent les segments directement depuis l’origin : 5 Tb/s, plus de cent fois sa capacité. Les segments ne changent jamais : un CDN les garde au plus près des spectateurs.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

const edges = (config: SimConfig): IsoEdge[] => {
  const cdn = (config.settings.delivery ?? 'origin') === 'cdn'
  return cdn
    ? [
        ...VIEWERS.map((v) => ({ id: `e-${v}`, from: v, to: 'cdn', via: [[-6, VY[v]], [-6, 2]] as [number, number][], arrow: 'both' as const })),
        { id: 'e-origin', from: 'cdn', to: 'origin', arrow: 'both' },
      ]
    : VIEWERS.map((v) => ({ id: `d-${v}`, from: v, to: 'origin', via: [[-6, VY[v]], [-6, 12], [7, 12]] as [number, number][], arrow: 'both' as const }))
}

export const streamNodes = [
  ...VIEWERS.map((v) => ({ id: v, shape: 'laptop' as const, at: [-12, VY[v]] as [number, number] })),
  { id: 'cdn', shape: 'block' as const, at: [0, 2] as [number, number], icon: Globe, title: 'CDN' },
  { id: 'origin', shape: 'cylinder' as const, at: [7, 2] as [number, number], icon: HardDrive, title: 'Origin (origine)' },
]

export const streamLabels = [
  { id: 'l-fibre', node: 'fibre', text: 'fibre · 100 Mb/s', icon: Laptop, dy: 88 },
  { id: 'l-mobile', node: 'mobile', text: '4G · 8 Mb/s', icon: Laptop, dy: 88 },
  { id: 'l-train', node: 'train', text: 'train · 1 Mb/s', icon: Laptop, dy: 88 },
]

export const streamSim: SandboxScenario = {
  id: 'stream',
  title: 'Construis-le : la sortie de la série',
  situation: [
    'Le premier épisode d’une série attendue sort à 20 h : **un million de spectateurs** en même temps.',
    'Certains ont la fibre, d’autres la 4G, d’autres regardent dans le train à **1 Mb/s**. L’**origin** (serveur d’origine, le stockage des vidéos) sert au plus **40 Gb/s**.',
    'Choisis le format, les qualités proposées et la façon de diffuser.',
  ],
  goal: 'Démarrage ≤ 2 s, chargements ≤ 1 % du temps, origin ≤ 40 Gb/s.',
  fixedNodes: streamNodes,
  labels: streamLabels,
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'format',
      label: 'Format',
      default: 'mp4',
      options: [
        { value: 'mp4', label: 'Un fichier MP4 complet' },
        { value: 'hls', label: 'Segments de 4 s (HLS)', hint: 'Un manifest (liste de lecture) et des petits fichiers.' },
      ],
    },
    {
      id: 'ladder',
      label: 'Qualités',
      default: 'single',
      options: [
        { value: 'single', label: '1080p pour tous' },
        { value: 'abr', label: 'De 360p à 1080p, adaptive bitrate (débit adaptatif)', hint: 'Le lecteur choisit selon son débit.' },
      ],
    },
    {
      id: 'delivery',
      label: 'Diffusion',
      default: 'origin',
      options: [
        { value: 'origin', label: 'Depuis l’origin' },
        { value: 'cdn', label: 'Via un CDN' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'start', label: 'Démarrage', unit: 'ms', danger: (v) => v > MAX_START },
    { key: 'rebuf', label: 'Chargements', unit: '%', danger: (v) => v > MAX_REBUF },
    { key: 'origin', label: 'Origin', unit: 'Gb/s', danger: (v) => v > ORIGIN_CAP },
  ],
  simulate: simulateStream,
  speed: 1,
  hints: ['Que fait le lecteur du train quand son débit ne suffit pas pour du 1080p ?', 'Un segment vidéo change-t-il après sa publication ?'],
}

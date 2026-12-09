import { Cpu, HardDrive, Inbox, Laptop, Server } from 'lucide-react'
import type { IsoEdge } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const DURATION = 20 // minutes simulées
const DT = 0.25
const PEAK_END = 10 // pic d'envois pendant les 10 premières minutes
const FILM_MIN: Record<string, number> = { whole: 45, segments: 4 } // un film de 2 h (hypothèse de l’exercice)
const MAX_FILM = 10
const MAX_WAIT = 5

export function simulateTranscode(config: SimConfig): SimResult {
  const mode = config.settings.mode ?? 'sync'
  const split = config.settings.split ?? 'whole'
  const scale = config.settings.scale ?? 'fixed'
  const async = mode === 'async'
  const auto = scale === 'auto'
  const film = FILM_MIN[split] ?? 45

  let backlog = 0
  let maxWait = 0
  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const arrivals = t < PEAK_END ? 60 : 15 // vidéos par minute
    const machines = auto ? Math.min(24, 4 + Math.floor(backlog / 15) * 4 + (t < PEAK_END ? Math.floor(t * 2) : 0)) : 4
    const capacity = machines * 4 // vidéos par minute
    backlog = Math.max(0, backlog + (arrivals - capacity) * DT)
    const wait = backlog / capacity
    maxWait = Math.max(maxWait, wait)
    const badges: SimFrame['badges'] = {}
    if (!async) badges.api = { text: 'requête bloquée pendant le transcoding', status: 'hot' }
    else badges.api = { text: 'répond « reçu » en 0,4 s', status: 'ok' }
    badges.workers = { text: `${machines} machines`, status: capacity >= arrivals ? 'ok' : 'hot' }
    if (async) badges.queue = { text: `${Math.round(backlog)} en attente`, status: backlog > 60 ? 'hot' : backlog > 0 ? 'warn' : 'ok' }
    frames.push({
      t,
      load: { workers: Math.min(1.3, arrivals / capacity), api: async ? 0.2 : 1.2 },
      down: [],
      hidden: async ? [] : ['queue'],
      badges,
      metrics: { response: async ? 0.4 : 600, wait: Math.round(wait), backlog: Math.round(backlog) },
    })
    if (k % 4 === 0) {
      events.push({ t, path: ['users', 'api', 'storage'], kind: 'req', dur: 1.4 })
      if (async) {
        events.push({ t: t + 0.4, path: ['api', 'users'], kind: 'res', dur: 0.6 })
        events.push({ t: t + 0.5, path: ['api', 'queue', 'workers'], kind: 'hs', dur: 1.4 })
      } else events.push({ t: t + 0.5, path: ['api', 'workers', 'api', 'users'], kind: 'err', dur: 2.6 })
      const parts = split === 'segments' ? [0, 0.2, 0.4] : [0]
      parts.forEach((d) => events.push({ t: t + 1.9 + d, path: ['workers', 'storage'], kind: 'hit', dur: 1 }))
    }
    k++
  }

  const checks = [
    { label: 'Réponse à l’envoi ≤ 1 s', ok: async, detail: async ? 'l’API confirme et met un message en queue' : 'l’API transcode pendant la requête : timeout dépassé' },
    { label: `Un film de 2 h prêt en ≤ ${MAX_FILM} min`, ok: film <= MAX_FILM, detail: split === 'segments' ? 'découpé en segments transcodés en parallèle : 4 min' : 'une seule machine pour tout le film : 45 min' },
    { label: `Attente ≤ ${MAX_WAIT} min pendant le pic`, ok: maxWait <= MAX_WAIT, detail: `jusqu’à ${Math.round(maxWait)} min d’attente` },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: transcodeInsight(mode, split, scale, pass) }
}

function transcodeInsight(mode: string, split: string, scale: string, pass: boolean) {
  if (pass)
    return 'Ça tient ! L’API répond tout de suite et dépose un message en queue. Chaque vidéo est découpée en segments transcodés en parallèle, et le nombre de workers suit la longueur de la queue pendant le pic.'
  if (mode === 'sync')
    return 'L’API transcode la vidéo pendant la requête : le client attend des minutes, la connexion expire, et l’API ne sert plus personne. On répond « reçu » et on traite en arrière-plan.'
  if (split === 'whole')
    return 'Dans ce scénario, un film de 2 h transcodé par une seule machine prend 45 minutes. Découpé en segments de 10 s, il se transcode sur des dizaines de machines à la fois.'
  if (scale === 'fixed')
    return 'Quatre machines traitent 16 vidéos par minute ; il en arrive 60 pendant le pic. La queue s’allonge et l’attente approche la demi-heure. Le nombre de workers doit suivre la longueur de la queue.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

const edges = (config: SimConfig): IsoEdge[] => {
  const async = (config.settings.mode ?? 'sync') === 'async'
  return [
    { id: 'e-users', from: 'users', to: 'api', arrow: 'both' },
    { id: 'e-api-storage', from: 'api', to: 'storage', via: [[-4, 9]], arrow: 'end' },
    ...(async
      ? [
          { id: 'e-api-queue', from: 'api', to: 'queue', arrow: 'end' as const },
          { id: 'e-queue-workers', from: 'queue', to: 'workers', arrow: 'end' as const },
        ]
      : [{ id: 'e-sync', from: 'api', to: 'workers', via: [[-4, -4], [8, -4]] as [number, number][], arrow: 'both' as const }]),
    { id: 'e-workers-storage', from: 'workers', to: 'storage', via: [[8, 9]], arrow: 'end' },
  ]
}

export const transcodeNodes = [
  { id: 'users', shape: 'laptop' as const, at: [-10, 2] as [number, number] },
  { id: 'api', shape: 'block' as const, at: [-4, 2] as [number, number], icon: Server, title: 'API' },
  { id: 'queue', shape: 'slab' as const, at: [2, 2] as [number, number], icon: Inbox, title: 'Message queue (file)' },
  { id: 'workers', shape: 'block' as const, at: [8, 2] as [number, number], icon: Cpu, title: 'Transcoders (transcodeurs)' },
  { id: 'storage', shape: 'cylinder' as const, at: [2, 9] as [number, number], icon: HardDrive, title: 'Object storage (stockage objet)' },
]

export const transcodeSim: SandboxScenario = {
  id: 'transcode',
  title: 'Construis-le : la soirée de lancement',
  situation: [
    'Une plateforme de vidéos ouvre aux créateurs : **60 vidéos envoyées par minute** pendant les 10 premières minutes, puis 15. Parmi elles, des films de **2 heures**.',
    'Chaque vidéo doit passer par le **transcoding** (transcodage) en 4 qualités. Hypothèses de l’exercice : une machine transcode **4 vidéos courtes par minute**, et un film de 2 h entier lui prend 45 min ; on démarre avec 4 machines.',
    'Choisis quand transcoder, comment découper le travail et combien de machines utiliser.',
  ],
  goal: 'Réponse ≤ 1 s, un film prêt en ≤ 10 min, attente ≤ 5 min pendant le pic.',
  fixedNodes: transcodeNodes,
  labels: [{ id: 'l-users', node: 'users', text: 'créateurs', icon: Laptop, dy: 88 }],
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'mode',
      label: 'Transcoding',
      default: 'sync',
      options: [
        { value: 'sync', label: 'Pendant la requête' },
        { value: 'async', label: 'En arrière-plan, via une message queue (file de messages)' },
      ],
    },
    {
      id: 'split',
      label: 'Découpage',
      default: 'whole',
      options: [
        { value: 'whole', label: 'Une vidéo par machine' },
        { value: 'segments', label: 'Segments en parallèle', hint: 'Des morceaux de 10 s, puis on recolle.' },
      ],
    },
    {
      id: 'scale',
      label: 'Machines',
      default: 'fixed',
      options: [
        { value: 'fixed', label: '4 machines' },
        { value: 'auto', label: 'Selon la longueur de la queue', hint: 'De 4 à 24 machines.' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'response', label: 'Réponse à l’envoi', unit: 's', danger: (v) => v > 1 },
    { key: 'backlog', label: 'Backlog', unit: '', danger: (v) => v > 60 },
    { key: 'wait', label: 'Attente', unit: 'min', danger: (v) => v > MAX_WAIT },
  ],
  simulate: simulateTranscode,
  speed: 1.5,
  timeLabel: (t, d) => `${Math.floor(t)} min / ${d} min`,
  hints: ['Le créateur a-t-il besoin d’attendre la fin du transcoding pour continuer ?', 'Comment finir un film de 2 h plus vite qu’en 2 h de calcul sur une machine ?'],
}

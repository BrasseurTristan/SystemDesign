import { Database, HardDrive, Laptop, Server } from 'lucide-react'
import type { IsoEdge } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const DURATION = 16
const DT = 0.25
const DISK_AT = 9 // un disque du stockage meurt
const OK_PCT: Record<string, number> = { single: 88, multipart: 99.8 }
const OVERHEAD: Record<string, number> = { single: 0, replica3: 200, erasure: 50 } // surcoût de stockage, en %
const MAX_OVERHEAD = 100

export function simulateUpload(config: SimConfig): SimResult {
  const path = config.settings.path ?? 'proxy'
  const upload = config.settings.upload ?? 'single'
  const durability = config.settings.durability ?? 'single'
  const proxy = path === 'proxy'
  const multipart = upload === 'multipart'
  const okPct = OK_PCT[upload] ?? 88
  const overhead = OVERHEAD[durability] ?? 0
  const appLoad = proxy ? 1.6 : 0.12

  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const ramp = Math.min(1, t / 3)
    const diskGone = t >= DISK_AT
    const badges: SimFrame['badges'] = {}
    if (proxy && ramp >= 0.6) badges.app = { text: `${Math.round(appLoad * ramp * 100)} % : relaie chaque octet`, status: 'hot' }
    else if (!proxy) badges.app = { text: 'signe des URL', status: 'ok' }
    if (diskGone)
      badges.storage =
        durability === 'single'
          ? { text: '1 200 fichiers perdus', status: 'hot' }
          : durability === 'replica3'
            ? { text: 'copie intacte · ×3 sur disque', status: 'warn' }
            : { text: 'reconstruit (8 + 4 morceaux)', status: 'ok' }
    else if (t >= DISK_AT - 1.5) badges.storage = { text: 'un disque meurt…', status: 'warn' }
    if (!multipart && k % 16 >= 8 && k % 16 < 12) badges.users = { text: 'coupure : tout recommencer', status: 'hot' }
    else if (multipart && k % 16 >= 8 && k % 16 < 12) badges.users = { text: 'coupure : reprise au morceau 7', status: 'ok' }
    frames.push({
      t,
      load: { app: appLoad * ramp, storage: 0.45 * ramp },
      down: [],
      badges,
      metrics: {
        app: Math.round(appLoad * ramp * 100),
        ok: okPct,
        lost: diskGone && durability === 'single' ? 1200 : 0,
        overhead,
      },
    })
    if (k % 4 === 0) {
      if (proxy) events.push({ t, path: ['users', 'app', 'storage', 'app', 'users'], kind: 'req', dur: 2.6 })
      else {
        events.push({ t, path: ['users', 'app', 'users'], kind: 'hs', dur: 1 })
        if (multipart) [0, 0.25, 0.5].forEach((d) => events.push({ t: t + 1 + d, path: ['users', 'storage'], kind: 'req', dur: 1.2 }))
        else events.push({ t: t + 1, path: ['users', 'storage'], kind: 'req', dur: 1.4 })
      }
      events.push({ t: t + 1.6, path: ['app', 'db'], kind: 'hs', dur: 0.8 })
    }
    if (!multipart && k % 16 === 8) events.push({ t, path: proxy ? ['users', 'app'] : ['users', 'storage'], kind: 'err', dur: 1.2, stopAt: 0.6 })
    k++
  }

  const checks = [
    { label: 'Serveurs d’app sous 80 %', ok: !proxy, detail: proxy ? 'chaque vidéo traverse l’app : 160 % de bande passante' : 'l’app signe une URL, le fichier va droit au stockage' },
    { label: 'Envois réussis ≥ 99 % sur réseau mobile', ok: okPct >= 99, detail: multipart ? '99,8 % : une coupure ne renvoie qu’un morceau' : '88 % : une coupure fait tout recommencer, beaucoup abandonnent' },
    { label: 'Aucun fichier perdu quand un disque meurt', ok: durability !== 'single', detail: durability === 'single' ? '1 200 fichiers n’existaient qu’en un exemplaire' : 'les données sont reconstruites ailleurs' },
    { label: `Surcoût de stockage ≤ ${MAX_OVERHEAD} %`, ok: overhead <= MAX_OVERHEAD, detail: `+${overhead} % d’espace disque` },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: uploadInsight(path, upload, durability, pass) }
}

function uploadInsight(path: string, upload: string, durability: string, pass: boolean) {
  if (pass)
    return 'Ça tient ! L’app ne fait que signer des URL : les vidéos partent directement vers le stockage, en morceaux qu’on peut renvoyer un par un. Et l’erasure coding survit à la perte d’un disque pour +50 % d’espace seulement.'
  if (path === 'proxy')
    return 'Chaque octet de chaque vidéo traverse les serveurs de l’app : ils passent leur temps à relayer des fichiers, et saturent. Une presigned URL (URL présignée) laisse le client envoyer directement au stockage.'
  if (upload === 'single')
    return 'Une vidéo de 500 Mo envoyée d’un bloc : la moindre coupure dans le métro oblige à tout recommencer. Le multipart upload (envoi en plusieurs parties) ne renvoie que le morceau qui a échoué.'
  if (durability === 'single') return 'Chaque fichier n’existe qu’en un seul exemplaire : quand un disque meurt, ses fichiers disparaissent. Les disques meurent tous les jours dans un grand stockage.'
  if (durability === 'replica3')
    return 'Trois copies, c’est solide, mais on paie trois fois l’espace disque. L’erasure coding (codage à effacement) découpe chaque fichier en 8 morceaux plus 4 de parity (parité) : il survit à la perte de 4 morceaux pour +50 % seulement.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

const edges = (config: SimConfig): IsoEdge[] => {
  const proxy = (config.settings.path ?? 'proxy') === 'proxy'
  return [
    { id: 'e-users-app', from: 'users', to: 'app', arrow: 'both' },
    proxy
      ? { id: 'e-app-storage', from: 'app', to: 'storage', arrow: 'both' }
      : { id: 'e-users-storage', from: 'users', to: 'storage', arrow: 'end' },
    { id: 'e-app-db', from: 'app', to: 'db', arrow: 'both', style: 'dashed' },
  ]
}

export const uploadNodes = [
  { id: 'users', shape: 'laptop' as const, at: [-10, 2] as [number, number] },
  { id: 'app', shape: 'block' as const, at: [-3, -5] as [number, number], icon: Server, title: 'App' },
  { id: 'storage', shape: 'cylinder' as const, at: [5, 2] as [number, number], icon: HardDrive, title: 'Object storage (stockage objet)' },
  { id: 'db', shape: 'cylinder' as const, at: [5, -5] as [number, number], icon: Database, title: 'Metadata (métadonnées)', size: 0.8, height: 0.9 },
]

export const uploadSim: SandboxScenario = {
  id: 'upload',
  title: 'Construis-le : les vidéos des utilisateurs',
  situation: [
    'Une application de vidéos courtes reçoit **200 envois par seconde**, de 50 à 500 Mo, souvent depuis un téléphone dans les transports : la connexion coupe.',
    'À t = 9 s, **un disque de l’object storage** (stockage objet) **meurt**. Le budget autorise au plus le double de l’espace des données brutes.',
    'Choisis le chemin des fichiers, la façon de les envoyer et la protection des données.',
  ],
  goal: 'App sous 80 %, ≥ 99 % d’envois réussis, aucun fichier perdu, surcoût ≤ 100 %.',
  fixedNodes: uploadNodes,
  labels: [{ id: 'l-users', node: 'users', text: 'téléphones', icon: Laptop, dy: 88 }],
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'path',
      label: 'Chemin des fichiers',
      default: 'proxy',
      options: [
        { value: 'proxy', label: 'À travers l’app' },
        { value: 'presigned', label: 'Presigned URL (URL présignée)', hint: 'L’app signe, le client envoie au stockage.' },
      ],
    },
    {
      id: 'upload',
      label: 'Envoi',
      default: 'single',
      options: [
        { value: 'single', label: 'Un seul bloc' },
        { value: 'multipart', label: 'Multipart upload (en plusieurs parties)', hint: 'Chaque morceau se renvoie seul.' },
      ],
    },
    {
      id: 'durability',
      label: 'Protection des données',
      default: 'single',
      options: [
        { value: 'single', label: 'Une seule copie' },
        { value: 'replica3', label: 'Trois copies' },
        { value: 'erasure', label: 'Erasure coding (codage à effacement, 8 + 4)', hint: 'Morceaux de parity (parité) répartis sur 12 disques.' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'app', label: 'Charge app', unit: '%', danger: (v) => v > 80 },
    { key: 'ok', label: 'Envois réussis', unit: '%', danger: (v) => v < 99 },
    { key: 'lost', label: 'Fichiers perdus', unit: '', danger: (v) => v > 0 },
    { key: 'overhead', label: 'Surcoût disque', unit: '%', danger: (v) => v > MAX_OVERHEAD },
  ],
  simulate: simulateUpload,
  speed: 1,
  hints: ['Les serveurs de l’app ont-ils besoin de voir passer le contenu des vidéos ?', 'Peut-on survivre à la perte d’un disque sans payer trois fois l’espace ?'],
}

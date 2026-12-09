import { Database, Globe, HardDrive, Laptop, Server } from 'lucide-react'
import type { IsoEdge, IsoNode } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

// Hypothèses de l'exercice (pas des chiffres réels d'un service).
const DURATION = 16
const DT = 0.25
const READS = 2_000 // lectures / s en temps normal
const READ_PEAK = 8_000 // une paste devient virale, de 5 à 9 s
const PEAK_FROM = 5
const PEAK_TO = 9
const DB_READS = 3_000 // lectures / s que la base encaisse
const DB_DISK = 4 // To que la base garde sur ses disques
const PASTES_3Y = 1.87e9 // 20 créations/s pendant 3 ans
const TEXT_KB = 10 // taille moyenne d'une paste
const META_BYTES = 300 // shortlink, dates, chemin du fichier
const EXPIRED_SHARE = 0.02 // part des lectures qui visent une paste déjà expirée
const MAX_P95 = 150

const fr = (v: number, d = 0) => v.toFixed(d).replace('.', ',')

/** Volume de la base au bout de 3 ans, en To. */
export function dbVolume(store: string) {
  const perPaste = META_BYTES + (store === 'db' ? TEXT_KB * 1000 : 0)
  return (PASTES_3Y * perPaste) / 1e12
}

export function simulatePaste(config: SimConfig): SimResult {
  const store = config.settings.store ?? 'db'
  const front = config.settings.front ?? 'none'
  const cdn = front !== 'none'
  // Garder chaque paste 1 an : un peu plus de hits, mais aussi les pastes expirées.
  const hitRatio = front === 'forever' ? 0.95 : front === 'ttl' ? 0.9 : 0
  const missMs = store === 'object' ? 90 : 60 // base, puis object storage pour le texte
  const volume = dbVolume(store)

  let maxP95 = 0
  let maxDb = 0
  let expired = 0
  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const peak = t >= PEAK_FROM && t < PEAK_TO
    const reads = peak ? READ_PEAK : READS
    const dbLoad = (reads * (1 - hitRatio)) / DB_READS
    const p95 = dbLoad > 1 ? 900 : hitRatio >= 0.05 ? missMs : missMs * (1 + dbLoad / 2)
    maxP95 = Math.max(maxP95, p95)
    maxDb = Math.max(maxDb, dbLoad)
    // Le CDN qui garde tout 1 an continue de servir des pastes expirées, sans demander à l'app.
    if (front === 'forever') expired += reads * EXPIRED_SHARE * hitRatio * DT

    const badges: SimFrame['badges'] = {
      db: store === 'db' ? { text: `texte · ${fr(volume, 1)} To à 3 ans`, status: 'hot' } : { text: `métadonnées · ${fr(volume, 2)} To`, status: 'ok' },
    }
    if (cdn)
      badges.cdn = front === 'forever' ? { text: 'max-age 1 an', status: 'warn' } : { text: 'TTL ≤ expiration', status: 'ok' }
    if (peak) badges.users = { text: 'paste virale', status: 'warn' }
    frames.push({
      t,
      load: { db: Math.min(1.5, dbLoad), app: Math.min(1.2, (reads * (1 - hitRatio)) / 10_000), ...(cdn ? { cdn: 0.4 } : {}) },
      down: [],
      hidden: [...(cdn ? [] : ['cdn']), ...(store === 'object' ? [] : ['blob'])],
      badges,
      metrics: { p95, disk: volume, expired: Math.round(expired) },
    })

    // lectures
    if (k % 2 === 0) {
      const entry = cdn ? ['users', 'cdn', 'app'] : ['users', 'app']
      const back = cdn ? ['app', 'cdn', 'users'] : ['app', 'users']
      const hit = cdn && k % 10 !== 0
      if (hit) events.push({ t, path: ['users', 'cdn', 'users'], kind: front === 'forever' && k % 8 === 4 ? 'err' : 'hit', dur: 1.2 })
      else {
        const kind = dbLoad > 1 ? 'err' : 'req'
        events.push({ t, path: [...entry, 'db', 'app'], kind, dur: 1.6, ...(dbLoad > 1 ? { stopAt: 0.95 } : {}) })
        if (dbLoad <= 1)
          events.push({ t: t + 1.5, path: store === 'object' ? ['app', 'blob', ...back] : back, kind: 'res', dur: store === 'object' ? 1.6 : 1 })
      }
      if (peak && !cdn) events.push({ t: t + 0.1, path: [...entry, 'db'], kind: 'err', dur: 1.2, stopAt: 0.95 })
    }
    // créations
    if (k % 6 === 3) {
      const entry = cdn ? ['users', 'cdn', 'app'] : ['users', 'app']
      if (store === 'object') {
        events.push({ t, path: [...entry, 'blob'], kind: 'hs', dur: 1.4 })
        events.push({ t: t + 1.2, path: ['app', 'db'], kind: 'hs', dur: 0.7 })
      } else events.push({ t, path: [...entry, 'db'], kind: 'hs', dur: 1.4 })
    }
    k++
  }

  const checks = [
    {
      label: `Lecture p95 ≤ ${MAX_P95} ms, même au pic`,
      ok: maxP95 <= MAX_P95,
      detail: maxDb > 1 ? `au pic, la base reçoit ${fr(maxDb * DB_READS, 0)} lectures/s pour ${fr(DB_READS)} : p95 > 900 ms` : `p95 = ${Math.round(maxP95)} ms`,
    },
    {
      label: `La base tient sur ses ${DB_DISK} To pendant 3 ans`,
      ok: volume <= DB_DISK,
      detail: `${fr(volume, volume < 1 ? 2 : 1)} To à 3 ans`,
    },
    {
      label: 'Aucune paste expirée n’est servie',
      ok: expired === 0,
      detail: expired ? `${Math.round(expired)} lectures de pastes expirées servies par le CDN` : 'une paste expirée renvoie 404',
    },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: pasteInsight(store, front, pass) }
}

function pasteInsight(store: string, front: string, pass: boolean) {
  if (pass)
    return 'Ça tient ! La base ne garde que de petites métadonnées, le texte vit dans l’object storage. Le CDN absorbe 90 % des lectures, même quand une paste devient virale, et sa copie n’est jamais gardée plus longtemps que la paste elle-même.'
  if (store === 'db')
    return `Avec le texte dans la base, chaque paste pèse ${TEXT_KB} Ko au lieu de ${META_BYTES} octets : ${fr(dbVolume('db'), 1)} To en 3 ans, pour ${DB_DISK} To de disques. Range le texte dans l’object storage et garde seulement son chemin en base.`
  if (front === 'none')
    return `Au pic, ${fr(READ_PEAK)} lectures/s arrivent à la base, qui en encaisse ${fr(DB_READS)}. Or une paste virale, c’est toujours le même texte : un CDN devant l’app la sert sans déranger personne.`
  if (front === 'forever')
    return 'Le CDN garde chaque paste 1 an, sans demander à l’app : une paste qui expirait au bout d’une heure reste lisible des mois. Le TTL de la copie ne doit jamais dépasser le temps qu’il reste avant l’expiration.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

export const pasteNodes: IsoNode[] = [
  { id: 'users', shape: 'laptop', at: [-11, 2] },
  { id: 'cdn', shape: 'block', at: [-5.5, 2], icon: Globe, title: 'CDN', size: 1, height: 0.9 },
  { id: 'app', shape: 'block', at: [0, 2], icon: Server, title: 'App' },
  { id: 'db', shape: 'cylinder', at: [6, 2], icon: Database, title: 'Database (base)', subtitle: 'table pastes' },
  { id: 'blob', shape: 'cylinder', at: [0, -4], icon: HardDrive, title: 'Object storage (stockage objet)', subtitle: 'le texte' },
]

export const pasteEdges = (cdn: boolean, blob: boolean): IsoEdge[] => [
  ...(cdn
    ? [
        { id: 'e-users-cdn', from: 'users', to: 'cdn', arrow: 'both' as const },
        { id: 'e-cdn-app', from: 'cdn', to: 'app', arrow: 'both' as const },
      ]
    : [{ id: 'e-users-app', from: 'users', to: 'app', arrow: 'both' as const }]),
  { id: 'e-app-db', from: 'app', to: 'db', arrow: 'both' },
  ...(blob ? [{ id: 'e-app-blob', from: 'app', to: 'blob', arrow: 'both' as const }] : []),
]

export const pasteSim: SandboxScenario = {
  id: 'pastebin',
  title: 'Construis-le : un Pastebin',
  situation: [
    'Dans l’exercice, ton Pastebin reçoit **2 000 lectures/s** et **20 créations/s**. Une paste fait en moyenne **10 Ko** ; 2 % des lectures visent une paste déjà expirée.',
    'On suppose que la base encaisse **3 000 lectures/s** et garde **4 To** sur ses disques. Vers la 5ᵉ seconde, une paste devient virale : **8 000 lectures/s**.',
    'Choisis où ranger le texte, et ce que tu mets devant les lectures : rien, ou un **CDN** réglé avec un **TTL** (time to live, durée de vie).',
  ],
  goal: `Lecture p95 ≤ ${MAX_P95} ms même au pic, une base qui tient 3 ans, et aucune paste expirée servie.`,
  fixedNodes: pasteNodes,
  labels: [{ id: 'l-users', node: 'users', text: '2 000 lectures/s', icon: Laptop, dy: 88 }],
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'store',
      label: 'Où ranger le texte',
      default: 'db',
      options: [
        { value: 'db', label: 'Dans la base, colonne TEXT', hint: 'Une seule table, un seul accès.' },
        { value: 'object', label: 'Object storage (stockage objet), le chemin en base', hint: 'La base ne garde que les métadonnées.' },
      ],
    },
    {
      id: 'front',
      label: 'Devant les lectures',
      default: 'none',
      options: [
        { value: 'none', label: 'Rien : chaque lecture passe par l’app et la base' },
        { value: 'forever', label: 'CDN, chaque paste gardée 1 an', hint: 'Cache-Control: max-age=31536000' },
        { value: 'ttl', label: 'CDN, TTL ≤ temps restant avant expiration', hint: 'max-age calculé à partir de l’expiration de la paste.' },
      ],
    },
  ],
  edges: (config: SimConfig) => pasteEdges((config.settings.front ?? 'none') !== 'none', (config.settings.store ?? 'db') === 'object'),
  metrics: [
    { key: 'p95', label: 'Lecture p95', unit: 'ms', danger: (v) => v > MAX_P95 },
    { key: 'disk', label: 'Base à 3 ans', unit: 'To', danger: (v) => v > DB_DISK },
    { key: 'expired', label: 'Expirées servies', unit: '', danger: (v) => v > 0 },
  ],
  simulate: simulatePaste,
  speed: 1,
  hints: ['1,87 milliard de pastes de 10 Ko, ça fait combien de To ?', 'Qui vérifie l’expiration quand le CDN répond seul ?'],
}

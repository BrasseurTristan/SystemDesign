import { Database, Laptop, MemoryStick, Server } from 'lucide-react'
import type { IsoEdge } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const DURATION = 14
const DT = 0.25
const VIEWS = 50_000 // vues par seconde, dont 20 % sur la vidéo du moment
const HOT_ROW_CAP = 2_000 // mises à jour/s qu'une seule ligne encaisse (verrou)
const MAX_MEM_GB = 1
const MAX_TOP_MS = 20

export function simulateCounters(config: SimConfig): SimResult {
  const views = config.settings.views ?? 'row'
  const unique = config.settings.unique ?? 'set'
  const top = config.settings.top ?? 'sql'

  const hotWrites = views === 'row' ? VIEWS * 0.2 : 1 // en lots : une écriture par seconde et par vidéo
  const hotLoad = hotWrites / HOT_ROW_CAP
  const memGb = unique === 'set' ? 48 : 0.12 // 200 M d'identifiants par jour contre 12 Ko par vidéo
  const uniqueErr = unique === 'hll' ? 0.8 : 0
  const topMs = top === 'sql' ? 900 : 2

  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const badges: SimFrame['badges'] = {}
    if (hotLoad > 1) badges.db = { text: 'row lock sur la vidéo', status: 'hot' }
    else badges.db = { text: '1 écriture/s par vidéo', status: 'ok' }
    badges.redis = { text: `${memGb >= 1 ? `${memGb} Go` : `${Math.round(memGb * 1000)} Mo`} de visiteurs`, status: memGb > MAX_MEM_GB ? 'hot' : 'ok' }
    frames.push({
      t,
      load: { db: Math.min(1.6, views === 'row' ? hotLoad / 3 : 0.2) + (top === 'sql' ? 0.4 : 0), redis: memGb > MAX_MEM_GB ? 1.3 : 0.4 },
      down: [],
      badges,
      metrics: { hot: Math.round(hotLoad * 100), mem: Math.round(memGb * 1000), top: topMs },
    })
    if (k % 2 === 0) {
      if (views === 'row') events.push({ t, path: ['users', 'api', 'db'], kind: hotLoad > 1 ? 'err' : 'req', dur: 1.4 })
      else events.push({ t, path: ['users', 'api', 'redis'], kind: 'req', dur: 1.2 })
      events.push({ t: t + 0.2, path: ['api', 'redis'], kind: memGb > MAX_MEM_GB ? 'err' : 'hs', dur: 0.8 })
    } else if (k % 4 === 1) {
      events.push(top === 'sql' ? { t, path: ['board', 'api', 'db', 'api', 'board'], kind: 'err', dur: 3 } : { t, path: ['board', 'api', 'redis', 'api', 'board'], kind: 'hit', dur: 1.6 })
      if (views === 'batch' && k % 8 === 1) events.push({ t: t + 0.4, path: ['redis', 'db'], kind: 'hs', dur: 1.2 })
    }
    k++
  }

  const checks = [
    { label: 'La ligne de la vidéo du moment tient', ok: hotLoad <= 1, detail: `${Math.round(hotWrites).toLocaleString('fr-FR')} ${hotWrites > 1 ? 'mises' : 'mise'} à jour/s sur une ligne (max ${HOT_ROW_CAP.toLocaleString('fr-FR')})` },
    { label: `Visiteurs uniques en ≤ ${MAX_MEM_GB} Go`, ok: memGb <= MAX_MEM_GB, detail: unique === 'set' ? '48 Go pour garder chaque identifiant' : `120 Mo, erreur ±${String(uniqueErr).replace('.', ',')} %` },
    { label: `Top 100 en ≤ ${MAX_TOP_MS} ms`, ok: topMs <= MAX_TOP_MS, detail: top === 'sql' ? '900 ms : tri de 10 M de vidéos à chaque affichage' : '2 ms : déjà trié' },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: countersInsight(views, unique, top, pass) }
}

function countersInsight(views: string, unique: string, top: string, pass: boolean) {
  if (pass)
    return 'Ça tient ! Les vues s’additionnent en mémoire et partent en base une fois par seconde. Un HyperLogLog estime les visiteurs uniques à ~1 % près dans 12 Ko au plus. Et le sorted set garde le leaderboard à jour à chaque vue : lire le top 100 ne coûte rien.'
  if (views === 'row')
    return '10 000 vues par seconde sur la même vidéo, c’est 10 000 UPDATE sur la même ligne, une hot row (ligne chaude) : ils attendent tous le même lock (verrou). Additionne en mémoire et écris en batch.'
  if (unique === 'set')
    return 'Garder chaque identifiant de visiteur pour chaque vidéo demande 48 Go par jour. Un HyperLogLog estime le nombre d’éléments distincts avec une erreur standard de 0,81 % dans 12 Ko au plus (Redis).'
  if (top === 'sql')
    return 'Trier 10 millions de vidéos à chaque affichage du leaderboard prend ici près d’une seconde. Un sorted set (ensemble trié) maintient l’ordre à chaque incrément.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

const edges = (): IsoEdge[] => [
  { id: 'e-users', from: 'users', to: 'api', arrow: 'both' },
  { id: 'e-board', from: 'board', to: 'api', arrow: 'both' },
  { id: 'e-db', from: 'api', to: 'db', arrow: 'both' },
  { id: 'e-redis', from: 'api', to: 'redis', arrow: 'both' },
  { id: 'e-flush', from: 'redis', to: 'db', style: 'dashed', arrow: 'end' },
]

export const countersNodes = [
  { id: 'users', shape: 'laptop' as const, at: [-12, -5] as [number, number] },
  { id: 'board', shape: 'laptop' as const, at: [-12, 7] as [number, number] },
  { id: 'api', shape: 'block' as const, at: [-4, 1.5] as [number, number], icon: Server, title: 'API' },
  { id: 'redis', shape: 'block' as const, at: [3, -4] as [number, number], icon: MemoryStick, title: 'Redis', subtitle: 'in-memory' },
  { id: 'db', shape: 'cylinder' as const, at: [3, 6] as [number, number], icon: Database, title: 'Database (base)', subtitle: 'vidéos' },
]

export const countersSim: SandboxScenario = {
  id: 'counters',
  title: 'Construis-le : vues, visiteurs et leaderboard',
  situation: [
    'La plateforme reçoit **50 000 vues par seconde**, dont **20 %** sur la vidéo du moment. Dans cet exercice, une seule ligne de la base supporte ~2 000 mises à jour par seconde.',
    'Il faut afficher le nombre de **visiteurs uniques** du jour (200 millions de personnes), et un **leaderboard** (classement) **top 100** en direct, consulté sans arrêt.',
    'Choisis comment compter les vues, les visiteurs, et tenir le leaderboard.',
  ],
  goal: 'La base tient, ≤ 1 Go pour les visiteurs, top 100 ≤ 20 ms.',
  fixedNodes: countersNodes,
  labels: [
    { id: 'l-users', node: 'users', text: '50 000 vues/s', icon: Laptop, dy: 88 },
    { id: 'l-board', node: 'board', text: 'top 100', icon: Laptop, dy: 88 },
  ],
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'views',
      label: 'Compter les vues',
      default: 'row',
      options: [
        { value: 'row', label: 'UPDATE vues = vues + 1', hint: 'À chaque vue.' },
        { value: 'batch', label: 'Compteur en mémoire, en batch writes (écritures par lots)', hint: 'INCR, puis une écriture par seconde.' },
      ],
    },
    {
      id: 'unique',
      label: 'Visiteurs uniques',
      default: 'set',
      options: [
        { value: 'set', label: 'Ensemble des identifiants' },
        { value: 'hll', label: 'HyperLogLog', hint: 'Estimation, ~1 % d’erreur.' },
      ],
    },
    {
      id: 'top',
      label: 'Leaderboard',
      default: 'sql',
      options: [
        { value: 'sql', label: 'ORDER BY vues DESC LIMIT 100' },
        { value: 'zset', label: 'Sorted set (ensemble trié)', hint: 'Le score monte à chaque vue.' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'hot', label: 'Hot row', unit: '%', danger: (v) => v > 100 },
    { key: 'mem', label: 'Mémoire visiteurs', unit: 'Mo', danger: (v) => v > MAX_MEM_GB * 1000 },
    { key: 'top', label: 'Top 100', unit: 'ms', danger: (v) => v > MAX_TOP_MS },
  ],
  simulate: simulateCounters,
  speed: 1,
  hints: ['Faut-il vraiment écrire chaque vue en base, une par une ?', 'A-t-on besoin du nombre exact de visiteurs, ou d’une bonne estimation ?'],
}

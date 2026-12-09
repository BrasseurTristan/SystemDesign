import { Database, Laptop, Server, Zap } from 'lucide-react'
import type { IsoEdge } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const DURATION = 16
const DT = 0.25
const READS = 4000 // redirections / s
const WRITES = 40 // nouvelles URL / s en moyenne
const WRITE_PEAK = 400 // au pic de 6 à 9 s (une campagne d'e-mails)
const DB_READS = 2000 // lectures / s que la base encaisse
const COUNTER_CAP = 200 // incréments / s d'un compteur unique (verrou sur une ligne)
const HIT = 0.9
const REPEAT = 0.6 // part des clics venant d'un visiteur déjà passé par ce lien

const fr = (v: number, d = 0) => v.toFixed(d).replace('.', ',')

export function simulateShortener(config: SimConfig): SimResult {
  const cache = config.placed.cache === 'cache'
  const gen = config.settings.gen ?? 'hash'
  const redirect = config.settings.redirect ?? '301'

  // En 301, le navigateur garde la redirection : un visiteur qui revient ne repasse pas par nous.
  const reach = redirect === '301' ? 1 - REPEAT : 1
  const reads = READS * reach
  const dbReads = cache ? reads * (1 - HIT) : reads
  const dbLoad = dbReads / DB_READS
  const readP95 = dbLoad > 1 ? 400 : cache ? 15 : 15 + 30 * dbLoad
  const clicksCounted = reach * 100

  let maxCounter = 0
  let writeFails = 0
  let writes = 0
  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const w = t >= 6 && t < 9 ? WRITE_PEAK : WRITES
    writes += w * DT
    const counter = gen === 'counter' ? w / COUNTER_CAP : 0
    maxCounter = Math.max(maxCounter, counter)
    if (counter > 1) writeFails += (w - COUNTER_CAP) * DT

    const badges: SimFrame['badges'] = {
      app: { text: gen === 'hash' ? 'md5(url)[0:7]' : gen === 'counter' ? 'compteur unique' : 'plage 1 000 IDs', status: counter > 1 ? 'hot' : 'ok' },
    }
    if (cache) badges.cache = { text: '90 % hit', status: 'ok' }
    frames.push({
      t,
      load: { db: Math.min(1.5, dbLoad + (gen === 'counter' ? counter * 0.3 : 0)) },
      down: [],
      badges,
      metrics: { p95: readP95, db: dbLoad * 100, clicks: clicksCounted },
    })

    // redirections
    if (k % 2 === 0) {
      const hit = cache && k % 10 !== 0
      events.push(
        hit
          ? { t, path: ['users', 'app', 'cache', 'app', 'users'], kind: 'hit', dur: 1.6 }
          : { t, path: ['users', 'app', 'db', 'app', 'users'], kind: dbLoad > 1 ? 'err' : 'req', dur: 2 },
      )
    }
    // créations
    if (k % (w > 100 ? 2 : 6) === 1) events.push({ t, path: ['users', 'app', 'db'], kind: counter > 1 ? 'err' : 'hs', dur: 1.2 })
    k++
  }

  // MD5 tronqué à 7 caractères base62 : 3 500 milliards de codes, et des milliards d'URL sur 5 ans.
  const collisions = gen === 'hash'
  const failPct = (writeFails / writes) * 100
  const checks = [
    { label: 'Redirection p95 ≤ 20 ms', ok: readP95 <= 20, detail: readP95 >= 400 ? 'base saturée : > 400 ms' : `p95 = ${Math.round(readP95)} ms` },
    {
      label: 'Chaque code est unique',
      ok: !collisions && failPct < 0.5,
      detail: collisions ? '≈ 5 millions de collisions sur 5 ans' : failPct > 0 ? `${fr(failPct, 1)} % des créations échouent sur le compteur` : 'aucune collision',
    },
    { label: 'Clics comptés ≥ 99 %', ok: clicksCounted >= 99, detail: `${Math.round(clicksCounted)} % des clics passent par nous` },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: shortenerInsight({ cache, gen, redirect, readP95, failPct, pass }) }
}

function shortenerInsight(o: { cache: boolean; gen: string; redirect: string; readP95: number; failPct: number; pass: boolean }) {
  if (o.pass)
    return 'Ça tient ! Le cache sert 90 % des redirections, chaque serveur pioche ses codes dans une plage réservée sans parler à personne, et le 302 garde chaque clic visible pour les statistiques.'
  if (o.gen === 'hash')
    return 'Tronquer un MD5 à 7 caractères crée des collisions : deux URL différentes reçoivent le même code. Il faudrait chercher chaque code en base avant de l’écrire, et recommencer s’il existe. Un compteur garantit l’unicité sans cette lecture.'
  if (o.failPct > 0)
    return 'Un compteur unique en base devient un bottleneck : chaque création attend le verrou de la même ligne. Pendant la campagne, des créations échouent. Réserve des plages de 1 000 IDs par serveur.'
  if (o.redirect === '301')
    return 'Une redirection 301 est permanente : le navigateur peut la garder en cache et ne plus repasser par le service. Moins de charge, mais 60 % des clics deviennent invisibles. Le client veut ses statistiques : 302.'
  if (o.readP95 > 20)
    return '4 000 redirections/s pour une base qui en lit 2 000 : elle sature. Les liens populaires sont toujours les mêmes, un cache les absorbe.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

const edges = (config: SimConfig): IsoEdge[] => [
  { id: 'e-users-app', from: 'users', to: 'app', arrow: 'both' },
  { id: 'e-app-db', from: 'app', to: 'db', arrow: 'both' },
  ...(config.placed.cache === 'cache' ? [{ id: 'e-app-cache', from: 'app', to: 'cache', arrow: 'both' as const }] : []),
]

export const shortener: SandboxScenario = {
  id: 'shortener',
  title: 'Construis-le : un URL shortener',
  situation: [
    'Ton **URL shortener** (raccourcisseur d’URL) reçoit **4 000 redirections/s** et **40 créations/s**, avec un pic à **400/s** pendant une campagne d’e-mails.',
    'La base lit **2 000 clés/s**. Un compteur unique en base supporte **200 incréments/s**. Le client paie pour des **statistiques de clics**.',
    'Ajoute ce qu’il faut, et choisis comment générer les codes et quelle redirection renvoyer.',
  ],
  goal: 'Redirection p95 ≤ 20 ms, codes uniques, clics comptés ≥ 99 %.',
  fixedNodes: [
    { id: 'users', shape: 'laptop', at: [-6, 2] },
    { id: 'app', shape: 'block', at: [0, 2], icon: Server, title: 'App' },
    { id: 'db', shape: 'cylinder', at: [6, 2], icon: Database, title: 'Database (base)', subtitle: 'code → URL' },
  ],
  labels: [{ id: 'l-users', node: 'users', text: '4 000 clics/s', icon: Laptop, dy: 88 }],
  slots: [{ id: 'cache', at: [0, -4], accepts: ['cache'] }],
  pieces: [{ id: 'cache', name: 'Cache', icon: Zap, color: 'rose', shape: 'block', count: 1, title: 'Cache', subtitle: 'Redis' }],
  settings: [
    {
      id: 'gen',
      label: 'Génération du code',
      default: 'hash',
      options: [
        { value: 'hash', label: 'md5(url), 7 caractères, sans vérification' },
        { value: 'counter', label: 'Compteur unique en base', hint: 'Puis encodé en base62.' },
        { value: 'ranges', label: 'Plages de 1 000 IDs par serveur', hint: 'Puis encodé en base62.' },
      ],
    },
    {
      id: 'redirect',
      label: 'Code de redirection',
      default: '301',
      options: [
        { value: '301', label: '301 Moved Permanently', hint: 'Le navigateur peut la garder en cache.' },
        { value: '302', label: '302 Found', hint: 'Chaque clic repasse par le service.' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'p95', label: 'Redirection p95', unit: 'ms', danger: (v) => v > 20 },
    { key: 'db', label: 'Lectures BDD', unit: '%', danger: (v) => v > 100 },
    { key: 'clicks', label: 'Clics comptés', unit: '%', danger: (v) => v < 99 },
  ],
  simulate: simulateShortener,
  speed: 1,
  hints: ['Avec 3 500 milliards de codes possibles, combien de collisions pour quelques milliards d’URL ? (birthday paradox, ou paradoxe des anniversaires)', 'Qui voit le clic quand le navigateur a gardé un 301 ?'],
}

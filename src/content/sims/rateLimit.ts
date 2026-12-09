import { Bot, Gauge, Laptop, Server } from 'lucide-react'
import type { IsoEdge } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const DURATION = 20
const DT = 0.25
const API_CAP = 500 // req/s
const CLIENTS = 50
const BURST = 15 // requêtes d'un chargement de page
const PERIOD = 3 // une page toutes les 3 s par client
const BOT_RATE = 1000
const BOT_START = 4
const LIMIT = 10 // req/s par client
const BUCKET = 20 // capacité du seau

const fr = (v: number, d = 0) => v.toFixed(d).replace('.', ',')

export function simulateRateLimit(config: SimConfig): SimResult {
  const placed = config.placed.gate === 'limiter'
  const algo = placed ? (config.settings.algo ?? 'global') : 'none'

  // État par client (seau à jetons ou fenêtre fixe d'une seconde).
  const tokens = new Array(CLIENTS + 1).fill(BUCKET)
  const windowCount = new Array(CLIENTS + 1).fill(0)
  let windowStart = 0

  let normalSent = 0
  let normalBad = 0
  let botSent = 0
  let botBlocked = 0
  let maxLoad = 0
  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0

  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    if (t - windowStart >= 1 - 1e-9) {
      windowCount.fill(0)
      windowStart = t
    }
    for (let c = 0; c <= CLIENTS; c++) tokens[c] = Math.min(BUCKET, tokens[c] + LIMIT * DT)

    // Demandes de ce pas de temps, client par client (le dernier est le script).
    const demand: number[] = []
    for (let c = 0; c < CLIENTS; c++) {
      const offset = (c * PERIOD) / CLIENTS
      const phase = (((t - offset) % PERIOD) + PERIOD) % PERIOD
      demand.push(phase < DT - 1e-9 ? BURST : 0)
    }
    demand.push(t >= BOT_START ? BOT_RATE * DT : 0)

    // Ce que le limiteur laisse passer.
    const passed = demand.map((d, c) => {
      if (algo === 'bucket') {
        const ok = Math.min(d, Math.floor(tokens[c]))
        tokens[c] -= ok
        return ok
      }
      if (algo === 'window') {
        const ok = Math.max(0, Math.min(d, LIMIT - windowCount[c]))
        windowCount[c] += ok
        return ok
      }
      return d
    })
    let through = passed.reduce((a, b) => a + b, 0)
    let share = 1
    if (algo === 'global' && through > API_CAP * DT) {
      share = (API_CAP * DT) / through
      through = API_CAP * DT
    }
    const load = through / (API_CAP * DT)
    maxLoad = Math.max(maxLoad, load)
    // Au-delà de sa capacité, l'API échoue pour tout le monde.
    const served = load > 1 ? 1 / load : 1

    const nd = demand.slice(0, CLIENTS).reduce((a, b) => a + b, 0)
    const np = passed.slice(0, CLIENTS).reduce((a, b) => a + b, 0) * share * served
    normalSent += nd
    normalBad += nd - np
    botSent += demand[CLIENTS]
    botBlocked += demand[CLIENTS] - passed[CLIENTS] * share

    const badges: SimFrame['badges'] = {}
    if (placed) badges.gate = { text: algo === 'bucket' ? 'bucket 20 · 10/s' : algo === 'window' ? '10 / s' : '500 / s au total', status: 'ok' }
    frames.push({
      t,
      load: { api: load },
      down: load > 1.4 ? ['api'] : [],
      badges,
      metrics: {
        load: load * 100,
        normal: nd ? ((nd - np) / nd) * 100 : 0,
        bot: demand[CLIENTS] ? ((demand[CLIENTS] - passed[CLIENTS] * share) / demand[CLIENTS]) * 100 : 0,
      },
    })

    // Paquets : clients normaux et script.
    const via = placed ? ['gate'] : []
    if (nd && k % 2 === 0) {
      const bad = nd - np > nd * 0.2
      events.push(
        bad && placed
          ? { t, path: ['users', ...via, 'users'], kind: 'err', dur: 1 }
          : { t, path: ['users', ...via, 'api'], kind: bad ? 'err' : 'req', dur: 1 },
      )
    }
    if (demand[CLIENTS]) {
      const ok = passed[CLIENTS] * share > 0
      events.push({ t: t + 0.05, path: ['bot', ...via, 'api'], kind: ok ? 'req' : 'err', dur: 0.9, stopAt: ok ? undefined : placed ? 0.5 : undefined })
      events.push({ t: t + 0.15, path: ['bot', ...via, 'api'], kind: 'err', dur: 0.9, stopAt: placed ? 0.5 : undefined })
    }
    k++
  }

  const normalPct = (normalBad / normalSent) * 100
  const botPct = (botBlocked / botSent) * 100
  const checks = [
    { label: 'API ≤ 100 %', ok: maxLoad <= 1 + 1e-9, detail: `pic de charge : ${Math.round(maxLoad * 100)} %` },
    { label: 'Clients normaux refusés ≤ 1 %', ok: normalPct <= 1, detail: `${fr(normalPct, 1)} % de leurs requêtes échouent` },
    { label: 'Script bloqué ≥ 95 %', ok: botPct >= 95, detail: `${fr(botPct, 1)} % de ses requêtes refusées` },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: rateInsight(algo, pass) }
}

function rateInsight(algo: string, pass: boolean) {
  if (pass)
    return 'Ça tient ! Chaque client a son propre token bucket : un chargement de page (15 requêtes d’un coup) passe grâce à la réserve de 20 jetons, tandis que le script est ramené à 10 requêtes/s.'
  if (algo === 'none')
    return 'Sans rate limiter, le script buggé envoie 1 000 requêtes/s : l’API sature et tombe pour tout le monde. Place un rate limiter devant.'
  if (algo === 'global')
    return 'Une limite globale protège l’API… mais le script consomme 80 % du quota : les clients normaux sont refusés avec lui. Il faut une limite par client.'
  if (algo === 'window')
    return 'La limite par client arrête le script, mais un chargement de page envoie 15 requêtes d’un coup : la fixed window de 10 par seconde en refuse 5 à chaque page. Il faut tolérer de courtes rafales.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

const edges = (config: SimConfig): IsoEdge[] => {
  if (config.placed.gate !== 'limiter')
    return [
      { id: 'e-users-api', from: 'users', to: 'api', via: [[0, 6], [0, 2]] },
      { id: 'e-bot-api', from: 'bot', to: 'api', via: [[0, -2], [0, 2]] },
    ]
  return [
    { id: 'e-users-gate', from: 'users', to: 'gate', via: [[0, 6]] },
    { id: 'e-bot-gate', from: 'bot', to: 'gate', via: [[0, -2]] },
    { id: 'e-gate-api', from: 'gate', to: 'api' },
  ]
}

export const rateLimit: SandboxScenario = {
  id: 'rate-limit',
  title: 'Construis-le : le script qui s’emballe',
  situation: [
    'Ton API encaisse **500 req/s**. **50 clients** l’utilisent normalement : chaque page envoie **15 requêtes d’un coup**, une page toutes les 3 s.',
    'À t = 4 s, le script d’un partenaire part en boucle : **1 000 requêtes/s**.',
    'Place un **rate limiter** (limiteur) devant l’API et choisis son algorithme.',
  ],
  goal: 'API ≤ 100 %, clients normaux refusés ≤ 1 %, script bloqué ≥ 95 %.',
  fixedNodes: [
    { id: 'users', shape: 'laptop', at: [-6, 6] },
    { id: 'bot', shape: 'block', at: [-6, -2], icon: Bot, title: 'Script', subtitle: 'en boucle', size: 1, height: 0.9 },
    { id: 'api', shape: 'block', at: [6, 2], icon: Server, title: 'API', subtitle: '500 req/s', height: 1.5 },
  ],
  labels: [{ id: 'l-users', node: 'users', text: '50 clients', icon: Laptop, dy: 88 }],
  slots: [{ id: 'gate', at: [0, 2], accepts: ['limiter'] }],
  pieces: [{ id: 'limiter', name: 'Rate limiter', icon: Gauge, color: 'stone', shape: 'block', count: 1, title: 'Rate limiter (limiteur)' }],
  settings: [
    {
      id: 'algo',
      label: 'Algorithme du rate limiter',
      default: 'global',
      options: [
        { value: 'global', label: '500 req/s au total', hint: 'Une seule limite pour tout le monde.' },
        { value: 'window', label: '10 req/s par client', hint: 'Fixed window : compteur remis à zéro chaque seconde.' },
        { value: 'bucket', label: 'Token bucket par client', hint: 'Seau à jetons : 20 jetons, +10 par seconde.' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'load', label: 'Charge API', unit: '%', danger: (v) => v > 100 },
    { key: 'normal', label: 'Clients refusés', unit: '%', danger: (v) => v > 1 },
    { key: 'bot', label: 'Script bloqué', unit: '%' },
  ],
  simulate: simulateRateLimit,
  speed: 1,
  hints: ['Une limite commune punit tout le monde pour un seul fautif.', 'Un chargement de page est une rafale : 15 requêtes dans la même seconde.'],
}

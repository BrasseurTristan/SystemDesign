import { CreditCard, Database, Hourglass, Laptop, Server, Zap } from 'lucide-react'
import type { IsoEdge, IsoNode } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

// Hypothèses de l'exercice (aucune ne décrit une vraie vente).
const DURATION = 12 // secondes de lecture
const DT = 0.125
const MIN_PER_S = 2 // 1 s de lecture = 2 min de vente : 24 min en tout
const SEATS = 20_000
const FANS = 200_000 // tous là à l'ouverture
const CAPACITY = 3_000 // acheteurs servis par minute quand l'API n'est pas saturée
const RUSH_LOAD = 5 // sans waiting room : 5 fois la capacité au même moment
const RUSH_THROUGHPUT = 0.6 // une API saturée sert moins que sa capacité
const PAY_MIN = 3 // minutes pour saisir la carte et payer
const ABANDON = 0.1 // 10 % des acheteurs abandonnent après avoir choisi
const COLLIDE = 0.06 // 6 % des clics visent une place qu'un autre vient de prendre (carte en cache)
const RACE = { room: 0.002, rush: 0.01 } // part des réservations prises en même temps qu'une autre
const MIN_SOLD = 98
const MAX_LOST = 1

const fr = (v: number, d = 0) => v.toFixed(d).replace('.', ',')

interface Cohort {
  n: number
  at: number
}

export function simulateTicketing(config: SimConfig): SimResult {
  const lock = config.settings.lock ?? 'none'
  const hold = config.settings.hold ?? 'none'
  const room = (config.settings.room ?? 'no') === 'yes'
  const ttl = hold === '10m' ? 10 : hold === '24h' ? 24 * 60 : 0
  const holds = hold !== 'none'

  let queue = FANS
  let free = SEATS // places affichées libres (ni vendues, ni réservées)
  let sold = 0
  let doubles = 0
  let paymentsTried = 0
  let lostAtPayment = 0
  let requests = 0
  let errors = 0
  const paying: Cohort[] = [] // paieront à `at`
  const expiring: Cohort[] = [] // réservations abandonnées, libérées à `at`
  let pendingNoHold = 0 // sans hold : places choisies, en cours de paiement, toujours affichées libres

  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const now = t * MIN_PER_S
    const step = DT * MIN_PER_S

    // Paiements qui aboutissent, réservations qui expirent.
    for (let i = paying.length - 1; i >= 0; i--) {
      const c = paying[i]
      if (c.at > now + 1e-9) continue
      paying.splice(i, 1)
      paymentsTried += c.n
      if (holds) sold += c.n
      else {
        // Sans hold, la place n'est prise qu'au paiement : une partie est déjà partie.
        pendingNoHold -= c.n
        const lost = Math.min(c.n, c.n * Math.min(1, pendingNoHold / Math.max(1, free)) + c.n * COLLIDE * 3)
        lostAtPayment += lost
        sold += c.n - lost
        free -= c.n - lost
      }
    }
    for (let i = expiring.length - 1; i >= 0; i--) {
      if (expiring[i].at > now + 1e-9) continue
      free += expiring[i].n
      expiring.splice(i, 1)
    }

    // Arrivées dans l'API.
    const rush = !room && queue > 0 && free > 1
    const rate = room ? CAPACITY : CAPACITY * RUSH_THROUGHPUT
    const admitted = free > 1 ? Math.min(queue, rate * step) : 0
    queue -= admitted
    const load = rush ? RUSH_LOAD : admitted > 0 ? 0.8 : 0.2
    const stepRequests = rush ? CAPACITY * RUSH_LOAD * step : admitted
    requests += stepRequests
    if (rush) errors += stepRequests - admitted

    // Chaque acheteur admis choisit une place.
    const attempts = Math.min(admitted, Math.max(0, free))
    if (lock === 'none') doubles += attempts * COLLIDE
    else if (lock === 'read') doubles += attempts * (room ? RACE.room : RACE.rush)
    const payers = attempts * (1 - ABANDON)
    paying.push({ n: payers, at: now + PAY_MIN })
    if (holds) {
      free -= attempts
      expiring.push({ n: attempts * ABANDON, at: now + ttl })
    } else pendingNoHold += payers

    const progress = Math.min(1, sold / SEATS)
    const badges: SimFrame['badges'] = {
      app: rush ? { text: '503 · saturée', status: 'hot' } : { text: `${fr(load * 100)} %`, status: 'ok' },
      db: {
        text: lock === 'cond' ? 'UPDATE … WHERE libre' : lock === 'read' ? 'SELECT puis UPDATE' : 'UPDATE sans condition',
        status: doubles >= 1 ? 'hot' : 'ok',
      },
    }
    if (room) badges.room = { text: queue > 0 ? `${fr(queue / 1000)} k en file` : 'file vide', status: 'ok' }
    if (holds) {
      const held = SEATS - sold - free
      if (held > 1) badges.psp = { text: `${fr(held / 1000, 1)} k places réservées`, status: hold === '24h' && now > 12 ? 'warn' : 'ok' }
    }
    frames.push({
      t,
      load: { app: Math.min(1.5, load), db: Math.min(1.2, attempts / (CAPACITY * step)), room: room && queue > 0 ? 0.6 : 0 },
      down: [],
      hidden: room ? [] : ['room'],
      badges,
      metrics: {
        sold: progress * 100,
        doubles: Math.round(doubles),
        errors: requests ? (errors / requests) * 100 : 0,
        lost: paymentsTried ? (lostAtPayment / paymentsTried) * 100 : 0,
      },
    })

    // Animation.
    if (k % 2 === 0) {
      const entry = room ? ['users', 'room', 'app'] : ['users', 'app']
      if (rush) {
        events.push({ t, path: entry, kind: 'err', dur: 1, stopAt: 0.95 })
        events.push({ t: t + 0.1, path: entry, kind: 'err', dur: 1, stopAt: 0.95 })
      }
      if (attempts > 0) {
        events.push({ t, path: ['app', 'cache', 'app'], kind: 'hit', dur: 0.7 })
        events.push({ t: t + 0.3, path: [...entry, 'db', 'app'], kind: lock === 'cond' ? 'req' : doubles >= 1 && k % 4 === 0 ? 'err' : 'req', dur: 1.4 })
      }
      if (k % 4 === 2 && sold < SEATS - 1) events.push({ t: t + 0.2, path: ['app', 'psp', 'app'], kind: 'hs', dur: 1 })
    }
    k++
  }

  const soldPct = (sold / SEATS) * 100
  const errorPct = (errors / requests) * 100
  const lostPct = paymentsTried ? (lostAtPayment / paymentsTried) * 100 : 0
  const nDoubles = Math.round(doubles)
  const checks = [
    {
      label: 'Aucune place vendue deux fois',
      ok: nDoubles === 0,
      detail: nDoubles ? `${nDoubles.toLocaleString('fr-FR')} places vendues à deux personnes` : 'la base refuse la deuxième réservation',
    },
    {
      label: 'Erreurs ≤ 1 % à l’ouverture',
      ok: errorPct <= 1,
      detail: errorPct > 1 ? `${fr(errorPct)} % des requêtes en erreur : l’API est noyée` : 'l’API ne reçoit que ce qu’elle peut servir',
    },
    {
      label: `≤ ${MAX_LOST} % de paiements sans place`,
      ok: lostPct <= MAX_LOST,
      detail: lostPct > MAX_LOST ? `${fr(lostPct)} % des acheteurs perdent leur place en payant` : 'la place est réservée pendant le paiement',
    },
    {
      label: `≥ ${MIN_SOLD} % des places vendues en 24 min`,
      ok: soldPct >= MIN_SOLD,
      detail: `${fr(soldPct, 1)} % vendues${soldPct < MIN_SOLD && hold === '24h' ? ', le reste bloqué par des réservations abandonnées' : ''}`,
    },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: ticketInsight(lock, hold, room, pass) }
}

function ticketInsight(lock: string, hold: string, room: boolean, pass: boolean) {
  if (pass)
    return 'Ça tient ! La waiting room laisse entrer les fans au rythme que l’API supporte, l’UPDATE conditionnel fait de la base l’arbitre (une seule ligne modifiée, l’autre acheteur choisit une autre place), et le hold de 10 minutes protège le paiement sans bloquer longtemps les places abandonnées.'
  if (lock === 'none')
    return 'Un UPDATE sans condition écrase la réservation précédente : quand deux fans cliquent sur la même place, les deux la reçoivent. La carte en cache a quelques secondes de retard, ces clics arrivent sans cesse. La base doit refuser la seconde écriture.'
  if (lock === 'read')
    return 'Lire « libre » puis écrire laisse une fenêtre entre les deux requêtes : deux transactions lisent « libre » en même temps, et les deux écrivent. C’est la race condition classique. Il faut que la vérification et l’écriture soient une seule opération (UPDATE … WHERE status = \'free\') ou un verrou (SELECT … FOR UPDATE).'
  if (!room)
    return '200 000 fans cliquent à la même seconde sur une API qui en sert 3 000 par minute : elle sature, renvoie des erreurs et sert encore moins. Une waiting room les fait patienter en amont et les laisse entrer au rythme que l’API supporte.'
  if (hold === 'none')
    return 'Sans hold, la place reste affichée libre pendant que l’acheteur saisit sa carte : d’autres la choisissent aussi, et seul le premier à payer la garde. Les autres découvrent l’échec après avoir payé ou presque. Réserve la place, avec une expiration.'
  if (hold === '24h')
    return 'Une réservation de 24 h protège le paiement, mais les 10 % d’acheteurs qui abandonnent bloquent leurs places jusqu’au lendemain, alors que des milliers de fans attendent encore. Une expiration courte (quelques minutes) les remet en vente.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

export const ticketNodes: IsoNode[] = [
  { id: 'users', shape: 'laptop', at: [-12, 0] },
  { id: 'room', shape: 'block', at: [-6, 0], icon: Hourglass, title: 'Waiting room (file d’attente)', size: 1.1, height: 1 },
  { id: 'app', shape: 'block', at: [0, 0], icon: Server, title: 'API', subtitle: 'billetterie' },
  { id: 'cache', shape: 'block', at: [0, -6], icon: Zap, title: 'Cache', subtitle: 'carte de la salle', size: 1, height: 1 },
  { id: 'db', shape: 'cylinder', at: [7, 0], icon: Database, title: 'Database (base)', subtitle: 'places' },
  { id: 'psp', shape: 'block', at: [7, 7], icon: CreditCard, title: 'PSP (prestataire)', subtitle: 'payment provider', size: 1.1, height: 1 },
]

export const ticketEdges = (withRoom: boolean): IsoEdge[] => [
  ...(withRoom
    ? [
        { id: 'e-users-room', from: 'users', to: 'room', arrow: 'end' as const },
        { id: 'e-room-app', from: 'room', to: 'app', arrow: 'both' as const },
      ]
    : [{ id: 'e-users-app', from: 'users', to: 'app', arrow: 'both' as const }]),
  { id: 'e-app-cache', from: 'app', to: 'cache', arrow: 'both' },
  { id: 'e-app-db', from: 'app', to: 'db', arrow: 'both' },
  { id: 'e-app-psp', from: 'app', to: 'psp', via: [[0, 7]], arrow: 'both' },
]

export const ticketSandbox: SandboxScenario = {
  id: 'ticketing',
  title: 'Construis-le : la vente flash',
  situation: [
    'Dans l’exercice, un concert de **20 000 places numérotées** ouvre à 10 h, et **200 000 fans** cliquent à la même seconde. L’API sert **3 000 acheteurs par minute** ; au-delà, elle sature. La carte de la salle vient d’un cache, avec quelques secondes de retard.',
    'On suppose que chaque fan veut une place, met **3 minutes** à payer, et que **10 %** abandonnent après avoir choisi.',
    'Choisis comment la base réserve une place (contre la **race condition**, ou situation de concurrence), combien de temps dure le **hold** (réservation temporaire), et s’il faut une **waiting room** (file d’attente virtuelle).',
  ],
  goal: `Aucune place vendue deux fois, ≤ 1 % d’erreurs, ≤ ${MAX_LOST} % de paiements sans place, ≥ ${MIN_SOLD} % des places vendues.`,
  fixedNodes: ticketNodes,
  labels: [{ id: 'l-users', node: 'users', text: '200 000 fans', icon: Laptop, dy: 80 }],
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'lock',
      label: 'Réserver une place',
      default: 'none',
      options: [
        { value: 'none', label: 'UPDATE seats SET status = \'held\' WHERE id = ?', hint: 'Sans regarder l’état actuel.' },
        { value: 'read', label: 'SELECT status, puis UPDATE si « free »', hint: 'Deux requêtes : on vérifie, puis on écrit.' },
        { value: 'cond', label: 'UPDATE … WHERE id = ? AND status = \'free\'', hint: 'Si 0 ligne modifiée, la place est prise.' },
      ],
    },
    {
      id: 'hold',
      label: 'Hold (réservation temporaire)',
      default: 'none',
      options: [
        { value: 'none', label: 'Aucun', hint: 'La place n’est prise qu’au paiement.' },
        { value: '10m', label: '10 minutes', hint: 'Puis la place redevient libre.' },
        { value: '24h', label: '24 heures' },
      ],
    },
    {
      id: 'room',
      label: 'Waiting room',
      default: 'no',
      options: [
        { value: 'no', label: 'Non', hint: 'Tout le monde arrive sur l’API.' },
        { value: 'yes', label: 'Oui, 3 000 entrées par minute', hint: 'Les autres patientent dans une file.' },
      ],
    },
  ],
  edges: (config: SimConfig) => ticketEdges((config.settings.room ?? 'no') === 'yes'),
  metrics: [
    { key: 'sold', label: 'Places vendues', unit: '%' },
    { key: 'doubles', label: 'Ventes en double', unit: '', danger: (v) => v > 0 },
    { key: 'errors', label: 'Erreurs', unit: '%', danger: (v) => v > 1 },
    { key: 'lost', label: 'Payé sans place', unit: '%', danger: (v) => v > MAX_LOST },
  ],
  simulate: simulateTicketing,
  speed: 1,
  timeLabel: (t, d) => `${Math.round(t * MIN_PER_S)} min / ${d * MIN_PER_S} min`,
  hints: [
    'Entre ton SELECT et ton UPDATE, un autre acheteur a-t-il pu faire la même chose ?',
    'Que devient la place d’un acheteur qui ferme l’onglet ?',
  ],
}

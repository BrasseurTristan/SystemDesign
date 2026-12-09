import { Activity, Database, Laptop, Server } from 'lucide-react'
import type { IsoEdge } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const DURATION = 15
const DT = 0.25
const DAYS_PER_S = 2 // 30 jours en 15 s
const MONTH_MIN = 30 * 24 * 60
const CONTRACT = 99.5 // promis aux clients
const DB_AVAIL = 99.95 // la base dont dépend l'API
const NOISE = 0.0002 // 0,02 % d'erreurs isolées en continu
const BURN = { start: 6, rate: 0.004 } // jour 6 : 0,4 % d'erreurs sur le paiement
const OUTAGE = { day: 18, minutes: 20 }
const MAX_PAGES = 5

const fr = (v: number, d = 1) => v.toFixed(d).replace('.', ',')

export function simulateSlo(config: SimConfig): SimResult {
  const slo = Number(config.settings.slo ?? '99.99')
  const sli = config.settings.sli ?? 'ping'
  const alert = config.settings.alert ?? 'each'

  const budget = ((100 - slo) / 100) * MONTH_MIN // minutes d'erreurs permises
  // La sonde /health répond 200 tant que l'API tourne : elle ne voit pas les erreurs du paiement.
  const seesBurn = sli === 'requests' && (alert === 'burn' || alert === 'each')
  const burnDays = seesBurn ? 0.25 : 2
  const pages = alert === 'each' ? (sli === 'requests' ? 214 : 1) : alert === 'burn' && sli === 'requests' ? 2 : 1

  const consumedAt = (day: number) => {
    const noise = NOISE * Math.min(day, 30) * 24 * 60
    const burn = Math.max(0, Math.min(day, BURN.start + burnDays) - BURN.start) * BURN.rate * 24 * 60
    const outage = day >= OUTAGE.day ? Math.min(OUTAGE.minutes, (day - OUTAGE.day) * 24 * 60) : 0
    return noise + burn + outage
  }

  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const day = t * DAYS_PER_S
    const burning = day >= BURN.start && day < BURN.start + burnDays
    const outage = day >= OUTAGE.day && day < OUTAGE.day + 0.5
    const used = consumedAt(day)
    const pagesSoFar = alert === 'each' && sli === 'requests' ? Math.round((pages * day) / 30) : (day >= OUTAGE.day ? 1 : 0) + (seesBurn && alert === 'burn' && day >= BURN.start ? 1 : 0)
    const badges: SimFrame['badges'] = {}
    if (burning) badges.api = { text: '0,4 % d’erreurs', status: 'warn' }
    if (outage) badges.db = { text: 'panne 20 min', status: 'hot' }
    if (burning && sli === 'ping') badges.probe = { text: '/health : 200', status: 'ok' }
    if (alert === 'each' && sli === 'requests' && k % 2 === 0) badges.oncall = { text: 'encore une alert', status: 'hot' }
    else if (burning && seesBurn) badges.oncall = { text: 'alert : budget qui fond', status: 'warn' }
    frames.push({
      t,
      load: { api: 0.45, db: 0.4 },
      down: outage ? ['db'] : [],
      badges,
      metrics: { budget: Math.max(-100, (1 - used / budget) * 100), pages: pagesSoFar, avail: 100 - (used / ((day || 0.01) * 24 * 60)) * 100 },
    })
    if (k % 2 === 0) {
      const fail = outage || (burning && k % 6 === 0)
      events.push({ t, path: ['users', 'api', 'db', 'api', 'users'], kind: fail ? 'err' : 'req', dur: 2 })
      if (k % 6 === 1) events.push({ t, path: ['probe', 'api', 'probe'], kind: outage ? 'err' : 'hs', dur: 1.4 })
    }
    k++
  }

  const used = consumedAt(30)
  const realistic = slo >= CONTRACT && slo <= DB_AVAIL
  const detected = seesBurn || false
  const checks = [
    {
      label: 'Objectif tenable et ≥ contrat',
      ok: realistic,
      detail:
        slo < CONTRACT
          ? `${fr(slo, 1)} % : moins que les ${fr(CONTRACT)} % promis aux clients`
          : slo > DB_AVAIL
            ? `${slo.toString().replace('.', ',')} % : plus que la base dont on dépend (${fr(DB_AVAIL, 2)} %)`
            : `budget de ${Math.round(budget)} min, ${Math.round(used)} min consommées`,
    },
    { label: 'Erreurs du paiement détectées en < 1 jour', ok: detected, detail: detected ? 'repérées dans la journée' : 'repérées par les clients au bout de 2 jours' },
    { label: `≤ ${MAX_PAGES} alerts dans le mois`, ok: pages <= MAX_PAGES, detail: `${pages} alert${pages > 1 ? 's' : ''}` },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: sloInsight(slo, sli, alert, pass) }
}

function sloInsight(slo: number, sli: string, alert: string, pass: boolean) {
  if (pass)
    return 'Ça tient ! 99,9 %, c’est 43 minutes d’erreurs permises par mois : assez pour vivre avec une base à 99,95 %. Mesuré sur les vraies requêtes, et avec une alert sur la vitesse à laquelle l’error budget fond, la petite fuite du paiement est vue dans la journée, sans réveiller personne pour une erreur isolée.'
  if (slo > DB_AVAIL)
    return 'L’API dépend d’une base disponible à 99,95 % : elle ne peut pas faire mieux. Un objectif plus haut que ses dépendances sera raté chaque mois.'
  if (slo < CONTRACT) return 'L’objectif interne doit être plus exigeant que la promesse faite aux clients, pour avoir le temps de réagir avant de la rompre.'
  if (sli === 'ping')
    return 'Le health check /health répond 200 même quand le paiement échoue : elle mesure « le serveur tourne », pas « les clients sont servis ». Mesure la part de vraies requêtes réussies.'
  if (alert === 'each') return '214 alerts dans le mois : l’on-call ne les lit plus. Une erreur isolée n’est pas un incident ; une alert doit demander une action.'
  if (alert === 'static')
    return 'Le seuil « 1 % pendant 5 min » attrape la panne franche, mais pas la fuite à 0,4 % qui dure deux jours. Mets l’alert sur la vitesse de consommation du budget (burn rate).'
  return 'Presque ! Regarde la vérification qui échoue.'
}

const edges = (): IsoEdge[] => [
  { id: 'e-users-api', from: 'users', to: 'api', arrow: 'both' },
  { id: 'e-probe-api', from: 'probe', to: 'api', style: 'dashed', arrow: 'both' },
  { id: 'e-api-db', from: 'api', to: 'db', arrow: 'both' },
  { id: 'e-api-oncall', from: 'api', to: 'oncall', style: 'dashed' },
]

export const sloNodes = [
  { id: 'users', shape: 'laptop' as const, at: [-7, 3] as [number, number] },
  { id: 'probe', shape: 'block' as const, at: [-1, -4] as [number, number], icon: Activity, title: 'Health check (sonde)', subtitle: '/health', size: 0.8, height: 0.6 },
  { id: 'api', shape: 'block' as const, at: [-1, 3] as [number, number], icon: Server, title: 'API' },
  { id: 'db', shape: 'cylinder' as const, at: [5, 3] as [number, number], icon: Database, title: 'Database (base)', subtitle: '99,95 %' },
  { id: 'oncall', shape: 'laptop' as const, at: [5, 9] as [number, number] },
]

export const sloBudget: SandboxScenario = {
  id: 'slo-budget',
  title: 'Construis-le : un mois d’on-call',
  situation: [
    'Le contrat promet **99,5 %** d’**availability** (disponibilité) aux clients. L’API dépend d’une base disponible à **99,95 %**.',
    'Ce mois-ci : quelques erreurs isolées tous les jours, une **fuite de 0,4 %** d’erreurs sur le paiement à partir du jour 6, et une **panne de 20 minutes** de la base le jour 18.',
    'Fixe l’objectif (SLO), la façon de le mesurer (SLI) et la règle d’**alert** (alerte). Il en découle un **error budget** (budget d’erreur).',
  ],
  goal: 'Un objectif tenable, la fuite vue en moins d’un jour, au plus 5 alerts.',
  fixedNodes: sloNodes,
  labels: [
    { id: 'l-users', node: 'users', text: 'clients', icon: Laptop, dy: 88 },
    { id: 'l-oncall', node: 'oncall', text: 'on-call', icon: Laptop, dy: 88 },
  ],
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'slo',
      label: 'Objectif (SLO) sur 30 jours',
      default: '99.99',
      options: [
        { value: '99', label: '99 %', hint: '7 h 12 d’erreurs permises' },
        { value: '99.9', label: '99,9 %', hint: '43 min' },
        { value: '99.99', label: '99,99 %', hint: '4 min 19 s' },
        { value: '99.999', label: '99,999 %', hint: '26 s' },
      ],
    },
    {
      id: 'sli',
      label: 'Mesure (SLI)',
      default: 'ping',
      options: [
        { value: 'ping', label: 'Un health check (sonde) sur /health', hint: 'Toutes les 30 s.' },
        { value: 'requests', label: 'Part des vraies requêtes réussies' },
      ],
    },
    {
      id: 'alert',
      label: 'Alert',
      default: 'each',
      options: [
        { value: 'each', label: 'À chaque erreur' },
        { value: 'static', label: 'Erreurs > 1 % pendant 5 min' },
        { value: 'burn', label: 'Budget qui fond trop vite', hint: 'Burn rate : 1 h et 6 h pour l’on-call, 3 jours pour un ticket.' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'budget', label: 'Budget restant', unit: '%', danger: (v) => v < 0 },
    { key: 'pages', label: 'Alerts', unit: '', danger: (v) => v > MAX_PAGES },
    { key: 'avail', label: 'Availability', unit: '%' },
  ],
  simulate: simulateSlo,
  speed: 1,
  timeLabel: (t) => `jour ${Math.min(30, Math.floor(t * DAYS_PER_S) + 1)} / 30`,
  hints: ['Un service peut-il être plus disponible que ce dont il dépend ?', 'Quand le paiement échoue, que répond /health ?'],
}

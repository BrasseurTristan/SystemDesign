import { CreditCard, Globe, Laptop, Network, ShoppingCart } from 'lucide-react'
import type { IsoEdge } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const DURATION = 16
const DT = 0.25
const MIN_PER_S = 4 // 1 s de simulation = 4 minutes
const START = 8 // minutes : le prestataire de paiement ralentit
const COMPLAINT = 30 // minutes avant qu'un client se plaigne au support
const BUDGET = 3000 // €/mois d'observabilité
const BASE_COST = 1500 // logs + métriques
const TRACE_COST: Record<string, number> = { off: 0, full: 12000, tail: 900 }

/** Latence affichée selon la métrique : la moyenne noie les 5 % de requêtes à 3 s. */
const LAT = { avg: { ok: 120, bad: 264 }, p99: { ok: 180, bad: 3000 } }
const THRESHOLD = 500

export function simulateIncident(config: SimConfig): SimResult {
  const metric = (config.settings.metric ?? 'avg') as 'avg' | 'p99'
  const alert = config.settings.alert ?? 'cpu'
  const trace = config.settings.trace ?? 'off'

  // Le CPU ne bouge pas : les serveurs attendent le prestataire, ils ne calculent pas.
  const alertFires = alert === 'symptom' && LAT[metric].bad > THRESHOLD
  const detect = alertFires ? 1 : COMPLAINT
  const diagnose = trace === 'off' ? 40 : 6
  const detectedAt = START + detect
  const fixedAt = detectedAt + diagnose
  const cost = BASE_COST + (TRACE_COST[trace] ?? 0)

  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const m = t * MIN_PER_S
    const incident = m >= START && m < fixedAt
    const badges: SimFrame['badges'] = {}
    if (incident) {
      badges.psp = { text: '3 s pour 5 %', status: 'hot' }
      badges.pay = { text: 'attend…', status: 'warn' }
      badges.oncall = m < detectedAt ? { text: 'ne sait rien', status: 'ok' } : { text: 'cherche la cause…', status: 'warn' }
    } else if (m >= fixedAt) badges.oncall = { text: 'corrigé', status: 'ok' }
    frames.push({
      t,
      load: { gw: 0.35, orders: 0.4, pay: 0.35 },
      down: [],
      badges,
      metrics: {
        lat: incident ? LAT[metric].bad : LAT[metric].ok,
        impact: Math.max(0, Math.min(m, fixedAt) - START),
        cost,
      },
    })
    if (k % 2 === 0) {
      const slow = incident && k % 8 === 0
      events.push({ t, path: ['users', 'gw', 'orders', 'pay', 'psp', 'pay', 'orders', 'gw', 'users'], kind: slow ? 'err' : 'req', dur: slow ? 4 : 2.4 })
    }
    if (Math.abs(m - detectedAt) < (DT * MIN_PER_S) / 2) events.push({ t, path: ['orders', 'oncall'], kind: 'err', dur: 1 })
    k++
  }

  const checks = [
    { label: 'Incident détecté en ≤ 5 min', ok: detect <= 5, detail: alertFires ? 'alert au bout d’1 min' : `détecté par un client au bout de ${COMPLAINT} min` },
    { label: 'Cause trouvée en ≤ 15 min', ok: diagnose <= 15, detail: trace === 'off' ? '40 min à fouiller les logs de 4 services' : 'la trace montre le prestataire en 6 min' },
    { label: `Observability ≤ ${BUDGET.toLocaleString('fr-FR')} €/mois`, ok: cost <= BUDGET, detail: `${cost.toLocaleString('fr-FR')} €/mois` },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: incidentInsight(metric, alert, trace, pass) }
}

function incidentInsight(metric: string, alert: string, trace: string, pass: boolean) {
  if (pass)
    return 'Ça tient ! L’alert porte sur ce que vivent les clients (le p99), elle sonne au bout d’une minute. La trace d’une requête lente montre tout de suite que le temps est passé chez le PSP. Et le sampling garde les traces utiles sans tout payer.'
  if (alert === 'cpu')
    return 'Le CPU reste à 40 % : les serveurs ne calculent pas, ils attendent le PSP. Une alert sur une cause (CPU, mémoire) rate ce genre de panne. Mets l’alert sur le symptôme : la latence ou les erreurs vues par les clients.'
  if (metric === 'avg')
    return 'Seules 5 % des requêtes sont lentes : la moyenne passe de 120 à 264 ms et ne franchit jamais le seuil. Le p99 passe, lui, de 180 ms à 3 s. Les moyennes cachent les clients malheureux.'
  if (trace === 'off')
    return 'L’alert sonne vite, mais sans trace il faut ouvrir les logs de chaque service et recouper les horodatages : 40 minutes. Une trace montre en un coup d’œil quel appel a pris 3 secondes.'
  if (trace === 'full')
    return 'Tracer 100 % des requêtes coûte 12 000 € par mois, alors que presque toutes se ressemblent. Garde un petit échantillon, plus toutes les requêtes lentes ou en erreur.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

const edges = (): IsoEdge[] => [
  { id: 'e-users-gw', from: 'users', to: 'gw', arrow: 'both' },
  { id: 'e-gw-orders', from: 'gw', to: 'orders', arrow: 'both' },
  { id: 'e-orders-pay', from: 'orders', to: 'pay', arrow: 'both' },
  { id: 'e-pay-psp', from: 'pay', to: 'psp', arrow: 'both', style: 'dashed' },
  { id: 'e-alert', from: 'orders', to: 'oncall', style: 'dashed' },
]

export const incidentNodes = [
  { id: 'users', shape: 'laptop' as const, at: [-9, 2] as [number, number] },
  { id: 'gw', shape: 'block' as const, at: [-4, 2] as [number, number], icon: Network, title: 'API gateway (passerelle)' },
  { id: 'orders', shape: 'block' as const, at: [0, 2] as [number, number], icon: ShoppingCart, title: 'Commandes' },
  { id: 'pay', shape: 'block' as const, at: [4, 2] as [number, number], icon: CreditCard, title: 'Paiement' },
  { id: 'psp', shape: 'block' as const, at: [8, 2] as [number, number], icon: Globe, title: 'PSP (prestataire de paiement)', subtitle: 'externe', color: 'stone' as const },
  { id: 'oncall', shape: 'laptop' as const, at: [0, -4] as [number, number] },
]

export const incident: SandboxScenario = {
  id: 'incident',
  title: 'Construis-le : le paiement qui traîne',
  situation: [
    'Une boutique en quatre services. À 8 min, le **payment provider (PSP)** (prestataire de paiement) externe se met à répondre en **3 secondes** à **5 %** des requêtes. Les serveurs, eux, vont bien.',
    'Sans **observability** (observabilité) adaptée, c’est un client qui finit par écrire au support. Choisis ce que tu mesures, sur quoi tu mets une **alert** (alerte), et ce que tu traces.',
    'Budget : **3 000 €/mois** (logs et metrics en coûtent déjà 1 500).',
  ],
  goal: 'Détecter en ≤ 5 min, trouver la cause en ≤ 15 min, sans dépasser le budget.',
  fixedNodes: incidentNodes,
  labels: [
    { id: 'l-users', node: 'users', text: 'clients', icon: Laptop, dy: 88 },
    { id: 'l-oncall', node: 'oncall', text: 'on-call', icon: Laptop, dy: 88 },
  ],
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'metric',
      label: 'Latence mesurée',
      default: 'avg',
      options: [
        { value: 'avg', label: 'Moyenne' },
        { value: 'p99', label: 'p99 (99e centile)' },
      ],
    },
    {
      id: 'alert',
      label: 'Alert',
      default: 'cpu',
      options: [
        { value: 'cpu', label: 'CPU > 80 %', hint: 'Une cause possible.' },
        { value: 'symptom', label: 'Latence > 500 ms', hint: 'Ce que vit le client.' },
      ],
    },
    {
      id: 'trace',
      label: 'Distributed tracing (traçage distribué)',
      default: 'off',
      options: [
        { value: 'off', label: 'Aucune' },
        { value: 'full', label: '100 % des requêtes' },
        { value: 'tail', label: '1 % + toutes les lentes ou en erreur' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'lat', label: 'Latence affichée', unit: 'ms', danger: (v) => v > THRESHOLD },
    { key: 'impact', label: 'Incident', unit: 'min', danger: (v) => v > 20 },
    { key: 'cost', label: 'Coût', unit: '€/mois', danger: (v) => v > BUDGET },
  ],
  simulate: simulateIncident,
  speed: 1,
  timeLabel: (t, d) => `${Math.round(t * MIN_PER_S)} min / ${d * MIN_PER_S} min`,
  hints: ['Si 5 % des requêtes prennent 3 s, que devient la moyenne ?', 'Un serveur qui attend une réponse consomme-t-il du CPU ?'],
}

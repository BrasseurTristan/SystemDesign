import { CreditCard, Database, Laptop, Server } from 'lucide-react'
import type { IsoEdge, IsoNode } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

// Hypothèses de l'exercice.
const DURATION = 12
const DT = 0.25
const PAYMENTS = 2_000
const TIMEOUTS = 40 // 2 % des appels : la réponse du prestataire se perd en route
const TIMEOUTS_DONE = 20 // dont la moitié avaient bien été traités
const DOUBLE_CLICKS = 20 // 1 % des clients cliquent deux fois sur « Payer »
const OUTAGE_FROM = 5 // le prestataire répond 503 pendant 2 s de lecture (~2 min de la journée)
const OUTAGE_TO = 7
const OUTAGE_PAYMENTS = 100 // paiements tentés pendant la panne
const MIN_OK = 99.5

const fr = (v: number, d = 0) => v.toFixed(d).replace('.', ',')

export function simulatePayOnce(config: SimConfig): SimResult {
  const retry = config.settings.retry ?? 'none'
  const key = config.settings.key ?? 'none'
  const safeKey = key === 'per-order'

  // Paiements qui aboutissent, vus du client.
  let failed = 0
  if (retry === 'none') failed = TIMEOUTS + OUTAGE_PAYMENTS
  // Trois essais immédiats tombent tous dans la panne.
  if (retry === 'immediate') failed = OUTAGE_PAYMENTS
  // Le backoff étale les essais au-delà de la panne : tout finit par passer.
  const okPct = ((PAYMENTS - failed) / PAYMENTS) * 100
  // Débits en double : double clic, ou nouvel essai d'un appel déjà traité, sans clé stable.
  const doubles = safeKey ? 0 : DOUBLE_CLICKS + (retry === 'none' ? 0 : TIMEOUTS_DONE)
  // Charge du prestataire pendant la panne : essais immédiats = rafale × 3.
  const peak = retry === 'immediate' ? 3 : retry === 'backoff' ? 0.8 : 1

  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const outage = t >= OUTAGE_FROM && t < OUTAGE_TO
    const after = t >= OUTAGE_TO
    const progress = (t + DT) / DURATION
    const pspLoad = outage ? peak : after && retry === 'backoff' && t < OUTAGE_TO + 1.5 ? 0.9 : 0.5
    const badges: SimFrame['badges'] = {
      psp: outage
        ? { text: retry === 'immediate' ? '503 · rafale de nouveaux essais' : '503 · indisponible', status: 'hot' }
        : { text: 'prestataire', status: 'ok' },
    }
    if (safeKey) badges.db = { text: 'clé = n° de commande', status: 'ok' }
    frames.push({
      t,
      load: { psp: pspLoad, api: 0.4, db: safeKey ? 0.3 : 0 },
      down: [],
      hidden: key === 'none' ? ['db'] : [],
      badges,
      metrics: {
        ok: 100 - ((failed * progress) / PAYMENTS) * 100,
        doubles: Math.round(doubles * progress),
        peak: Math.max(0.5, outage || after ? peak : 0.5) * 100,
      },
    })
    if (k % 2 === 0) {
      const path = ['users', 'api', 'psp']
      if (outage) {
        events.push({ t, path, kind: 'err', dur: 1.1, stopAt: 0.95 })
        if (retry === 'immediate') {
          events.push({ t: t + 0.15, path: ['api', 'psp'], kind: 'err', dur: 0.6, stopAt: 0.95 })
          events.push({ t: t + 0.3, path: ['api', 'psp'], kind: 'err', dur: 0.6, stopAt: 0.95 })
        }
      } else {
        if (safeKey) events.push({ t, path: ['api', 'db', 'api'], kind: 'hs', dur: 0.6 })
        events.push({ t: t + (safeKey ? 0.4 : 0), path: [...path, 'api', 'users'], kind: 'req', dur: 1.8 })
        if (retry === 'backoff' && after && t < OUTAGE_TO + 1.5) events.push({ t: t + 0.2, path: ['api', 'psp', 'api'], kind: 'hs', dur: 1 })
      }
      if (k % 8 === 4 && !safeKey) events.push({ t: t + 0.3, path, kind: 'err', dur: 1.1 })
    }
    k++
  }

  const checks = [
    {
      label: 'Aucun client débité deux fois',
      ok: doubles === 0,
      detail: doubles ? `${doubles} clients débités deux fois` : 'chaque commande garde la même clé, essai après essai',
    },
    {
      label: `≥ ${fr(MIN_OK, 1)} % des paiements aboutissent`,
      ok: okPct >= MIN_OK,
      detail: `${fr(okPct, 1)} % aboutissent`,
    },
    {
      label: 'Le prestataire n’est pas noyé de nouveaux essais',
      ok: peak <= 1,
      detail: peak > 1 ? `pendant la panne, ${peak} fois plus d’appels` : 'les essais sont étalés',
    },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: payInsight(retry, key, pass) }
}

function payInsight(retry: string, key: string, pass: boolean) {
  if (pass)
    return 'Ça tient ! La clé d’idempotence est le numéro de commande : un double clic ou un nouvel essai renvoie le résultat du premier appel au lieu de débiter à nouveau. Et le backoff avec jitter attend la fin de la panne sans la prolonger.'
  if (retry === 'none')
    return 'Sans nouvel essai, chaque réponse perdue et chaque appel pendant la panne devient un paiement raté, alors que la moitié des réponses perdues avaient bien débité le client. Réessaie, mais seulement en sécurité.'
  if (retry === 'immediate')
    return 'Trois essais immédiats arrivent tous pendant la panne : ils échouent quand même, et triplent la charge d’un prestataire déjà en difficulté. Attends de plus en plus longtemps entre les essais (backoff exponentiel), avec un peu de hasard (jitter).'
  if (key !== 'per-order')
    return key === 'none'
      ? 'Après une réponse perdue, tu ne sais pas si le client a été débité. Sans clé d’idempotence, réessayer le débite une deuxième fois. Et un double clic aussi.'
      : 'Une clé neuve à chaque essai ne protège de rien : pour le prestataire, c’est une nouvelle demande. La clé doit identifier l’opération (la commande), pas la tentative.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

export const payNodes: IsoNode[] = [
  { id: 'users', shape: 'laptop', at: [-12, 0] },
  { id: 'api', shape: 'block', at: [-3, 0], icon: Server, title: 'API', subtitle: 'paiements' },
  { id: 'db', shape: 'cylinder', at: [-3, 7], icon: Database, title: 'Clés', subtitle: 'idempotence' },
  { id: 'psp', shape: 'block', at: [8, 0], icon: CreditCard, title: 'Prestataire', subtitle: 'de paiement' },
]

export const payEdges = (withDb: boolean): IsoEdge[] => [
  { id: 'e-users', from: 'users', to: 'api', arrow: 'both' },
  { id: 'e-psp', from: 'api', to: 'psp', arrow: 'both' },
  ...(withDb ? [{ id: 'e-db', from: 'api', to: 'db', arrow: 'both' as const }] : []),
]

export const payOnce: SandboxScenario = {
  id: 'pay-once',
  title: 'Construis-le : le bouton « Payer »',
  situation: [
    'Aujourd’hui, **2 000 paiements**. Pour 2 % des appels, la réponse du prestataire se perd en route : l’API ne sait pas si le client a été débité (dans l’exercice, la moitié l’ont été). Et 1 % des clients cliquent **deux fois** sur « Payer ».',
    'Vers midi, le prestataire répond `503` pendant **deux minutes**.',
    'Choisis comment l’API réessaie et quelle clé d’idempotence elle envoie.',
  ],
  goal: `Personne n’est débité deux fois, ≥ ${fr(MIN_OK, 1)} % des paiements aboutissent, sans noyer le prestataire.`,
  fixedNodes: payNodes,
  labels: [{ id: 'l-users', node: 'users', text: '2 000 paiements', icon: Laptop, dy: 80 }],
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'retry',
      label: 'Après un échec ou un délai dépassé',
      default: 'none',
      options: [
        { value: 'none', label: 'Abandonner', hint: 'On affiche « Paiement refusé ».' },
        { value: 'immediate', label: '3 nouveaux essais immédiats' },
        { value: 'backoff', label: 'Backoff exponentiel + jitter', hint: '1 s, 2 s, 4 s… avec un peu de hasard, pendant quelques minutes.' },
      ],
    },
    {
      id: 'key',
      label: 'Clé d’idempotence',
      default: 'none',
      options: [
        { value: 'none', label: 'Aucune' },
        { value: 'per-attempt', label: 'Un UUID neuf à chaque appel' },
        { value: 'per-order', label: 'Le numéro de commande', hint: 'La même clé pour tous les essais d’une commande.' },
      ],
    },
  ],
  edges: (config: SimConfig) => payEdges((config.settings.key ?? 'none') !== 'none'),
  metrics: [
    { key: 'ok', label: 'Aboutis', unit: '%', danger: (v) => v < MIN_OK },
    { key: 'doubles', label: 'Débits en double', unit: '', danger: (v) => v > 0 },
    { key: 'peak', label: 'Charge prestataire', unit: '%', danger: (v) => v > 100 },
  ],
  simulate: simulatePayOnce,
  speed: 1,
  hints: ['Quand la réponse se perd, le client a-t-il été débité ?', 'Qu’est-ce qui reste identique entre deux essais du même paiement ?'],
}

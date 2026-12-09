import { BarChart3, BellRing, Cog, Database, Inbox, KeyRound, Mail, MessageSquare, ScrollText, Skull, Workflow } from 'lucide-react'
import type { IsoEdge, IsoNode } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

// Hypothèses de l'exercice : 30 minutes d'une soirée, 1 s de lecture = 1 min.
const DURATION = 30
const DT = 0.25
const PUSH = 800 // push / min
const MAIL = 300 // e-mails / min
const SMS = 100 // SMS / min
const OUTAGE_FROM = 8 // le prestataire SMS ne répond plus de la minute 8 à la minute 16
const OUTAGE_TO = 16
const SMS_LOST = SMS * (OUTAGE_TO - OUTAGE_FROM) // 800 SMS tentés pendant la panne
const SMS_TOTAL = SMS * DURATION
const BAD_NUMBERS = 15 // numéros invalides : erreur définitive, réessayer ne sert à rien
const DUP_RATE = 0.02 // 2 % des événements sont republiés par le service émetteur
const EVENTS = (PUSH + MAIL + SMS) * DURATION
const WORKERS = 20 // pool commun : 20 workers
const CALL = 0.1 // secondes de worker par envoi qui répond
const TIMEOUT = 30 // secondes de worker par appel SMS sans réponse
// Appels SMS par message pendant la panne : 1 essai, 4 essais immédiats, ou ~3,4 en moyenne
// avec un backoff de 30 s, 1, 2, 4, 8 min (cumul 15,5 min, plus long que la panne).
const ATTEMPTS: Record<string, number> = { none: 1, immediate: 4, backoff: 3.4 }
const MAX_PUSH_P95 = 30 // secondes
const MIN_SMS = 99 // %

const fr = (v: number, d = 0) => v.toFixed(d).replace('.', ',')

export function simulateNotify(config: SimConfig): SimResult {
  const queues = config.settings.queues ?? 'shared'
  const retry = config.settings.retry ?? 'none'
  const dedup = config.settings.dedup ?? 'none'
  const shared = queues === 'shared'
  const backoff = retry === 'backoff'

  // SMS perdus : sans backoff, tout ce qui tombe pendant la panne est perdu, et les numéros invalides aussi.
  const lost = backoff ? 0 : SMS_LOST + BAD_NUMBERS
  const dlq = backoff ? BAD_NUMBERS : 0
  const smsOk = ((SMS_TOTAL - lost - dlq) / SMS_TOTAL) * 100
  // Doublons : seul une clé tirée de l'événement reconnaît un événement republié.
  const doubles = dedup === 'event' ? 0 : Math.round(EVENTS * DUP_RATE)

  const cap = WORKERS * 60 // secondes de worker disponibles par minute
  let backlog = 0 // secondes de worker en retard dans la file commune
  let worstWait = 0
  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const outage = t >= OUTAGE_FROM && t < OUTAGE_TO
    const progress = (t + DT) / DURATION
    const smsCost = outage ? SMS * ATTEMPTS[retry] * TIMEOUT : SMS * CALL
    const demand = (PUSH + MAIL) * CALL + smsCost
    if (shared) backlog = Math.max(0, backlog + (demand - cap) * DT)
    const wait = shared ? (backlog / cap) * 60 : 0 // secondes d'attente dans la file commune
    const pushP95 = 3 + wait
    worstWait = Math.max(worstWait, pushP95)

    const lostNow = backoff ? 0 : Math.min(SMS_LOST, Math.max(0, (Math.min(t + DT, OUTAGE_TO) - OUTAGE_FROM) * SMS)) + BAD_NUMBERS * progress
    const hidden = shared ? ['q-push', 'q-sms', 'w-push', 'w-sms'] : []
    if (!backoff) hidden.push('dlq')
    if (dedup !== 'event') hidden.push('dedup')

    const badges: SimFrame['badges'] = {
      sms: outage ? { text: retry === 'immediate' ? 'timeout · rafale de retries' : 'timeout', status: 'hot' } : { text: 'SMS', status: 'ok' },
    }
    if (shared) {
      badges['q-mail'] = wait > 60 ? { text: `file commune · ${fr(wait / 60, 0)} min d’attente`, status: 'hot' } : { text: 'file commune', status: 'ok' }
      badges['w-mail'] = { text: outage ? 'bloqués sur les SMS' : 'push · e-mail · SMS', status: outage ? 'hot' : 'ok' }
    } else {
      badges['q-push'] = { text: 'push', status: 'ok' }
      badges['q-mail'] = { text: 'e-mail', status: 'ok' }
      badges['q-sms'] = { text: outage && backoff ? 'SMS · retries en attente' : 'SMS', status: outage ? 'warn' : 'ok' }
    }
    if (dedup === 'event') badges.dedup = { text: 'clé déjà vue → ignoré', status: 'ok' }
    if (backoff && t >= 3) badges.dlq = { text: `${Math.round(BAD_NUMBERS * progress)} numéros invalides`, status: 'warn' }

    const sharedLoad = Math.min(1.5, demand / cap)
    frames.push({
      t,
      load: shared ? { 'w-mail': sharedLoad, 'q-mail': Math.min(1.5, wait / 120) } : { 'w-push': 0.5, 'w-mail': 0.3, 'w-sms': outage ? 1 : 0.2 },
      down: outage ? ['sms'] : [],
      hidden,
      badges,
      metrics: {
        push: Math.round(pushP95),
        lost: Math.round(lostNow),
        doubles: Math.round(doubles * progress),
      },
    })

    const qp = shared ? 'q-mail' : 'q-push'
    const wp = shared ? 'w-mail' : 'w-push'
    const qs = shared ? 'q-mail' : 'q-sms'
    const ws = shared ? 'w-mail' : 'w-sms'
    const slow = shared && wait > 30
    if (k % 2 === 0) {
      if (dedup === 'event') events.push({ t, path: ['notif', 'dedup', 'notif'], kind: 'hs', dur: 0.6 })
      events.push({ t: t + 0.1, path: ['svc', 'notif', qp, ...(slow ? [] : [wp, 'apns'])], kind: slow ? 'err' : 'req', dur: slow ? 1.2 : 1.8 })
    }
    if (k % 4 === 1) events.push({ t, path: ['svc', 'notif', 'q-mail', ...(slow ? [] : ['w-mail', 'mail'])], kind: slow ? 'err' : 'req', dur: 1.8 })
    if (k % 4 === 3) {
      if (outage) {
        events.push({ t, path: ['svc', 'notif', qs, ws, 'sms'], kind: 'err', dur: 1.8, stopAt: 0.95 })
        if (retry === 'immediate') {
          events.push({ t: t + 0.15, path: [ws, 'sms'], kind: 'err', dur: 0.5, stopAt: 0.95 })
          events.push({ t: t + 0.3, path: [ws, 'sms'], kind: 'err', dur: 0.5, stopAt: 0.95 })
        }
        if (backoff) events.push({ t: t + 0.4, path: [ws, qs], kind: 'hs', dur: 0.6 })
      } else {
        events.push({ t, path: ['svc', 'notif', qs, ws, 'sms'], kind: 'req', dur: 1.8 })
        if (backoff && t >= OUTAGE_TO && t < OUTAGE_TO + 4) events.push({ t: t + 0.2, path: [qs, ws, 'sms'], kind: 'hs', dur: 1 })
      }
    }
    if (backoff && k % 16 === 9) events.push({ t, path: [ws, 'dlq'], kind: 'err', dur: 0.8 })
    if (k % 10 === 5) {
      // Un événement republié par le service émetteur.
      if (dedup === 'event') events.push({ t, path: ['svc', 'notif', 'dedup'], kind: 'err', dur: 1, stopAt: 0.95 })
      else events.push({ t, path: ['svc', 'notif', qp, wp, 'apns'], kind: 'err', dur: 1.8 })
    }
    k++
  }

  const pushP95 = Math.round(worstWait)
  const checks = [
    {
      label: `Push délivrés en ≤ ${MAX_PUSH_P95} s (p95)`,
      ok: pushP95 <= MAX_PUSH_P95,
      detail:
        pushP95 <= MAX_PUSH_P95
          ? `p95 = ${pushP95} s, même pendant la panne SMS`
          : `pendant la panne SMS, les push attendent jusqu’à ${fr(pushP95 / 60, 0)} min dans la file commune`,
    },
    {
      label: `≥ ${MIN_SMS} % des SMS délivrés`,
      ok: smsOk >= MIN_SMS,
      detail: backoff
        ? `${fr(smsOk, 1)} % délivrés ; ${dlq} numéros invalides isolés dans la DLQ`
        : `${fr(smsOk, 1)} % délivrés : ${lost} SMS perdus (la panne et les numéros invalides)`,
    },
    {
      label: 'Aucune notification en double',
      ok: doubles === 0,
      detail: doubles ? `${doubles} notifications envoyées deux fois` : 'chaque événement republié est reconnu et ignoré',
    },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: notifyInsight({ shared, retry, dedup, pass }) }
}

function notifyInsight(o: { shared: boolean; retry: string; dedup: string; pass: boolean }) {
  if (o.pass)
    return 'Ça tient ! Chaque canal a sa queue et ses workers : la panne SMS ne bloque que les SMS. Les envois échoués attendent de plus en plus longtemps (exponential backoff) et repartent après la panne ; les numéros invalides finissent dans la DLQ au lieu de tourner en boucle. Et la clé tirée de l’événement reconnaît chaque événement republié.'
  if (o.shared)
    return 'Avec une file commune, les mêmes workers servent les trois canaux. Pendant la panne, chaque appel SMS bloque un worker jusqu’à son timeout de 30 s : le pool sature et les push attendent derrière des SMS qui ne partiront pas. Une queue et des workers par canal isolent la panne (le principe du bulkhead).'
  if (o.retry === 'none')
    return 'Sans retry, chaque SMS tenté pendant les 8 minutes de panne est perdu, alors que le prestataire revient à la minute 16. Une panne passagère mérite d’autres essais.'
  if (o.retry === 'immediate')
    return 'Trois retries immédiats tombent tous dans la même panne : les SMS sont quand même perdus, et le prestataire reçoit quatre fois plus d’appels au pire moment. Espace les essais (exponential backoff) au-delà de la durée d’une panne courante, puis range les échecs définitifs dans une DLQ.'
  if (o.dedup === 'none')
    return 'Le service émetteur republie 2 % de ses événements (il a reçu un timeout et réessaie). Sans idempotency, chaque republication devient une deuxième notification.'
  if (o.dedup === 'uuid')
    return 'Un UUID tiré au moment de la mise en file est neuf pour chaque republication : deux copies du même événement ont deux clés différentes. La clé doit venir de l’événement (son identifiant, plus le canal et l’utilisateur), pas de l’envoi.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

export const notifyNodes: IsoNode[] = [
  { id: 'svc', shape: 'block', at: [-14, 0], icon: Workflow, title: 'Services', subtitle: 'commandes, social…' },
  { id: 'notif', shape: 'block', at: [-8, 0], icon: BellRing, title: 'API', subtitle: 'notifications' },
  { id: 'dedup', shape: 'cylinder', at: [-6, -7], icon: KeyRound, title: 'Keys (clés)', subtitle: 'idempotency', size: 1, height: 1 },
  { id: 'q-push', shape: 'slab', at: [-1, -5], icon: Inbox, title: 'Queue (file)' },
  { id: 'q-mail', shape: 'slab', at: [-1, 0], icon: Inbox, title: 'Queue (file)' },
  { id: 'q-sms', shape: 'slab', at: [-1, 5], icon: Inbox, title: 'Queue (file)' },
  { id: 'w-push', shape: 'block', at: [4, -5], icon: Cog, title: 'Workers' },
  { id: 'w-mail', shape: 'block', at: [4, 0], icon: Cog, title: 'Workers' },
  { id: 'w-sms', shape: 'block', at: [4, 5], icon: Cog, title: 'Workers' },
  { id: 'apns', shape: 'block', at: [10, -5], icon: BellRing, title: 'APNs / FCM', subtitle: 'push' },
  { id: 'mail', shape: 'block', at: [10, 0], icon: Mail, title: 'E-mail provider (fournisseur)' },
  { id: 'sms', shape: 'block', at: [10, 5], icon: MessageSquare, title: 'SMS provider (fournisseur)' },
  { id: 'dlq', shape: 'slab', at: [4, 10], icon: Skull, title: 'DLQ (lettres mortes)', size: 1.1 },
]

/** Nœuds en plus dans la leçon. */
export const notifyLessonNodes: IsoNode[] = [
  { id: 'prefs', shape: 'cylinder', at: [-11, -7], icon: Database, title: 'Preferences (préférences)', subtitle: 'opt-out · limites' },
  { id: 'tpl', shape: 'block', at: [-8, 6], icon: ScrollText, title: 'Templates (modèles)', size: 1, height: 0.9 },
  { id: 'track', shape: 'cylinder', at: [15, 0], icon: BarChart3, title: 'Tracking (suivi)', subtitle: 'envoyé · délivré · ouvert' },
]

const channel = (c: 'push' | 'mail' | 'sms', provider: string): IsoEdge[] => [
  { id: `e-notif-q-${c}`, from: 'notif', to: `q-${c}`, via: c === 'mail' ? undefined : [[-4.5, 0], [-4.5, c === 'push' ? -5 : 5]] },
  { id: `e-q-w-${c}`, from: `q-${c}`, to: `w-${c}` },
  { id: `e-w-${c}`, from: `w-${c}`, to: provider, arrow: 'both' },
]

export const notifyEdges = (o: { shared: boolean; dlq: boolean; dedup: boolean }): IsoEdge[] => [
  { id: 'e-svc', from: 'svc', to: 'notif' },
  ...(o.shared
    ? [
        { id: 'e-notif-q-mail', from: 'notif', to: 'q-mail' },
        { id: 'e-q-w-mail', from: 'q-mail', to: 'w-mail' },
        { id: 'e-w-push', from: 'w-mail', to: 'apns', via: [[7, 0], [7, -5]] as [number, number][], arrow: 'both' as const },
        { id: 'e-w-mail', from: 'w-mail', to: 'mail', arrow: 'both' as const },
        { id: 'e-w-sms', from: 'w-mail', to: 'sms', via: [[7, 0], [7, 5]] as [number, number][], arrow: 'both' as const },
      ]
    : [...channel('push', 'apns'), ...channel('mail', 'mail'), ...channel('sms', 'sms')]),
  ...(o.dedup ? [{ id: 'e-dedup', from: 'notif', to: 'dedup', via: [[-8, -7]] as [number, number][], arrow: 'both' as const }] : []),
  ...(o.dlq ? [{ id: 'e-dlq', from: o.shared ? 'w-mail' : 'w-sms', to: 'dlq', style: 'dashed' as const }] : []),
]

export const notifySandbox: SandboxScenario = {
  id: 'notify',
  title: 'Construis-le : les notifications du soir',
  situation: [
    'Dans l’exercice, ton service envoie chaque minute **800 push**, **300 e-mails** et **100 SMS** (codes de connexion, alertes de livraison), pendant 30 minutes.',
    'À la minute 8, le **prestataire SMS** ne répond plus pendant **8 minutes** : chaque appel attend son **timeout** (délai d’expiration) de 30 s. Le service des commandes, lui, republie **2 %** de ses événements quand il n’a pas eu de réponse à temps.',
    'Choisis l’organisation des **message queues** (files de messages), le comportement après un échec et l’**idempotency** (idempotence).',
  ],
  goal: `Push délivrés en ≤ ${MAX_PUSH_P95} s, ≥ ${MIN_SMS} % des SMS délivrés, aucune notification en double.`,
  fixedNodes: notifyNodes,
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'queues',
      label: 'Message queues et workers',
      default: 'shared',
      options: [
        { value: 'shared', label: 'Une queue commune aux trois canaux', hint: 'Un seul pool de 20 workers pour tout envoyer.' },
        { value: 'per-channel', label: 'Une queue et des workers par canal' },
      ],
    },
    {
      id: 'retry',
      label: 'Quand un envoi échoue',
      default: 'none',
      options: [
        { value: 'none', label: 'Abandonner' },
        { value: 'immediate', label: '3 retries immédiats' },
        {
          value: 'backoff',
          label: 'Exponential backoff, puis dead letter queue',
          hint: 'Attente exponentielle : 30 s, 1, 2, 4, 8 min avec jitter (gigue) ; après 5 retries, ou sur une erreur définitive, le message part dans la DLQ (file des messages en échec).',
        },
      ],
    },
    {
      id: 'dedup',
      label: 'Idempotency key (clé d’idempotence)',
      default: 'none',
      options: [
        { value: 'none', label: 'Aucune' },
        { value: 'uuid', label: 'Un UUID neuf pour chaque message mis en file' },
        { value: 'event', label: 'Identifiant de l’événement + canal + utilisateur', hint: 'Enregistrée avant l’envoi ; une clé déjà vue est ignorée.' },
      ],
    },
  ],
  edges: (config: SimConfig) =>
    notifyEdges({
      shared: (config.settings.queues ?? 'shared') === 'shared',
      dlq: config.settings.retry === 'backoff',
      dedup: config.settings.dedup === 'event',
    }),
  metrics: [
    { key: 'push', label: 'Push p95', unit: 's', danger: (v) => v > MAX_PUSH_P95 },
    { key: 'lost', label: 'SMS perdus', unit: '', danger: (v) => v > 0 },
    { key: 'doubles', label: 'Doublons', unit: '', danger: (v) => v > 0 },
  ],
  simulate: simulateNotify,
  speed: 2,
  timeLabel: (t, d) => `minute ${Math.floor(t)} / ${d}`,
  hints: [
    'Pendant la panne SMS, que font les workers qui attendent un timeout de 30 s ?',
    'Le prestataire revient à la minute 16 : quand partent tes retries ?',
    'Quand le service des commandes republie un événement, qu’est-ce qui reste identique entre les deux copies ?',
  ],
}

import { Bug, Cog, CreditCard, Database, FileSearch, Inbox, Webhook } from 'lucide-react'
import type { IsoEdge, IsoNode } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

export const RETRY_DAYS = 3 // Stripe réessaie un webhook pendant jusqu'à 3 jours (mode live)

// Hypothèses de l'exercice.
const DAYS = 7
const S_PER_DAY = 2
const DURATION = DAYS * S_PER_DAY
const DT = 0.25
const PER_DAY = 5_000 // paiements par jour
const DUP_RATE = 0.01 // événements livrés deux fois
const FORGED = 50 // faux événements « paiement réussi », envoyés le jour 3
const FORGED_DAY = 3
const BUG_FROM = 1 // un bug renvoie 500 sur les virements du jour 1 au jour 5
const BUG_TO = 5
const BUG_PER_DAY = 60 // virements par jour
const WORK_S = 15 // facture PDF + e-mail : 15 s de traitement
const PSP_WAIT_S = 10 // le prestataire abandonne l'appel au bout de 10 s

const fr = (v: number) => v.toLocaleString('fr-FR').replace(/ /g, ' ')

export function simulateWebhook(config: SimConfig): SimResult {
  const verify = config.settings.verify === 'signature'
  const queued = config.settings.handling === 'queue'
  const dedupe = config.settings.dedupe === 'event-id'
  const recon = config.settings.recon === 'daily'

  // Les virements dont la première tentative date d'avant (BUG_TO − RETRY_DAYS) épuisent leurs essais.
  const lost = Math.max(0, BUG_TO - RETRY_DAYS - BUG_FROM) * BUG_PER_DAY
  const missing = recon ? 0 : lost
  // En synchrone, chaque appel dépasse le délai du prestataire : il réessaie, et chaque essai relance le traitement.
  const dupRate = queued ? DUP_RATE : 1
  const shippedTwice = dedupe ? 0 : Math.round(PER_DAY * DAYS * dupRate)
  const forgedOk = verify ? 0 : FORGED

  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const day = t / S_PER_DAY
    const bug = day >= BUG_FROM && day < BUG_TO
    const progress = (t + DT) / DURATION
    const forgedNow = Math.floor(day) === FORGED_DAY
    const badges: SimFrame['badges'] = {
      hook: bug
        ? { text: '500 sur les virements', status: 'hot' }
        : queued
          ? { text: '200 en 30 ms', status: 'ok' }
          : { text: `${WORK_S} s : le PSP abandonne`, status: 'hot' },
    }
    if (forgedNow) badges.attacker = verify ? { text: 'signature invalide : 400', status: 'ok' } : { text: `${FORGED} faux « paiement réussi »`, status: 'hot' }
    if (recon && day >= BUG_FROM + 1) badges.recon = { text: lost && day >= BUG_FROM + 1 ? 'virements retrouvés' : 'rapport du jour : OK', status: 'ok' }
    const lostSoFar = day >= BUG_TO - RETRY_DAYS + BUG_FROM ? Math.min(lost, (day - (BUG_TO - RETRY_DAYS)) * BUG_PER_DAY + BUG_PER_DAY) : 0
    frames.push({
      t,
      load: { hook: queued ? 0.3 : 1.2, worker: queued ? 0.5 : 0, orders: 0.4 },
      down: [],
      hidden: [...(queued ? [] : ['queue', 'worker']), ...(recon ? [] : ['recon'])],
      badges,
      metrics: {
        twice: Math.round(shippedTwice * progress),
        forged: day >= FORGED_DAY + 0.5 ? forgedOk : 0,
        missing: recon ? 0 : Math.max(0, Math.round(lostSoFar)),
      },
    })
    if (k % 2 === 0) {
      const path = queued ? ['psp', 'hook', 'queue', 'worker', 'orders'] : ['psp', 'hook', 'orders']
      if (bug && k % 4 === 0) events.push({ t, path: ['psp', 'hook'], kind: 'err', dur: 0.8, stopAt: 0.95 })
      else events.push({ t, path, kind: 'req', dur: queued ? 2 : 1.4 })
      if (!queued) events.push({ t: t + 0.9, path: ['psp', 'hook'], kind: 'err', dur: 0.8 })
      if (forgedNow) events.push({ t: t + 0.4, path: verify ? ['attacker', 'hook'] : ['attacker', 'hook', 'orders'], kind: 'err', dur: 1.2, stopAt: verify ? 0.9 : undefined })
      if (recon && k % 8 === 0) events.push({ t: t + 0.2, path: ['recon', 'psp', 'recon', 'orders'], kind: 'hs', dur: 1.6 })
    }
    k++
  }

  const checks = [
    {
      label: 'Aucune commande validée sans paiement',
      ok: forgedOk === 0,
      detail: forgedOk ? `${forgedOk} commandes expédiées sur la foi de faux événements` : 'les faux événements sont rejetés : signature invalide',
    },
    {
      label: 'Aucune commande expédiée deux fois',
      ok: shippedTwice === 0,
      detail: shippedTwice ? `${fr(shippedTwice)} commandes expédiées en double` : 'un événement déjà vu est ignoré',
    },
    {
      label: `Réponse au PSP en moins de ${PSP_WAIT_S} s`,
      ok: queued,
      detail: queued ? 'l’événement est rangé dans une queue, puis 200 tout de suite' : `${WORK_S} s de traitement avant de répondre`,
    },
    {
      label: 'Chaque paiement reçu a sa commande',
      ok: missing === 0,
      detail: missing ? `${missing} virements payés jamais confirmés : le PSP a cessé de réessayer après ${RETRY_DAYS} jours` : 'la reconciliation quotidienne rattrape les événements perdus',
    },
  ]
  const pass = checks.every((c) => c.ok)
  return {
    duration: DURATION,
    frames,
    events,
    checks,
    pass,
    insight: webhookInsight({ verify, queued, dedupe, recon, pass }),
  }
}

function webhookInsight(o: { verify: boolean; queued: boolean; dedupe: boolean; recon: boolean; pass: boolean }) {
  if (o.pass)
    return 'Ça tient ! La signature écarte les faux événements, la queue permet de répondre 200 tout de suite, l’identifiant de l’événement empêche de traiter deux fois le même, et la reconciliation quotidienne retrouve les virements que les webhooks ont laissé passer.'
  if (!o.verify)
    return 'N’importe qui peut appeler ton URL de webhook. Sans vérifier la signature du PSP, un faux « paiement réussi » suffit pour recevoir une commande gratuite.'
  if (!o.queued)
    return `Facture et e-mail prennent ${WORK_S} s, mais le PSP n’attend que ${PSP_WAIT_S} s : il considère chaque envoi comme raté et le renvoie. Range l’événement dans une queue, réponds 200, et traite-le ensuite.`
  if (!o.dedupe)
    return 'Un webhook peut arriver plusieurs fois : le PSP garantit l’**at-least-once** (au moins une fois), pas l’**exactly-once** (exactement une fois). Note l’identifiant de chaque événement traité et ignore ceux que tu as déjà vus.'
  if (!o.recon)
    return `Le bug a duré 4 jours, plus que les ${RETRY_DAYS} jours pendant lesquels le PSP réessaie : les premiers virements sont perdus. Les webhooks ne suffisent pas, il faut comparer chaque jour tes commandes au rapport du PSP.`
  return 'Presque ! Regarde la vérification qui échoue.'
}

export const webhookNodes: IsoNode[] = [
  { id: 'psp', shape: 'block', at: [-12, -2], icon: CreditCard, title: 'PSP (prestataire)' },
  { id: 'attacker', shape: 'laptop', at: [-12, 7] },
  { id: 'hook', shape: 'block', at: [-4, -2], icon: Webhook, title: 'Webhook', subtitle: '/webhooks/paiement' },
  { id: 'queue', shape: 'slab', at: [2, -7], icon: Inbox, title: 'Message queue (file)' },
  { id: 'worker', shape: 'block', at: [8, -7], icon: Cog, title: 'Worker' },
  { id: 'orders', shape: 'cylinder', at: [8, 2], icon: Database, title: 'Commandes' },
  { id: 'recon', shape: 'block', at: [0, 8], icon: FileSearch, title: 'Reconciliation', subtitle: 'chaque nuit' },
]

export const webhookEdges = (config: SimConfig): IsoEdge[] => {
  const queued = config.settings.handling === 'queue'
  const out: IsoEdge[] = [
    { id: 'e-psp', from: 'psp', to: 'hook', arrow: 'end' },
    { id: 'e-attacker', from: 'attacker', to: 'hook', via: [[-4, 7]], style: 'dashed', arrow: 'end' },
  ]
  if (queued)
    out.push(
      { id: 'e-queue', from: 'hook', to: 'queue', via: [[-4, -7]], arrow: 'end' },
      { id: 'e-worker', from: 'queue', to: 'worker', arrow: 'end' },
      { id: 'e-orders', from: 'worker', to: 'orders', arrow: 'end' },
    )
  else out.push({ id: 'e-direct', from: 'hook', to: 'orders', via: [[8, -2]], arrow: 'end' })
  if (config.settings.recon === 'daily')
    out.push(
      { id: 'e-recon-psp', from: 'recon', to: 'psp', via: [[-8, 8], [-8, -2]], style: 'dashed', arrow: 'both' },
      { id: 'e-recon-orders', from: 'recon', to: 'orders', via: [[8, 8]], style: 'dashed', arrow: 'end' },
    )
  return out
}

export const webhook: SandboxScenario = {
  id: 'webhook',
  title: 'Construis-le : confirmer les commandes',
  situation: [
    'Le **payment provider** (prestataire de paiement), ou PSP, t’envoie un webhook à chaque paiement : **5 000 par jour**. Dans l’exercice, 1 % arrivent deux fois, et le PSP abandonne un appel au bout de **10 s**. Préparer la facture et l’e-mail prend **15 s**.',
    'Le jour 3, quelqu’un découvre ton URL et envoie **50 faux « paiement réussi »**. Du jour 1 au jour 5, un bug fait répondre `500` à tous les **virements** (60 par jour). Le PSP réessaie pendant **3 jours**, puis abandonne.',
    'Règle la réception des webhooks, et décide si tu compares chaque jour tes commandes au rapport du PSP.',
  ],
  goal: 'Aucune commande sans paiement ni en double, des réponses en moins de 10 s, et chaque paiement reçu confirmé.',
  fixedNodes: webhookNodes,
  labels: [{ id: 'l-attacker', node: 'attacker', text: 'attaquant', icon: Bug, dy: 80 }],
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'verify',
      label: 'Authenticité',
      default: 'none',
      options: [
        { value: 'none', label: 'Faire confiance au contenu' },
        { value: 'signature', label: 'Vérifier la signature', hint: 'HMAC SHA-256 du corps et du timestamp (horodatage), avec le secret partagé.' },
      ],
    },
    {
      id: 'handling',
      label: 'Traitement',
      default: 'sync',
      options: [
        { value: 'sync', label: 'Tout faire, puis répondre 200' },
        { value: 'queue', label: 'Ranger dans une message queue (file), répondre 200', hint: 'Un worker traite ensuite.' },
      ],
    },
    {
      id: 'dedupe',
      label: 'Doublons',
      default: 'none',
      options: [
        { value: 'none', label: 'Traiter chaque appel' },
        { value: 'event-id', label: 'Ignorer un id d’événement déjà vu' },
      ],
    },
    {
      id: 'recon',
      label: 'Reconciliation',
      default: 'none',
      options: [
        { value: 'none', label: 'Aucune, les webhooks suffisent' },
        { value: 'daily', label: 'Chaque nuit, contre le rapport du PSP' },
      ],
    },
  ],
  edges: webhookEdges,
  metrics: [
    { key: 'twice', label: 'En double', unit: '', danger: (v) => v > 0 },
    { key: 'forged', label: 'Sans paiement', unit: '', danger: (v) => v > 0 },
    { key: 'missing', label: 'Payées, non confirmées', unit: '', danger: (v) => v > 0 },
  ],
  simulate: simulateWebhook,
  speed: 1,
  timeLabel: (t, d) => `jour ${Math.min(DAYS, Math.floor(t / S_PER_DAY) + 1)} / ${d / S_PER_DAY}`,
  hints: ['Qui d’autre que le PSP peut appeler ton URL ?', 'Que se passe-t-il si une panne dure plus longtemps que les retries du PSP ?'],
}

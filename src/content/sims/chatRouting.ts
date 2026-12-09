import { Radio, Waypoints } from 'lucide-react'
import type { IsoEdge } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const DURATION = 16
const DT = 0.25
const USERS = 1_000_000
const MSGS = 50_000 // messages / s
const CONN_CAP = 320_000 // connexions WebSocket par serveur
const REQ_CAP = 20_000 // requêtes HTTP / s par serveur
const MSG_CAP = 60_000 // messages / s qu'un serveur traite
const POLL = 5 // s entre deux interrogations

export const GATEWAYS = ['g1', 'g2', 'g3', 'g4']
const Y: Record<string, number> = { g1: -6, g2: -2, g3: 2, g4: 6 }

export function simulateChat(config: SimConfig): SimResult {
  const gws = GATEWAYS.filter((g) => config.placed[g] === 'gateway')
  const n = gws.length
  const transport = config.settings.transport ?? 'polling'
  const routing = config.settings.routing ?? 'local'

  let load = Infinity
  let p95 = Infinity
  let delivered = 0
  if (n) {
    const conn = transport === 'ws' ? USERS / n / CONN_CAP : 0
    const req = transport === 'polling' ? USERS / POLL / n / REQ_CAP : 0
    // chaque message est traité par le serveur de l'expéditeur, puis par celui du destinataire (ou par tous)
    const perServer = routing === 'broadcast' ? MSGS : (MSGS * 2) / n
    const msg = perServer / MSG_CAP
    load = Math.max(conn, req, msg)
    p95 = transport === 'polling' ? POLL * 950 : load > 1 ? 2000 : 80
    // sans routage, seuls les destinataires connectés au même serveur reçoivent le message
    delivered = routing === 'local' ? 100 / n : 100
  }

  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  const bus = routing !== 'local'
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const l: Record<string, number> = {}
    const badges: SimFrame['badges'] = {}
    for (const g of gws) {
      l[g] = Math.min(1.5, load)
      badges[g] = { text: transport === 'ws' ? `${Math.round(USERS / n / 1000)} k connexions` : `${Math.round(USERS / POLL / n / 1000)} k req/s` }
    }
    if (routing === 'registry') badges.bus = { text: 'presence : qui est où', status: 'ok' }
    frames.push({ t, load: l, down: [], badges, metrics: { p95: Number.isFinite(p95) ? p95 : 9999, load: Number.isFinite(load) ? load * 100 : 999, delivered } })

    if (n && k % 3 === 0) {
      const from = gws[0]
      const to = gws[n - 1]
      if (transport === 'polling') {
        events.push({ t, path: ['alice', from], kind: 'req', dur: 0.8 })
        events.push({ t: t + 0.1, path: ['bob', to, 'bob'], kind: 'hs', dur: 1.2 })
      } else if (from === to) events.push({ t, path: ['alice', from, 'bob'], kind: 'req', dur: 1.2 })
      else if (!bus) events.push({ t, path: ['alice', from], kind: 'err', dur: 0.8 })
      else if (routing === 'broadcast') {
        events.push({ t, path: ['alice', from, 'bus'], kind: 'req', dur: 1 })
        for (const g of gws) if (g !== from) events.push({ t: t + 1, path: ['bus', g], kind: 'hs', dur: 0.7 })
        events.push({ t: t + 1.7, path: [to, 'bob'], kind: 'res', dur: 0.6 })
      } else events.push({ t, path: ['alice', from, 'bus', to, 'bob'], kind: 'req', dur: 2.2 })
    }
    k++
  }

  const checks = [
    { label: 'Message reçu en ≤ 500 ms (p95)', ok: p95 <= 500, detail: Number.isFinite(p95) ? `p95 = ${p95 >= 1000 ? `${(p95 / 1000).toFixed(1).replace('.', ',')} s` : `${p95} ms`}` : 'aucun serveur' },
    { label: 'Serveurs ≤ 80 %', ok: load <= 0.8, detail: Number.isFinite(load) ? `serveur le plus chargé : ${Math.round(load * 100)} %` : 'aucun serveur' },
    { label: 'Tous les messages livrés', ok: delivered >= 99.9, detail: `${Math.round(delivered)} % des messages arrivent` },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: chatInsight({ n, transport, routing, load, delivered, pass }) }
}

function chatInsight(o: { n: number; transport: string; routing: string; load: number; delivered: number; pass: boolean }) {
  if (o.pass)
    return 'Ça tient ! Chaque utilisateur garde une connexion WebSocket ouverte, le presence registry sait sur quel serveur est Bob, et le message n’est publié que vers ce serveur-là.'
  if (!o.n) return 'Place des serveurs de connexion.'
  if (o.transport === 'polling')
    return 'Interroger toutes les 5 s, c’est 200 000 requêtes/s presque toutes vides, et un message qui attend en moyenne 2,5 s. Une connexion WebSocket permet au serveur de pousser le message dès qu’il arrive.'
  if (o.routing === 'local')
    return `Alice et Bob ne sont pas connectés au même serveur : sans routage entre serveurs, seul 1 message sur ${o.n} arrive. Les serveurs doivent se transmettre les messages.`
  if (o.routing === 'broadcast' && o.load > 0.8)
    return 'Envoyer chaque message à tous les serveurs fonctionne… mais chacun traite alors 100 % des messages. Plus on ajoute de serveurs, plus le gaspillage grandit. Un presence registry dit où se trouve le destinataire.'
  if (o.load > 0.8) return `Un million de connexions pour ${o.n} serveur${o.n > 1 ? 's' : ''} à 320 000 connexions : c’est trop serré. Ajoute un serveur.`
  return 'Presque ! Regarde la vérification qui échoue.'
}

const edges = (config: SimConfig): IsoEdge[] => {
  const gws = GATEWAYS.filter((g) => config.placed[g] === 'gateway')
  const out: IsoEdge[] = []
  if (gws.length) {
    out.push({ id: 'e-alice', from: 'alice', to: gws[0], via: [[-3, -5], [-3, Y[gws[0]]]], arrow: 'both' })
    out.push({ id: 'e-bob', from: 'bob', to: gws[gws.length - 1], via: [[-3, 7], [-3, Y[gws[gws.length - 1]]]], arrow: 'both' })
  }
  if (config.settings.routing !== 'local')
    for (const g of gws) out.push({ id: `e-bus-${g}`, from: g, to: 'bus', via: [[5, Y[g]], [5, 0]], style: 'dashed', arrow: 'both' })
  return out
}

export const chatRouting: SandboxScenario = {
  id: 'chat-routing',
  title: 'Construis-le : Alice écrit à Bob',
  situation: [
    '**1 million** d’utilisateurs connectés s’envoient **50 000 messages/s**. Alice et Bob sont souvent connectés à **des serveurs différents**.',
    'Un serveur tient **320 000 connexions WebSocket**, ou **20 000 requêtes HTTP/s**, et traite **60 000 messages/s**.',
    'Place des serveurs de connexion, puis choisis le transport et la façon dont les serveurs se transmettent les messages.',
  ],
  goal: 'Message reçu en ≤ 500 ms, serveurs ≤ 80 %, tous les messages livrés.',
  fixedNodes: [
    { id: 'alice', shape: 'laptop', at: [-8, -5], title: 'Alice' },
    { id: 'bob', shape: 'laptop', at: [-8, 7], title: 'Bob' },
    { id: 'bus', shape: 'block', at: [9, 0], icon: Waypoints, title: 'Pub/sub', subtitle: 'Redis', size: 1, height: 1 },
  ],
  labels: [],
  slots: GATEWAYS.map((id) => ({ id, at: [1, Y[id]] as [number, number], accepts: ['gateway'] })),
  pieces: [{ id: 'gateway', name: 'Serveur', icon: Radio, color: 'sky', shape: 'block', count: 4, title: 'Connexions' }],
  settings: [
    {
      id: 'transport',
      label: 'Transport',
      default: 'polling',
      options: [
        { value: 'polling', label: 'Polling toutes les 5 s', hint: 'Interroger le serveur : GET /messages?since=…' },
        { value: 'ws', label: 'WebSocket', hint: 'Une connexion ouverte en permanence.' },
      ],
    },
    {
      id: 'routing',
      label: 'Entre serveurs',
      default: 'local',
      options: [
        { value: 'local', label: 'Rien', hint: 'Chaque serveur livre à ses propres connectés.' },
        { value: 'broadcast', label: 'Broadcast à tous les serveurs', hint: 'Diffuser chaque message à tous les serveurs.' },
        { value: 'registry', label: 'Presence registry', hint: 'Registre de présence : publier vers le seul serveur du destinataire.' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'p95', label: 'Latence p95', unit: 'ms', danger: (v) => v > 500 },
    { key: 'load', label: 'Serveur max', unit: '%', danger: (v) => v > 80 },
    { key: 'delivered', label: 'Livrés', unit: '%', danger: (v) => v < 99.9 },
  ],
  simulate: simulateChat,
  speed: 1,
  hints: ['1 000 000 ÷ 320 000 : combien de serveurs, avec 20 % de marge ?', 'Comment le serveur d’Alice sait-il à quel serveur Bob est connecté ?'],
}

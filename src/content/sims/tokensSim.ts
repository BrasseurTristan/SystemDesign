import { Database, Laptop, ShieldCheck, ShoppingCart, Server } from 'lucide-react'
import type { IsoEdge } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const DURATION = 16
const DT = 0.25
const STOLEN_AT = 5 // un jeton est volé ; on le révoque aussitôt
const MIN_PER_S = 2 // 1 s de simulation = 2 minutes après le vol
const MAX_REVOKE = 15 // minutes

export function simulateTokens(config: SimConfig): SimResult {
  const kind = config.settings.kind ?? 'session'
  const life = config.settings.life ?? 'long'
  const client = config.settings.client ?? 'storage'
  const jwt = kind === 'jwt'

  // Combien de temps le jeton volé reste utilisable après la révocation ?
  const stolenMinutes = !jwt ? 0 : life === 'long' ? 30 * 24 * 60 : 15
  const centralCalls = !jwt
  const xss = client === 'storage'

  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const after = t >= STOLEN_AT
    const minutes = (t - STOLEN_AT) * MIN_PER_S
    const attackerWorks = after && minutes < stolenMinutes
    const badges: SimFrame['badges'] = {}
    if (centralCalls) badges.sessions = { text: '1 lecture par requête', status: 'hot' }
    else badges.api = { text: 'signature vérifiée sur place', status: 'ok' }
    if (after) badges.auth = { text: 'token révoqué', status: 'ok' }
    if (after) badges.attacker = attackerWorks ? { text: jwt && life === 'long' ? 'valable 30 jours' : 'encore valable…', status: 'hot' } : { text: 'refusé', status: 'ok' }
    frames.push({
      t,
      load: { sessions: centralCalls ? 1.1 : 0.1, api: 0.4, orders: 0.35 },
      down: [],
      hidden: after ? [] : ['attacker'],
      badges,
      metrics: { check: jwt ? 0.1 : 12, stolen: attackerWorks ? 1 : 0, central: centralCalls ? 100 : 0 },
    })
    if (k % 2 === 0) {
      events.push({ t, path: ['client', 'api', ...(centralCalls ? ['sessions', 'api'] : []), 'client'], kind: 'req', dur: centralCalls ? 2.4 : 1.6 })
      if (k % 4 === 0) events.push({ t: t + 0.4, path: ['api', 'orders', ...(centralCalls ? ['sessions', 'orders'] : []), 'api'], kind: 'hs', dur: centralCalls ? 2 : 1.2 })
      if (after && k % 4 === 2) events.push(attackerWorks ? { t, path: ['attacker', 'api', 'attacker'], kind: 'err', dur: 1.6 } : { t, path: ['attacker', 'api'], kind: 'err', dur: 0.9, stopAt: 0.85 })
    }
    if (Math.abs(t - STOLEN_AT) < DT / 2) events.push({ t, path: ['client', 'auth'], kind: 'hs', dur: 1 })
    k++
  }

  const checks = [
    { label: 'Chaque service vérifie sans appel central', ok: !centralCalls, detail: centralCalls ? 'chaque requête relit la session : dans ce scénario, 12 ms et une base saturée' : 'signature vérifiée localement (0,1 ms dans ce scénario)' },
    {
      label: `Token volé inutilisable en ≤ ${MAX_REVOKE} min`,
      ok: stolenMinutes <= MAX_REVOKE,
      detail: !jwt ? 'session supprimée : refus immédiat' : life === 'long' ? 'le token reste valable 30 jours' : 'l’access token expire en 15 min, le refresh token est refusé',
    },
    { label: 'Token hors de portée des scripts', ok: !xss, detail: xss ? 'un script injecté (XSS) lit localStorage' : 'cookie HttpOnly, Secure, SameSite' },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: tokensInsight(kind, life, client, pass) }
}

function tokensInsight(kind: string, life: string, client: string, pass: boolean) {
  if (pass)
    return 'Ça tient ! Chaque service vérifie la signature du token sans appeler personne. L’access token ne vit ici que 15 minutes : une fois le refresh token révoqué, un voleur est bloqué rapidement. Et le cookie HttpOnly est hors de portée d’un script injecté.'
  if (kind === 'session')
    return 'Avec une session en base, chacun des 20 services relit la session à chaque requête : la base des sessions devient le hotspot (point chaud) du système. Un signed token (jeton signé) se vérifie sur place.'
  if (life === 'long')
    return 'Un JWT est valable jusqu’à son expiration, sans appeler personne : c’est sa force, et sa faiblesse. Valable 30 jours, un token volé l’est 30 jours. Garde un access token (jeton d’accès) court et un refresh token (jeton de renouvellement) révocable.'
  if (client === 'storage')
    return 'Tout script de la page peut lire localStorage : une seule faille XSS et le token part chez l’attaquant. Un cookie HttpOnly n’est pas lisible en JavaScript.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

const edges = (): IsoEdge[] => [
  { id: 'e-client', from: 'client', to: 'api', arrow: 'both' },
  { id: 'e-auth', from: 'client', to: 'auth', arrow: 'both' },
  { id: 'e-orders', from: 'api', to: 'orders', arrow: 'both' },
  { id: 'e-sessions', from: 'api', to: 'sessions', arrow: 'both', style: 'dashed' },
  { id: 'e-orders-sessions', from: 'orders', to: 'sessions', arrow: 'both', style: 'dashed' },
  { id: 'e-attacker', from: 'attacker', to: 'api', arrow: 'both' },
]

export const tokensNodes = [
  { id: 'client', shape: 'laptop' as const, at: [-10, 2] as [number, number] },
  { id: 'attacker', shape: 'laptop' as const, at: [-4, 9] as [number, number] },
  { id: 'auth', shape: 'block' as const, at: [-4, -5] as [number, number], icon: ShieldCheck, title: 'Auth service (authentification)' },
  { id: 'api', shape: 'block' as const, at: [-3, 2] as [number, number], icon: Server, title: 'API' },
  { id: 'orders', shape: 'block' as const, at: [4, 2] as [number, number], icon: ShoppingCart, title: 'Commandes' },
  { id: 'sessions', shape: 'cylinder' as const, at: [1, -5] as [number, number], icon: Database, title: 'Sessions' },
]

export const tokensSim: SandboxScenario = {
  id: 'tokens',
  title: 'Construis-le : rester connecté sans risque',
  situation: [
    'Une application web : **20 services** doivent savoir qui fait chaque requête, 50 000 fois par seconde. Hypothèse de l’exercice : sous cette charge, relire une session en base coûte 12 ms, vérifier une signature 0,1 ms.',
    'À t = 5 s, le **token** (jeton) d’un client est **volé**. Le client se déconnecte de partout : il faut que le voleur soit bloqué vite.',
    'Choisis le type de token, sa durée de vie, et où le navigateur le garde.',
  ],
  goal: 'Pas d’appel central par requête, voleur bloqué en ≤ 15 min, token hors de portée des scripts.',
  fixedNodes: tokensNodes,
  labels: [
    { id: 'l-client', node: 'client', text: 'navigateur', icon: Laptop, dy: 88 },
    { id: 'l-attacker', node: 'attacker', text: 'attaquant', icon: Laptop, dy: 88 },
  ],
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'kind',
      label: 'Type de token',
      default: 'session',
      options: [
        { value: 'session', label: 'Session ID (identifiant de session)', hint: 'La session vit en base.' },
        { value: 'jwt', label: 'Signed token (jeton signé, JWT)', hint: 'Contient l’identité, vérifiable par signature.' },
      ],
    },
    {
      id: 'life',
      label: 'Durée de vie',
      default: 'long',
      options: [
        { value: 'long', label: '30 jours' },
        { value: 'short', label: '15 min + refresh token (jeton de renouvellement)', hint: 'Le refresh token est révocable.' },
      ],
    },
    {
      id: 'client',
      label: 'Où le navigateur le garde',
      default: 'storage',
      options: [
        { value: 'storage', label: 'localStorage' },
        { value: 'cookie', label: 'Cookie HttpOnly, Secure, SameSite' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'check', label: 'Vérification', unit: 'ms', danger: (v) => v > 5 },
    { key: 'central', label: 'Appels centraux', unit: '%', danger: (v) => v > 0 },
    { key: 'stolen', label: 'Voleur accepté', unit: '', danger: (v) => v > 0 },
  ],
  simulate: simulateTokens,
  speed: 1,
  timeLabel: (t) => (t < STOLEN_AT ? `t = ${t.toFixed(1)} s` : `vol + ${Math.round((t - STOLEN_AT) * MIN_PER_S)} min`),
  hints: ['Un signed token peut-il être « supprimé » avant son expiration ?', 'Un script injecté dans la page peut-il lire un cookie HttpOnly ?'],
}

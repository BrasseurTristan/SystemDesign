import { BookUser, Laptop, Network, Package, ShoppingCart, Sparkles, UserRound } from 'lucide-react'
import type { IsoEdge } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const DURATION = 16
const DT = 0.25
const MOVE_AT = 8 // le catalogue et le panier sont redéployés : nouvelles adresses
export const BACKENDS = ['profile', 'catalog', 'cart', 'recos']
const Y: Record<string, number> = { profile: -6, catalog: -2, cart: 2, recos: 6 }
const HOME_MS: Record<string, number> = { direct: 1100, gateway: 950, bff: 320 }
const MAX_HOME = 600

export function simulateGateway(config: SimConfig): SimResult {
  const entry = config.settings.entry ?? 'direct'
  const auth = config.settings.auth ?? 'each'
  const discovery = config.settings.discovery ?? 'static'
  const viaGw = entry !== 'direct'
  const central = viaGw && auth === 'gateway'
  const home = HOME_MS[entry] ?? 1100

  let errors = 0
  let calls = 0
  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const moved = t >= MOVE_AT
    const broken = moved && discovery === 'static'
    calls += 4
    if (broken) errors += 2
    const badges: SimFrame['badges'] = {}
    if (moved && t < MOVE_AT + 1.5) {
      badges.catalog = { text: 'nouvelle adresse', status: 'warn' }
      badges.cart = { text: 'nouvelle adresse', status: 'warn' }
    }
    if (broken) {
      badges.catalog = { text: 'introuvable', status: 'hot' }
      badges.cart = { text: 'introuvable', status: 'hot' }
    }
    if (!central) badges.recos = { text: 'token non vérifié', status: 'hot' }
    else badges.gw = { text: 'tokens vérifiés ici', status: 'ok' }
    frames.push({
      t,
      load: viaGw ? { gw: 0.4 } : {},
      down: [],
      hidden: [...(viaGw ? [] : ['gw']), ...(discovery === 'registry' ? [] : ['registry'])],
      badges,
      metrics: { home, err: (errors / calls) * 100 },
    })
    if (k % 4 === 0) {
      const from = viaGw ? ['phone', 'gw'] : ['phone']
      if (entry === 'bff') {
        events.push({ t, path: ['phone', 'gw'], kind: 'req', dur: 0.8 })
        for (const b of BACKENDS) {
          const fail = broken && (b === 'catalog' || b === 'cart')
          events.push({ t: t + 0.8, path: ['gw', b, ...(fail ? [] : ['gw'])], kind: fail ? 'err' : 'req', dur: 1.2 })
        }
        events.push({ t: t + 2, path: ['gw', 'phone'], kind: broken ? 'err' : 'res', dur: 0.8 })
      } else
        BACKENDS.forEach((b, i) => {
          const fail = broken && (b === 'catalog' || b === 'cart')
          events.push({ t: t + i * 0.35, path: [...from, b, ...(fail ? [] : [...from].reverse())], kind: fail ? 'err' : 'req', dur: 2 })
        })
      if (discovery === 'registry' && k % 8 === 0) events.push({ t: t + 0.3, path: [viaGw ? 'gw' : 'phone', 'registry'], kind: 'hs', dur: 0.8 })
    }
    k++
  }

  const errPct = (errors / calls) * 100
  const checks = [
    { label: `Écran d’accueil ≤ ${MAX_HOME} ms en 4G`, ok: home <= MAX_HOME, detail: entry === 'bff' ? '1 appel depuis le téléphone' : `4 appels depuis le téléphone : ${home} ms` },
    {
      label: 'Tokens vérifiés à un seul endroit',
      ok: central,
      detail: central ? 'l’API gateway refuse les tokens invalides' : viaGw ? 'le service Recos a oublié la vérification' : 'sans API gateway, chaque service vérifie… ou oublie',
    },
    { label: 'Aucune erreur quand les services changent d’adresse', ok: errPct === 0, detail: errPct ? `${Math.round(errPct)} % d’appels vers d’anciennes adresses` : 'le service registry donne les adresses à jour' },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: gatewayInsight(entry, auth, discovery, pass) }
}

function gatewayInsight(entry: string, auth: string, discovery: string, pass: boolean) {
  if (pass)
    return 'Ça tient ! Le téléphone fait un seul appel : l’API gateway assemble l’écran en interrogeant les 4 services sur le réseau interne, rapide. Elle vérifie les tokens pour tout le monde, et trouve les services dans le service registry même quand ils changent d’adresse.'
  if (entry === 'direct')
    return 'L’application parle à 4 services : 4 connexions et 4 round trips sur un réseau mobile lent, et 4 adresses publiques à protéger. Mets une API gateway devant.'
  if (entry === 'gateway')
    return 'L’API gateway route bien les appels, mais le téléphone en fait toujours 4 en 4G. Une API gateway dédiée au mobile (Backend for Frontend, BFF) peut les assembler en un seul.'
  if (auth === 'each')
    return 'Chaque service vérifie lui-même les tokens, et l’un d’eux a oublié : ses données sont ouvertes à tous. Vérifie l’identité une fois, à l’entrée.'
  if (discovery === 'static')
    return 'Les adresses sont écrites en dur : après le redéploiement, la moitié des appels partent vers des machines qui n’existent plus. Un service registry suit les instances vivantes.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

const edges = (config: SimConfig): IsoEdge[] => {
  const viaGw = (config.settings.entry ?? 'direct') !== 'direct'
  const list: IsoEdge[] = viaGw
    ? [
        { id: 'e-phone', from: 'phone', to: 'gw', arrow: 'both' },
        ...BACKENDS.map((b) => ({ id: `e-${b}`, from: 'gw', to: b, via: [[0, 0], [0, Y[b]]] as [number, number][], arrow: 'both' as const })),
      ]
    : BACKENDS.map((b) => ({ id: `d-${b}`, from: 'phone', to: b, via: [[-7, 0], [-7, Y[b]]] as [number, number][], arrow: 'both' as const }))
  if (config.settings.discovery === 'registry') list.push({ id: 'e-registry', from: viaGw ? 'gw' : 'phone', to: 'registry', style: 'dashed' })
  return list
}

export const gatewayNodes = [
  { id: 'phone', shape: 'laptop' as const, at: [-10, 0] as [number, number] },
  { id: 'gw', shape: 'block' as const, at: [-4, 0] as [number, number], icon: Network, title: 'API gateway (passerelle)' },
  { id: 'registry', shape: 'slab' as const, at: [-4, -7] as [number, number], icon: BookUser, title: 'Service registry (annuaire)' },
  { id: 'profile', shape: 'block' as const, at: [5, Y.profile] as [number, number], icon: UserRound, title: 'Profil' },
  { id: 'catalog', shape: 'block' as const, at: [5, Y.catalog] as [number, number], icon: Package, title: 'Catalogue' },
  { id: 'cart', shape: 'block' as const, at: [5, Y.cart] as [number, number], icon: ShoppingCart, title: 'Panier' },
  { id: 'recos', shape: 'block' as const, at: [5, Y.recos] as [number, number], icon: Sparkles, title: 'Recos' },
]

export const gateway: SandboxScenario = {
  id: 'gateway',
  title: 'Construis-le : l’écran d’accueil mobile',
  situation: [
    'L’écran d’accueil de l’application mobile a besoin de **4 services** : profil, catalogue, panier, recommandations. Dans cet exercice, le réseau 4G ajoute ~**150 ms** par **round trip** (aller-retour).',
    'À t = 8 s, le catalogue et le panier sont **redéployés** sur de nouvelles machines : leurs adresses changent.',
    'Choisis le point d’entrée, où vérifier l’identité, et comment trouver les services.',
  ],
  goal: 'Accueil ≤ 600 ms, tokens vérifiés à un seul endroit, aucune erreur au redéploiement.',
  fixedNodes: gatewayNodes,
  labels: [{ id: 'l-phone', node: 'phone', text: 'appli mobile · 4G', icon: Laptop, dy: 88 }],
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'entry',
      label: 'Point d’entrée',
      default: 'direct',
      options: [
        { value: 'direct', label: 'Appels directs aux services' },
        { value: 'gateway', label: 'API gateway (passerelle d’API)', hint: 'Route chaque appel vers le bon service.' },
        { value: 'bff', label: 'API gateway + aggregation (BFF)', hint: 'Un appel par écran, assemblé côté serveur.' },
      ],
    },
    {
      id: 'auth',
      label: 'Vérifier les tokens (jetons)',
      default: 'each',
      options: [
        { value: 'each', label: 'Dans chaque service' },
        { value: 'gateway', label: 'À l’API gateway' },
      ],
    },
    {
      id: 'discovery',
      label: 'Trouver les services',
      default: 'static',
      options: [
        { value: 'static', label: 'Adresses en configuration' },
        { value: 'registry', label: 'Service registry (annuaire de services)', hint: 'Les instances s’enregistrent et sont surveillées par health check.' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'home', label: 'Écran d’accueil', unit: 'ms', danger: (v) => v > MAX_HOME },
    { key: 'err', label: 'Erreurs', unit: '%', danger: (v) => v > 0 },
  ],
  simulate: simulateGateway,
  speed: 1,
  hints: ['Combien de round trips en 4G pour afficher l’écran ?', 'Après un redéploiement, comment savoir où sont les nouvelles instances ?'],
}

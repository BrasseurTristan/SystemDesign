import { Image, KeyRound, Laptop, Printer } from 'lucide-react'
import type { IsoEdge } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const DURATION = 14
const DT = 0.25
const INTERCEPT_AT = 6 // une appli malveillante intercepte la redirection

export function simulateOauth(config: SimConfig): SimResult {
  const flow = config.settings.flow ?? 'password'
  const scope = config.settings.scope ?? 'full'

  const seesPassword = flow === 'password'
  const tokenInUrl = flow === 'implicit'
  const codeStealable = flow === 'implicit' || flow === 'code' // sans PKCE, un code intercepté s'échange
  const minimal = scope === 'read'

  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const intercepted = t >= INTERCEPT_AT && flow !== 'password'
    const badges: SimFrame['badges'] = {}
    if (seesPassword) badges.app = { text: 'connaît ton mot de passe', status: 'hot' }
    else badges.auth = { text: minimal ? 'accès : lire les photos' : 'accès : tout le compte', status: minimal ? 'ok' : 'warn' }
    if (intercepted) badges.evil = codeStealable ? { text: tokenInUrl ? 'token récupéré' : 'code échangé !', status: 'hot' } : { text: 'code inutilisable', status: 'ok' }
    frames.push({
      t,
      load: { auth: 0.3, photos: 0.3 },
      down: [],
      hidden: t >= INTERCEPT_AT ? [] : ['evil'],
      badges,
      metrics: { password: seesPassword ? 1 : 0, scopes: minimal ? 1 : 12, leaked: intercepted && codeStealable ? 1 : 0 },
    })
    if (k % 8 === 0) {
      if (seesPassword) {
        events.push({ t, path: ['user', 'app'], kind: 'err', dur: 0.8 })
        events.push({ t: t + 0.8, path: ['app', 'auth', 'app'], kind: 'req', dur: 1.4 })
      } else {
        events.push({ t, path: ['user', 'auth', 'user'], kind: 'hs', dur: 1.4 })
        events.push({ t: t + 1.4, path: ['user', 'app'], kind: tokenInUrl ? 'err' : 'req', dur: 0.8 })
        if (!tokenInUrl) events.push({ t: t + 2.2, path: ['app', 'auth', 'app'], kind: 'hs', dur: 1.2 })
      }
      events.push({ t: t + 3.4, path: ['app', 'photos', 'app'], kind: 'req', dur: 1.4 })
    }
    if (flow !== 'password' && Math.abs(t - INTERCEPT_AT) < DT / 2) {
      events.push({ t, path: ['user', 'evil'], kind: 'err', dur: 0.8 })
      events.push(codeStealable ? { t: t + 0.8, path: ['evil', 'auth', 'evil'], kind: 'err', dur: 1.4 } : { t: t + 0.8, path: ['evil', 'auth'], kind: 'err', dur: 0.9, stopAt: 0.85 })
    }
    k++
  }

  const checks = [
    { label: 'L’appli ne voit jamais ton mot de passe', ok: !seesPassword, detail: seesPassword ? 'tu le tapes dans PhotoPrint' : 'tu le tapes chez le service photo' },
    { label: 'Un code ou token intercepté est inutilisable', ok: !codeStealable && !seesPassword, detail: seesPassword ? 'le mot de passe lui-même circule' : tokenInUrl ? 'le token est dans la redirect URI' : codeStealable ? 'sans PKCE, le code s’échange contre un token' : 'PKCE : sans le secret d’origine, le code ne vaut rien' },
    { label: 'Accès limité au nécessaire', ok: minimal && !seesPassword, detail: seesPassword ? 'le mot de passe donne tout' : minimal ? 'photos.read seulement' : 'accès complet : supprimer, partager, modifier le profil' },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: oauthInsight(flow, scope, pass) }
}

function oauthInsight(flow: string, scope: string, pass: boolean) {
  if (pass)
    return 'Ça tient ! Tu te connectes chez le service photo, pas chez PhotoPrint. PhotoPrint reçoit un code à usage unique, qu’il échange contre un token en prouvant (PKCE) qu’il est bien l’appli qui a lancé la demande. Et le token ne permet que de lire les photos.'
  if (flow === 'password')
    return 'Donner son mot de passe à une autre appli, c’est lui donner tout le compte, pour toujours, sans pouvoir retirer l’accès sans changer de mot de passe. C’est précisément ce qu’OAuth évite.'
  if (flow === 'implicit')
    return 'L’implicit flow (flux implicite) renvoie le token directement dans l’URL : il peut finir dans l’historique du navigateur, et chez toute appli qui intercepte la redirection. Il est déconseillé ; utilise l’authorization code flow.'
  if (flow === 'code')
    return 'Sur mobile, une autre appli peut s’enregistrer pour la même redirect URI (adresse de redirection) et intercepter le code. Avec PKCE, l’appli d’origine tire un secret à usage unique pour cette demande, et seule elle peut échanger le code.'
  if (scope === 'full') return 'Pour imprimer des photos, PhotoPrint n’a pas besoin de supprimer ton compte. Demande le minimum : le scope photos.read.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

const edges = (): IsoEdge[] => [
  { id: 'e-user-app', from: 'user', to: 'app', arrow: 'both' },
  { id: 'e-user-auth', from: 'user', to: 'auth', arrow: 'both' },
  { id: 'e-app-auth', from: 'app', to: 'auth', arrow: 'both' },
  { id: 'e-app-photos', from: 'app', to: 'photos', arrow: 'both' },
  { id: 'e-user-evil', from: 'user', to: 'evil', style: 'dashed' },
  { id: 'e-evil-auth', from: 'evil', to: 'auth', style: 'dashed' },
]

export const oauthNodes = [
  { id: 'user', shape: 'laptop' as const, at: [-9, 2] as [number, number] },
  { id: 'app', shape: 'block' as const, at: [-1, 7] as [number, number], icon: Printer, title: 'PhotoPrint', subtitle: 'appli tierce' },
  { id: 'auth', shape: 'block' as const, at: [-1, -4] as [number, number], icon: KeyRound, title: 'Auth server (serveur d’autorisation)', subtitle: 'service photo' },
  { id: 'photos', shape: 'cylinder' as const, at: [7, 7] as [number, number], icon: Image, title: 'API Photos' },
  { id: 'evil', shape: 'laptop' as const, at: [7, -4] as [number, number] },
]

export const oauthSim: SandboxScenario = {
  id: 'oauth',
  title: 'Construis-le : imprimer ses photos',
  situation: [
    'L’appli mobile **PhotoPrint** veut imprimer tes photos, stockées chez un service photo. Elle a besoin d’y accéder en ton nom.',
    'À t = 6 s, une **appli malveillante** installée sur le téléphone intercepte la redirection qui revient vers PhotoPrint.',
    'Choisis le flux d’autorisation (OAuth flow) et les droits demandés (scopes).',
  ],
  goal: 'Mot de passe jamais partagé, interception sans effet, accès minimal.',
  fixedNodes: oauthNodes,
  labels: [
    { id: 'l-user', node: 'user', text: 'toi', icon: Laptop, dy: 88 },
    { id: 'l-evil', node: 'evil', text: 'appli malveillante', icon: Laptop, dy: 88 },
  ],
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'flow',
      label: 'Flux',
      default: 'password',
      options: [
        { value: 'password', label: 'Donner son mot de passe à PhotoPrint' },
        { value: 'implicit', label: 'Implicit flow (OAuth implicite)', hint: 'Le token revient dans l’URL.' },
        { value: 'code', label: 'Authorization code flow (OAuth avec code)' },
        { value: 'pkce', label: 'Authorization code flow + PKCE' },
      ],
    },
    {
      id: 'scope',
      label: 'Scope (droits demandés)',
      default: 'full',
      options: [
        { value: 'full', label: 'Tout le compte' },
        { value: 'read', label: 'photos.read' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'password', label: 'Mot de passe partagé', unit: '', danger: (v) => v > 0 },
    { key: 'leaked', label: 'Accès volé', unit: '', danger: (v) => v > 0 },
    { key: 'scopes', label: 'Droits accordés', unit: '' },
  ],
  simulate: simulateOauth,
  speed: 1,
  hints: ['Où tapes-tu ton mot de passe dans chaque flux ?', 'Comment le service peut-il savoir que celui qui échange le code est celui qui l’a demandé ?'],
}

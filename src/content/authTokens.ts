import { Laptop } from 'lucide-react'
import type { PacketSpec } from '../iso/types'
import type { Lesson } from '../lesson/types'
import { tokensNodes, tokensSim } from './sims/tokensSim'

const edges = tokensSim.edges({ placed: {}, settings: {} })
const front = ['client', 'api', 'orders', 'auth', 'e-client', 'e-orders', 'e-auth', 'l-client']
const withSessions = [...front, 'sessions', 'e-sessions', 'e-orders-sessions']
const withAttacker = [...front, 'attacker', 'e-attacker', 'l-attacker']

const login = (delay: number): PacketSpec => ({ path: ['client', 'auth', 'client'], kind: 'hs', delay, dur: 1.6 })
const sessionReq = (delay: number): PacketSpec[] => [
  { path: ['client', 'api', 'sessions', 'api', 'client'], kind: 'req', returnKind: 'res', delay, dur: 2.4 },
  { path: ['api', 'orders', 'sessions', 'orders', 'api'], kind: 'hs', delay: delay + 0.5, dur: 2 },
]
const jwtReq = (delay: number): PacketSpec[] => [
  { path: ['client', 'api', 'client'], kind: 'req', returnKind: 'res', delay, dur: 1.6 },
  { path: ['api', 'orders', 'api'], kind: 'hs', delay: delay + 0.4, dur: 1.2 },
]
const thief = (delay: number, ok: boolean): PacketSpec =>
  ok ? { path: ['attacker', 'api', 'attacker'], kind: 'err', delay, dur: 1.6 } : { path: ['attacker', 'api'], kind: 'err', delay, dur: 0.9, stopAt: 0.85 }

export const authTokens: Lesson = {
  id: 'auth-tokens',
  chapter: 'Sécurité',
  chapterIndex: 8,
  title: 'Sessions et jetons',
  summary: 'Savoir qui fait chaque requête, sur des dizaines de serveurs, et pouvoir couper l’accès d’un voleur.',
  minutes: 13,
  level: 'Intermédiaire',
  scene: {
    nodes: tokensNodes,
    edges,
    labels: [
      { id: 'l-client', node: 'client', text: 'navigateur', icon: Laptop, dy: 88 },
      { id: 'l-attacker', node: 'attacker', text: 'attaquant', icon: Laptop, dy: 88 },
    ],
  },
  objectives: [
    { text: 'Sessions côté serveur', atStep: 2 },
    { text: 'Les jetons signés (JWT)', atStep: 3 },
    { text: 'Jeton court et renouvellement', atStep: 5 },
    { text: 'Où garder le jeton dans le navigateur', atStep: 6 },
  ],
  steps: [
    {
      short: 'Sans mémoire',
      title: 'HTTP ne se souvient de rien',
      badge: 'CONCEPT',
      body: [
        'Chaque requête HTTP arrive seule : le serveur ne sait pas qu’elle vient de la même personne que la précédente. Après la connexion, le navigateur doit donc présenter **une preuve** à chaque requête.',
        'Deux grandes familles : un **identifiant de session**, qui renvoie à des données gardées par le serveur, ou un **jeton signé**, qui contient lui-même l’identité.',
      ],
      show: front,
      packets: [login(0), ...jwtReq(1.8)],
    },
    {
      short: 'Sessions',
      title: 'La session côté serveur',
      badge: 'CONCEPT',
      body: [
        'À la connexion, le serveur crée une session (`utilisateur 42, rôle client`) dans un magasin, et envoie au navigateur un identifiant aléatoire dans un cookie.',
        'À chaque requête, le serveur relit la session. Simple et **révocable à tout moment** : supprimer la session déconnecte aussitôt. Mais avec 20 services, chacun doit relire le magasin à chaque requête : il devient un point chaud.',
      ],
      show: withSessions,
      states: { sessions: { badge: '1 lecture par requête', status: 'warn' } },
      packets: [login(0), ...sessionReq(1.6)],
    },
    {
      short: 'JWT',
      title: 'Le jeton signé (JWT)',
      badge: 'À RETENIR',
      body: [
        'Un **JWT** contient l’identité et une date d’expiration, **signés** par le service d’authentification : `en-tête.contenu.signature`. Tout service qui connaît la clé publique vérifie la signature **sur place**, sans appel réseau.',
        'Le contenu est encodé, **pas chiffré** : n’importe qui peut le lire. On n’y met donc rien de secret.',
      ],
      show: front,
      labels: [{ id: 'l-jwt', node: 'api', text: '{ "sub": "42", "role": "client", "exp": 1767225600 }', tone: 'code', dx: 150, dy: -115 }],
      states: { api: { badge: 'signature vérifiée sur place', status: 'ok' } },
      packets: jwtReq(0),
      metrics: [
        { label: 'Session en base', value: 12, unit: 'ms', tone: 'warn' },
        { label: 'JWT', value: 0.1, unit: 'ms', decimals: 1, tone: 'success' },
      ],
    },
    {
      short: 'Révoquer',
      title: 'On ne peut pas « effacer » un JWT',
      badge: 'PROBLÈME',
      body: [
        'Un jeton est volé. Le client se déconnecte… mais le JWT reste **valable jusqu’à son expiration** : les services le vérifient seuls, sans demander à personne.',
        'Avec une expiration à 30 jours, le voleur a 30 jours. On pourrait tenir une liste de jetons révoqués, mais il faudrait la consulter à chaque requête : on retrouve le point chaud des sessions.',
      ],
      show: withAttacker,
      states: { auth: { badge: 'jeton révoqué', status: 'ok' }, attacker: { badge: 'valable 30 jours', status: 'hot' } },
      packets: [thief(0, true), thief(1.2, true)],
    },
    {
      short: 'Renouveler',
      title: 'Jeton court, renouvellement révocable',
      badge: 'À RETENIR',
      body: [
        'Le **jeton d’accès** ne vit que **15 minutes**. Pour en obtenir un nouveau, le client présente un **jeton de renouvellement** (refresh token), gardé et vérifié par le service d’authentification seulement.',
        'Révoquer, c’est refuser le renouvellement : le voleur est bloqué en 15 minutes au plus. Et à chaque renouvellement, on remplace le jeton de renouvellement : si un ancien est réutilisé, c’est un vol, on coupe tout.',
      ],
      show: withAttacker,
      states: { auth: { badge: 'renouvellement refusé', status: 'ok' }, attacker: { badge: 'expiré après 15 min', status: 'ok' } },
      packets: [...jwtReq(0), { path: ['client', 'auth', 'client'], kind: 'hs', delay: 1.4, dur: 1.4 }, thief(0.8, false)],
    },
    {
      short: 'Navigateur',
      title: 'Où garder le jeton',
      badge: 'ASTUCE',
      body: [
        'Dans `localStorage`, tout script de la page peut le lire : une seule faille **XSS** (un script injecté) et il part chez l’attaquant.',
        'Dans un cookie **HttpOnly** (illisible en JavaScript), **Secure** (HTTPS seulement) et **SameSite** (pas envoyé depuis un autre site, contre le CSRF). Sur mobile, on utilise le trousseau sécurisé du système.',
      ],
      show: withAttacker,
      labels: [{ id: 'l-cookie', node: 'client', text: 'Set-Cookie: at=…; HttpOnly; Secure; SameSite=Lax', tone: 'code', dx: 0, dy: -105 }],
      packets: [...jwtReq(0), thief(1, false)],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Une question de sécurité.'],
      show: withAttacker,
      quiz: {
        question: 'Un administrateur est rétrogradé en simple utilisateur. Avec des JWT d’accès de 15 minutes, que se passe-t-il ?',
        choices: [
          'Il perd ses droits immédiatement partout',
          'Il garde ses droits d’administrateur jusqu’à 15 minutes, le temps que son jeton expire',
          'Il garde ses droits pour toujours',
          'Son compte est supprimé',
        ],
        answer: 1,
        explanation:
          'Le rôle est écrit dans le jeton, vérifié sans appel central : il reste valable jusqu’à expiration. Au renouvellement suivant, le nouveau jeton portera le nouveau rôle. Pour les actions sensibles, on peut revérifier les droits en direct.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : rester connecté sans risque',
      badge: 'EXERCICE',
      body: [],
      sandbox: tokensSim,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['L’essentiel sur l’authentification.'],
      cheatsheet: {
        title: 'Sessions et jetons',
        sections: [
          {
            heading: 'Sessions',
            items: ['Identifiant aléatoire, données côté serveur.', 'Révocation immédiate.', 'Magasin partagé (Redis) consulté à chaque requête.'],
          },
          {
            heading: 'JWT',
            items: ['Identité + expiration, signées.', 'Vérification locale, sans appel.', 'Lisible par tous : rien de secret dedans.'],
          },
          {
            heading: 'Durée de vie',
            items: ['Accès court (5 à 15 min).', 'Renouvellement révocable, remplacé à chaque usage.', 'Réutilisation d’un ancien = vol.'],
          },
          {
            heading: 'Navigateur',
            items: ['Cookie **HttpOnly, Secure, SameSite**.', 'Pas de localStorage (XSS).', 'Mobile : trousseau du système.'],
          },
        ],
        questions: [
          {
            q: 'Sessions ou JWT ?',
            a: 'Les sessions sont simples et révocables, mais demandent un magasin partagé consulté à chaque requête. Les JWT se vérifient localement, idéal entre services, mais ne se révoquent pas : on les garde courts, avec un jeton de renouvellement révocable.',
          },
          {
            q: 'Comment déconnecter un utilisateur de partout ?',
            a: 'Je révoque ses jetons de renouvellement côté authentification : il ne peut plus obtenir de nouveau jeton d’accès, et l’actuel expire en quelques minutes. Si l’immédiateté est indispensable, une courte liste de révocation en mémoire, consultée pour les actions sensibles.',
          },
        ],
      },
    },
  ],
}

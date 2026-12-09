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
  chapter: 'Architecture & sécurité',
  chapterIndex: 5,
  title: 'Sessions et tokens',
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
    { text: 'Les signed tokens (JWT)', atStep: 3 },
    { text: 'Access token court et refresh token', atStep: 5 },
    { text: 'Où garder le token dans le navigateur', atStep: 6 },
  ],
  steps: [
    {
      short: 'Sans mémoire',
      title: 'HTTP ne se souvient de rien',
      badge: 'CONCEPT',
      body: [
        'Chaque requête HTTP arrive seule : le serveur ne sait pas qu’elle vient de la même personne que la précédente. Après la connexion, le navigateur doit donc présenter **une preuve** à chaque requête.',
        'Deux grandes familles : un **session ID** (identifiant de session), qui renvoie à des données gardées par le serveur, ou un **signed token** (jeton signé), qui contient lui-même l’identité.',
      ],
      show: front,
      packets: [login(0), ...jwtReq(1.8)],
    },
    {
      short: 'Sessions',
      title: 'La session côté serveur',
      badge: 'CONCEPT',
      body: [
        'À la connexion, le serveur crée une session (`utilisateur 42, rôle client`) dans un **session store** (magasin de sessions), et envoie au navigateur un identifiant aléatoire dans un cookie.',
        'À chaque requête, le serveur relit la session. Simple et **révocable à tout moment** : supprimer la session déconnecte aussitôt. Mais avec 20 services, chacun doit relire le session store à chaque requête : il devient un **hotspot** (point chaud).',
      ],
      show: withSessions,
      states: { sessions: { badge: '1 lecture par requête', status: 'warn' } },
      packets: [login(0), ...sessionReq(1.6)],
    },
    {
      short: 'JWT',
      title: 'Le signed token (JWT)',
      badge: 'À RETENIR',
      body: [
        'Un **JWT** contient l’identité et une date d’expiration, **signés** par l’**auth service** (service d’authentification) : `en-tête.contenu.signature`. Avec une **asymmetric signature** (signature asymétrique : RS256, ES256…), tout service qui connaît la **public key** (clé publique) vérifie la signature **sur place**, sans appel réseau.',
        'Le contenu est encodé, **pas chiffré** : n’importe qui peut le lire. On n’y met donc rien de secret.',
      ],
      show: front,
      labels: [{ id: 'l-jwt', node: 'api', text: '{ "sub": "42", "role": "client", "exp": 1767225600 }', tone: 'code', dx: 150, dy: -115 }],
      states: { api: { badge: 'signature vérifiée sur place', status: 'ok' } },
      packets: jwtReq(0),
    },
    {
      short: 'Révoquer',
      title: 'On ne peut pas « effacer » un JWT',
      badge: 'PROBLÈME',
      body: [
        'Un token est volé. Le client se déconnecte… mais le JWT reste **valable jusqu’à son expiration** : les services le vérifient seuls, sans demander à personne.',
        'Avec une expiration à 30 jours, le voleur a 30 jours. On pourrait tenir une **revocation list** (liste de révocation), mais il faudrait la consulter à chaque requête : on retrouve le hotspot des sessions.',
      ],
      show: withAttacker,
      states: { auth: { badge: 'token révoqué', status: 'ok' }, attacker: { badge: 'valable 30 jours', status: 'hot' } },
      packets: [thief(0, true), thief(1.2, true)],
    },
    {
      short: 'Renouveler',
      title: 'Access token court, refresh token révocable',
      badge: 'À RETENIR',
      body: [
        'L’**access token** (jeton d’accès) ne vit que quelques minutes, par exemple **15 minutes**. Pour en obtenir un nouveau, le client présente un **refresh token** (jeton de renouvellement), gardé et vérifié par l’auth service seulement.',
        'Révoquer, c’est refuser le renouvellement : le voleur est bloqué en 15 minutes au plus. Et à chaque renouvellement, on remplace le refresh token (la **refresh token rotation**) : si un ancien est réutilisé, c’est le signe d’un vol, on révoque le token actif.',
      ],
      show: withAttacker,
      states: { auth: { badge: 'renouvellement refusé', status: 'ok' }, attacker: { badge: 'expiré après 15 min', status: 'ok' } },
      packets: [...jwtReq(0), { path: ['client', 'auth', 'client'], kind: 'hs', delay: 1.4, dur: 1.4 }, thief(0.8, false)],
    },
    {
      short: 'Navigateur',
      title: 'Où garder le token',
      badge: 'ASTUCE',
      body: [
        'Dans `localStorage`, tout script de la page peut le lire : une seule faille **XSS** (un script injecté) et il part chez l’attaquant.',
        'Dans un cookie **HttpOnly** (illisible en JavaScript), **Secure** (HTTPS seulement) et **SameSite** (pas envoyé, ou seulement sur une navigation simple, quand la requête vient d’un autre site : contre le CSRF). Sur mobile, on utilise le **keychain** (trousseau sécurisé) du système.',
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
          'Il garde ses droits d’administrateur jusqu’à 15 minutes, le temps que son token expire',
          'Il garde ses droits pour toujours',
          'Son compte est supprimé',
        ],
        answer: 1,
        explanation:
          'Le rôle est écrit dans le token, vérifié sans appel central : il reste valable jusqu’à expiration. Au renouvellement suivant, le nouveau token portera le nouveau rôle. Pour les actions sensibles, on peut revérifier les droits en direct.',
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
        title: 'Sessions et tokens (jetons)',
        sections: [
          {
            heading: 'Sessions',
            items: ['**Session ID** (identifiant de session) aléatoire, données côté serveur.', 'Révocation immédiate.', '**Session store** (magasin de sessions) partagé (Redis), consulté à chaque requête.'],
          },
          {
            heading: 'JWT',
            items: ['Identité + expiration, signées.', 'Vérification locale, sans appel.', 'Lisible par tous : rien de secret dedans.'],
          },
          {
            heading: 'Durée de vie',
            items: ['**Access token** (jeton d’accès) court : quelques minutes.', '**Refresh token** (jeton de renouvellement) révocable, remplacé à chaque usage.', 'Réutilisation d’un ancien = vol : on révoque.'],
          },
          {
            heading: 'Navigateur',
            items: ['Cookie **HttpOnly, Secure, SameSite**.', 'Pas de localStorage (XSS).', 'Mobile : keychain (trousseau) du système.'],
          },
        ],
        questions: [
          {
            q: 'Sessions ou JWT ?',
            a: 'Les sessions sont simples et révocables, mais demandent un session store partagé consulté à chaque requête. Les JWT se vérifient localement, idéal entre services, mais ne se révoquent pas : on les garde courts, avec un refresh token révocable.',
          },
          {
            q: 'Comment déconnecter un utilisateur de partout ?',
            a: 'Je révoque ses refresh tokens côté auth service : il ne peut plus obtenir de nouvel access token, et l’actuel expire en quelques minutes. Si l’immédiateté est indispensable, une courte revocation list en mémoire, consultée pour les actions sensibles.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : une session, puis un JWT signé à la main',
      badge: 'PRATIQUE',
      body: ['Tu crées une session dans Redis et tu la révoques, puis tu fabriques un JWT RS256 avec `openssl`, tu le lis, tu le vérifies et tu essaies de le falsifier.'],
      practice: {
        goal: 'Voir la différence entre les deux familles : une session disparaît dès qu’on la supprime ; un JWT se lit sans clé, se vérifie avec la seule public key, refuse toute modification… et reste valable après la « déconnexion ».',
        needs: ['labo', 'openssl'],
        minutes: 20,
        steps: [
          {
            text: 'Démarre le labo. Le session store sera le Redis du labo.',
            code: 'cd lab\ndocker compose up -d --build --wait',
          },
          {
            text: 'Connexion : tire un session ID aléatoire et range la session dans Redis pour 30 minutes. Chaque requête relirait cette clé. Puis déconnecte l’utilisateur en supprimant la session, et relis-la.',
            code: `SID=$(openssl rand -hex 16); echo $SID
docker compose exec cache redis-cli SET session:$SID '{"user":42,"role":"client"}' EX 1800
docker compose exec cache redis-cli GET session:$SID
docker compose exec cache redis-cli DEL session:$SID
docker compose exec cache redis-cli GET session:$SID`,
          },
          {
            text: 'Passe aux tokens, dans un dossier de travail. L’auth service génère sa paire de clés : la clé privée signe, la public key vérifie.',
            code: 'mkdir -p /tmp/jwt && cd /tmp/jwt\nopenssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:2048 -out auth.key\nopenssl pkey -in auth.key -pubout -out auth.pub',
          },
          {
            text: 'Fabrique un access token de 15 minutes : en-tête et contenu encodés en base64url, puis signature RS256 de `en-tête.contenu`.',
            code: `b64url() { openssl base64 -A | tr '+/' '-_' | tr -d '='; }
HEADER=$(printf '{"alg":"RS256","typ":"JWT"}' | b64url)
PAYLOAD=$(printf '{"sub":"42","role":"client","exp":%s}' $(( $(date +%s) + 900 )) | b64url)
printf '%s.%s' "$HEADER" "$PAYLOAD" | openssl dgst -sha256 -sign auth.key -out sig.bin
TOKEN="$HEADER.$PAYLOAD.$(b64url < sig.bin)"; echo $TOKEN`,
          },
          {
            text: 'Lis le contenu du token sans aucune clé : il est encodé, pas chiffré.',
            code: "echo $TOKEN | cut -d. -f2 | tr '_-' '/+' | openssl base64 -d -A; echo",
          },
          {
            text: 'Un service vérifie la signature sur place, avec la seule public key. Puis l’attaquant remplace `client` par `admin` dans le contenu et garde la signature.',
            code: `printf '%s.%s' "$HEADER" "$PAYLOAD" | openssl dgst -sha256 -verify auth.pub -signature sig.bin
FAUX=$(printf '{"sub":"42","role":"admin","exp":%s}' $(( $(date +%s) + 900 )) | b64url)
printf '%s.%s' "$HEADER" "$FAUX" | openssl dgst -sha256 -verify auth.pub -signature sig.bin`,
          },
          {
            text: 'L’utilisateur se « déconnecte ». Il n’y a rien à supprimer côté serveur : revérifie le token d’origine.',
            code: `printf '%s.%s' "$HEADER" "$PAYLOAD" | openssl dgst -sha256 -verify auth.pub -signature sig.bin`,
          },
        ],
        check: [
          'Le premier `GET` rend `{"user":42,"role":"client"}`, `DEL` répond `1`, et le second `GET` ne rend plus rien (`(nil)`) : la session est révoquée sur-le-champ.',
          'Le token commence par `eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.` et son contenu se lit en clair : `{"sub":"42","role":"client","exp":…}`.',
          'La vérification du vrai token affiche `Verified OK` ; celle du token falsifié, `Verification failure` (avec OpenSSL, après quelques lignes d’erreur) ou `Verification Failure` (avec LibreSSL, celui de macOS).',
          'Après la « déconnexion », le token d’origine affiche toujours `Verified OK` : il reste utilisable jusqu’à son `exp`, 15 minutes plus tard.',
        ],
        more: [
          'Colle ton token dans le débogueur de jwt.io avec le contenu de `auth.pub` : que dit-il de la signature ?',
          'Écris la vérification de `exp` : compare le nombre lu dans le contenu à `date +%s`.',
        ],
      },
    },
  ],
}

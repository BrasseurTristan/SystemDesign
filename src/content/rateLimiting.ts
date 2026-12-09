import { Bot, Database, Gauge, Laptop, Server } from 'lucide-react'
import type { Lesson } from '../lesson/types'
import type { PacketSpec } from '../iso/types'
import { rateLimit } from './sims/rateLimit'

const direct = ['users', 'bot', 'api', 'e-users-api', 'e-bot-api', 'l-users']
const limited = ['users', 'bot', 'api', 'gate', 'e-users-gate', 'e-bot-gate', 'e-gate-api', 'l-users']
const shared = [...limited, 'redis', 'e-gate-redis']

const flood = (via: string[], n: number, gap: number, blocked: boolean, start = 0): PacketSpec[] =>
  Array.from({ length: n }, (_, i) => ({
    path: ['bot', ...via, 'api'],
    kind: blocked && i % 5 ? ('err' as const) : ('req' as const),
    delay: start + i * gap,
    dur: 1.2,
    stopAt: blocked && i % 5 ? 0.5 : undefined,
  }))

export const rateLimiting: Lesson = {
  id: 'rate-limiting',
  chapter: 'Async & fiabilité',
  chapterIndex: 4,
  title: 'Le rate limiting',
  summary: 'Protéger un service des clients trop gourmands, sans punir ceux qui se comportent bien.',
  minutes: 12,
  level: 'Intermédiaire',
  scene: {
    nodes: [
      { id: 'users', shape: 'laptop', at: [-7, 6] },
      { id: 'bot', shape: 'block', at: [-7, -2], icon: Bot, title: 'Script', size: 1, height: 0.9 },
      { id: 'gate', shape: 'block', at: [-1, 2], icon: Gauge, title: 'Rate limiter (limiteur)', size: 1, height: 1 },
      { id: 'api', shape: 'block', at: [5, 2], icon: Server, title: 'API', subtitle: '500 req/s', height: 1.5 },
      { id: 'redis', shape: 'cylinder', at: [-1, -5], icon: Database, title: 'Redis', subtitle: 'compteurs' },
    ],
    edges: [
      { id: 'e-users-api', from: 'users', to: 'api', via: [[-1, 6], [-1, 2]] },
      { id: 'e-bot-api', from: 'bot', to: 'api', via: [[-1, -2], [-1, 2]] },
      { id: 'e-users-gate', from: 'users', to: 'gate', via: [[-1, 6]], arrow: 'both' },
      { id: 'e-bot-gate', from: 'bot', to: 'gate', via: [[-1, -2]], arrow: 'both' },
      { id: 'e-gate-api', from: 'gate', to: 'api', arrow: 'both' },
      { id: 'e-gate-redis', from: 'gate', to: 'redis', style: 'dashed', arrow: 'both' },
    ],
    labels: [{ id: 'l-users', node: 'users', text: 'clients normaux', icon: Laptop, dy: 92 }],
  },
  objectives: [
    { text: 'Pourquoi limiter, et répondre 429', atStep: 2 },
    { text: 'Fixed window, sliding window, token bucket', atStep: 5 },
    { text: 'Limiter par client, et partager les compteurs', atStep: 7 },
    { text: 'Ce que doit faire le client', atStep: 8 },
  ],
  steps: [
    {
      short: 'Emballement',
      title: 'Un seul client peut tout faire tomber',
      badge: 'PROBLÈME',
      body: [
        'Le script d’un partenaire part en boucle et envoie **1 000 requêtes par seconde**. L’API en encaisse 500.',
        'Elle sature, ralentit, puis échoue… **pour tout le monde**. Les clients normaux paient pour un seul fautif.',
      ],
      show: direct,
      states: { api: { status: 'hot', badge: '260 %' } },
      packets: [
        ...Array.from({ length: 12 }, (_, i) => ({ path: ['bot', 'api'], kind: 'req' as const, delay: i * 0.18, dur: 1.2 })),
        { path: ['users', 'api', 'users'], kind: 'req', returnKind: 'err', delay: 0.6, dur: 2.2 },
      ],
      metrics: [{ label: 'Charge API', value: 260, unit: '%', tone: 'danger' }],
    },
    {
      short: '429',
      title: 'Un rate limiter devant l’API',
      badge: 'CONCEPT',
      body: [
        'On fait du **rate limiting** (limitation de débit) : on place un **rate limiter** (limiteur), souvent dans l’**API gateway** (passerelle d’API), qui compte les requêtes de chaque client. Au-delà de son quota, il répond tout de suite **`429 Too Many Requests`**, sans déranger l’API.',
        'La réponse peut indiquer quand réessayer (`Retry-After: 2`, prévu par la RFC 6585) et souvent le quota restant (`x-ratelimit-remaining` chez GitHub, par exemple).',
      ],
      show: limited,
      states: { gate: { badge: '429', status: 'warn' }, api: { load: 0.5 } },
      labels: [{ id: 'l-429', node: 'gate', text: '429 · Retry-After: 2', tone: 'code', dy: 90 }],
      packets: [...flood(['gate'], 10, 0.2, true), { path: ['users', 'gate', 'api', 'gate', 'users'], kind: 'req', returnKind: 'res', delay: 0.5, dur: 2.4 }],
    },
    {
      short: 'Fixed window',
      title: 'Fixed window : un compteur par minute',
      badge: 'CONCEPT',
      body: [
        'Le plus simple, la **fixed window** (fenêtre fixe) : un compteur par client et par minute (`user_42:14h05`), remis à zéro à chaque nouvelle minute. Au-delà de 100, on refuse.',
        'Défaut : un client peut envoyer 100 requêtes à 14 h 05 min 59 s, puis 100 autres à 14 h 06 min 00 s. **200 requêtes en deux secondes**, en respectant la règle.',
      ],
      show: limited,
      labels: [{ id: 'l-window', node: 'gate', text: 'user_42:14h05 → 100', tone: 'code', dy: 90 }],
      packets: flood(['gate'], 8, 0.15, false),
    },
    {
      short: 'Sliding window',
      title: 'Sliding window',
      badge: 'CONCEPT',
      body: [
        'La **sliding window** (fenêtre glissante) regarde toujours **les 60 dernières secondes**, quelle que soit l’heure. Plus de double rafale à la frontière.',
        'Version exacte : garder l’horodatage de chaque requête (coûteux). Version courante : pondérer le compteur de la minute précédente selon le temps écoulé. C’est très proche, avec deux nombres par client : Cloudflare n’y mesure que 0,003 % de décisions erronées.',
      ],
      show: limited,
      labels: [{ id: 'l-slide', node: 'gate', text: '60 dernières secondes', tone: 'code', dy: 90 }],
      packets: flood(['gate'], 8, 0.25, true),
    },
    {
      short: 'Token bucket',
      title: 'Le token bucket',
      badge: 'À RETENIR',
      body: [
        'Avec le **token bucket** (seau à jetons), chaque client a un seau de jetons (capacité 20), rempli au rythme de **10 par seconde**. Une requête consomme un jeton ; seau vide, `429`.',
        'Le débit moyen est borné à 10/s, mais un client calme accumule des jetons et peut faire une **rafale** de 20 : le chargement d’une page, qui envoie 15 requêtes d’un coup, passe sans problème.',
        'C’est un algorithme très répandu, utilisé notamment par AWS API Gateway et Stripe. Son cousin, le **leaky bucket** (seau qui fuit), lisse au contraire le débit en sortie.',
      ],
      show: limited,
      states: { gate: { badge: 'bucket 20 · +10/s', status: 'ok' } },
      packets: [
        ...Array.from({ length: 6 }, (_, i) => ({ path: ['users', 'gate', 'api'], kind: 'req' as const, delay: i * 0.12, dur: 1.4 })),
        ...flood(['gate'], 8, 0.25, true, 1.2),
      ],
    },
    {
      short: 'Par qui',
      title: 'Limiter par qui, et à combien ?',
      badge: 'CONCEPT',
      body: [
        'On limite par **clé d’API** ou par **utilisateur** quand on sait qui appelle, par **adresse IP** sinon (attention aux bureaux et réseaux mobiles qui partagent une IP).',
        'Les quotas varient : plus généreux pour un client payant, plus stricts sur les opérations chères (`POST /export`) ou sensibles (connexion, pour freiner les essais de mots de passe).',
        'On garde en plus une **limite globale** de sécurité, pour que l’ensemble ne dépasse jamais la capacité.',
      ],
      show: limited,
      labels: [
        { id: 'l-free', node: 'users', text: 'gratuit : 10/s', tone: 'code', dx: 0, dy: -100 },
        { id: 'l-login', node: 'gate', text: 'POST /login : 5/min par IP', tone: 'code', dy: 90 },
      ],
      packets: [{ path: ['users', 'gate', 'api'], kind: 'req', delay: 0, dur: 1.4 }, ...flood(['gate'], 4, 0.4, true, 0.4)],
    },
    {
      short: 'Partagé',
      title: 'Plusieurs rate limiters, un seul compteur',
      badge: 'CONCEPT',
      body: [
        'En production, il y a **plusieurs instances** du rate limiter derrière le load balancer. Si chacune compte de son côté, un client réparti sur 5 instances obtient 5 fois son quota.',
        'On partage donc les compteurs dans un stockage rapide comme **Redis** : un `INCR` atomique avec une expiration, ou un petit script pour le token bucket.',
        'Pour éviter un aller-retour Redis à chaque requête, certains comptent localement et synchronisent régulièrement : un peu moins précis, beaucoup plus rapide.',
      ],
      show: shared,
      labels: [{ id: 'l-incr', node: 'redis', text: 'INCR user_42 · EXPIRE 60', tone: 'code', dx: 0, dy: 95 }],
      packets: [
        { path: ['users', 'gate'], kind: 'req', delay: 0, dur: 0.8 },
        { path: ['gate', 'redis', 'gate'], kind: 'hs', delay: 0.8, dur: 1 },
        { path: ['gate', 'api'], kind: 'req', delay: 1.8, dur: 0.8 },
      ],
    },
    {
      short: 'Client',
      title: 'Ce que doit faire le client',
      badge: 'ASTUCE',
      body: [
        'Un client bien élevé qui reçoit `429` **attend** le délai de `Retry-After`, puis fait un **retry** (nouvelle tentative) avec un **exponential backoff** (attente exponentielle : 1 s, 2 s, 4 s…) et un peu de hasard, le **jitter** (gigue).',
        'Sans jitter, mille clients refusés au même instant reviennent au même instant, et le pic recommence.',
      ],
      show: limited,
      packets: [
        { path: ['users', 'gate', 'users'], kind: 'err', delay: 0, dur: 1.4 },
        { path: ['users', 'gate', 'api'], kind: 'req', delay: 2.4, dur: 1.4 },
      ],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Un choix d’algorithme.'],
      show: limited,
      quiz: {
        question: 'Une application mobile envoie **12 requêtes d’un coup** à l’ouverture, puis presque rien. Tu veux bloquer les abus à **5 req/s en moyenne** sans gêner l’ouverture. Quel rate limiter ?',
        choices: [
          'Fixed window de 5 requêtes par seconde',
          'Token bucket : capacité 15, recharge de 5 par seconde',
          'Limite globale de 5 req/s pour toute l’API',
          'Bloquer l’IP après 12 requêtes',
        ],
        answer: 1,
        explanation:
          'Le token bucket borne le débit moyen à 5/s tout en laissant passer une rafale de 15 : l’ouverture de l’app passe, une boucle infinie est vite ramenée à 5/s. La fixed window refuserait 7 des 12 requêtes d’ouverture.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : le script qui s’emballe',
      badge: 'EXERCICE',
      body: [],
      sandbox: rateLimit,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['« Conçois un rate limiter » est une question d’entretien classique.'],
      cheatsheet: {
        title: 'Le rate limiting',
        sections: [
          {
            heading: 'Algorithmes',
            items: [
              '**Fixed window** (fenêtre fixe) : simple, double rafale à la frontière.',
              '**Sliding window** (fenêtre glissante) : précise ; version pondérée à deux compteurs.',
              '**Token bucket** (seau à jetons) : débit moyen + rafales tolérées. Très répandu (AWS, Stripe).',
              '**Leaky bucket** (seau qui fuit) : lisse le débit de sortie (queue à vitesse constante).',
            ],
          },
          {
            heading: 'Où et par qui',
            items: [
              'Dans l’**API gateway** (passerelle d’API) ou un middleware, avant le travail coûteux.',
              'Par clé d’API / utilisateur, sinon par IP ; quotas par offre et par route.',
              'Plus une **limite globale** de protection.',
            ],
          },
          {
            heading: 'Distribué',
            items: [
              'Compteurs partagés dans **Redis** (opérations atomiques, expiration).',
              'Ou compteurs locaux synchronisés : approximatif mais rapide.',
              'Si Redis tombe : laisser passer (disponibilité) ou refuser (protection) — à décider.',
            ],
          },
          {
            heading: 'Réponse',
            items: [
              '`429 Too Many Requests` + `Retry-After` quand un client dépasse son quota ; `503` quand c’est le serveur qui sature.',
              'En-têtes de quota : `x-ratelimit-*` (usage courant), `RateLimit` (brouillon IETF).',
              'Clients : **exponential backoff** (attente exponentielle) + **jitter** (gigue).',
            ],
          },
        ],
        questions: [
          {
            q: 'Conçois un rate limiter pour une API utilisée par des millions de clients.',
            a: 'Un middleware dans l’API gateway identifie le client (clé d’API), lit ses règles (en cache), puis applique un token bucket stocké dans Redis via un script atomique (jetons restants, date de dernière recharge). Réponse 429 + Retry-After au-delà. Redis répliqué et shardé par clé client ; en cas de panne de Redis, on laisse passer avec une limite locale grossière.',
          },
          {
            q: 'Rate limiting ou load shedding ?',
            a: 'Le rate limiting applique un quota par client, même si le serveur a de la marge. Le load shedding rejette du trafic quand le serveur lui-même est saturé, en priorisant les requêtes importantes. On utilise souvent les deux.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : freiner un script trop bavard',
      badge: 'PRATIQUE',
      body: ['Tu lâches un script à 20 requêtes par seconde sur l’API du labo, puis tu le freines avec un token bucket partagé dans Redis.'],
      practice: {
        goal: 'Voir un client gourmand passer à 100 % sans rate limiter, puis être ramené à environ 5 requêtes par seconde après une rafale de 10, pendant qu’un autre client passe sans gêne.',
        needs: ['labo', 'k6'],
        minutes: 20,
        steps: [
          { text: 'Démarre le labo.', code: 'cd lab\ndocker compose up -d --build --wait' },
          {
            text: 'Sans rate limiter : k6 joue le script du partenaire (client `bot`) et envoie 20 requêtes par seconde pendant 10 s. Regarde la ligne `checks_succeeded`.',
            code: 'docker compose run --rm -e TARGET=/items/1 -e RATE=20 -e DURATION=10s -e CLIENT=bot k6 run /scripts/load.js',
          },
          {
            text: 'Active le **token bucket** de l’API : 5 jetons par seconde et par client, un seau de 10. Le client est reconnu par l’en-tête `X-Client-Id`.',
            code: 'RATE_LIMIT=5 RATE_BURST=10 docker compose up -d --wait api',
          },
          {
            text: 'Envoie 14 requêtes d’affilée en tant que `bot`. Chaque ligne affiche le statut et l’instance qui a répondu : les trois instances se relaient, mais le compteur est le même, car il vit dans Redis.',
            code: 'for i in $(seq 1 14); do curl -s -o /dev/null -w "%{http_code} %header{x-instance}\\n" -H "X-Client-Id: bot" "localhost:8089/items/1"; done',
          },
          {
            text: 'Tout de suite après, regarde la réponse refusée en entier, puis fais une requête en tant qu’un autre client, `alice`.',
            code: 'curl -si -H "X-Client-Id: bot" "localhost:8089/items/1" | grep -iE "^HTTP|retry-after"\ncurl -s -o /dev/null -w "%{http_code}\\n" -H "X-Client-Id: alice" "localhost:8089/items/1"',
          },
          {
            text: 'Ouvre le seau de `bot` dans Redis : le nombre de jetons restants et la date de la dernière recharge, en millisecondes.',
            code: 'docker compose exec cache redis-cli HGETALL rl:bot',
          },
          {
            text: 'Relance le même test k6 qu’à l’étape 2, puis remets l’API à ses réglages par défaut.',
            code: 'docker compose run --rm -e TARGET=/items/1 -e RATE=20 -e DURATION=10s -e CLIENT=bot k6 run /scripts/load.js\ndocker compose up -d --wait api',
          },
        ],
        check: [
          'Sans rate limiter, `checks_succeeded` affiche **100 %** (environ 200 requêtes sur 200).',
          'Dans la boucle, les **10 à 12 premières** requêtes répondent `200`, puis viennent des `429`, quelle que soit l’instance.',
          'La réponse refusée porte `HTTP/1.1 429 Too Many Requests` et `Retry-After: 1`, alors que `alice` obtient `200`.',
          'Avec le rate limiter, k6 n’obtient plus qu’**environ 28 %** de succès (une soixantaine de requêtes sur 200) : la rafale de 10, puis 5 par seconde.',
        ],
        more: [
          'Relance avec `RATE_BURST=30` : combien de requêtes de la boucle passent avant le premier `429` ?',
          'Lance deux k6 en même temps, l’un avec `CLIENT=bot` et `RATE=20`, l’autre avec `CLIENT=alice` et `RATE=3` : le client calme garde-t-il 100 % de succès ?',
        ],
      },
    },
  ],
}

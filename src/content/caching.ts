import { Database, Laptop, Server, Zap } from 'lucide-react'
import type { Lesson } from '../lesson/types'
import type { PacketSpec } from '../iso/types'
import { cacheRush } from './sims/cacheRush'

const noCache = ['users', 'app', 'db', 'e-users-app', 'e-app-db', 'l-users', 'l-db']
const withCache = [...noCache, 'cache', 'e-app-cache', 'l-cache']

function dbReads(n: number, gap: number, start = 0): PacketSpec[] {
  return Array.from({ length: n }, (_, i) => ({
    path: ['users', 'app', 'db', 'app', 'users'],
    kind: 'req' as const,
    returnKind: 'res' as const,
    delay: start + i * gap,
    dur: 2.6,
  }))
}

function hits(n: number, gap: number, start = 0): PacketSpec[] {
  return Array.from({ length: n }, (_, i) => ({
    path: ['users', 'app', 'cache', 'app', 'users'],
    kind: 'req' as const,
    returnKind: 'hit' as const,
    delay: start + i * gap,
    dur: 2.2,
  }))
}

const missThenFill = (start: number): PacketSpec[] => [
  { path: ['users', 'app'], kind: 'req', delay: start, dur: 0.6 },
  { path: ['app', 'cache', 'app'], kind: 'hs', delay: start + 0.65, dur: 1 },
  { path: ['app', 'db', 'app'], kind: 'req', returnKind: 'res', delay: start + 1.7, dur: 1.2 },
  { path: ['app', 'cache'], kind: 'res', delay: start + 2.95, dur: 0.5 },
  { path: ['app', 'users'], kind: 'res', delay: start + 2.95, dur: 0.6 },
]

export const caching: Lesson = {
  id: 'cache',
  chapter: 'Scaling',
  chapterIndex: 2,
  title: 'Le cache',
  summary: 'Arrêter de noyer la base en se souvenant des réponses, sans servir de vieilles données.',
  minutes: 15,
  level: 'Intermédiaire',
  scene: {
    nodes: [
      { id: 'users', shape: 'laptop', at: [-6, 3] },
      { id: 'app', shape: 'block', at: [0, 3], color: 'sky', icon: Server, title: 'App' },
      { id: 'cache', shape: 'block', at: [0, -3.5], color: 'rose', icon: Zap, title: 'Cache', subtitle: 'Redis', size: 1.05, height: 1.2 },
      { id: 'db', shape: 'cylinder', at: [6.5, 3], color: 'lilac', icon: Database, title: 'Database (base)' },
    ],
    edges: [
      { id: 'e-users-app', from: 'users', to: 'app', arrow: 'both' },
      { id: 'e-app-cache', from: 'app', to: 'cache', arrow: 'both' },
      { id: 'e-app-db', from: 'app', to: 'db', arrow: 'both' },
      { id: 'e-cache-db', from: 'cache', to: 'db', via: [[6.5, -3.5]], style: 'dashed' },
    ],
    labels: [
      { id: 'l-users', node: 'users', text: 'clients', icon: Laptop, dy: 92 },
      { id: 'l-db', node: 'db', text: 'lent · ~20 ms', tone: 'default', dx: 0, dy: 95 },
      { id: 'l-cache', node: 'cache', text: 'mémoire · ~1 ms', dx: 155, dy: -10 },
    ],
  },
  objectives: [
    { text: 'Pourquoi une base de données sature sous les lectures', atStep: 2 },
    { text: 'Le pattern cache-aside : hit, miss, remplissage', atStep: 4 },
    { text: 'TTL, invalidation et données périmées', atStep: 6 },
    { text: 'LRU eviction et cache stampede', atStep: 8 },
    { text: 'Write-through, write-back, write-around', atStep: 9 },
  ],
  steps: [
    {
      short: 'Saturation',
      title: 'La base de données sature',
      badge: 'PROBLÈME',
      body: [
        'Une boutique en ligne : chaque affichage de fiche produit déclenche une requête SQL. Les soldes commencent, et la base reçoit **plus de lectures qu’elle n’en peut servir**.',
        'Les requêtes font la queue, la latence passe de 20 ms à **plus de 400 ms**, et tout le site ralentit, même les pages qui n’ont rien à voir.',
      ],
      show: noCache,
      states: { db: { status: 'hot', badge: '120 %' } },
      packets: dbReads(8, 0.35),
      metrics: [
        { label: 'Lectures', value: 600, unit: '/s' },
        { label: 'Charge base', value: 120, unit: '%', tone: 'danger' },
        { label: 'Latence', value: 420, unit: 'ms', tone: 'danger' },
      ],
    },
    {
      short: '80/20',
      title: 'Toujours les mêmes questions',
      badge: 'CONCEPT',
      body: [
        'En regardant les **logs** (journaux), on remarque que **20 % des produits reçoivent 80 % des lectures** : la promo du jour, les meilleures ventes.',
        'La base recalcule la même réponse des milliers de fois par minute. Et si on **gardait la réponse en mémoire** ?',
      ],
      show: noCache,
      labels: [{ id: 'l-pareto', node: 'app', text: '20 % des produits = 80 % des lectures', tone: 'note', dy: -100 }],
      states: { db: { status: 'hot', badge: '120 %' } },
      packets: dbReads(8, 0.35),
      metrics: [
        { label: 'Lectures', value: 600, unit: '/s' },
        { label: 'Produits distincts', value: 48, unit: '/ s' },
      ],
    },
    {
      short: 'Miss',
      title: 'Cache-aside : le premier passage (miss)',
      badge: 'CONCEPT',
      body: [
        'On place un **cache en mémoire** (Redis, Memcached) à côté de l’application. Avant d’interroger la base, l’app regarde dans le cache.',
        'Premier passage : la clé `product:42` n’y est pas. C’est un **miss**. L’app lit la base, puis **range la réponse** dans le cache avec une durée de vie.',
        'Ce schéma s’appelle **cache-aside** (ou lazy loading) : le cache ne se remplit qu’avec ce qui est réellement demandé.',
      ],
      show: withCache,
      labels: [{ id: 'l-miss', node: 'cache', text: 'MISS', tone: 'danger', dx: -110, dy: 20 }],
      packets: missThenFill(0),
      metrics: [
        { label: 'Latence (miss)', value: 23, unit: 'ms', tone: 'warn' },
        { label: 'Hit ratio', value: 0, unit: '%' },
      ],
    },
    {
      short: 'Hit',
      title: 'Les passages suivants (hit)',
      body: [
        'Requête suivante pour le même produit : la réponse est dans le cache. C’est un **hit**, servi en **~1 ms**, sans toucher la base.',
        'Avec 90 % de hits (un **hit ratio**, taux de hit, de 90 %), la base ne reçoit plus qu’une lecture sur dix. Sa charge passe de 120 % à **30 %**, et la latence moyenne tombe sous les 5 ms.',
      ],
      show: withCache,
      labels: [{ id: 'l-hit', node: 'cache', text: 'HIT · 1 ms', tone: 'success', dx: -120, dy: 20 }],
      states: { db: { status: 'ok', badge: '30 %' }, cache: { badge: '90 % hit', status: 'ok' } },
      packets: [...hits(8, 0.33), ...dbReads(1, 0, 1.2)],
      metrics: [
        { label: 'Hit ratio', value: 90, unit: '%', tone: 'success' },
        { label: 'Charge base', value: 30, unit: '%', tone: 'success' },
        { label: 'Latence moy.', value: 3, unit: 'ms', tone: 'success' },
      ],
    },
    {
      short: 'Périmé',
      title: 'Le prix a changé… pas dans le cache',
      badge: 'PROBLÈME',
      body: [
        'Le service marketing baisse le prix du produit 42 de 19 € à **15 €**. La base est à jour. Mais le cache garde l’ancienne réponse : les clients voient **19 €**.',
        'Le cache est une **copie** : elle peut être en retard sur l’original. Le **TTL** (durée de vie) borne ce retard : passé 10 minutes, l’entrée expire et sera relue.',
        'Mais 10 minutes de mauvais prix, sur un site marchand, c’est long.',
      ],
      show: withCache,
      labels: [
        { id: 'l-upd', node: 'db', text: 'UPDATE prix = 15 €', tone: 'code', dx: 20, dy: -105 },
        { id: 'l-stale', node: 'cache', text: 'product:42 → 19 € (périmé)', tone: 'danger', dx: 40, dy: -95 },
      ],
      packets: [
        { path: ['app', 'db'], kind: 'hs', delay: 0, dur: 0.8 },
        ...hits(5, 0.45, 1),
      ],
      states: { cache: { badge: 'TTL 10 min', status: 'warn' } },
      metrics: [
        { label: 'Hit ratio', value: 90, unit: '%', tone: 'success' },
        { label: 'Lectures périmées', value: 18, unit: '%', tone: 'danger' },
      ],
    },
    {
      short: 'Invalidation',
      title: 'Invalider à l’écriture',
      badge: 'ASTUCE',
      body: [
        'Règle simple : **à chaque écriture en base, on supprime la clé du cache** (`DEL product:42`). La lecture suivante sera un miss, et ira chercher le bon prix.',
        'Supprimer plutôt que mettre à jour : une suppression est **idempotente** (la rejouer ne casse rien), et on évite qu’une écriture lente n’écrase une valeur plus récente.',
        'On garde quand même un TTL : c’est un **filet de sécurité** si une invalidation se perd.',
      ],
      show: withCache,
      labels: [{ id: 'l-del', node: 'cache', text: 'DEL product:42', tone: 'code', dx: 40, dy: -95 }],
      packets: [
        { path: ['app', 'db'], kind: 'hs', delay: 0, dur: 0.8 },
        { path: ['app', 'cache'], kind: 'err', delay: 0.85, dur: 0.6 },
        ...missThenFill(1.8),
        ...hits(3, 0.45, 5.6),
      ],
      metrics: [
        { label: 'Hit ratio', value: 88, unit: '%', tone: 'success' },
        { label: 'Lectures périmées', value: 0, unit: '%', tone: 'success' },
      ],
    },
    {
      short: 'Eviction',
      title: 'Le cache est plein : l’eviction',
      badge: 'CONCEPT',
      body: [
        'La mémoire coûte cher : le cache ne peut pas tout garder. Quand il est plein, il doit **évincer** des entrées pour faire de la place : c’est l’**eviction** (éviction).',
        'Stratégie classique : **LRU** (Least Recently Used), on jette ce qui n’a pas été lu depuis le plus longtemps. Les produits populaires restent, les autres partent.',
        'Grâce au 80/20, un cache qui ne contient qu’**une petite partie des données** (les plus lues) peut absorber la majorité des lectures.',
      ],
      show: withCache,
      labels: [{ id: 'l-lru', node: 'cache', text: 'évince : product:7 (lu il y a 2 h)', tone: 'note', dx: 60, dy: -95 }],
      states: { cache: { badge: '4 Go / 4 Go', status: 'warn' } },
      packets: hits(6, 0.4),
    },
    {
      short: 'Stampede',
      title: 'Le cache stampede',
      badge: 'PROBLÈME',
      body: [
        'La clé de la page d’accueil expire. Au même instant, **500 requêtes** la demandent : 500 miss, et 500 requêtes identiques frappent la base en même temps : c’est le **cache stampede** (ruée sur le cache).',
        'Solutions : un **verrou** pour qu’une seule requête recalcule pendant que les autres attendent, des TTL avec un peu de **jitter** (hasard) pour éviter les expirations simultanées, et un **refresh-ahead** (rafraîchissement anticipé) avant expiration (à réserver aux clés qu’on sait chaudes : rafraîchir les mauvaises gaspille du travail).',
      ],
      show: withCache,
      states: { db: { status: 'hot', badge: '×500' } },
      packets: Array.from({ length: 10 }, (_, i) => ({
        path: ['app', 'db', 'app'],
        kind: 'req' as const,
        returnKind: 'res' as const,
        delay: i * 0.08,
        dur: 1.4,
      })),
      metrics: [
        { label: 'Requêtes identiques', value: 500, unit: '' },
        { label: 'Charge base', value: 340, unit: '%', tone: 'danger' },
      ],
    },
    {
      short: 'Écritures',
      title: 'Et les écritures ?',
      badge: 'CONCEPT',
      body: [
        '**Write-through** : on écrit dans le cache *et* la base, de façon synchrone. Le cache est toujours à jour, mais chaque écriture est un peu plus lente, et on remplit le cache de données qu’on ne relira peut-être jamais (d’où un TTL).',
        '**Write-back** : on écrit dans le cache, qui recopie en base plus tard. Très rapide, mais plus complexe, et on **perd des données** si le cache tombe avant la recopie.',
        '**Write-around** : on écrit en base uniquement (et on invalide). Idéal quand les données écrites sont rarement relues tout de suite.',
      ],
      show: [...withCache, 'e-cache-db'],
      packets: [
        { path: ['app', 'cache', 'db'], kind: 'req', delay: 0, dur: 1.6 },
        { path: ['app', 'cache', 'db'], kind: 'req', delay: 1.2, dur: 1.6 },
      ],
    },
    {
      short: 'Quiz',
      title: 'À vous de jouer',
      badge: 'QUIZ',
      body: ['Un cas classique en production.'],
      show: withCache,
      quiz: {
        question:
          'Votre cache sert **95 % des lectures**, mais des clients voient parfois un **stock faux pendant 10 minutes** après une vente. Que faites-vous en priorité ?',
        choices: [
          'Augmenter la taille du cache',
          'Supprimer (invalider) la clé du produit à chaque mise à jour du stock',
          'Passer le TTL à 1 heure pour avoir plus de hits',
          'Ajouter des replicas de la base',
        ],
        answer: 1,
        explanation:
          'Le problème n’est pas la capacité mais la **fraîcheur** : la valeur reste en cache jusqu’à l’expiration du TTL (10 min). En invalidant à l’écriture, la lecture suivante relit le vrai stock. Pour les données critiques (stock au moment du paiement), on lit même directement la base.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : la base des soldes',
      badge: 'EXERCICE',
      body: [],
      sandbox: cacheRush,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['Tout ce qu’il faut savoir dire sur le cache en entretien.'],
      cheatsheet: {
        title: 'Le cache',
        sections: [
          {
            heading: 'Patterns de lecture',
            items: [
              '**Cache-aside** : l’app lit le cache, sinon la base, puis remplit le cache. Le plus courant.',
              '**Read-through** : le cache lit lui-même la base en cas de miss.',
              '**Hit ratio** (taux de hit) : la métrique à surveiller (plus il est haut, moins la base travaille).',
            ],
          },
          {
            heading: 'Écritures',
            items: [
              '**Write-through** : cache + base en synchrone. Cohérent, écritures plus lentes, données jamais relues en cache.',
              '**Write-back** : cache d’abord, base plus tard. Rapide, risque de perte.',
              '**Write-around** : base seule + invalidation.',
            ],
          },
          {
            heading: 'Fraîcheur',
            items: [
              '**TTL** : borne le retard maximal. Court = frais mais moins de hits.',
              '**Invalider à l’écriture** (`DEL`) plutôt que mettre à jour.',
              'Attention aux **replicas** en retard (**replication lag**, retard de réplication) qui re-remplissent le cache avec une vieille valeur.',
            ],
          },
          {
            heading: 'Pièges',
            items: [
              '**Cache stampede** (ruée sur le cache) : verrou / coalescing, TTL avec jitter, **refresh-ahead** (rafraîchissement anticipé).',
              '**Cold cache** (cache froid) au démarrage : préchauffer les clés chaudes.',
              '**LRU eviction** (éviction LRU) : dimensionner sur le **working set** (ensemble de travail), pas sur toute la base.',
              'Ne pas cacher ce qui doit être exact au moment T (paiement, stock final).',
            ],
          },
        ],
        questions: [
          {
            q: 'Où placer un cache dans une architecture web ?',
            a: 'À plusieurs niveaux : navigateur (en-têtes HTTP), CDN (pages et fichiers statiques), cache applicatif partagé (Redis) devant la base, et cache interne de la base elle-même. Plus le cache est proche de l’utilisateur, plus il économise, mais plus l’invalidation est difficile.',
          },
          {
            q: 'Comment garder un cache cohérent avec la base ?',
            a: 'Invalider (supprimer) la clé à chaque écriture, garder un TTL comme filet de sécurité, et éviter de remplir le cache depuis une replica en retard juste après une écriture. Pour une **strong consistency** (cohérence forte), write-through ou lecture directe en base sur les chemins critiques.',
          },
          {
            q: 'Qu’est-ce qu’un cache stampede et comment l’éviter ?',
            a: 'Une clé très demandée expire et des centaines de requêtes la recalculent en même temps sur la base. On l’évite avec un verrou (une seule requête recalcule), du jitter sur les TTL, et un refresh-ahead en arrière-plan.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : soulager la base avec Redis',
      badge: 'PRATIQUE',
      body: ['Tu actives le cache-aside de l’API du labo, tu mesures combien de requêtes n’atteignent plus PostgreSQL, puis tu provoques une donnée périmée et tu la corriges par invalidation.'],
      practice: {
        goal: 'Voir le nombre de transactions de la base passer de plusieurs milliers à quelques dizaines pour le même trafic, `X-Cache` passer de MISS à HIT, un prix périmé servi jusqu’à la fin du TTL, et une invalidation qui le corrige tout de suite.',
        needs: ['labo', 'k6'],
        minutes: 25,
        steps: [
          { text: 'Démarre le labo. Par défaut, l’API n’a pas de cache.', code: 'cd lab\ndocker compose up -d --build --wait' },
          {
            text: 'Sans cache : relève le compteur de transactions de PostgreSQL (`xact_commit`), envoie 500 lectures par seconde du même produit pendant 10 s, puis relève à nouveau le compteur. Note aussi le `p(95)` de k6.',
            code: `docker compose exec db psql -U lab -tAc "SELECT xact_commit FROM pg_stat_database WHERE datname = 'lab'"\ndocker compose run --rm -e TARGET=/items/42 -e RATE=500 -e DURATION=10s k6 run /scripts/load.js\ndocker compose exec db psql -U lab -tAc "SELECT xact_commit FROM pg_stat_database WHERE datname = 'lab'"`,
          },
          {
            text: 'Active le **cache-aside** dans Redis avec un TTL de 30 s, puis refais exactement les trois commandes de l’étape 2.',
            code: 'CACHE_MODE=aside CACHE_TTL=30 docker compose up -d --wait api',
          },
          {
            text: 'Un **miss** puis un **hit** sur le produit 7, et le temps qu’il reste à vivre à la clé dans Redis.',
            code: 'curl -si "localhost:8089/items/7" | grep -iE "x-cache|price"\ncurl -si "localhost:8089/items/7" | grep -iE "x-cache|price"\ndocker compose exec cache redis-cli TTL item:7',
          },
          {
            text: 'Change le prix **directement en base**, sans passer par l’API : personne ne prévient le cache. Relis le produit, puis relis-le encore après 30 s.',
            code: 'docker compose exec db psql -U lab -c "UPDATE items SET price = 1500 WHERE id = 7"\ncurl -si "localhost:8089/items/7" | grep -iE "x-cache|price"\nsleep 30\ncurl -si "localhost:8089/items/7" | grep -iE "x-cache|price"',
          },
          {
            text: 'Change le prix **par l’API** : `PUT` écrit en base puis supprime la clé (`DEL item:7`). Relis tout de suite.',
            code: `curl -s -X PUT "localhost:8089/items/7" -H "Content-Type: application/json" -d '{"price": 1999}'\ncurl -si "localhost:8089/items/7" | grep -iE "x-cache|price"`,
          },
          { text: 'Remets l’API sans cache.', code: 'docker compose up -d --wait api' },
        ],
        check: [
          'Sans cache, le compteur augmente de **plusieurs milliers** (environ 4 300 pour 5 000 requêtes lors du test) ; avec le cache, de **quelques dizaines** seulement : presque toutes les lectures sont des hits.',
          'Le `p(95)` de k6 baisse nettement avec le cache (lors des tests, de 50 à 150 ms sans cache à environ 6 ms avec).',
          'Étape 4 : `X-Cache: MISS` puis `X-Cache: HIT`, avec `"price":1007`, et un TTL de 30 au plus.',
          'Étape 5 : juste après l’`UPDATE`, `X-Cache: HIT` avec l’ancien prix **1007** ; après 30 s, `X-Cache: MISS` avec **1500**.',
          'Étape 6 : la lecture qui suit le `PUT` est un `MISS` qui renvoie déjà **1999** : l’invalidation n’a pas attendu le TTL.',
        ],
        more: [
          'Avec `TARGET=random-items` (10 000 produits au hasard), le cache absorbe-t-il autant ? Compte les transactions et explique l’écart avec le working set.',
          'Imagine 500 requêtes qui arrivent sur `item:42` juste après son expiration : combien iront en base avec ce code (regarde la route `GET /items/:id` dans `lab/api/server.js`) ?',
        ],
      },
    },
  ],
}

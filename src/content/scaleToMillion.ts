import { Database, Globe, HardDrive, Laptop, Server, Split, Zap } from 'lucide-react'
import type { Lesson } from '../lesson/types'
import type { PacketSpec } from '../iso/types'
import { growth } from './sims/growthSim'

const single = ['users', 'l-users', 'w2', 'e-users-w2']
const split = [...single, 'db', 'e-w2-db', 'store', 'e-users-store']
const front = ['users', 'l-users', 'lb', 'e-users-lb', 'w1', 'w2', 'w3', 'e-lb-w1', 'e-lb-w2', 'e-lb-w3']
const balanced = [...front, 'db', 'e-w1-db', 'e-w2-db', 'e-w3-db', 'store', 'e-users-store']
const withReplica = [...balanced, 'replica', 'e-db-replica', 'e-w3-replica']
const withCache = [...withReplica, 'cache', 'e-w1-cache']
const full = [...withCache.filter((id) => id !== 'e-users-store'), 'cdn', 'e-users-cdn', 'e-cdn-store']

const page = (delay: number, web: 'w1' | 'w2' | 'w3' = 'w2', data: 'db' | 'replica' | 'cache' = 'db'): PacketSpec => ({
  path: ['users', 'lb', web, data, web, 'lb', 'users'],
  kind: 'req',
  returnKind: data === 'cache' ? 'hit' : 'res',
  delay,
  dur: data === 'cache' ? 2.2 : 2.6,
})

export const scaleToMillion: Lesson = {
  id: 'scale-to-million',
  chapter: 'Études de cas',
  chapterIndex: 9,
  title: 'Du premier utilisateur au million',
  summary: 'Faire grandir une application web pas à pas : chaque brique répond à un bottleneck visible, et pas avant.',
  minutes: 14,
  level: 'Débutant',
  scene: {
    nodes: [
      { id: 'users', shape: 'laptop', at: [-13, 0] },
      { id: 'cdn', shape: 'block', at: [-13, -7], icon: Globe, title: 'CDN', size: 1, height: 0.9 },
      { id: 'store', shape: 'cylinder', at: [-6, -7], icon: HardDrive, title: 'Object storage (stockage objet)', subtitle: 'images, CSS, JS', size: 1 },
      { id: 'lb', shape: 'block', at: [-6, 0], icon: Split, title: 'Load balancer (répartiteur)', size: 1, height: 1 },
      { id: 'w1', shape: 'block', at: [0, -3.5], icon: Server, title: 'Web 1' },
      { id: 'w2', shape: 'block', at: [0, 0], icon: Server, title: 'Web 2' },
      { id: 'w3', shape: 'block', at: [0, 3.5], icon: Server, title: 'Web 3' },
      { id: 'cache', shape: 'block', at: [7, -7], icon: Zap, title: 'Cache', subtitle: 'Redis, Memcached', size: 1, height: 1 },
      { id: 'db', shape: 'cylinder', at: [7, 0], icon: Database, title: 'Primary DB (base primaire)', subtitle: 'MySQL' },
      { id: 'replica', shape: 'cylinder', at: [7, 6], icon: Database, title: 'Read replica', subtitle: 'lecture seule', size: 1 },
    ],
    edges: [
      { id: 'e-users-w2', from: 'users', to: 'w2', arrow: 'both' },
      { id: 'e-w2-db', from: 'w2', to: 'db', arrow: 'both' },
      { id: 'e-users-store', from: 'users', to: 'store', via: [[-13, -7]], arrow: 'both' },
      { id: 'e-users-lb', from: 'users', to: 'lb', arrow: 'both' },
      { id: 'e-lb-w1', from: 'lb', to: 'w1', via: [[-3, 0], [-3, -3.5]], arrow: 'both' },
      { id: 'e-lb-w2', from: 'lb', to: 'w2', arrow: 'both' },
      { id: 'e-lb-w3', from: 'lb', to: 'w3', via: [[-3, 0], [-3, 3.5]], arrow: 'both' },
      { id: 'e-w1-db', from: 'w1', to: 'db', via: [[3.5, -3.5], [3.5, 0]], arrow: 'both' },
      { id: 'e-w3-db', from: 'w3', to: 'db', via: [[3.5, 3.5], [3.5, 0]], arrow: 'both' },
      { id: 'e-db-replica', from: 'db', to: 'replica', style: 'dashed' },
      { id: 'e-w3-replica', from: 'w3', to: 'replica', via: [[3.5, 3.5], [3.5, 6]], arrow: 'both' },
      { id: 'e-w1-cache', from: 'w1', to: 'cache', via: [[3.5, -3.5], [3.5, -7]], arrow: 'both' },
      { id: 'e-users-cdn', from: 'users', to: 'cdn', arrow: 'both' },
      { id: 'e-cdn-store', from: 'cdn', to: 'store', arrow: 'both' },
    ],
    labels: [{ id: 'l-users', node: 'users', text: 'utilisateurs', icon: Laptop, dy: 80 }],
  },
  objectives: [
    { text: 'La méthode : mesurer, trouver le goulot, le traiter', atStep: 1 },
    { text: 'Rendre les serveurs web stateless', atStep: 3 },
    { text: 'Soulager la base : read replicas et cache', atStep: 5 },
    { text: 'CDN et autoscaling', atStep: 7 },
  ],
  steps: [
    {
      short: 'Un serveur',
      title: 'Tout commence sur une seule machine',
      badge: 'CONCEPT',
      body: [
        'On suit l’étude « Design a system that scales to millions of users on AWS » du System Design Primer. Sa méthode tient en une boucle : faire un **load test** (test de charge), **profiler** pour trouver le **bottleneck** (goulot d’étranglement), le traiter en pesant les alternatives, puis recommencer. On n’ajoute une brique que lorsqu’un goulot la réclame.',
        'Avec un ou deux utilisateurs, une seule machine suffit : le serveur web et la base MySQL tournent ensemble. Quand elle sature, on prend une machine plus grosse : c’est le **scale up** (montée en charge verticale). Simple, mais ça peut devenir très cher, et si la machine tombe, tout tombe : pas de **failover** (basculement).',
        'Les hypothèses de l’exercice du Primer : viser **10 millions** d’utilisateurs, **1 milliard** d’écritures et **100 milliards** de lectures par mois, soit environ **400 écritures/s** et **40 000 lectures/s** en moyenne. On lit 100 fois plus qu’on n’écrit, et le trafic n’est pas réparti uniformément.',
      ],
      show: single,
      states: { w2: { title: 'Serveur unique', subtitle: 'web + MySQL', badge: 'CPU, mémoire, disque', status: 'warn', load: 0.8 } },
      packets: [
        { path: ['users', 'w2', 'users'], kind: 'req', returnKind: 'res', delay: 0, dur: 1.6 },
        { path: ['users', 'w2', 'users'], kind: 'req', returnKind: 'res', delay: 0.8, dur: 1.6 },
      ],
      metrics: [
        { label: 'Écritures', value: 400, unit: '/s' },
        { label: 'Lectures', value: 40000, unit: '/s' },
      ],
    },
    {
      short: 'Base à part',
      title: 'Sortir la base et les fichiers',
      badge: 'PROBLÈME',
      body: [
        'Premier goulot de l’étude : MySQL prend de plus en plus de mémoire et de CPU, et les fichiers des utilisateurs remplissent le disque. Grossir la machine coûte cher, et on ne peut pas faire grandir la base et le serveur web séparément.',
        'On **sépare** : la base part sur sa propre machine (le Primer propose un service géré comme Amazon RDS), et les fichiers statiques (images, vidéos, CSS, JavaScript, fichiers des utilisateurs) partent dans un **object storage** (stockage objet) comme Amazon S3.',
        'Le prix : plus de pièces à sécuriser, et le serveur web doit savoir où trouver la base et les fichiers. La base se place dans un réseau privé, sans accès direct depuis Internet.',
      ],
      show: split,
      states: { w2: { title: 'Serveur web', subtitle: '', load: 0.5 }, db: { badge: 'machine dédiée', status: 'ok' } },
      packets: [
        { path: ['users', 'w2', 'db', 'w2', 'users'], kind: 'req', returnKind: 'res', delay: 0, dur: 2.2 },
        { path: ['users', 'store', 'users'], kind: 'req', returnKind: 'res', delay: 0.6, dur: 1.8 },
      ],
    },
    {
      short: 'Load balancer',
      title: 'Plusieurs serveurs web, tous stateless',
      badge: 'CONCEPT',
      body: [
        'Goulot suivant : le serveur web unique sature aux heures de pointe. Les pages ralentissent, parfois le site tombe. On passe au **scale out** (montée en charge horizontale) : plusieurs serveurs web identiques derrière un **load balancer** (répartiteur de charge), comme Elastic Load Balancing ou HAProxy, répartis sur plusieurs zones de disponibilité.',
        'Le load balancer surveille ses serveurs avec des **health checks** (vérifications de santé) et n’envoie les requêtes qu’aux serveurs en bonne santé. On peut en ajouter ou en retirer sans couper le trafic. Il peut aussi déchiffrer le HTTPS à la place des serveurs.',
        'Condition : les serveurs doivent être **stateless** (sans état). Aucune donnée d’utilisateur, ni session ni photo de profil, ne reste sur un serveur : les sessions vont dans un stockage central, une base ou un cache comme Redis. Sinon, la requête suivante, envoyée à un autre serveur, ne retrouve pas l’utilisateur. Le détail est dans la leçon **Load balancing**.',
      ],
      show: balanced,
      states: { w1: { load: 0.45 }, w2: { load: 0.45 }, w3: { load: 0.45 }, lb: { badge: 'health checks', status: 'ok' } },
      packets: [page(0, 'w1'), page(0.5, 'w2'), page(1, 'w3')],
    },
    {
      short: 'Replicas',
      title: 'La base croule sous les lectures',
      badge: 'PROBLÈME',
      body: [
        'Les serveurs web suivent, mais tous interrogent la même base. Avec 100 lectures pour 1 écriture, c’est elle qui souffre. Première réponse : des **read replicas** (réplicas en lecture), des copies en lecture seule de la base.',
        'Chez Amazon RDS, la base **primaire** reçoit les écritures et les copie de façon **asynchrone** vers ses replicas ; les lectures sont envoyées aux replicas. Il faut donc une logique dans le serveur web qui envoie les écritures à la primaire et les lectures aux replicas.',
        'Limites, d’après le Primer : chaque replica rejoue toutes les écritures, et plus il y en a, plus le **replication lag** (retard de réplication) grandit : une lecture peut renvoyer une donnée un peu ancienne. Voir la leçon **La réplication**.',
      ],
      show: withReplica,
      states: { db: { badge: 'écritures', load: 0.6 }, replica: { badge: 'lectures', load: 0.6 } },
      packets: [
        page(0, 'w3', 'replica'),
        page(0.6, 'w1'),
        { path: ['db', 'replica'], kind: 'hs', delay: 1.2, dur: 0.8 },
        page(1.4, 'w3', 'replica'),
      ],
    },
    {
      short: 'Cache',
      title: 'Garder le contenu populaire en mémoire',
      badge: 'CONCEPT',
      body: [
        'Le trafic n’est pas uniforme : une petite part du contenu reçoit la plupart des lectures. Le Primer propose de le garder dans un **cache** en mémoire (Amazon ElastiCache, avec Redis ou Memcached) : lire 1 Mo en mémoire prend environ 250 µs, 4 fois moins que sur un SSD et 80 fois moins que sur un disque.',
        'Conseil de l’étude : d’abord vérifier si le cache intégré à MySQL suffit, avant d’ajouter un cache séparé. Le cache sert aussi à ranger les **sessions** : les serveurs web deviennent stateless, ce qui permettra l’autoscaling.',
        'Le fonctionnement (cache-aside, expiration, invalidation) est détaillé dans la leçon **Le cache**.',
      ],
      show: withCache,
      states: { cache: { badge: 'contenu + sessions', status: 'ok' }, db: { load: 0.25 }, replica: { load: 0.25 } },
      packets: [page(0, 'w1', 'cache'), page(0.4, 'w1', 'cache'), page(0.8, 'w3', 'replica'), page(1.2, 'w1', 'cache')],
    },
    {
      short: 'CDN',
      title: 'Les fichiers statiques près des utilisateurs',
      badge: 'CONCEPT',
      body: [
        'Images, CSS et JavaScript sont les mêmes pour tout le monde. Un **CDN** comme CloudFront les sert depuis des **edge locations** (emplacements de périphérie) proches des utilisateurs : si le fichier y est déjà, il part tout de suite ; sinon, le CDN va le chercher à l’**origin** (origine), ici l’object storage, puis le garde.',
        'Moins de trafic pour nos serveurs, moins de latence pour l’utilisateur. En contrepartie, un fichier peut rester ancien jusqu’à l’expiration de son **TTL** (durée de vie en cache), et il faut faire pointer les URL des fichiers vers le CDN. Voir la leçon **Le CDN**.',
        'Attention : le CDN ne soulage pas la base. Les lectures de contenu dynamique passent toujours par les serveurs web.',
      ],
      show: full,
      states: { cdn: { badge: 'fichiers statiques', status: 'ok' } },
      packets: [
        { path: ['users', 'cdn', 'users'], kind: 'req', returnKind: 'hit', delay: 0, dur: 1.2 },
        { path: ['users', 'cdn', 'store', 'cdn', 'users'], kind: 'req', returnKind: 'res', delay: 0.6, dur: 2 },
        page(1, 'w1', 'cache'),
      ],
    },
    {
      short: 'Autoscaling',
      title: 'Ajouter et retirer des serveurs tout seul',
      badge: 'CONCEPT',
      body: [
        'Dans l’étude, le trafic grimpe aux heures de bureau et retombe le soir. Payer des serveurs inutiles la nuit coûte cher. L’**autoscaling** (mise à l’échelle automatique) ajoute des serveurs pour suivre les pics et en retire quand la demande baisse.',
        'Avec Amazon EC2 Auto Scaling, un groupe garde un nombre de serveurs entre un **minimum** et un **maximum**, remplace ceux qui échouent aux health checks, et suit une métrique (CPU, latence, trafic réseau) ou un horaire. Les nouveaux serveurs s’inscrivent seuls auprès du load balancer. Cela ne marche que parce qu’ils sont stateless. Limite : démarrer un serveur prend du temps, et l’autoscaling ajoute de la complexité. Voir la leçon **L’autoscaling**.',
        'Et après ? Avec 40 000 lectures/s, il faudra grossir le cache, et les 400 écritures/s (bien plus au pic) finiront par dépasser une seule base primaire : **sharding**, base NoSQL, ou tâches lentes confiées à une **message queue** et des workers. Chaque fois, on mesure d’abord.',
      ],
      show: full,
      states: { w3: { badge: 'ajouté au pic', status: 'ok' }, lb: { badge: 'min 2 · max 6' } },
      packets: [page(0, 'w1', 'cache'), page(0.5, 'w2', 'cache'), page(1, 'w3', 'replica')],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Une question sur l’ordre des briques.'],
      show: full,
      quiz: {
        question: 'Tu veux activer l’autoscaling sur tes serveurs web, mais chacun garde les sessions dans sa propre mémoire. Que se passe-t-il ?',
        choices: [
          'Rien : le load balancer renvoie toujours un utilisateur au même serveur',
          'Des utilisateurs sont déconnectés quand leur requête arrive sur un autre serveur, ou quand un serveur est retiré',
          'La base de données sature',
          'Le CDN ne peut plus servir les images',
        ],
        answer: 1,
        explanation:
          'Un serveur qui garde des sessions n’est pas interchangeable : un autre serveur ne connaît pas l’utilisateur, et un serveur retiré emporte ses sessions. On range les sessions dans un stockage partagé (un cache comme Redis) : les serveurs deviennent stateless et peuvent aller et venir.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : passer le pic',
      badge: 'EXERCICE',
      body: [],
      sandbox: growth,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['Le déroulé type, étape par étape.'],
      cheatsheet: {
        title: 'Du premier utilisateur au million',
        sections: [
          {
            heading: 'Méthode',
            items: [
              'Load test (test de charge), profiler, traiter le **bottleneck** (goulot d’étranglement), recommencer.',
              'Hypothèses du Primer : 10 M d’utilisateurs, ~400 écritures/s, ~40 000 lectures/s (100:1).',
              'Une seule machine au début ; scale up (montée en charge verticale) tant que ça suffit.',
            ],
          },
          {
            heading: 'Les étapes',
            items: [
              'Base sur sa propre machine, fichiers dans un object storage (stockage objet).',
              '**Load balancer** (répartiteur de charge) + serveurs web **stateless** (sans état).',
              '**Read replicas** (réplicas en lecture) pour les lectures, primaire pour les écritures.',
              '**Cache** en mémoire pour le contenu populaire et les sessions.',
              '**CDN** pour les fichiers statiques.',
              '**Autoscaling** (mise à l’échelle automatique) entre un min et un max.',
            ],
          },
          {
            heading: 'Pièges',
            items: [
              'Sessions sur les serveurs web : pas de scale out (montée en charge horizontale), pas d’autoscaling.',
              'Le CDN ne soulage pas la base.',
              'Replicas asynchrones : replication lag (retard de réplication).',
            ],
          },
          {
            heading: 'Plus loin',
            items: ['Sharding, fédération, dénormalisation.', 'NoSQL pour certaines données.', 'Message queue et workers pour le travail lent.'],
          },
        ],
        questions: [
          {
            q: 'Par quoi commences-tu pour faire passer une application de 1 000 à 1 million d’utilisateurs ?',
            a: 'Par mesurer : un load test et du profiling montrent le goulot réel. Ensuite, dans l’ordre où ils apparaissent : sortir la base et les fichiers, mettre des serveurs web stateless derrière un load balancer, soulager la base avec un cache et des read replicas, servir les fichiers statiques par un CDN, puis automatiser avec l’autoscaling.',
          },
          {
            q: 'La base sature en lecture. Cache ou read replicas ?',
            a: 'Souvent les deux. Le cache sert en mémoire le contenu lu très souvent et absorbe les pics ; les read replicas encaissent les lectures qui ratent le cache, au prix d’un replication lag. Les écritures, elles, restent sur la primaire : quand elle sature, on passe au sharding.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : mesurer, trouver le goulot, scale out',
      badge: 'PRATIQUE',
      body: [
        'Tu suis la boucle du Primer sur le labo : un load test sur un seul petit serveur, une métrique qui montre le bottleneck, puis du scale out derrière le load balancer, et une panne pendant la charge.',
      ],
      practice: {
        goal: 'Tu vois un seul serveur saturer (latence de 5 s, un tiers d’erreurs) et sa métrique désigner le goulot, puis trois serveurs stateless tenir la même charge à 200 ms sans erreur, même quand l’un d’eux s’arrête en plein test.',
        needs: ['labo', 'k6'],
        minutes: 20,
        steps: [
          { text: 'Démarre le labo.', code: 'cd lab\ndocker compose up -d --build --wait' },
          {
            text: "Réduis l’API à une seule instance, avec un **connection pool** (pool de connexions) de 2 connexions : elle ne traite que 2 requêtes à la fois. La route `/db-slow?ms=200` occupe une connexion 200 ms, donc ce serveur plafonne à 10 requêtes/s. nginx lit la liste des instances à son démarrage : relance-le.",
            code: 'DB_POOL_MAX=2 docker compose up -d --wait --scale api=1 api\ndocker compose restart lb',
          },
          {
            text: 'Le load test : 20 requêtes/s pendant 20 s. Pendant qu’il tourne, ouvre un second terminal (dans `lab`) et lance la seconde commande : c’est ton profiling.',
            code: 'docker compose run --rm -e "TARGET=/db-slow?ms=200" -e RATE=20 -e DURATION=20s k6 run /scripts/load.js\ncurl -s "localhost:8089/metrics" | grep db_pool',
          },
          {
            text: 'Le goulot est le serveur unique : scale out à 3 instances identiques, relance nginx, et refais exactement le même test.',
            code: 'DB_POOL_MAX=2 docker compose up -d --wait --scale api=3 api\ndocker compose restart lb\ndocker compose run --rm -e "TARGET=/db-slow?ms=200" -e RATE=20 -e DURATION=20s k6 run /scripts/load.js',
          },
          {
            text: 'Une panne en pleine charge : relance le test, et quelques secondes après, arrête une instance depuis le second terminal.',
            code: 'docker compose run --rm -e "TARGET=/db-slow?ms=200" -e RATE=20 -e DURATION=20s k6 run /scripts/load.js\ndocker stop $(docker compose ps -q api | head -1)',
          },
          { text: 'Remets le labo dans son état par défaut : 3 instances, 10 connexions chacune.', code: 'docker compose up -d --wait api\ndocker compose restart lb' },
        ],
        check: [
          'Avec 1 instance : `http_req_duration` p(95) autour de 5 s et `http_req_failed` autour de 30 % ; `/metrics` affiche `db_pool_total 2` et un `db_pool_waiting` de plusieurs dizaines (72 sur la machine de test) : les requêtes font la queue devant le pool.',
          'Avec 3 instances : p(95) d’environ 200 ms, le temps de la requête elle-même, et `http_req_failed` à 0 %.',
          'Instance arrêtée en plein test : toujours 0 % d’erreurs ; la latence monte un peu (p(95) entre 380 et 410 ms sur la machine de test), car les 2 instances restantes travaillent à pleine capacité.',
        ],
        more: [
          'Trouve par la mesure le débit maximal que tiennent 3 instances avec `DB_POOL_MAX=2`, en montant `RATE` jusqu’aux premières erreurs, et compare-le au calcul.',
          'Active le cache (`CACHE_MODE=aside docker compose up -d --wait api`) et compare un load test sur `TARGET=/items/1` avec et sans cache, en regardant l’en-tête `X-Cache`.',
        ],
      },
    },
  ],
}

import { Copy, Crown, Database, Laptop } from 'lucide-react'
import type { Lesson } from '../lesson/types'
import type { PacketSpec } from '../iso/types'
import { replicaLag } from './sims/replicaLag'

const single = ['app', 'leader', 'e-app-leader', 'l-app']
const replicated = [...single, 'r1', 'r2', 'e-rep-r1', 'e-rep-r2']
const reading = [...replicated, 'e-app-r1', 'e-app-r2']

const write = (delay: number, lag = 0.6): PacketSpec[] => [
  { path: ['app', 'leader'], kind: 'req', delay, dur: 0.9 },
  { path: ['leader', 'r1'], kind: 'hs', delay: delay + 0.9 + lag, dur: 1 },
  { path: ['leader', 'r2'], kind: 'hs', delay: delay + 0.9 + lag, dur: 1.1 },
]

const reads = (n: number, gap: number, start = 0): PacketSpec[] =>
  Array.from({ length: n }, (_, i) => ({
    path: ['app', i % 2 ? 'r2' : 'r1', 'app'],
    kind: 'req' as const,
    returnKind: 'res' as const,
    delay: start + i * gap,
    dur: 1.6,
  }))

export const replication: Lesson = {
  id: 'replication',
  chapter: 'Databases',
  chapterIndex: 3,
  title: 'La réplication',
  summary: 'Copier la base pour lire plus et survivre aux pannes, et vivre avec le retard des copies.',
  minutes: 15,
  level: 'Intermédiaire',
  scene: {
    nodes: [
      { id: 'app', shape: 'laptop', at: [-6, 2], title: 'App' },
      { id: 'leader', shape: 'cylinder', at: [1, -4], icon: Crown, title: 'Leader (meneur)' },
      { id: 'r1', shape: 'cylinder', at: [7, 0], icon: Copy, title: 'Replica 1 (réplique 1)' },
      { id: 'r2', shape: 'cylinder', at: [7, 5], icon: Copy, title: 'Replica 2 (réplique 2)' },
      { id: 'solo', shape: 'cylinder', at: [1, -4], icon: Database, title: 'Database (base)' },
    ],
    edges: [
      { id: 'e-app-leader', from: 'app', to: 'leader', via: [[-3, 2], [-3, -4]], arrow: 'end' },
      { id: 'e-app-r1', from: 'app', to: 'r1', via: [[-3, 2], [-3, 0]], arrow: 'both' },
      { id: 'e-app-r2', from: 'app', to: 'r2', via: [[-3, 2], [-3, 5]], arrow: 'both' },
      { id: 'e-rep-r1', from: 'leader', to: 'r1', via: [[10, -4], [10, 0]], style: 'dashed', arrow: 'end' },
      { id: 'e-rep-r2', from: 'leader', to: 'r2', via: [[10, -4], [10, 5]], style: 'dashed', arrow: 'end' },
    ],
    labels: [{ id: 'l-app', node: 'app', text: 'serveurs d’application', icon: Laptop, dy: 92 }],
  },
  objectives: [
    { text: 'Leader, followers et replication log', atStep: 2 },
    { text: 'Le replication lag et le read-your-writes', atStep: 5 },
    { text: 'Synchrone ou asynchrone', atStep: 7 },
    { text: 'Failover, split-brain et quorum', atStep: 9 },
  ],
  steps: [
    {
      short: 'SPOF',
      title: 'Une seule base, un SPOF',
      badge: 'PROBLÈME',
      body: [
        'Toutes les données vivent sur **une seule machine**. Le jour où son disque lâche, ou qu’elle redémarre pour une mise à jour, **toute l’application s’arrête** : c’est un **single point of failure** (SPOF, point unique de défaillance).',
        'Et même quand elle va bien, elle ne peut servir qu’un nombre limité de lectures par seconde.',
      ],
      show: ['app', 'solo', 'l-app'],
      states: { solo: { status: 'down', badge: 'panne disque' } },
      packets: Array.from({ length: 3 }, (_, i) => ({ path: ['app', 'solo'], kind: 'err' as const, delay: i * 0.7, dur: 1, stopAt: 0.9 })),
    },
    {
      short: 'Leader',
      title: 'Un leader, des followers',
      badge: 'CONCEPT',
      body: [
        'On garde des **copies complètes** de la base sur d’autres machines : les **replicas** (répliques).',
        'Une seule machine accepte les écritures : le **leader** (meneur, ou primaire) ; les replicas sont ses **followers** (suiveurs). Il note chaque modification dans un **replication log** (journal de réplication), qu’il envoie aux replicas. Chacune rejoue le log dans le même ordre et obtient les mêmes données.',
      ],
      show: replicated,
      labels: [{ id: 'l-log', node: 'leader', text: 'log : INSERT, UPDATE…', tone: 'code', dx: 0, dy: 100 }],
      packets: [...write(0), ...write(2)],
    },
    {
      short: 'Lectures',
      title: 'Lire sur les replicas',
      badge: 'CONCEPT',
      body: [
        'La plupart des applications lisent beaucoup plus qu’elles n’écrivent. On envoie donc les **écritures au leader** et les **lectures aux replicas**.',
        'Avec deux replicas, on double à peu près la capacité de lecture. On peut en ajouter pour lire encore plus, mais pas sans fin : chacune doit rejouer toutes les écritures, et plus il y en a, plus le **replication lag** (retard de réplication) tend à grandir.',
      ],
      show: reading,
      states: { r1: { load: 0.5 }, r2: { load: 0.5 }, leader: { load: 0.2 } },
      packets: [...write(0.4), ...reads(8, 0.35)],
      metrics: [
        { label: 'Lectures', value: 300, unit: '/s' },
        { label: 'Écritures', value: 30, unit: '/s' },
      ],
    },
    {
      short: 'Lag',
      title: 'Les replicas sont en retard',
      badge: 'CONCEPT',
      body: [
        'En général, le leader répond « OK » **sans attendre** les replicas : c’est la réplication **asynchrone**. Les écritures restent rapides.',
        'Conséquence : pendant un court instant (en général moins d’une seconde, parfois des secondes voire des minutes sous forte charge ou en cas de souci réseau), les replicas ont **une version en retard**. C’est le **replication lag**.',
      ],
      show: reading,
      states: { r1: { badge: 'lag 0,5 s', status: 'warn' }, r2: { badge: 'lag 0,5 s', status: 'warn' } },
      packets: [...write(0, 1.6), ...write(2.2, 1.6)],
    },
    {
      short: 'Relire',
      title: '« J’ai modifié mon profil… et rien n’a changé »',
      badge: 'PROBLÈME',
      body: [
        'Un utilisateur change sa photo de profil. L’écriture part au leader. La page se recharge aussitôt et **lit sur une replica**… qui n’a pas encore reçu la modification.',
        'Il voit **l’ancienne photo**, pense que ça n’a pas marché, et recommence. Le système finira cohérent, mais l’utilisateur, lui, voit un bug.',
      ],
      show: reading,
      states: { r1: { badge: 'ancienne photo', status: 'warn' } },
      packets: [
        { path: ['app', 'leader'], kind: 'req', delay: 0, dur: 0.9 },
        { path: ['app', 'r1', 'app'], kind: 'req', returnKind: 'err', delay: 1, dur: 1.4 },
        { path: ['leader', 'r1'], kind: 'hs', delay: 2.6, dur: 1 },
      ],
    },
    {
      short: 'Solutions',
      title: 'Read-your-writes',
      badge: 'ASTUCE',
      body: [
        'C’est la garantie **read-your-writes** (lire ses propres écritures). On ne demande pas que **tout le monde** voie la modification immédiatement : seulement **celui qui l’a faite**.',
        'Solution courante : pendant quelques secondes après une écriture, les lectures de cet utilisateur partent **au leader**. Les autres continuent sur les replicas.',
        'Variante : retenir la position dans le log de sa dernière écriture, et ne lire que sur une replica qui l’a atteinte.',
      ],
      show: reading,
      packets: [
        { path: ['app', 'leader'], kind: 'req', delay: 0, dur: 0.9 },
        { path: ['app', 'leader', 'app'], kind: 'req', returnKind: 'hit', delay: 1, dur: 1.6 },
        { path: ['leader', 'r1'], kind: 'hs', delay: 2.4, dur: 1 },
        ...reads(3, 0.6, 1.2),
      ],
    },
    {
      short: 'Synchrone',
      title: 'Synchrone ou asynchrone ?',
      badge: 'CONCEPT',
      body: [
        'En **synchrone**, le leader attend que les replicas confirment avant de répondre : aucune donnée perdue s’il tombe, mais chaque écriture va **à la vitesse de la replica la plus lente** (dans cet exemple, 45 ms au lieu de 5), et une replica en panne bloque tout.',
        'Le compromis courant, **semi-synchrone** : attendre l’accusé d’**une** replica (MySQL attend par défaut la première qui confirme), les autres en asynchrone. On a toujours au moins deux copies à jour.',
      ],
      show: reading,
      states: { r1: { badge: 'synchrone', status: 'ok' }, r2: { badge: 'asynchrone', status: 'warn' } },
      packets: [
        { path: ['app', 'leader'], kind: 'req', delay: 0, dur: 0.9 },
        { path: ['leader', 'r1', 'leader'], kind: 'hs', delay: 0.9, dur: 1.6 },
        { path: ['leader', 'app'], kind: 'res', delay: 2.5, dur: 0.9 },
        { path: ['leader', 'r2'], kind: 'hs', delay: 2.8, dur: 1 },
      ],
      metrics: [
        { label: 'Écriture (async)', value: 5, unit: 'ms' },
        { label: 'Écriture (sync)', value: 45, unit: 'ms', tone: 'warn' },
      ],
    },
    {
      short: 'Failover',
      title: 'Quand le leader tombe',
      badge: 'CONCEPT',
      body: [
        'Le leader ne répond plus. Passé un délai (par exemple 30 s), le système **promeut une replica** (la plus à jour) comme nouveau leader, et l’application y envoie ses écritures : c’est le **failover** (basculement).',
        'Danger : si l’ancien leader n’était qu’isolé du réseau, il peut se croire encore leader. Deux leaders acceptent des écritures contradictoires : c’est le **split-brain**. On l’évite avec un vote à la majorité et le **fencing** (couper l’accès de l’ancien leader).',
      ],
      show: [...reading],
      states: { leader: { status: 'down', badge: 'injoignable' }, r1: { badge: 'nouveau leader', status: 'ok' } },
      packets: [
        { path: ['app', 'leader'], kind: 'err', delay: 0, dur: 1, stopAt: 0.9 },
        { path: ['app', 'r1', 'app'], kind: 'req', returnKind: 'res', delay: 1.4, dur: 1.6 },
      ],
    },
    {
      short: 'Quorum',
      title: 'Plusieurs leaders, ou aucun',
      badge: 'CONCEPT',
      body: [
        '**Multi-leader** (multi-meneur) : un leader par région, chacun accepte les écritures localement. Rapide partout, mais deux régions peuvent modifier la même ligne : il faut **résoudre les conflits**, et choisir entre une **weak consistency** (cohérence faible) et des écritures plus lentes.',
        '**Leaderless** (sans meneur : Cassandra, Riak, dans l’esprit du papier Dynamo d’Amazon) : on écrit sur W copies et on lit sur R copies parmi N. Si **W + R > N**, chaque lecture croise au moins une copie à jour. Avec N = 3, W = 2, R = 2 : on tolère une panne sans rien perdre.',
      ],
      show: reading,
      labels: [{ id: 'l-quorum', node: 'r1', text: 'W + R > N', tone: 'code', dx: 140, dy: 0 }],
      packets: [
        { path: ['app', 'leader'], kind: 'req', delay: 0, dur: 1 },
        { path: ['app', 'r1'], kind: 'req', delay: 0, dur: 1 },
        { path: ['app', 'r2'], kind: 'req', delay: 0, dur: 1, stopAt: 0.6 },
      ],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Un bug signalé par le support.'],
      show: reading,
      quiz: {
        question: 'Un utilisateur publie un commentaire, la page se recharge et **son commentaire n’apparaît pas**. Il réapparaît une seconde plus tard. Quelle est la cause la plus probable ?',
        choices: [
          'Le cache du navigateur',
          'La lecture est partie vers une replica en retard',
          'Le leader a perdu l’écriture',
          'Un problème de sharding',
        ],
        answer: 1,
        explanation:
          'L’écriture est bien arrivée au leader, mais la relecture immédiate a été servie par une replica asynchrone qui n’avait pas encore rejoué le log. La correction : read-your-writes, en lisant sur le leader pendant quelques secondes.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : le profil qui ne se met pas à jour',
      badge: 'EXERCICE',
      body: [],
      sandbox: replicaLag,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['Ce qu’il faut savoir dire sur la réplication.'],
      cheatsheet: {
        title: 'La réplication',
        sections: [
          {
            heading: 'Pourquoi',
            items: [
              '**Disponibilité** : survivre à la perte d’une machine ou d’une zone.',
              '**Lectures** : répartir la charge sur plusieurs copies.',
              '**Latence** : une copie proche des utilisateurs.',
            ],
          },
          {
            heading: 'Leader / followers',
            items: [
              'Écritures sur le **leader** (meneur) ; les **replicas** (répliques), ses **followers** (suiveurs), rejouent le **replication log** (journal de réplication).',
              '**Asynchrone** : rapide, replication lag, perte possible au failover.',
              '**Synchrone** : sûr mais lent ; **semi-synchrone** : une copie confirmée.',
            ],
          },
          {
            heading: 'Replication lag',
            items: [
              '**Read-your-writes** (lire ses propres écritures) : leader juste après une écriture.',
              '**Monotonic reads** (lectures monotones) : toujours la même replica pour un utilisateur.',
              '**Replication lag** (retard de réplication) : le surveiller ; retirer une replica trop en retard.',
            ],
          },
          {
            heading: 'Pannes',
            items: [
              '**Failover** (basculement) : promouvoir la replica la plus à jour.',
              '**Split-brain** : majorité + fencing de l’ancien leader.',
              '**Quorum** en leaderless (sans meneur) : W + R > N.',
            ],
          },
        ],
        questions: [
          {
            q: 'La réplication remplace-t-elle les backups ?',
            a: 'Non. Une replica copie aussi les erreurs : un `DELETE` accidentel est rejoué partout presque aussitôt. Il faut des **backups** (sauvegardes) réguliers et le log archivé pour revenir à un instant précis.',
          },
          {
            q: 'Comment faire évoluer une base très sollicitée en lecture ?',
            a: 'D’abord un cache devant la base, puis des replicas en lecture derrière un routage lectures/écritures. On traite le replication lag pour les cas sensibles (read-your-writes). Si ce sont les écritures ou le volume qui saturent, la réplication ne suffit plus : il faut faire du sharding (partitionnement).',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : replication lag, écriture synchrone et failover',
      badge: 'PRATIQUE',
      body: ['Tu ralentis le lien entre un leader Redis et sa replica avec Toxiproxy, puis tu provoques une lecture en retard, une écriture synchrone et un failover fait à la main.'],
      practice: {
        goal: 'Tu vois une replica rendre l’ancienne valeur pendant 3 secondes après une écriture, puis une écriture synchrone attendre ces 3 secondes. Tu vois enfin la replica promue leader après la panne… et deux leaders diverger quand l’ancien revient.',
        needs: ['labo', 'replica', 'chaos'],
        minutes: 25,
        steps: [
          {
            text: 'Démarre le labo avec la replica Redis (`cache-replica`, qui suit le leader `cache`) et Toxiproxy.',
            code: 'cd lab\ndocker compose --profile chaos --profile replica up -d --build --wait',
          },
          {
            text: 'Fais passer la réplication par Toxiproxy : crée un proxy vers le leader et demande à la replica de le suivre. Écris aussi la photo de profil actuelle. Attends une dizaine de secondes, le temps que la replica recopie le leader : `master_link_status` doit valoir `up`.',
            code: `curl -s -X POST "localhost:8474/proxies" -d '{"name":"replication","listen":"0.0.0.0:16379","upstream":"cache:6379"}'\ndocker compose exec cache-replica redis-cli REPLICAOF toxiproxy 16379\ndocker compose exec cache redis-cli SET profil:photo ancienne.jpg\nsleep 10\ndocker compose exec cache-replica redis-cli INFO replication | grep master_link_status`,
          },
          {
            text: 'Ajoute 3 s de latence au flux qui va du leader vers la replica : un replication lag artificiel. Change la photo sur le leader, relis-la tout de suite sur la replica, puis 4 s plus tard.',
            code: `curl -s -X POST "localhost:8474/proxies/replication/toxics" -d '{"name":"lag","type":"latency","stream":"downstream","attributes":{"latency":3000}}'\ndocker compose exec cache redis-cli SET profil:photo nouvelle.jpg\ndocker compose exec cache-replica redis-cli GET profil:photo\nsleep 4\ndocker compose exec cache-replica redis-cli GET profil:photo`,
          },
          {
            text: 'Compare une écriture asynchrone, où le leader répond tout de suite, et une écriture synchrone : `WAIT 1 10000` bloque jusqu’à ce qu’une replica confirme (10 s au plus). Les deux commandes passent par la même connexion.',
            code: `time (printf 'SET commande:1 payee\\n' | docker compose exec -T cache redis-cli)\ntime (printf 'SET commande:2 payee\\nWAIT 1 10000\\n' | docker compose exec -T cache redis-cli)`,
          },
          {
            text: 'Panne du leader : arrête-le. La replica sert encore les lectures, mais refuse les écritures. Promeus-la avec `REPLICAOF NO ONE` : c’est un failover, fait à la main.',
            code: 'docker compose stop cache\ndocker compose exec cache-replica redis-cli INFO replication | grep master_link_status\ndocker compose exec cache-replica redis-cli GET profil:photo\ndocker compose exec cache-replica redis-cli SET profil:photo v2.jpg\ndocker compose exec cache-replica redis-cli REPLICAOF NO ONE\ndocker compose exec cache-replica redis-cli SET profil:photo v2.jpg',
          },
          {
            text: 'L’ancien leader redémarre. Personne ne lui dit qu’il a été remplacé : écris sur lui, puis compare les deux copies.',
            code: 'docker compose start cache\ndocker compose exec cache redis-cli INFO replication | grep role\ndocker compose exec cache redis-cli SET profil:photo autre.jpg\ndocker compose exec cache redis-cli GET profil:photo\ndocker compose exec cache-replica redis-cli GET profil:photo',
          },
          {
            text: 'Remets le labo en ordre : la replica, recréée, suit de nouveau `cache`, et le proxy disparaît.',
            code: 'docker compose --profile replica up -d --force-recreate --wait cache-replica\ncurl -s -X DELETE "localhost:8474/proxies/replication"',
          },
        ],
        check: [
          'Juste après l’écriture, la replica rend `"ancienne.jpg"` ; 4 s plus tard, `"nouvelle.jpg"` : c’est le replication lag.',
          'Le `SET` seul rend la main en une fraction de seconde ; avec `WAIT 1 10000`, la commande prend environ 3 s, et `WAIT` répond `1` : une replica a confirmé.',
          "Leader arrêté : la replica affiche `master_link_status:down`, rend encore `\"nouvelle.jpg\"` et refuse le `SET` avec `READONLY You can't write against a read only replica.` Après `REPLICAOF NO ONE`, le même `SET` répond `OK`.",
          'L’ancien leader revient avec `role:master` : deux leaders acceptent les écritures, l’un rend `"autre.jpg"`, l’autre `"v2.jpg"`. C’est le split-brain que le fencing doit empêcher.',
        ],
        more: [
          'Remplace la latence par 80 ms, l’ordre d’un aller-retour entre deux continents, et mesure de nouveau `WAIT` : combien coûte une écriture synchrone vers une replica lointaine ?',
          'Pendant les 3 s de retard, lis `INFO replication` sur le leader : que valent `offset` et `lag` pour la replica ?',
        ],
      },
    },
  ],
}

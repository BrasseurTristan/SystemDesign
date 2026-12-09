import { Database, Laptop, ListOrdered, Server, Star, Users } from 'lucide-react'
import type { Lesson } from '../lesson/types'
import type { PacketSpec } from '../iso/types'
import { feedFanout } from './sims/feedFanout'

const core = ['reader', 'author', 'app', 'posts', 'graph', 'e-reader-app', 'e-author-app', 'e-app-posts', 'e-app-graph', 'l-reader']
const push = [...core, 'fanout', 'timelines', 'e-app-fanout', 'e-fanout-graph', 'e-fanout-tl', 'e-app-tl']
const withCeleb = [...push, 'celeb', 'e-celeb-app']

const pullRead = (delay: number): PacketSpec => ({ path: ['reader', 'app', 'posts', 'app', 'reader'], kind: 'req', returnKind: 'res', delay, dur: 2.6 })
const pushRead = (delay: number): PacketSpec => ({ path: ['reader', 'app', 'timelines', 'app', 'reader'], kind: 'req', returnKind: 'hit', delay, dur: 2 })
const publish = (from: string, delay: number): PacketSpec[] => [
  { path: [from, 'app', 'posts'], kind: 'req', delay, dur: 1.3 },
  { path: ['app', 'fanout'], kind: 'req', delay: delay + 0.6, dur: 0.8 },
  { path: ['fanout', 'graph', 'fanout'], kind: 'hs', delay: delay + 1.4, dur: 1.2 },
  { path: ['fanout', 'timelines'], kind: 'hs', delay: delay + 2.6, dur: 0.7 },
]

export const newsFeed: Lesson = {
  id: 'news-feed',
  chapter: 'Études de cas',
  chapterIndex: 9,
  title: 'Concevoir un news feed',
  summary: 'Pousser les publications vers les abonnés, ou les rassembler à la lecture ? Et que faire des célébrités ?',
  minutes: 16,
  level: 'Avancé',
  scene: {
    nodes: [
      { id: 'reader', shape: 'laptop', at: [-7, 5] },
      { id: 'author', shape: 'laptop', at: [-7, -3], title: 'Auteur' },
      { id: 'celeb', shape: 'block', at: [-7, -9], icon: Star, title: 'Célébrité', size: 1, height: 0.9 },
      { id: 'app', shape: 'block', at: [-1, 1], icon: Server, title: 'App' },
      { id: 'posts', shape: 'cylinder', at: [5, 1], icon: Database, title: 'Publications' },
      { id: 'graph', shape: 'cylinder', at: [5, 7], icon: Users, title: 'Abonnements' },
      { id: 'fanout', shape: 'block', at: [5, -5], icon: ListOrdered, title: 'Fan-out', size: 1, height: 1 },
      { id: 'timelines', shape: 'cylinder', at: [11, -5], icon: ListOrdered, title: 'Timelines (fils)', subtitle: 'Redis' },
    ],
    edges: [
      { id: 'e-reader-app', from: 'reader', to: 'app', via: [[-4, 5], [-4, 1]], arrow: 'both' },
      { id: 'e-author-app', from: 'author', to: 'app', via: [[-4, -3], [-4, 1]] },
      { id: 'e-celeb-app', from: 'celeb', to: 'app', via: [[-4, -9], [-4, 1]] },
      { id: 'e-app-posts', from: 'app', to: 'posts', arrow: 'both' },
      { id: 'e-app-graph', from: 'app', to: 'graph', via: [[2, 1], [2, 7]], arrow: 'both' },
      { id: 'e-app-fanout', from: 'app', to: 'fanout', via: [[2, 1], [2, -5]] },
      { id: 'e-fanout-graph', from: 'fanout', to: 'graph', via: [[8, -5], [8, 7]], style: 'dashed', arrow: 'both' },
      { id: 'e-fanout-tl', from: 'fanout', to: 'timelines' },
      { id: 'e-app-tl', from: 'app', to: 'timelines', via: [[-1, -9], [11, -9]], arrow: 'both' },
    ],
    labels: [{ id: 'l-reader', node: 'reader', text: 'lecteur · suit 300 comptes', icon: Laptop, dy: 92 }],
  },
  objectives: [
    { text: 'Cadrer un système read-heavy', atStep: 2 },
    { text: 'Fan-out on read contre fan-out on write', atStep: 5 },
    { text: 'Le problème des célébrités et l’approche hybride', atStep: 7 },
    { text: 'Cursor pagination et hydration du fil', atStep: 8 },
  ],
  steps: [
    {
      short: 'Exigences',
      title: 'Ce qu’on construit',
      badge: 'CONCEPT',
      body: [
        '« Conçois le **news feed** (fil d’actualité) d’un réseau social. » Un utilisateur publie ; ses abonnés voient la publication dans leur fil, **du plus récent au plus ancien**.',
        '**Non-functional requirements** (exigences non fonctionnelles) : le fil s’ouvre en **moins de 200 ms**, une publication apparaît chez les abonnés en **quelques secondes** (pas besoin d’instantané), et le système tient **des centaines de millions** d’utilisateurs.',
      ],
      show: core,
      packets: [{ path: ['author', 'app', 'posts'], kind: 'req', delay: 0, dur: 1.3 }, pullRead(1.2)],
    },
    {
      short: 'Estimations',
      title: 'On lit beaucoup plus qu’on ne publie',
      badge: 'CONCEPT',
      body: [
        'Supposons 300 M d’utilisateurs actifs par jour, qui publient en moyenne 0,5 fois : **~2 000 publications/s** (plus au pic).',
        'Ils ouvrent leur fil une dizaine de fois : **~35 000 lectures de fil/s**, et le triple au pic. Le système est **read-heavy** (dominé par la lecture) : c’est la lecture qu’il faut rendre bon marché.',
      ],
      show: core,
      packets: [pullRead(0), pullRead(0.4), pullRead(0.8), pullRead(1.2), { path: ['author', 'app', 'posts'], kind: 'req', delay: 0.6, dur: 1.3 }],
      metrics: [
        { label: 'Publications', value: 2000, unit: '/s' },
        { label: 'Lectures de fil', value: 35000, unit: '/s', tone: 'warn' },
      ],
    },
    {
      short: 'Données',
      title: 'Deux tables',
      badge: 'CONCEPT',
      body: [
        '**Publications** : `(post_id, auteur, date, texte, médias)`, shardée par auteur. **Abonnements** : `(abonné, suivi)`, avec un index dans les deux sens (« qui je suis » et « qui me suit »).',
        'Les médias vont dans un **object storage** (stockage objet) derrière un CDN ; la table ne garde que leur adresse.',
      ],
      show: core,
      labels: [
        { id: 'l-posts', node: 'posts', text: 'post_id · auteur · date', tone: 'code', dx: 150, dy: 0 },
        { id: 'l-graph', node: 'graph', text: 'abonné → suivi', tone: 'code', dx: 130, dy: 0 },
      ],
    },
    {
      short: 'Pull',
      title: 'Construire le fil à la lecture',
      badge: 'PROBLÈME',
      body: [
        'Approche naïve, le **fan-out on read** (fan-out à la lecture) ou **pull** : à l’ouverture, on récupère les 300 comptes suivis, on lit leurs dernières publications, on **fusionne** et on trie.',
        '300 lectures, sur des shards différents, pour **chaque** ouverture de fil, 100 000 fois par seconde. La latence est celle du shard le plus lent : **plus de 400 ms**.',
      ],
      show: core,
      states: { posts: { status: 'hot', badge: '300 requêtes / fil' } },
      packets: [
        { path: ['reader', 'app', 'graph', 'app'], kind: 'req', delay: 0, dur: 1.6 },
        ...[0, 0.15, 0.3, 0.45, 0.6].map((d) => ({ path: ['app', 'posts', 'app'], kind: 'hs' as const, delay: 1.6 + d, dur: 1.2 })),
        { path: ['app', 'reader'], kind: 'res', delay: 3.4, dur: 0.9 },
      ],
      metrics: [{ label: 'Fil p95', value: 420, unit: 'ms', tone: 'danger' }],
    },
    {
      short: 'Push',
      title: 'Pré-calculer le fil à l’écriture',
      badge: 'CONCEPT',
      body: [
        'Approche **push**, ou **fan-out on write** (fan-out à l’écriture) : quand l’auteur publie, des workers de **fan-out** lisent la liste de ses abonnés et ajoutent l’identifiant de la publication **en tête de la timeline** (fil pré-calculé) de chacun.',
        'Chaque timeline est une liste en mémoire (Redis), tronquée aux ~800 dernières entrées, comme chez Twitter en 2012. Ouvrir son fil devient **une seule lecture** : de l’ordre de 20 ms.',
        'On a déplacé le travail de la lecture (fréquente) vers l’écriture (rare). 200 abonnés → 200 écritures par publication, en arrière-plan.',
      ],
      show: push,
      packets: [...publish('author', 0), pushRead(3.2)],
      metrics: [{ label: 'Fil p95', value: 25, unit: 'ms', tone: 'success' }],
    },
    {
      short: 'Célébrités',
      title: 'Le problème des célébrités',
      badge: 'PROBLÈME',
      body: [
        'Une chanteuse suivie par **50 millions** de personnes publie. En push, il faut écrire dans **50 millions de timelines**.',
        'Même à 600 000 écritures/s, cela prend **plus d’une minute**, pendant laquelle ses fans ne voient rien et la queue de fan-out prend du retard pour tout le monde. Et elle publie dix fois par jour.',
      ],
      show: withCeleb,
      states: { fanout: { status: 'hot', badge: '50 M timelines à écrire' }, celeb: { badge: '50 M abonnés', status: 'warn' } },
      packets: [
        { path: ['celeb', 'app', 'fanout'], kind: 'req', delay: 0, dur: 1.4 },
        ...[0, 0.2, 0.4, 0.6, 0.8, 1, 1.2].map((d) => ({ path: ['fanout', 'timelines'], kind: 'hs' as const, delay: 1.4 + d, dur: 0.7 })),
      ],
      metrics: [{ label: 'Visibilité', value: 83, unit: 's', tone: 'danger' }],
    },
    {
      short: 'Hybride',
      title: 'L’approche hybride',
      badge: 'À RETENIR',
      body: [
        'On combine : **push** pour les comptes ordinaires (l’immense majorité), **pull** pour les quelques comptes à très nombreux abonnés.',
        'À l’ouverture, l’app lit la timeline pré-calculée, puis va chercher les dernières publications des **quelques célébrités** suivies, et fusionne. Quelques lectures en plus au lieu de 300, et plus aucune tempête d’écritures.',
        'C’est, dans les grandes lignes, ce que décrivait Twitter en 2012 : plus de fan-out pour les comptes les plus suivis, leurs tweets étant fusionnés à la lecture.',
      ],
      show: withCeleb,
      states: { celeb: { badge: 'lue à la demande', status: 'ok' } },
      packets: [
        { path: ['celeb', 'app', 'posts'], kind: 'req', delay: 0, dur: 1.4 },
        { path: ['reader', 'app', 'timelines', 'app'], kind: 'req', returnKind: 'hit', delay: 1, dur: 1.6 },
        { path: ['app', 'posts', 'app', 'reader'], kind: 'hs', delay: 2.6, dur: 1.6 },
      ],
      metrics: [
        { label: 'Fil p95', value: 60, unit: 'ms', tone: 'success' },
        { label: 'Visibilité', value: 2, unit: 's', tone: 'success' },
      ],
    },
    {
      short: 'Hydration',
      title: 'Du fil d’identifiants à la page',
      badge: 'CONCEPT',
      body: [
        'Le fil en cache ne contient que des **identifiants**. Pour afficher la page, on fait l’**hydration** (hydratation) : on récupère les 20 publications (texte, auteur, compteurs) en une requête groupée, depuis un cache de publications.',
        'On fait de la **cursor pagination** (pagination par curseur, « après le post 9f3a ») : le fil reçoit sans cesse de nouveaux éléments, un offset produirait des doublons.',
        'Le tri peut ensuite cesser d’être chronologique : un service de **ranking** (classement) réordonne les candidats selon l’intérêt prévu.',
      ],
      show: withCeleb,
      packets: [pushRead(0), { path: ['app', 'posts', 'app'], kind: 'hs', delay: 2, dur: 1.2 }],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Une question de suivi classique.'],
      show: withCeleb,
      quiz: {
        question: 'Un utilisateur **inactif depuis 6 mois** revient. Sa timeline pré-calculée a expiré du cache. Que fait-on ?',
        choices: [
          'On lui montre un fil vide',
          'On reconstruit son fil en pull à la demande, puis on le remet en cache',
          'On garde en mémoire les timelines de tous les utilisateurs pour toujours',
          'On rejoue tout le fan-out des 6 derniers mois',
        ],
        answer: 1,
        explanation:
          'Garder en mémoire les timelines des inactifs coûterait très cher pour rien. On ne pré-calcule que pour les utilisateurs actifs ; pour les autres, on reconstruit en pull une fois (lent, mais rare), puis le push reprend.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : le news feed',
      badge: 'EXERCICE',
      body: [],
      sandbox: feedFanout,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['Le déroulé type.'],
      cheatsheet: {
        title: 'News feed',
        sections: [
          {
            heading: 'Cadrage',
            items: [
              '~2 000 publications/s, ~35 000 lectures de fil/s : **read-heavy** (lecture dominante).',
              'Fil en < 200 ms, visibilité en quelques secondes : eventual consistency (cohérence à terme).',
            ],
          },
          {
            heading: 'Fan-out',
            items: [
              '**Pull** (fan-out on read) : simple, pas d’écriture, mais lecture lente (N comptes suivis).',
              '**Push** (fan-out on write) : lecture en O(1), écriture × abonnés, en arrière-plan via une message queue (file de messages).',
              '**Hybride** : push pour tous, pull pour les célébrités.',
            ],
          },
          {
            heading: 'Stockage',
            items: [
              'Timelines (fils pré-calculés) = listes d’IDs en mémoire (Redis), tronquées (~800).',
              'Publications shardées par auteur, cache de publications pour l’hydration (hydratation).',
              'Médias en object storage (stockage objet) + CDN.',
            ],
          },
          {
            heading: 'Détails',
            items: [
              '**Cursor pagination** (pagination par curseur).',
              'Ne pré-calculer que pour les **actifs**.',
              'Suppression / blocage : filtrer à la lecture.',
            ],
          },
        ],
        questions: [
          {
            q: 'Comment supprimer une publication déjà poussée dans 10 000 timelines ?',
            a: 'On ne la retire pas de chaque timeline : on la marque supprimée dans la table des publications, et l’hydration la filtre à la lecture. Un nettoyage paresseux peut retirer l’ID plus tard.',
          },
          {
            q: 'Où placer la limite entre push et pull ?',
            a: 'Au-delà d’un seuil d’abonnés (par exemple 100 000 à 1 million) ou d’après le coût réel du fan-out. Le seuil se règle avec les metrics (métriques) : temps de fan-out, latence de lecture, nombre de célébrités suivies par lecteur.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : pull, push et la célébrité',
      badge: 'PRATIQUE',
      body: [
        'Dans PostgreSQL, tu crées 10 000 utilisateurs qui suivent chacun 300 comptes, et une célébrité suivie par tous. Tu mesures la lecture d’un fil en pull puis en push, et le coût d’une publication en fan-out on write.',
      ],
      practice: {
        goal: 'Tu vois la lecture en pull coûter des dizaines de fois plus cher que la lecture d’une timeline pré-calculée, et une publication de la célébrité écrire 33 fois plus de lignes que celle d’un compte ordinaire.',
        needs: ['labo'],
        minutes: 20,
        steps: [
          { text: 'Démarre le labo et ouvre `psql`. Les commandes suivantes se collent dans `psql`.', code: 'cd lab\ndocker compose up -d --build --wait\ndocker compose exec db psql -U lab' },
          {
            text: 'Crée les deux tables. L’utilisateur `u` suit 300 comptes, tous suivent le compte 1 (la célébrité), et chaque compte a 20 publications réparties sur 30 jours. Compte une vingtaine de secondes.',
            code: "\\timing on\nCREATE TABLE follows (follower int, followee int, PRIMARY KEY (follower, followee));\nINSERT INTO follows SELECT u, (u + 31 * k) % 10000 + 1 FROM generate_series(1, 10000) u, generate_series(1, 300) k;\nINSERT INTO follows SELECT u, 1 FROM generate_series(2, 10000) u ON CONFLICT DO NOTHING;\nCREATE INDEX ON follows (followee);\nCREATE TABLE posts (id bigserial PRIMARY KEY, author int, created_at timestamptz, body text);\nINSERT INTO posts (author, created_at, body) SELECT a, now() - random() * interval '30 days', 'publication ' || n FROM generate_series(1, 10000) a, generate_series(1, 20) n;\nCREATE INDEX ON posts (author, created_at DESC);\nANALYZE;",
          },
          {
            text: 'Le fan-out on read : l’utilisateur 42 ouvre son fil. On joint ses abonnements aux publications, on trie, on garde les 20 plus récentes. Lance la requête deux ou trois fois et lis la dernière ligne, `Execution Time`.',
            code: 'EXPLAIN ANALYZE SELECT p.id, p.author, p.created_at FROM follows f JOIN posts p ON p.author = f.followee WHERE f.follower = 42 ORDER BY p.created_at DESC LIMIT 20;',
          },
          {
            text: 'Le fan-out on write : on pré-calcule la timeline de 42 (dans un vrai système, en Redis, au fil des publications). Lire le fil ne touche plus qu’une seule clé. Lance la lecture deux ou trois fois.',
            code: 'CREATE TABLE timelines (user_id int, post_id bigint, created_at timestamptz, PRIMARY KEY (user_id, created_at, post_id));\nINSERT INTO timelines SELECT 42, p.id, p.created_at FROM follows f JOIN posts p ON p.author = f.followee WHERE f.follower = 42;\nEXPLAIN ANALYZE SELECT post_id FROM timelines WHERE user_id = 42 ORDER BY created_at DESC LIMIT 20;',
          },
          {
            text: "Le prix du push : une publication s’écrit dans la timeline de chaque abonné. Fais publier le compte ordinaire 5000, puis la célébrité, et compare le nombre de lignes écrites et le temps.",
            code: "WITH p AS (INSERT INTO posts (author, created_at, body) VALUES (5000, now(), 'bonjour') RETURNING id, created_at) INSERT INTO timelines SELECT f.follower, p.id, p.created_at FROM follows f, p WHERE f.followee = 5000;\nWITH p AS (INSERT INTO posts (author, created_at, body) VALUES (1, now(), 'nouveau titre !') RETURNING id, created_at) INSERT INTO timelines SELECT f.follower, p.id, p.created_at FROM follows f, p WHERE f.followee = 1;",
          },
        ],
        check: [
          'En pull, `Execution Time` dépasse 10 ms (entre 11 et 64 ms sur la machine de test, la première fois étant la plus lente) : PostgreSQL rassemble environ 6 000 publications de 301 comptes pour en garder 20.',
          'En push, `Execution Time` passe sous 1 ms (entre 0,06 et 0,9 ms sur la machine de test, la première fois étant la plus lente).',
          'Le compte 5000 écrit `INSERT 0 300`, la célébrité `INSERT 0 9999` : 33 fois plus d’écritures pour une seule publication, et 50 millions avec les abonnés de l’étape « Célébrités ».',
        ],
        more: [
          'Écris la lecture hybride : la timeline de 42, plus les dernières publications du compte 1 lues à la demande, fusionnées avec `UNION ALL` et triées par date. Mesure-la comme les deux autres.',
          'Ajoute la cursor pagination : la page suivante du fil de 42, avec `WHERE created_at < …` au lieu d’un `OFFSET`.',
        ],
      },
    },
  ],
}

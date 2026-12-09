import { Database, Laptop, ListTree, Server } from 'lucide-react'
import type { Lesson } from '../lesson/types'
import type { PacketSpec } from '../iso/types'
import { indexTuning } from './sims/indexTuning'

const base = ['users', 'app', 'db', 'e-users-app', 'e-app-db', 'l-users']
const withIdx = [...base, 'idx', 'e-db-idx']

const query = (delay: number, slow = false): PacketSpec => ({
  path: ['users', 'app', 'db', 'app', 'users'],
  kind: 'req',
  returnKind: 'res',
  delay,
  dur: slow ? 4.2 : 2.2,
})
const viaIdx = (delay: number): PacketSpec[] => [
  { path: ['users', 'app', 'db'], kind: 'req', delay, dur: 1.2 },
  { path: ['db', 'idx', 'db'], kind: 'hs', delay: delay + 1.2, dur: 0.9 },
  { path: ['db', 'app', 'users'], kind: 'res', delay: delay + 2.1, dur: 1.2 },
]

export const indexes: Lesson = {
  id: 'indexes',
  chapter: 'Databases',
  chapterIndex: 3,
  title: 'Les index',
  summary: 'Passer de 4 secondes à 2 millisecondes sans changer de serveur, et savoir ce que ça coûte.',
  minutes: 13,
  level: 'Intermédiaire',
  scene: {
    nodes: [
      { id: 'users', shape: 'laptop', at: [-7, 2] },
      { id: 'app', shape: 'block', at: [-1, 2], icon: Server, title: 'App' },
      { id: 'db', shape: 'cylinder', at: [5, 2], icon: Database, title: 'orders', subtitle: '50 M lignes', height: 1.9, size: 1.2 },
      { id: 'idx', shape: 'slab', at: [5, -4.5], icon: ListTree, title: 'Index', subtitle: 'B-tree', size: 1.2 },
    ],
    edges: [
      { id: 'e-users-app', from: 'users', to: 'app', arrow: 'both' },
      { id: 'e-app-db', from: 'app', to: 'db', arrow: 'both' },
      { id: 'e-db-idx', from: 'db', to: 'idx', style: 'dashed', arrow: 'both' },
    ],
    labels: [{ id: 'l-users', node: 'users', text: 'Mes commandes', icon: Laptop, dy: 92 }],
  },
  objectives: [
    { text: 'Ce qu’est un index B-tree', atStep: 2 },
    { text: 'Lire un execution plan', atStep: 3 },
    { text: 'Composite index, ordre des colonnes, covering index', atStep: 5 },
    { text: 'Le coût d’un index, et l’alternative LSM tree', atStep: 8 },
  ],
  steps: [
    {
      short: 'Lenteur',
      title: 'La page qui ralentit avec le temps',
      badge: 'PROBLÈME',
      body: [
        'Au lancement, la page « Mes commandes » s’affichait instantanément. Deux ans plus tard, la table `orders` a **50 millions** de lignes et la page met **4 secondes**.',
        'Pour trouver les commandes d’un client, la base **lit toutes les lignes** une par une : c’est un **full scan** (parcours complet) de la table. Le temps grandit avec la table.',
      ],
      show: base,
      states: { db: { status: 'hot', badge: 'lit 50 M lignes' } },
      labels: [{ id: 'l-q', node: 'app', text: 'WHERE customer_id = 42', tone: 'code', dy: 95 }],
      packets: [query(0, true), query(1.4, true)],
      metrics: [{ label: 'Requête', value: 4000, unit: 'ms', tone: 'danger' }],
    },
    {
      short: 'B-tree',
      title: 'Un index, comme à la fin d’un livre',
      badge: 'CONCEPT',
      body: [
        'Un **index** est une structure à part, **triée** par la colonne indexée, qui pointe vers les lignes. Le plus courant est le **B-tree** (arbre B) : chaque nœud en contient des centaines d’autres.',
        'Pour 50 millions de lignes, l’arbre n’a que **3 ou 4 niveaux** : quelques lectures pour trouver n’importe quel client, au lieu de 50 millions. Le temps ne grandit plus qu’avec le logarithme de la taille.',
      ],
      show: withIdx,
      states: { idx: { badge: '3–4 niveaux', status: 'ok' } },
      labels: [{ id: 'l-create', node: 'idx', text: 'CREATE INDEX ON orders (customer_id)', tone: 'code', dx: 0, dy: -100 }],
      packets: [...viaIdx(0), ...viaIdx(1.6)],
      metrics: [{ label: 'Requête', value: 3, unit: 'ms', tone: 'success' }],
    },
    {
      short: 'EXPLAIN',
      title: 'Demander à la base ce qu’elle fait',
      badge: 'ASTUCE',
      body: [
        'Ne devine pas : `EXPLAIN ANALYZE` affiche l’**execution plan** (plan d’exécution). `Seq Scan` veut dire « je lis toute la table » ; `Index Scan` veut dire « j’utilise un index ».',
        'Le plan donne aussi le nombre de lignes lues et le temps de chaque étape. C’est le premier réflexe face à une requête lente, avant d’ajouter des serveurs ou un cache.',
      ],
      show: withIdx,
      labels: [
        { id: 'l-seq', node: 'app', text: 'Seq Scan · 50 000 000 lignes · 4 012 ms', tone: 'danger', dy: 95 },
        { id: 'l-iscan', node: 'idx', text: 'Index Scan · 214 lignes · 2,9 ms', tone: 'success', dx: 0, dy: -100 },
      ],
      packets: viaIdx(0),
    },
    {
      short: 'Composite',
      title: 'Composite index : l’ordre des colonnes compte',
      badge: 'À RETENIR',
      body: [
        'La page trie par date : `WHERE customer_id = 42 ORDER BY created_at DESC LIMIT 20`. Avec un index sur `customer_id` seul, la base trouve les 214 commandes, puis **les trie** à chaque fois.',
        'Un **composite index** (index composite) `(customer_id, created_at)` range les commandes de chaque client **déjà triées par date** : la base lit les 20 premières et s’arrête.',
        'Mais l’ordre compte, comme dans un annuaire trié par (nom, prénom) : impossible d’y trouver vite tous les « Julie ». La colonne filtrée par **égalité** vient en premier.',
      ],
      show: withIdx,
      labels: [{ id: 'l-comp', node: 'idx', text: '(customer_id, created_at)', tone: 'code', dx: 0, dy: -100 }],
      packets: viaIdx(0),
      metrics: [
        { label: '(customer_id)', value: 25, unit: 'ms', tone: 'warn' },
        { label: '(customer_id, created_at)', value: 2, unit: 'ms', tone: 'success' },
      ],
    },
    {
      short: 'Covering',
      title: 'Le covering index',
      badge: 'CONCEPT',
      body: [
        'Même avec le bon index, la base doit ensuite aller chercher chaque ligne dans la table pour lire les autres colonnes (`total`, `status`).',
        'Si on **ajoute ces colonnes à l’index** (`INCLUDE (total, status)`), l’index contient tout ce que la requête demande : la table n’est presque plus lue (PostgreSQL ne la consulte que pour les pages récemment modifiées). C’est un **covering index** (index couvrant).',
      ],
      show: withIdx,
      labels: [{ id: 'l-incl', node: 'idx', text: '… INCLUDE (total, status)', tone: 'code', dx: 0, dy: -100 }],
      packets: [
        { path: ['users', 'app', 'db', 'idx'], kind: 'req', delay: 0, dur: 1.8 },
        { path: ['idx', 'db', 'app', 'users'], kind: 'res', delay: 1.9, dur: 1.6 },
      ],
    },
    {
      short: 'Coût',
      title: 'Un index n’est pas gratuit',
      badge: 'PROBLÈME',
      body: [
        'Chaque `INSERT`, `UPDATE` ou `DELETE` doit **mettre à jour chaque index** de la table. Dix index : une insertion devient onze écritures. Et chaque index occupe de la place sur disque et en mémoire.',
        'Indexer « toutes les colonnes au cas où » ralentit les écritures pour des requêtes qui n’existent pas. On indexe **les requêtes réelles**, et on supprime les index jamais utilisés.',
      ],
      show: withIdx,
      states: { db: { status: 'hot', badge: '1 insert → 8 écritures' } },
      packets: [0, 0.25, 0.5, 0.75, 1].map((d) => ({ path: ['db', 'idx'], kind: 'hs' as const, delay: d, dur: 0.8 })),
    },
    {
      short: 'Selectivity',
      title: 'Tous les index ne servent pas',
      badge: 'ASTUCE',
      body: [
        'Un index sur `status` (« payée » pour 95 % des lignes) ne sert presque à rien : il pointe vers presque toute la table, et la base préfère la lire en entier. Un index est utile quand sa **selectivity** (sélectivité) est forte.',
        'Exception : un **partial index** (index partiel) sur les 5 % qui intéressent (`WHERE status = \'en_attente\'`) est petit et très efficace.',
      ],
      show: withIdx,
      labels: [{ id: 'l-partial', node: 'idx', text: 'CREATE INDEX … WHERE status = \'en_attente\'', tone: 'code', dx: 0, dy: -100 }],
      packets: viaIdx(0),
    },
    {
      short: 'LSM',
      title: 'Quand on écrit énormément : les LSM trees',
      badge: 'CONCEPT',
      body: [
        'Le B-tree modifie des pages **en place**, à des endroits aléatoires du disque. Sous un déluge d’écritures, c’est lui qui sature.',
        'Les moteurs à **LSM tree** (arbre LSM), comme Cassandra ou RocksDB, écrivent d’abord en mémoire, puis vident des fichiers **triés et immuables** sur disque, de façon séquentielle. Une **compaction** (compactage) en arrière-plan les fusionne.',
        'Écritures bien plus rapides ; lectures un peu plus coûteuses, car une clé peut se trouver dans plusieurs fichiers (des **Bloom filters** (filtres de Bloom) évitent la plupart des lectures inutiles).',
      ],
      show: withIdx,
      states: { idx: { badge: 'mémoire → fichiers triés', status: 'ok' } },
      packets: [0, 0.2, 0.4, 0.6].map((d) => ({ path: ['app', 'db', 'idx'], kind: 'hs' as const, delay: d, dur: 1.4 })),
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Une question de revue de code.'],
      show: withIdx,
      quiz: {
        question: 'Requête : `WHERE country = ? AND city = ? ORDER BY signup_date`. Quel index ?',
        choices: ['(signup_date, country, city)', '(country, city, signup_date)', 'Un index sur chaque colonne séparément', '(city)'],
        answer: 1,
        explanation:
          'Les colonnes filtrées par égalité d’abord (country, city), puis la colonne de tri : la base descend directement sur le bon pays et la bonne ville, et lit les lignes déjà triées par date. Trois index séparés ne se combinent pas aussi bien qu’un composite index.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : l’historique des commandes',
      badge: 'EXERCICE',
      body: [],
      sandbox: indexTuning,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['L’essentiel sur les index.'],
      cheatsheet: {
        title: 'Les index',
        sections: [
          {
            heading: 'Principe',
            items: [
              '**B-tree** (arbre B) : trié, O(log n), égalité, plages et tri.',
              '**Hash** : égalité seulement.',
              '`EXPLAIN ANALYZE` avant toute optimisation.',
            ],
          },
          {
            heading: 'Bien indexer',
            items: [
              '**Composite index** (index composite) : égalité d’abord, puis plage ou tri.',
              '**Covering index** (index couvrant, `INCLUDE`) : la table n’est (presque) plus lue.',
              '**Partial index** (index partiel) : seulement les lignes intéressantes.',
              'Colonnes à forte **selectivity** (sélectivité) uniquement.',
            ],
          },
          {
            heading: 'Coût',
            items: [
              'Chaque index ralentit les écritures et prend de la place.',
              'Supprimer les index inutilisés.',
              'Créer un index sur une grosse table : en ligne (`CONCURRENTLY`).',
            ],
          },
          {
            heading: 'Moteurs',
            items: [
              '**B-tree** : lectures rapides, écritures en place.',
              '**LSM tree** (arbre LSM) : écritures séquentielles, compaction (compactage), Bloom filters (filtres de Bloom).',
            ],
          },
        ],
        questions: [
          {
            q: 'Une requête est lente en production. Que fais-tu ?',
            a: 'Je regarde l’execution plan (plan d’exécution) avec EXPLAIN ANALYZE : full scan ? tri coûteux ? estimations de lignes fausses ? Je crée l’index qui correspond aux filtres et au tri (composite index, éventuellement covering index), je vérifie le nouveau plan, et je surveille le coût en écriture.',
          },
          {
            q: 'B-tree ou LSM ?',
            a: 'B-tree pour une charge dominée par les lectures et les requêtes variées (PostgreSQL, MySQL). LSM pour des écritures massives et des lectures par clé (Cassandra, RocksDB), au prix de la compaction et de lectures un peu plus chères.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : de Seq Scan à Index Only Scan',
      badge: 'PRATIQUE',
      body: ['Tu remplis une table `orders` de 2 millions de lignes, tu suis son execution plan à chaque index ajouté, puis tu mesures ce que ces index coûtent aux écritures.'],
      practice: {
        goal: 'Tu vois le plan passer de `Seq Scan` à `Index Only Scan`, et le temps de la requête passer de plusieurs dizaines de millisecondes à une fraction de milliseconde. Puis tu vois les mêmes index rendre une grosse insertion plusieurs fois plus lente.',
        needs: ['labo'],
        minutes: 25,
        steps: [
          { text: 'Démarre le labo, puis ouvre psql dans la base. Toutes les commandes suivantes se tapent dans psql.', code: 'cd lab\ndocker compose up -d --build --wait\ndocker compose exec db psql -U lab' },
          {
            text: 'Crée la table et remplis-la : 2 millions de commandes, 20 000 clients (une centaine de commandes chacun), 5 % en attente. Compte une dizaine de secondes. `VACUUM ANALYZE` met à jour les statistiques du planificateur.',
            code: `\\timing on\nCREATE TABLE orders (id bigserial PRIMARY KEY, customer_id int NOT NULL, created_at timestamptz NOT NULL, total int NOT NULL, status text NOT NULL);\nINSERT INTO orders (customer_id, created_at, total, status) SELECT (random() * 20000)::int, now() - random() * interval '2 years', (random() * 20000)::int, CASE WHEN random() < 0.95 THEN 'payee' ELSE 'en_attente' END FROM generate_series(1, 2000000);\nVACUUM ANALYZE orders;`,
          },
          {
            text: 'Demande l’execution plan de la page « Mes commandes » du client 42. Garde cette requête sous la main : tu la relanceras après chaque index (flèche du haut dans psql).',
            code: 'EXPLAIN ANALYZE SELECT created_at, total, status FROM orders WHERE customer_id = 42 ORDER BY created_at DESC LIMIT 20;',
          },
          { text: 'Ajoute un index sur `customer_id`, puis relance le même `EXPLAIN ANALYZE`.', code: 'CREATE INDEX orders_customer ON orders (customer_id);' },
          {
            text: 'Ajoute le composite index `(customer_id, created_at)` et relance `EXPLAIN ANALYZE`. Puis ajoute le covering index, qui contient aussi `total` et `status`, et relance-le encore. `VACUUM` met à jour la carte des pages dont PostgreSQL a besoin pour ne pas relire la table.',
            code: 'CREATE INDEX orders_customer_date ON orders (customer_id, created_at);\nCREATE INDEX orders_covering ON orders (customer_id, created_at) INCLUDE (total, status);\nVACUUM orders;',
          },
          {
            text: 'Mesure le coût en écriture : insère 200 000 commandes avec les trois index, puis supprime-les et refais la même insertion. Compare les `Time:` affichés.',
            code: `INSERT INTO orders (customer_id, created_at, total, status) SELECT (random() * 20000)::int, now(), 100, 'payee' FROM generate_series(1, 200000);\nDROP INDEX orders_customer, orders_customer_date, orders_covering;\nINSERT INTO orders (customer_id, created_at, total, status) SELECT (random() * 20000)::int, now(), 100, 'payee' FROM generate_series(1, 200000);`,
          },
        ],
        check: [
          'Sans index : `Parallel Seq Scan on orders`, `Rows Removed by Filter` d’environ 666 000 par processus, et une `Execution Time` de quelques dizaines de millisecondes.',
          'Avec `(customer_id)` : `Bitmap Index Scan on orders_customer`, puis un `Sort` de la centaine de commandes du client, autour d’une milliseconde.',
          'Avec `(customer_id, created_at)` : `Index Scan Backward`, sans `Sort`, sous la milliseconde. Avec le covering index : `Index Only Scan Backward` et `Heap Fetches: 0`, autour de 0,1 ms.',
          'L’insertion de 200 000 lignes prend plusieurs secondes avec les trois index (3 à 5 s ici), contre une seconde ou moins sans eux.',
        ],
        more: [
          `Crée un index sur \`status\` et regarde si le plan l’utilise pour \`WHERE status = 'payee'\`, puis pour \`WHERE status = 'en_attente'\`. Compare avec un partial index \`WHERE status = 'en_attente'\`.`,
          `Compare la taille de la table et celle de ses index avec \`pg_relation_size('orders')\` et \`pg_indexes_size('orders')\`, avant de supprimer les index.`,
        ],
      },
    },
  ],
}

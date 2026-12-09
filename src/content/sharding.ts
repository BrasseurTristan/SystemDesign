import { Database, Laptop, Route } from 'lucide-react'
import type { Lesson } from '../lesson/types'
import type { NodeState, PacketSpec } from '../iso/types'
import { shardKey } from './sims/shardKey'

const S = ['s1', 's2', 's3', 's4']
const Y = [-6, -2, 2, 6]
const mono = ['app', 'mono', 'e-app-mono', 'l-app']
const sharded = ['app', 'router', 'e-app-router', 'l-app', ...S.flatMap((s) => [s, `e-router-${s}`])]

const to = (shard: string, delay: number, kind: PacketSpec['kind'] = 'req'): PacketSpec => ({
  path: ['app', 'router', shard, 'router', 'app'],
  kind,
  returnKind: 'res',
  delay,
  dur: 2.2,
})

const badges = (labels: string[], loads?: number[]): Record<string, NodeState> =>
  Object.fromEntries(
    S.map((s, i) => [s, { badge: labels[i], load: loads?.[i], status: loads && loads[i] > 0.9 ? ('hot' as const) : undefined }]),
  )

export const sharding: Lesson = {
  id: 'sharding',
  chapter: 'Databases',
  chapterIndex: 3,
  title: 'Le sharding',
  summary: 'Découper une base trop grosse en plusieurs, et choisir la shard key qui ne crée pas de hot spot.',
  minutes: 15,
  level: 'Avancé',
  scene: {
    nodes: [
      { id: 'app', shape: 'laptop', at: [-6, 0], title: 'App' },
      { id: 'mono', shape: 'cylinder', at: [5, 0], icon: Database, title: 'Database (base)', subtitle: '20 To', height: 2.2, size: 1.4 },
      { id: 'router', shape: 'block', at: [0, 0], icon: Route, title: 'Router (routeur)', size: 1, height: 1 },
      ...S.map((id, i) => ({ id, shape: 'cylinder' as const, at: [7, Y[i]] as [number, number], icon: Database, title: `Shard ${i}` })),
    ],
    edges: [
      { id: 'e-app-mono', from: 'app', to: 'mono', arrow: 'both' },
      { id: 'e-app-router', from: 'app', to: 'router', arrow: 'both' },
      ...S.map((s, i) => ({ id: `e-router-${s}`, from: 'router', to: s, via: [[3.5, 0], [3.5, Y[i]]] as [number, number][], arrow: 'both' as const })),
    ],
    labels: [{ id: 'l-app', node: 'app', text: 'messagerie', icon: Laptop, dy: 92 }],
  },
  objectives: [
    { text: 'Quand la réplication ne suffit plus', atStep: 1 },
    { text: 'Router par hash(clé) % N', atStep: 3 },
    { text: 'Hot spots : plages, hot keys', atStep: 5 },
    { text: 'Scatter-gather et consistent hashing', atStep: 7 },
  ],
  steps: [
    {
      short: 'Trop gros',
      title: 'Une base que rien ne peut contenir',
      badge: 'PROBLÈME',
      body: [
        'La messagerie stocke **20 To** de messages et reçoit **2 000 écritures/s**. Dans cet exemple, sa machine arrive au bout (disque plein à 96 %), et les **replicas** (répliques) n’aident pas : **chacune doit rejouer toutes les écritures** et stocker tout.',
        'La réplication multiplie les lectures. Pour multiplier les **écritures** et le **stockage**, il faut **découper** les données.',
      ],
      show: mono,
      states: { mono: { status: 'hot', badge: 'disque 96 %' } },
      packets: Array.from({ length: 8 }, (_, i) => ({ path: ['app', 'mono'], kind: 'req' as const, delay: i * 0.25, dur: 1.2 })),
      metrics: [
        { label: 'Données', value: 20, unit: 'To', tone: 'danger' },
        { label: 'Écritures', value: 2000, unit: '/s', tone: 'danger' },
      ],
    },
    {
      short: 'Shards',
      title: 'Découper en shards',
      badge: 'CONCEPT',
      body: [
        'On répartit les données sur **plusieurs bases indépendantes**, les **shards**. Chacune contient une partie des utilisateurs, et ne voit qu’une partie du trafic.',
        'Un **router** (routeur : une bibliothèque dans l’app, ou un proxy) sait, pour chaque requête, **quel shard** contient la donnée.',
        'Quatre shards : jusqu’à quatre fois plus de stockage et d’écritures, si la charge est bien répartie.',
      ],
      show: sharded,
      states: badges(['5 To', '5 To', '5 To', '5 To']),
      packets: S.map((s, i) => to(s, i * 0.5)),
    },
    {
      short: 'Hash',
      title: 'Choisir le shard : hash(clé) % N',
      badge: 'CONCEPT',
      body: [
        'On choisit une **shard key** (clé de partitionnement), par exemple `user_id`. Le router calcule `hash(user_id) % 4` : le résultat (0 à 3) donne le shard.',
        'Le hachage mélange les identifiants : les utilisateurs se répartissent **uniformément**. Et tous les messages d’un utilisateur sont **sur le même shard** : afficher sa boîte de réception n’interroge qu’une base.',
      ],
      show: sharded,
      states: badges(['hash % 4 = 0', 'hash % 4 = 1', 'hash % 4 = 2', 'hash % 4 = 3'], [0.6, 0.62, 0.6, 0.61]),
      labels: [{ id: 'l-hash', node: 'router', text: 'hash(user_42) % 4 = 2', tone: 'code', dy: 90 }],
      packets: [to('s3', 0), to('s1', 0.6), to('s4', 1.2), to('s2', 1.8)],
    },
    {
      short: 'Plages',
      title: 'Par plage : le hot spot',
      badge: 'PROBLÈME',
      body: [
        'Autre idée : découper **par date**, un shard par trimestre. Les requêtes par période deviennent faciles…',
        '…mais **tous les nouveaux messages** tombent sur le shard du trimestre en cours. Il reçoit presque toutes les écritures pendant que les autres dorment : c’est un **hot spot** (point chaud).',
        'Le **range sharding** (découpage par plage) n’est bon que si les accès sont répartis sur toute la plage (par exemple par nom de famille).',
      ],
      show: sharded,
      states: badges(['T1', 'T2', 'T3', 'T4 · en cours'], [0.05, 0.05, 0.1, 1.4]),
      packets: [to('s4', 0), to('s4', 0.4), to('s4', 0.8), to('s4', 1.2), to('s3', 1.6)],
      metrics: [{ label: 'Shard T4', value: 140, unit: '%', tone: 'danger' }],
    },
    {
      short: 'Célébrité',
      title: 'La hot key',
      badge: 'PROBLÈME',
      body: [
        'Même avec `hash(user_id)`, un compte suivi par 50 millions de personnes, une **hot key** (clé célèbre), concentre une énorme part du trafic **sur un seul shard**.',
        'Solutions : traiter ces quelques clés à part (cache dédié, copies en lecture), ou **saler** la clé, le **salting** (`user_42#0` … `user_42#9`), pour étaler ses données sur plusieurs shards, au prix de lectures plus complexes.',
      ],
      show: sharded,
      states: badges(['', 'célébrité', '', ''], [0.5, 1.3, 0.5, 0.5]),
      packets: [to('s2', 0), to('s2', 0.3), to('s2', 0.6), to('s1', 0.9), to('s2', 1.2), to('s4', 1.5)],
    },
    {
      short: 'Scatter',
      title: 'La requête qui interroge tout le monde',
      badge: 'CONCEPT',
      body: [
        'Une requête **sans la clé** (« tous les messages contenant “facture” ») ne sait pas où chercher : le router l’envoie **à tous les shards** et fusionne les résultats. C’est le **scatter-gather**.',
        'Elle est aussi lente que le shard le plus lent, et charge toutes les bases. La clé se choisit donc d’après **la requête la plus fréquente**. Pour le reste, on utilise un **secondary index** (index secondaire) ou un moteur de recherche à part.',
      ],
      show: sharded,
      packets: [...S.map((s) => ({ path: ['app', 'router', s], kind: 'req' as const, delay: 0, dur: 1.2 })), ...S.map((s) => ({ path: [s, 'router', 'app'], kind: 'res' as const, delay: 1.4, dur: 1.2 }))],
    },
    {
      short: 'Rééquilibrer',
      title: 'Ajouter un shard sans tout déplacer',
      badge: 'CONCEPT',
      body: [
        'Avec `hash % N`, passer de 4 à 5 shards change le résultat pour **environ 80 % des clés** : presque toutes les données doivent déménager.',
        'Le **consistent hashing** (hachage cohérent) place shards et clés sur un **hash ring** (anneau) ; une clé va au shard suivant sur le hash ring. Ajouter un shard ne déplace qu’**une fraction des clés (de l’ordre de 1/N)**, prises à ses voisins sur le hash ring.',
        'En pratique, on découpe souvent en **beaucoup de petites partitions** (par exemple 1 024) réparties sur les machines : le **rebalancing** (rééquilibrage) déplace alors des partitions entières.',
      ],
      show: sharded,
      states: badges(['', '', '', 'nouveau'], [0.5, 0.5, 0.5, 0.25]),
      packets: [
        { path: ['s1', 'router', 's4'], kind: 'hs', delay: 0, dur: 1.4 },
        { path: ['s2', 'router', 's4'], kind: 'hs', delay: 0.7, dur: 1.4 },
        { path: ['s3', 'router', 's4'], kind: 'hs', delay: 1.4, dur: 1.4 },
      ],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Une décision à prendre en entretien.'],
      show: sharded,
      quiz: {
        question: 'Tu shardes la table des **commandes** d’un site e-commerce. La requête la plus fréquente est « les commandes du client X ». Quelle clé ?',
        choices: ['La date de commande', 'hash(customer_id)', 'hash(order_id)', 'Le pays de livraison'],
        answer: 1,
        explanation:
          'hash(customer_id) répartit uniformément et garde toutes les commandes d’un client sur un seul shard. La date crée un hot spot sur la période en cours, hash(order_id) éparpille les commandes d’un client (scatter-gather), et le pays, courant pour garder les données dans leur région, est ici trop déséquilibré.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : découper la messagerie',
      badge: 'EXERCICE',
      body: [],
      sandbox: shardKey,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['Ce qu’il faut savoir dire sur le sharding.'],
      cheatsheet: {
        title: 'Le sharding',
        sections: [
          {
            heading: 'Quand',
            items: [
              'En **dernier** : après index, cache, **replicas** (répliques), **scale up** (plus grosse machine) et **functional partitioning** (découpage par fonction, une base par domaine : utilisateurs, produits…).',
              'Quand les **écritures** ou le **volume** dépassent une machine.',
            ],
          },
          {
            heading: 'Stratégies',
            items: [
              '**Hash sharding** (par hash) : réparti, mais pas de requêtes par plage.',
              '**Range sharding** (par plage) : requêtes par plage faciles, risque de **hot spot** (point chaud).',
              '**Directory-based sharding** (par annuaire) : une table de correspondance clé → shard, flexible mais à maintenir.',
            ],
          },
          {
            heading: 'Bonne shard key',
            items: [
              'Une **shard key** (clé de partitionnement) avec beaucoup de valeurs, **réparties uniformément**.',
              'Présente dans **la requête la plus fréquente**.',
              'Gérer les **hot keys** (clés célèbres) à part : cache, **salting** (salage).',
            ],
          },
          {
            heading: 'Ce qu’on perd',
            items: [
              'Jointures et transactions **entre shards** (coûteuses ou impossibles).',
              'Requêtes sans clé → **scatter-gather**.',
              '**Rebalancing** (rééquilibrage) : **consistent hashing** (hachage cohérent) ou partitions virtuelles.',
            ],
          },
        ],
        questions: [
          {
            q: 'Comment générer des identifiants uniques sur plusieurs shards ?',
            a: 'Pas d’auto-incrément local, qui produirait des doublons. On utilise des UUID, ou des identifiants à la Snowflake (Twitter) : horodatage + numéro de machine + compteur, sur 64 bits, à peu près triables dans le temps et générés sans coordination.',
          },
          {
            q: 'Comment faire une transaction qui touche deux shards ?',
            a: 'On l’évite en choisissant une clé qui garde les données liées ensemble. Sinon, un **two-phase commit** (2PC, commit en deux phases), lent et bloquant, ou une **saga** : une suite d’étapes locales avec des **compensating transactions** (transactions compensatoires) en cas d’échec.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : des partitions dans PostgreSQL',
      badge: 'PRATIQUE',
      body: ['Tu découpes une table de messages en 4 partitions, par hash puis par plage de dates, et tu observes la répartition, le routage des requêtes et les hot spots.'],
      practice: {
        goal: 'Tu vois 400 000 messages se répartir presque à parts égales sur 4 partitions, une requête avec la shard key n’en lire qu’une, et une requête sans clé les lire toutes (scatter-gather). Puis tu vois une hot key, et un découpage par date, concentrer les écritures sur une seule partition.',
        needs: ['labo'],
        minutes: 20,
        steps: [
          {
            text: 'Démarre le labo, puis ouvre psql. PostgreSQL sait découper une table en **partitions**. Elles restent sur la même machine, mais il les choisit comme le ferait un router de shards. Les commandes suivantes se tapent dans psql.',
            code: 'cd lab\ndocker compose up -d --build --wait\ndocker compose exec db psql -U lab',
          },
          {
            text: 'Crée la table `messages`, découpée par hash de `user_id` en 4 partitions, `messages_0` à `messages_3`. Remplis-la avec 400 000 messages de 10 000 utilisateurs, puis compte les messages de chaque partition (`tableoid` indique celle d’une ligne).',
            code: `CREATE TABLE messages (user_id int NOT NULL, sent_at timestamptz NOT NULL, body text) PARTITION BY HASH (user_id);\nCREATE TABLE messages_0 PARTITION OF messages FOR VALUES WITH (MODULUS 4, REMAINDER 0);\nCREATE TABLE messages_1 PARTITION OF messages FOR VALUES WITH (MODULUS 4, REMAINDER 1);\nCREATE TABLE messages_2 PARTITION OF messages FOR VALUES WITH (MODULUS 4, REMAINDER 2);\nCREATE TABLE messages_3 PARTITION OF messages FOR VALUES WITH (MODULUS 4, REMAINDER 3);\nINSERT INTO messages SELECT (random() * 10000)::int, now() - random() * interval '365 days', 'message ' || i FROM generate_series(1, 400000) i;\nSELECT tableoid::regclass AS shard, count(*) FROM messages GROUP BY 1 ORDER BY 1;`,
          },
          {
            text: 'Compare le plan d’une requête qui donne la shard key et celui d’une requête qui ne la donne pas.',
            code: `EXPLAIN SELECT * FROM messages WHERE user_id = 42;\nEXPLAIN SELECT * FROM messages WHERE body = 'message 812';`,
          },
          {
            text: 'Une célébrité arrive : l’utilisateur 42 reçoit d’un coup 100 000 messages. Recompte.',
            code: `INSERT INTO messages SELECT 42, now(), 'célébrité ' || i FROM generate_series(1, 100000) i;\nSELECT tableoid::regclass AS shard, count(*) FROM messages GROUP BY 1 ORDER BY 1;`,
          },
          {
            text: 'Essaie le range sharding : une autre table, découpée par date en 4 trimestres, `messages_t1` (il y a un an) à `messages_t4` (le trimestre en cours). Elle reçoit d’abord 100 000 anciens messages répartis sur l’année, puis 50 000 nouveaux. Compte où sont allés les nouveaux.',
            code: `CREATE TABLE messages_by_date (user_id int NOT NULL, sent_at timestamptz NOT NULL, body text) PARTITION BY RANGE (sent_at);\nCREATE TABLE messages_t1 PARTITION OF messages_by_date FOR VALUES FROM (now() - interval '1 year') TO (now() - interval '9 months');\nCREATE TABLE messages_t2 PARTITION OF messages_by_date FOR VALUES FROM (now() - interval '9 months') TO (now() - interval '6 months');\nCREATE TABLE messages_t3 PARTITION OF messages_by_date FOR VALUES FROM (now() - interval '6 months') TO (now() - interval '3 months');\nCREATE TABLE messages_t4 PARTITION OF messages_by_date FOR VALUES FROM (now() - interval '3 months') TO (now() + interval '1 year');\nINSERT INTO messages_by_date SELECT (random() * 10000)::int, now() - random() * interval '360 days', 'ancien ' || i FROM generate_series(1, 100000) i;\nINSERT INTO messages_by_date SELECT (random() * 10000)::int, now(), 'nouveau ' || i FROM generate_series(1, 50000) i;\nSELECT tableoid::regclass AS shard, count(*) AS total, count(*) FILTER (WHERE body LIKE 'nouveau%') AS nouveaux FROM messages_by_date GROUP BY 1 ORDER BY 1;`,
          },
        ],
        check: [
          'Chacune des 4 partitions reçoit environ 100 000 messages.',
          'Avec `user_id = 42`, le plan ne lit qu’une partition (`Seq Scan on messages_…`). Avec `body = …`, il les lit toutes les quatre sous un `Parallel Append` : c’est le scatter-gather.',
          'Après la célébrité, une seule partition passe à environ 200 000 messages ; les trois autres restent vers 100 000.',
          'Par date, les anciens messages se répartissent sur les 4 trimestres (environ 25 000 chacun), mais les 50 000 nouveaux tombent tous dans `messages_t4` : c’est le hot spot.',
        ],
        more: [
          'Calcule la part des 10 000 utilisateurs qui changeraient de partition en passant de 4 à 5 avec `abs(hashtext(user_id::text)) % N`. La leçon annonce environ 80 %.',
          'Imagine un salting pour l’utilisateur 42 : comment étaler ses messages sur les 4 partitions, et que devient alors la lecture de sa boîte de réception ?',
        ],
      },
    },
  ],
}

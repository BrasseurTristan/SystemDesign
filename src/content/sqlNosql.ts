import { Columns3, Database, FileJson, KeyRound, Server } from 'lucide-react'
import type { Lesson } from '../lesson/types'
import type { PacketSpec } from '../iso/types'
import { dbChoice } from './sims/dbChoice'

const STORES = ['sql', 'kv', 'doc', 'wide']
const Y: Record<string, number> = { sql: -6, kv: -1, doc: 4, wide: 9 }
const only = (...ids: string[]) => ['app', ...ids.flatMap((id) => [id, `e-${id}`])]
const all = only(...STORES)

const call = (store: string, delay: number, kind: PacketSpec['kind'] = 'req'): PacketSpec => ({
  path: ['app', store, 'app'],
  kind,
  returnKind: 'res',
  delay,
  dur: 1.6,
})

export const sqlNosql: Lesson = {
  id: 'sql-nosql',
  chapter: 'Databases',
  chapterIndex: 3,
  title: 'SQL ou NoSQL ?',
  summary: 'Choisir une base d’après la forme des données et la façon de les lire, pas d’après la mode.',
  minutes: 13,
  level: 'Débutant',
  scene: {
    nodes: [
      { id: 'app', shape: 'block', at: [-3, 1.5], icon: Server, title: 'App' },
      { id: 'sql', shape: 'cylinder', at: [5, -6], icon: Database, title: 'SQL', subtitle: 'PostgreSQL' },
      { id: 'kv', shape: 'cylinder', at: [5, -1], icon: KeyRound, title: 'Key-value (clé-valeur)', subtitle: 'Redis' },
      { id: 'doc', shape: 'cylinder', at: [5, 4], icon: FileJson, title: 'Document store (base documents)', subtitle: 'MongoDB' },
      { id: 'wide', shape: 'cylinder', at: [5, 9], icon: Columns3, title: 'Wide-column (colonnes larges)', subtitle: 'Cassandra' },
    ],
    edges: STORES.map((id) => ({ id: `e-${id}`, from: 'app', to: id, via: [[1, 1.5], [1, Y[id]]] as [number, number][], arrow: 'both' as const })),
    labels: [],
  },
  objectives: [
    { text: 'Ce que garantit une base relationnelle (ACID)', atStep: 3 },
    { text: 'Key-value, document store, wide-column', atStep: 6 },
    { text: 'Ce qu’on échange en quittant SQL', atStep: 7 },
    { text: 'Choisir selon le besoin', atStep: 8 },
  ],
  steps: [
    {
      short: 'Le réflexe',
      title: '« NoSQL, ça passe mieux à l’échelle »',
      badge: 'PROBLÈME',
      body: [
        'En entretien, beaucoup choisissent MongoDB ou Cassandra « parce que ça scale ». Ce n’est pas une raison suffisante : PostgreSQL accepte des tables jusqu’à 32 To, et une seule machine bien dimensionnée va déjà très loin.',
        'Les bonnes questions portent sur **la forme des données** et **la façon de les lire** : faut-il des transactions ? lit-on par clé ou par critères ? le schéma change-t-il souvent ? combien d’écritures par seconde ?',
      ],
      show: only('sql'),
      packets: [call('sql', 0), call('sql', 0.8)],
    },
    {
      short: 'Relationnel',
      title: 'Le relationnel : des tables et des joins',
      badge: 'CONCEPT',
      body: [
        'Les données sont rangées dans des **tables** au schéma fixe, reliées par des clés : `users`, `orders`, `order_items`. Le langage SQL permet de poser **n’importe quelle question**, même imprévue, grâce aux **joins** (jointures).',
        'Le schéma est une contrainte, mais aussi une protection : la base refuse une commande sans client, un prix négatif, un e-mail en double.',
      ],
      show: only('sql'),
      labels: [{ id: 'l-join', node: 'sql', text: 'SELECT … FROM orders JOIN users …', tone: 'code', dx: 0, dy: 95 }],
      packets: [call('sql', 0), call('sql', 0.8)],
    },
    {
      short: 'ACID',
      title: 'Les transactions ACID',
      badge: 'À RETENIR',
      body: [
        'Un virement débite un compte et en crédite un autre. **Atomicity** (atomicité) : les deux ou aucun. **Consistency** (cohérence) : les contraintes restent vraies. **Isolation** : deux virements simultanés ne se mélangent pas. **Durability** (durabilité) : une fois confirmé, c’est écrit, même si le serveur s’éteint.',
        'C’est la grande force des bases relationnelles, et la raison pour laquelle on y range souvent l’argent.',
      ],
      show: only('sql'),
      labels: [{ id: 'l-tx', node: 'sql', text: 'BEGIN · UPDATE −50 · UPDATE +50 · COMMIT', tone: 'code', dx: 0, dy: 95 }],
      packets: [{ path: ['app', 'sql', 'app'], kind: 'req', returnKind: 'hit', delay: 0, dur: 2 }],
    },
    {
      short: 'Key-value',
      title: 'Key-value : le plus simple et le plus rapide',
      badge: 'CONCEPT',
      body: [
        'Un **key-value store** (base clé-valeur) offre surtout deux opérations : `GET clé` / `SET clé valeur` (certains gardent les clés triées et lisent aussi par plage). Pas de requête par critère, pas de join. En échange, avec un key-value store en mémoire comme Redis, des lectures **sous la milliseconde**, et un **partitioning** (partitionnement) trivial par clé.',
        'Parfait pour les sessions, les caches, les compteurs, les paniers. Inutilisable dès qu’on veut « tous les utilisateurs de Lyon ».',
      ],
      show: only('sql', 'kv'),
      labels: [{ id: 'l-kv', node: 'kv', text: 'GET session:8f3a', tone: 'code', dx: 140, dy: 0 }],
      packets: [call('kv', 0, 'hit'), call('kv', 0.3, 'hit'), call('kv', 0.6, 'hit'), call('kv', 0.9, 'hit')],
      metrics: [{ label: 'Lecture', value: 0.3, unit: 'ms', decimals: 1, tone: 'success' }],
    },
    {
      short: 'Document store',
      title: 'Document store : des objets entiers',
      badge: 'CONCEPT',
      body: [
        'Dans un **document store** (base documents), chaque enregistrement est un **document JSON**, avec ses champs imbriqués : un produit et ses variantes, un article et ses commentaires. On lit l’objet entier en une fois, sans join.',
        'Le schéma est **souple** : un vélo a une taille de cadre, un casque un tour de tête. Les joins (`$lookup` dans MongoDB) et les transactions entre documents existent mais coûtent plus cher : on regroupe dans un document ce qu’on lit ensemble. C’est de la **denormalization** (dénormalisation) : une donnée copiée à plusieurs endroits doit être mise à jour partout.',
      ],
      show: only('sql', 'kv', 'doc'),
      labels: [{ id: 'l-doc', node: 'doc', text: '{ "nom": "Vélo", "cadre": "M", "variantes": [...] }', tone: 'code', dx: 0, dy: 95 }],
      packets: [call('doc', 0), call('doc', 0.8)],
    },
    {
      short: 'Wide-column',
      title: 'Wide-column : écrire énormément',
      badge: 'CONCEPT',
      body: [
        'Les bases **wide-column** (colonnes larges) comme Cassandra ou ScyllaDB rangent les lignes par **partition key** (clé de partition), triées à l’intérieur par une **sort key** (clé de tri) : `(capteur_id) → mesures triées par date`. Les écritures sont séquentielles sur disque, et le débit grandit avec le nombre de machines : en 2011, Netflix a dépassé **un million d’écritures par seconde** sur 288 nœuds.',
        'Contrepartie : on conçoit la table **pour une requête précise**. Une question imprévue (« les capteurs au-dessus de 40 °C ») n’a pas de réponse efficace.',
      ],
      show: all,
      labels: [{ id: 'l-wide', node: 'wide', text: 'PRIMARY KEY ((capteur_id), date)', tone: 'code', dx: 0, dy: 95 }],
      packets: [0, 0.2, 0.4, 0.6, 0.8, 1].map((d) => ({ path: ['app', 'wide'], kind: 'hs' as const, delay: d, dur: 1 })),
    },
    {
      short: 'Le prix',
      title: 'Ce qu’on échange vraiment',
      badge: 'À RETENIR',
      body: [
        'Les bases NoSQL ont souvent été conçues pour se **répartir sur beaucoup de machines** dès le départ. Pour y arriver, elles ont renoncé à une partie de ce qui est difficile à distribuer : **joins**, **transactions** larges, requêtes libres. Beaucoup privilégient la disponibilité et une **eventual consistency** (cohérence à terme) : on parle de BASE, par opposition à ACID.',
        'Le relationnel sait aussi se répartir (**replicas** (répliques), sharding, Vitess, CockroachDB…), avec plus d’efforts. Le vrai choix : **la souplesse des requêtes et la cohérence**, ou **un modèle taillé pour un accès précis à très grande échelle**.',
      ],
      show: all,
      packets: STORES.map((s, i) => call(s, i * 0.4)),
    },
    {
      short: 'Choisir',
      title: 'Une base par besoin ?',
      badge: 'ASTUCE',
      body: [
        'Une grande application utilise souvent plusieurs bases, chacune pour ce qu’elle fait bien : c’est la **polyglot persistence** (persistance polyglotte).',
        'Mais chaque base est un système de plus à sauvegarder, surveiller et maîtriser. Conseil d’entretien : **partir de PostgreSQL**, et justifier chaque autre base par un besoin chiffré (débit, latence, forme des données).',
      ],
      show: all,
      states: { sql: { badge: 'paiements' }, kv: { badge: 'sessions' }, doc: { badge: 'catalogue' }, wide: { badge: 'mesures' } },
      packets: STORES.map((s, i) => call(s, i * 0.4)),
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Un choix à justifier.'],
      show: all,
      quiz: {
        question: 'Tu conçois une application de **réservation de places de concert** : il ne faut jamais vendre deux fois la même place. Quelle base pour les réservations ?',
        choices: ['Un key-value store en mémoire', 'Une base relationnelle avec transactions', 'Une base wide-column', 'Des fichiers JSON dans un object storage'],
        answer: 1,
        explanation:
          'Réserver une place, c’est vérifier qu’elle est libre et la marquer prise, de façon atomique, même avec des milliers d’acheteurs simultanés. Une transaction avec une contrainte d’unicité (ou un verrou sur la ligne) le garantit simplement.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : une base pour chaque besoin',
      badge: 'EXERCICE',
      body: [],
      sandbox: dbChoice,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['De quoi justifier un choix de base en deux phrases.'],
      cheatsheet: {
        title: 'SQL ou NoSQL',
        sections: [
          {
            heading: 'Relationnel',
            items: [
              'Schéma, joins (jointures), requêtes libres, **ACID**.',
              'Argent, réservations, inventaire, tout ce qui a des relations fortes.',
              'Se répartit avec replicas (répliques), partitioning (partitionnement), ou NewSQL.',
            ],
          },
          {
            heading: 'NoSQL',
            items: [
              '**Key-value** (clé-valeur) : sessions, cache, compteurs. Accès par clé uniquement.',
              '**Document store** (base documents) : objets imbriqués, schéma souple (catalogue, contenus).',
              '**Wide-column** (colonnes larges) : écritures massives, requêtes prévues (time series, messages).',
              '**Graph database** (base orientée graphe) : relations à plusieurs sauts (recommandations, fraude).',
            ],
          },
          {
            heading: 'Questions à poser',
            items: [
              'Transactions entre plusieurs enregistrements ?',
              'Lecture par clé, ou par critères variés ?',
              'Le schéma change-t-il souvent ?',
              'Volume et débit d’écriture ?',
            ],
          },
        ],
        questions: [
          {
            q: 'Pourquoi ne pas tout mettre dans MongoDB ?',
            a: 'On peut, mais les joins (`$lookup`) sont moins naturels, il n’y a pas de **foreign keys** (clés étrangères), et les transactions entre documents restent plus coûteuses. Si les données sont très reliées (commandes, clients, paiements), on finit par recoder dans l’application ce que SQL faisait gratuitement.',
          },
          {
            q: 'Qu’est-ce que la polyglot persistence (persistance polyglotte) ?',
            a: 'Utiliser plusieurs bases dans un même système, chacune pour le besoin qu’elle sert le mieux : PostgreSQL pour les commandes, Redis pour les sessions, Elasticsearch pour la recherche. On la justifie par des besoins chiffrés, car chaque base ajoute un coût d’exploitation.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : mêmes données, deux bases',
      badge: 'PRATIQUE',
      body: ['Tu ranges des comptes et des produits dans PostgreSQL et dans Redis, puis tu compares ce que chacune garantit, ce qu’elle sait chercher et ce qu’elle lit par seconde.'],
      practice: {
        goal: 'Tu vois PostgreSQL annuler un virement entier qui violerait une contrainte, là où Redis laisse un solde devenir négatif. Tu vois aussi qu’une question par critère tient en une ligne de SQL mais oblige à parcourir toutes les clés d’un key-value store, alors que les deux bases lisent par clé en moins d’une milliseconde.',
        needs: ['labo'],
        minutes: 20,
        steps: [
          { text: 'Démarre le labo.', code: 'cd lab\ndocker compose up -d --build --wait' },
          {
            text: 'Dans PostgreSQL, crée deux comptes avec une contrainte : un solde n’est jamais négatif. Puis tente un virement de 500 alors qu’Alice n’a que 100. Les deux `UPDATE` sont dans la même transaction.',
            code: `docker compose exec -T db psql -U lab <<'SQL'\nCREATE TABLE accounts (name text PRIMARY KEY, balance int NOT NULL CHECK (balance >= 0));\nINSERT INTO accounts VALUES ('alice', 100), ('bob', 0);\nBEGIN;\nUPDATE accounts SET balance = balance + 500 WHERE name = 'bob';\nUPDATE accounts SET balance = balance - 500 WHERE name = 'alice';\nCOMMIT;\nSELECT * FROM accounts;\nSQL`,
          },
          {
            text: 'Fais le même virement dans Redis, le key-value store du labo : ni schéma, ni contrainte.',
            code: 'docker compose exec cache redis-cli SET compte:alice 100\ndocker compose exec cache redis-cli SET compte:bob 0\ndocker compose exec cache redis-cli INCRBY compte:bob 500\ndocker compose exec cache redis-cli DECRBY compte:alice 500\ndocker compose exec cache redis-cli MGET compte:alice compte:bob',
          },
          {
            text: 'Copie les 10 000 produits dans Redis, une clé par produit (`item:42` → son prix), avec un petit script Lua exécuté par le serveur.',
            code: `docker compose exec cache redis-cli EVAL "for i = 1, 10000 do redis.call('SET', 'item:' .. i, 1000 + i) end return 10000" 0\ndocker compose exec cache redis-cli GET item:42`,
          },
          {
            text: 'Pose une question par critère : combien de produits coûtent moins de 1 100 centimes ? En SQL, une ligne. Dans Redis, aucune commande ne filtre sur la valeur : il faudrait lister toutes les clés, puis lire chacune.',
            code: 'docker compose exec db psql -U lab -c "SELECT count(*) FROM items WHERE price < 1100"\ndocker compose exec cache redis-cli --scan --pattern "item:*" | wc -l',
          },
          {
            text: 'Compare enfin la lecture par clé, le point fort du key-value store. `redis-benchmark` lit une clé en boucle ; `pgbench -S` lit des lignes au hasard par clé primaire, dans des tables de test qu’il crée avec `-i`.',
            code: 'docker compose exec cache redis-benchmark -q -t get -n 100000 -c 10\ndocker compose exec db pgbench -i -q -U lab lab\ndocker compose exec db pgbench -S -c 10 -T 10 -U lab lab',
          },
        ],
        check: [
          'PostgreSQL affiche `violates check constraint "accounts_balance_check"`, puis `ROLLBACK` : Bob n’a pas reçu les 500, Alice a toujours 100. Le premier `UPDATE` a été annulé avec le second (atomicity).',
          'Redis accepte tout : `MGET` rend `-400` pour Alice et `500` pour Bob.',
          'SQL répond `99` en une requête ; côté Redis, `wc -l` compte `10000` clés à parcourir pour obtenir la même réponse.',
          'Les deux bases lisent par clé à plusieurs dizaines de milliers de requêtes par seconde, avec une latence moyenne sous la milliseconde (`latency average` d’environ 0,1 ms pour pgbench). La vitesse ne les départage pas : ce sont les garanties et les requêtes possibles.',
        ],
        more: [
          'Dans Redis, entoure les deux commandes du virement de `MULTI` et `EXEC`. Le solde négatif devient-il impossible pour autant ?',
          'Range un produit comme document JSON dans une colonne `jsonb` de PostgreSQL, avec des champs différents d’un produit à l’autre, et cherche-le par l’un de ses champs.',
        ],
      },
    },
  ],
}

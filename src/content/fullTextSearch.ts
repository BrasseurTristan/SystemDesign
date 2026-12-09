import { Laptop } from 'lucide-react'
import type { PacketSpec } from '../iso/types'
import type { Lesson } from '../lesson/types'
import { searchNodes, searchSim } from './sims/searchSim'

const edges = searchSim.edges({ placed: {}, settings: { method: 'engine', sync: 'cdc' } })
const base = ['users', 'api', 'db', 'e-users', 'e-db', 'l-users']
const withEs = [...base, 'es', 'e-es']
const withCdc = [...withEs, 'cdc', 'e-cdc', 'e-cdc-es']

const viaDb = (delay: number, slow = false): PacketSpec => ({ path: ['users', 'api', 'db', 'api', 'users'], kind: slow ? 'err' : 'req', returnKind: slow ? 'err' : 'res', delay, dur: slow ? 3.4 : 2.2 })
const viaEs = (delay: number, kind: PacketSpec['kind'] = 'req'): PacketSpec => ({ path: ['users', 'api', 'es', 'api', 'users'], kind, returnKind: kind === 'req' ? 'res' : kind, delay, dur: 2 })
const write = (delay: number): PacketSpec => ({ path: ['api', 'db'], kind: 'req', delay, dur: 0.9 })
const cdc = (delay: number): PacketSpec => ({ path: ['db', 'cdc', 'es'], kind: 'hs', delay, dur: 1.4 })

export const fullTextSearch: Lesson = {
  id: 'full-text-search',
  chapter: 'Problèmes classiques',
  chapterIndex: 8,
  title: 'La full-text search',
  summary: 'Trouver « velo electrique » parmi 20 millions de produits en quelques millisecondes, et dans le bon ordre.',
  minutes: 13,
  level: 'Intermédiaire',
  scene: { nodes: searchNodes, edges, labels: [{ id: 'l-users', node: 'users', text: '« velo electrique »', icon: Laptop, dy: 88 }] },
  objectives: [
    { text: 'L’inverted index', atStep: 2 },
    { text: 'Analyser les mots', atStep: 3 },
    { text: 'Classer par relevance', atStep: 4 },
    { text: 'Un search engine dédié, et le garder à jour', atStep: 6 },
  ],
  steps: [
    {
      short: 'LIKE',
      title: '« WHERE nom LIKE \'%velo%\' »',
      badge: 'PROBLÈME',
      body: [
        'Le premier réflexe : `LIKE \'%velo%\'`. Mais un index B-tree est trié par le **début** du texte : il ne sait pas trouver un mot au milieu. La base lit les 20 millions de produits à chaque recherche.',
        'Et même rapide, ce serait insuffisant : « Vélo » avec un accent ne correspond pas, et rien ne dit quels résultats montrer en premier.',
      ],
      show: base,
      states: { db: { status: 'hot', badge: 'lit 20 M de lignes' } },
      packets: [viaDb(0, true), viaDb(1.2, true)],
      metrics: [{ label: 'Recherche', value: 2400, unit: 'ms', tone: 'danger' }],
    },
    {
      short: 'Inverted index',
      title: 'L’inverted index',
      badge: 'À RETENIR',
      body: [
        'Un **inverted index** (index inversé), c’est comme l’index à la fin d’un livre : pour **chaque mot**, la liste des documents qui le contiennent. `velo → [12, 812, 4051…]`, `electrique → [812, 977…]`.',
        'Chercher « velo electrique », c’est lire deux listes et les **croiser** : quelques millisecondes, sans parcourir tout le catalogue.',
      ],
      show: withEs,
      labels: [{ id: 'l-inv', node: 'es', text: 'velo → 12, 812, 4051 · electrique → 812, 977', tone: 'code', dx: 0, dy: -115 }],
      packets: [viaEs(0), viaEs(0.8)],
      metrics: [{ label: 'Recherche', value: 18, unit: 'ms', tone: 'success' }],
    },
    {
      short: 'Analyse',
      title: 'Analyser les mots',
      badge: 'CONCEPT',
      body: [
        'Avant d’indexer, un **analyzer** (analyseur) découpe le texte en mots et les normalise : minuscules, accents retirés, pluriels ramenés à la racine par **stemming** (racinisation) (« Vélos électriques » → par exemple `velo`, `electr`, selon le stemmer choisi). On peut ajouter des **synonymes** (« VAE » → vélo électrique).',
        'La même analyse s’applique à la recherche. Ainsi « velo electrique » et « Vélos Électriques » se retrouvent.',
      ],
      show: withEs,
      labels: [{ id: 'l-ana', node: 'es', text: '« Vélos Électriques » → velo · electr', tone: 'code', dx: 0, dy: -115 }],
      packets: [viaEs(0, 'hit')],
    },
    {
      short: 'Pertinence',
      title: 'Les meilleurs résultats d’abord',
      badge: 'CONCEPT',
      body: [
        'Un mot **rare** compte plus qu’un mot courant, un mot répété dans un **court** titre compte plus que dans une longue description. C’est l’idée de **BM25**, le score de **relevance** (pertinence) par défaut d’Elasticsearch.',
        'On y ajoute des signaux métier : poids du titre, popularité, stock disponible. Et la **fuzzy search** (tolérance aux fautes, « vleo ») par **edit distance** (distance d’édition).',
      ],
      show: withEs,
      packets: [viaEs(0, 'hit'), viaEs(0.9, 'hit')],
    },
    {
      short: 'Moteur',
      title: 'Un search engine dédié',
      badge: 'À RETENIR',
      body: [
        'Les bases savent faire de la **full-text search** (recherche plein texte, PostgreSQL `tsvector`), utile pour commencer. Quand la recherche pèse lourd (3 000 par seconde dans notre exemple), on déporte la recherche sur un **search engine** (moteur de recherche) : **Elasticsearch** ou **OpenSearch**. L’index est réparti en **shards** (fragments), chacun **répliqué** ; une recherche interroge tous les shards et fusionne leurs résultats (scatter-gather). La base principale reste libre pour les commandes.',
        'Le search engine n’est **pas la source of truth** (source de vérité) : c’est une copie, qu’on peut reconstruire à partir de la base.',
      ],
      show: withEs,
      states: { db: { badge: 'commandes seulement', status: 'ok' }, es: { badge: '6 shards × 2', status: 'ok' } },
      packets: [viaEs(0), write(0.4), viaEs(0.8), write(1.2)],
    },
    {
      short: 'Synchroniser',
      title: 'Garder l’index à jour',
      badge: 'PROBLÈME',
      body: [
        'Si l’API écrit dans la base **puis** dans le search engine (le **dual write**, double écriture), un plantage entre les deux laisse un produit jamais indexé. L’ordre inverse laisse un produit fantôme.',
        'On fait plutôt suivre le search engine par le **change data capture** (CDC, capture de changements : Debezium lit le journal de la base) ou par une **transactional outbox** (boîte d’envoi transactionnelle). Il reprend où il s’était arrêté : rien ne se perd, au prix d’un léger retard (Elasticsearch rend lui-même un document cherchable en environ une seconde).',
      ],
      show: withCdc,
      packets: [write(0), cdc(0.9), write(1.4), cdc(2.3)],
    },
    {
      short: 'Saisie',
      title: 'L’autocomplete',
      badge: 'ASTUCE',
      body: [
        'Pour l’**autocomplete** (suggestion pendant la frappe) dès « vel… », on indexe les **préfixes** de chaque mot (`v`, `ve`, `vel`…, des « edge n-grams »), ou on garde un **trie** des recherches populaires en mémoire.',
        'Chaque frappe envoie une requête : on attend une courte pause dans la frappe (par exemple 150 ms) avant d’envoyer (debounce), et on met en cache les préfixes courants.',
      ],
      show: withCdc,
      labels: [{ id: 'l-pre', node: 'es', text: 'vel → vélo, vélo électrique, velours', tone: 'code', dx: 0, dy: -115 }],
      packets: [viaEs(0, 'hit'), viaEs(0.5, 'hit'), viaEs(1, 'hit')],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Une question de conception.'],
      show: withCdc,
      quiz: {
        question: 'Le search engine a perdu son index après un incident. Que fait-on ?',
        choices: [
          'Les produits sont perdus définitivement',
          'On le reconstruit en réindexant depuis la base, la source of truth',
          'On demande aux vendeurs de republier leurs produits',
          'On bascule la recherche sur LIKE en attendant pour toujours',
        ],
        answer: 1,
        explanation:
          'Le search engine est une copie optimisée pour chercher. La base reste la source of truth : on relance une indexation complète (souvent dans un nouvel index, puis on bascule un alias), et le CDC reprend ensuite.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : la barre de recherche',
      badge: 'EXERCICE',
      body: [],
      sandbox: searchSim,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['L’essentiel sur la recherche.'],
      cheatsheet: {
        title: 'Full-text search (recherche plein texte)',
        sections: [
          {
            heading: 'Inverted index',
            items: ['**Inverted index** (index inversé) : mot → liste de documents.', 'Croiser les listes, sans tout parcourir.', '`LIKE \'%x%\'` : pas d’index B-tree, parcours complet.'],
          },
          {
            heading: 'Analyse et score',
            items: ['**Analyzer** (analyseur) : minuscules, accents, stemming (racines), synonymes.', '**BM25** + signaux métier : la relevance (pertinence).', 'Fuzzy search (tolérance aux fautes), préfixes pour l’autocomplete.'],
          },
          {
            heading: 'Search engine dédié',
            items: ['**Search engine** (moteur de recherche) Elasticsearch / OpenSearch : shards (fragments) + replicas.', 'Copie reconstructible, pas la source of truth (source de vérité).'],
          },
          {
            heading: 'Synchronisation',
            items: ['Pas de dual write (double écriture) depuis l’API.', '**CDC** ou transactional outbox : rien ne se perd.', 'Un léger retard accepté.'],
          },
        ],
        questions: [
          {
            q: 'Comment concevrais-tu la recherche d’un site de e-commerce ?',
            a: 'La base reste la source of truth ; un search engine dédié (Elasticsearch) tient un inverted index alimenté par le CDC de la base. J’analyse les mots (minuscules, accents, stemming), je classe par BM25 plus des signaux métier, et j’ajoute un autocomplete par préfixes avec cache.',
          },
          {
            q: 'Pourquoi ne pas chercher directement dans la base ?',
            a: 'LIKE \'%…%\' ne peut pas utiliser un index B-tree (il faut une extension comme pg_trgm), et la full-text search de la base convient pour un petit volume. À fort trafic, la recherche consommerait les ressources de la base principale ; un search engine dédié se met à l’échelle à part et offre analyse et relevance avancées.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : LIKE contre un inverted index',
      badge: 'PRATIQUE',
      body: ['Tu remplis PostgreSQL avec un million de produits, puis tu compares `LIKE`, qui lit tout, à la full-text search de PostgreSQL avec un index **GIN** (Generalized Inverted Index), son inverted index.'],
      practice: {
        goal: '`LIKE` parcourt le million de lignes et rate les accents. L’analyzer ramène « Vélo électrique » à `velo` et `electr`, et l’index GIN répond en moins de 100 ms au lieu de plus d’une seconde.',
        needs: ['labo'],
        minutes: 20,
        steps: [
          {
            text: 'Démarre le labo.',
            code: 'cd lab\ndocker compose up -d --build --wait',
          },
          {
            text: 'Crée un catalogue d’un million de produits, du genre « Casque électrique Decathlon n°1 » ou « Vélo pliant Moustache n°72 ».',
            code: `docker compose exec db psql -U lab -c "CREATE TABLE produits AS SELECT i AS id, (ARRAY['Vélo','Casque','Lampe','Sac','Pompe','Antivol','Selle','Pneu'])[1 + i % 8] || ' ' || (ARRAY['électrique','pliant','urbain','enfant','rouge','léger','de course','tout-terrain'])[1 + (i / 8) % 8] || ' ' || (ARRAY['Decathlon','Moustache','Brompton','Btwin','Giant','Trek','Lapierre','Cube','Orbea','Scott'])[1 + (i / 64) % 10] || ' n°' || i AS nom FROM generate_series(1, 1000000) AS i"`,
          },
          {
            text: 'Le premier réflexe, `ILIKE` (un `LIKE` qui ignore la casse) : regarde le plan avec `EXPLAIN ANALYZE`. Sans accent, rien n’est trouvé ; avec l’accent, PostgreSQL lit quand même toutes les lignes.',
            code: `docker compose exec db psql -U lab -c "EXPLAIN ANALYZE SELECT count(*) FROM produits WHERE nom ILIKE '%velo electrique%'"\ndocker compose exec db psql -U lab -c "EXPLAIN ANALYZE SELECT count(*) FROM produits WHERE nom ILIKE '%vélo électrique%'"`,
          },
          {
            text: 'Crée un analyzer : la configuration française de PostgreSQL (minuscules et stemming), à laquelle on ajoute `unaccent` pour retirer les accents. Puis regarde ce qu’il fait d’un nom et d’une recherche.',
            code: `docker compose exec db psql -U lab -c "CREATE EXTENSION unaccent; CREATE TEXT SEARCH CONFIGURATION fr (COPY = french); ALTER TEXT SEARCH CONFIGURATION fr ALTER MAPPING FOR hword, hword_part, word WITH unaccent, french_stem"\ndocker compose exec db psql -U lab -c "SELECT to_tsvector('fr', 'Vélo Électrique pliant'), plainto_tsquery('fr', 'velo electriques')"`,
          },
          {
            text: 'Cherche « velo electrique moustache » avec l’analyzer, sans index, puis crée l’index GIN et cherche à nouveau.',
            code: `docker compose exec db psql -U lab -c "EXPLAIN ANALYZE SELECT count(*) FROM produits WHERE to_tsvector('fr', nom) @@ plainto_tsquery('fr', 'velo electrique moustache')"\ndocker compose exec db psql -U lab -c "CREATE INDEX produits_fts ON produits USING gin (to_tsvector('fr', nom))"\ndocker compose exec db psql -U lab -c "EXPLAIN ANALYZE SELECT count(*) FROM produits WHERE to_tsvector('fr', nom) @@ plainto_tsquery('fr', 'velo electrique moustache')"`,
          },
          {
            text: 'Teste une limite de l’analyzer : le pluriel « Vélos ».',
            code: `docker compose exec db psql -U lab -c "SELECT count(*) FROM produits WHERE to_tsvector('fr', nom) @@ plainto_tsquery('fr', 'Vélos électriques Moustache')"\ndocker compose exec db psql -U lab -c "SELECT to_tsvector('fr', 'Vélos')"`,
          },
        ],
        check: [
          'Étape 3 : `Parallel Seq Scan` et environ 333 000 lignes écartées par chacun des 3 processus (`Rows Removed by Filter`, `loops=3`). Sans accent, `rows=0` : rien n’est trouvé ; avec l’accent, `rows=5208` par processus (15 625 au total), et le même nombre de lignes lues.',
          'Étape 4 : `\'electr\':2 \'pli\':3 \'velo\':1` pour le nom, et `\'velo\' & \'electr\'` pour la recherche : accents, majuscules et pluriel ont disparu.',
          'Étape 5 : sans index, plus d’une seconde (`Parallel Seq Scan`) ; avec l’index, `Bitmap Index Scan on produits_fts` et moins de 100 ms pour 1 563 produits.',
          'Étape 6 : 0 résultat, car ce stemmer garde `velos` au pluriel : c’est l’analyzer qui décide de ce qui se retrouve.',
        ],
        more: [
          'Classe les résultats d’une recherche plus large (« velo electrique ») avec `ORDER BY ts_rank(to_tsvector(\'fr\', nom), plainto_tsquery(\'fr\', \'velo electrique\')) DESC LIMIT 10`. Le classement a-t-il un sens sur des noms aussi semblables ?',
          'Comment ferais-tu pour que « vélos » trouve aussi les « vélo » ? Regarde du côté des dictionnaires de synonymes de PostgreSQL.',
        ],
      },
    },
  ],
}

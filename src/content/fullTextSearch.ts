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
  chapter: 'Données spécialisées',
  chapterIndex: 7,
  title: 'La recherche plein texte',
  summary: 'Trouver « velo electrique » parmi 20 millions de produits en quelques millisecondes, et dans le bon ordre.',
  minutes: 13,
  level: 'Intermédiaire',
  scene: { nodes: searchNodes, edges, labels: [{ id: 'l-users', node: 'users', text: '« velo electrique »', icon: Laptop, dy: 88 }] },
  objectives: [
    { text: 'L’index inversé', atStep: 2 },
    { text: 'Analyser les mots', atStep: 3 },
    { text: 'Classer par pertinence', atStep: 4 },
    { text: 'Un moteur dédié, et le garder à jour', atStep: 6 },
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
      short: 'Index inversé',
      title: 'L’index inversé',
      badge: 'À RETENIR',
      body: [
        'Comme l’index à la fin d’un livre : pour **chaque mot**, la liste des documents qui le contiennent. `velo → [12, 812, 4051…]`, `electrique → [812, 977…]`.',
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
        'Avant d’indexer, un **analyseur** découpe le texte en mots et les normalise : minuscules, accents retirés, pluriels ramenés à la **racine** (« Vélos électriques » → par exemple `velo`, `electr`, selon le stemmer choisi). On peut ajouter des **synonymes** (« VAE » → vélo électrique).',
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
        'Un mot **rare** compte plus qu’un mot courant, un mot répété dans un **court** titre compte plus que dans une longue description. C’est l’idée de **BM25**, le score par défaut d’Elasticsearch.',
        'On y ajoute des signaux métier : poids du titre, popularité, stock disponible. Et la **tolérance aux fautes** (« vleo ») par distance d’édition.',
      ],
      show: withEs,
      packets: [viaEs(0, 'hit'), viaEs(0.9, 'hit')],
    },
    {
      short: 'Moteur',
      title: 'Un moteur de recherche dédié',
      badge: 'À RETENIR',
      body: [
        'Les bases savent faire du plein texte (PostgreSQL `tsvector`), utile pour commencer. Quand la recherche pèse lourd (3 000 par seconde dans notre exemple), on déporte la recherche sur **Elasticsearch** ou **OpenSearch** : l’index est réparti en **fragments** (shards), chacun **répliqué** ; une recherche interroge tous les fragments et fusionne leurs résultats (scatter-gather). La base principale reste libre pour les commandes.',
        'Le moteur n’est **pas la source de vérité** : c’est une copie, qu’on peut reconstruire à partir de la base.',
      ],
      show: withEs,
      states: { db: { badge: 'commandes seulement', status: 'ok' }, es: { badge: '6 fragments × 2', status: 'ok' } },
      packets: [viaEs(0), write(0.4), viaEs(0.8), write(1.2)],
    },
    {
      short: 'Synchroniser',
      title: 'Garder l’index à jour',
      badge: 'PROBLÈME',
      body: [
        'Si l’API écrit dans la base **puis** dans le moteur, un plantage entre les deux laisse un produit jamais indexé. L’ordre inverse laisse un produit fantôme.',
        'On fait plutôt suivre le moteur par le **flux de changements** de la base (CDC : Debezium lit le journal de la base) ou par une outbox. Il reprend où il s’était arrêté : rien ne se perd, au prix d’un léger retard (Elasticsearch rend lui-même un document cherchable en environ une seconde).',
      ],
      show: withCdc,
      packets: [write(0), cdc(0.9), write(1.4), cdc(2.3)],
    },
    {
      short: 'Saisie',
      title: 'La suggestion pendant la frappe',
      badge: 'ASTUCE',
      body: [
        'Pour suggérer dès « vel… », on indexe les **préfixes** de chaque mot (`v`, `ve`, `vel`…, des « edge n-grams »), ou on garde un **trie** des recherches populaires en mémoire.',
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
        question: 'Le moteur de recherche a perdu son index après un incident. Que fait-on ?',
        choices: [
          'Les produits sont perdus définitivement',
          'On le reconstruit en réindexant depuis la base, la source de vérité',
          'On demande aux vendeurs de republier leurs produits',
          'On bascule la recherche sur LIKE en attendant pour toujours',
        ],
        answer: 1,
        explanation:
          'Le moteur est une copie optimisée pour chercher. La base reste la source de vérité : on relance une indexation complète (souvent dans un nouvel index, puis on bascule un alias), et le flux de changements reprend ensuite.',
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
        title: 'Recherche plein texte',
        sections: [
          {
            heading: 'Index inversé',
            items: ['Mot → liste de documents.', 'Croiser les listes, sans tout parcourir.', '`LIKE \'%x%\'` : pas d’index B-tree, parcours complet.'],
          },
          {
            heading: 'Analyse et score',
            items: ['Minuscules, accents, racines, synonymes.', '**BM25** + signaux métier.', 'Tolérance aux fautes, préfixes pour la saisie.'],
          },
          {
            heading: 'Moteur dédié',
            items: ['Elasticsearch / OpenSearch : fragments + répliques.', 'Copie reconstructible, pas la source de vérité.'],
          },
          {
            heading: 'Synchronisation',
            items: ['Pas de double écriture depuis l’API.', '**CDC** ou outbox : rien ne se perd.', 'Un léger retard accepté.'],
          },
        ],
        questions: [
          {
            q: 'Comment concevrais-tu la recherche d’un site de e-commerce ?',
            a: 'La base reste la source de vérité ; un moteur dédié (Elasticsearch) tient un index inversé alimenté par le flux de changements de la base. J’analyse les mots (minuscules, accents, racines), je classe par BM25 plus des signaux métier, et j’ajoute une suggestion par préfixes avec cache.',
          },
          {
            q: 'Pourquoi ne pas chercher directement dans la base ?',
            a: 'LIKE \'%…%\' ne peut pas utiliser un index B-tree (il faut une extension comme pg_trgm), et le plein texte de la base convient pour un petit volume. À fort trafic, la recherche consommerait les ressources de la base principale ; un moteur dédié se met à l’échelle à part et offre analyse et pertinence avancées.',
          },
        ],
      },
    },
  ],
}

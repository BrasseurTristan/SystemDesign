import { Laptop, Timer, Warehouse } from 'lucide-react'
import type { Lesson } from '../lesson/types'
import type { IsoEdge, PacketSpec } from '../iso/types'
import { pasteEdges, pasteNodes, pasteSim } from './sims/pasteSim'

const edges: IsoEdge[] = [
  ...pasteEdges(false, true),
  ...pasteEdges(true, false).filter((e) => e.id !== 'e-app-db'),
  { id: 'e-job-db', from: 'job', to: 'db', arrow: 'end' },
  { id: 'e-job-blob', from: 'job', to: 'blob', arrow: 'end' },
  { id: 'e-app-stats', from: 'app', to: 'stats', via: [[3, 2], [3, 8]], style: 'dashed' },
]

const base = ['users', 'app', 'e-users-app', 'l-users']
const withDb = [...base, 'db', 'e-app-db']
const withBlob = [...withDb, 'blob', 'e-app-blob']
const withCdn = ['users', 'l-users', 'cdn', 'app', 'db', 'blob', 'e-users-cdn', 'e-cdn-app', 'e-app-db', 'e-app-blob']
const withJob = [...withCdn, 'job', 'e-job-db', 'e-job-blob']
const full = [...withJob, 'stats', 'e-app-stats']

const read = (delay: number): PacketSpec => ({ path: ['users', 'app', 'db', 'app', 'blob', 'app', 'users'], kind: 'req', returnKind: 'res', delay, dur: 3 })
const readDb = (delay: number): PacketSpec => ({ path: ['users', 'app', 'db', 'app', 'users'], kind: 'req', returnKind: 'res', delay, dur: 2.2 })
const write = (delay: number): PacketSpec[] => [
  { path: ['users', 'app', 'blob'], kind: 'hs', delay, dur: 1.4 },
  { path: ['app', 'db'], kind: 'hs', delay: delay + 1.3, dur: 0.8 },
]
const hit = (delay: number): PacketSpec => ({ path: ['users', 'cdn', 'users'], kind: 'req', returnKind: 'hit', delay, dur: 1.2 })
const miss = (delay: number): PacketSpec => ({ path: ['users', 'cdn', 'app', 'db', 'app', 'blob', 'app', 'cdn', 'users'], kind: 'req', returnKind: 'res', delay, dur: 3.4 })

export const pastebin: Lesson = {
  id: 'pastebin',
  chapter: 'Études de cas',
  chapterIndex: 9,
  title: 'Concevoir un Pastebin',
  summary: 'Coller un texte, obtenir un lien à partager : le texte dans l’object storage, une expiration, et un CDN devant les pastes populaires.',
  minutes: 12,
  level: 'Débutant',
  scene: {
    nodes: [
      ...pasteNodes,
      { id: 'job', shape: 'block', at: [6, -4], icon: Timer, title: 'Worker', subtitle: 'expiration', size: 1, height: 0.9 },
      { id: 'stats', shape: 'cylinder', at: [6, 8], icon: Warehouse, title: 'Data warehouse (entrepôt)', subtitle: 'visites' },
    ],
    edges,
    labels: [{ id: 'l-users', node: 'users', text: 'navigateurs', icon: Laptop, dy: 88 }],
  },
  objectives: [
    { text: 'Cadrer : requirements et estimations', atStep: 2 },
    { text: 'Séparer le texte de ses métadonnées', atStep: 4 },
    { text: 'Servir les pastes populaires sans toucher la base', atStep: 5 },
    { text: 'Faire expirer une paste partout', atStep: 6 },
  ],
  steps: [
    {
      short: 'Exigences',
      title: 'D’abord, poser les requirements',
      badge: 'CONCEPT',
      body: [
        '« Conçois un **Pastebin**. » On colle un bloc de texte, on obtient un lien aléatoire, et quiconque ouvre le lien lit le texte. Le System Design Primer le rapproche de l’**URL shortener** (raccourcisseur d’URL), à une différence près : ici, on stocke **le contenu** lui-même, pas une URL.',
        '**Functional requirements** (exigences fonctionnelles), dans le cadrage du Primer : créer une paste et recevoir un lien ; la lire à partir du lien ; une **expiration** facultative (par défaut, la paste n’expire pas) ; supprimer les pastes expirées ; des statistiques de visites par mois. L’utilisateur est anonyme.',
        '**Non-functional requirements** (exigences non fonctionnelles) : ouvrir un lien doit être **rapide**, et le service **toujours disponible**. Hors périmètre : les comptes, la modification d’une paste, les liens personnalisés.',
      ],
      show: base,
      packets: [{ path: ['users', 'app', 'users'], kind: 'req', returnKind: 'res', delay: 0, dur: 1.6 }],
    },
    {
      short: 'Estimations',
      title: 'Les ordres de grandeur',
      badge: 'CONCEPT',
      body: [
        'Les hypothèses du Primer : **10 millions** de pastes écrites et **100 millions** lues par mois, soit **10 lectures pour 1 écriture**. Avec environ 2,5 millions de secondes par mois, ça donne **4 écritures/s** et **40 lectures/s** en moyenne, davantage au pic.',
        'Chaque paste : **1 Ko** de texte, plus quelques octets de métadonnées (le lien, l’expiration, la date de création, le chemin du fichier), soit **~1,27 Ko**. Total : **12,7 Go** de nouveau contenu par mois, **~450 Go** et **360 millions** de liens en 3 ans.',
        'Le trafic n’est **pas réparti uniformément** : une paste partagée sur un forum peut être lue des milliers de fois, la plupart presque jamais.',
      ],
      show: withDb,
      labels: [{ id: 'l-rw', node: 'db', text: '40 lectures : 4 écritures', tone: 'code', dy: 95 }],
      packets: [readDb(0), readDb(0.6), { path: ['users', 'app', 'db'], kind: 'hs', delay: 1.2, dur: 1.3 }],
      metrics: [
        { label: 'Écritures', value: 4, unit: '/s' },
        { label: 'Lectures', value: 40, unit: '/s' },
        { label: 'Contenu 3 ans', value: 450, unit: 'Go' },
      ],
    },
    {
      short: 'API et lien',
      title: 'L’API, et d’où vient le lien',
      badge: 'CONCEPT',
      body: [
        'Une **REST API** publique, comme dans le Primer : `POST /api/v1/paste` avec `paste_contents` et `expiration_length_in_minutes`, qui renvoie le `shortlink` ; `GET /api/v1/paste?shortlink=…`, qui renvoie le texte, sa date de création et son expiration.',
        'Le lien se génère exactement comme dans la leçon **URL shortener** : 7 caractères en **base62** (`a-z`, `A-Z`, `0-9`). Le Primer prend le **MD5** de l’IP et de l’horodatage, l’encode en base62, garde 7 caractères, puis vérifie en base que le lien n’existe pas déjà (sinon il en tire un autre). 62⁷ valeurs, c’est largement assez pour 360 millions de liens. Le compteur distribué par plages, vu dans l’URL shortener, marche aussi.',
      ],
      show: withDb,
      labels: [
        { id: 'l-post', node: 'app', text: 'POST /api/v1/paste → { "shortlink": "foobar" }', tone: 'code', dy: -110 },
        { id: 'l-get', node: 'app', text: 'GET /api/v1/paste?shortlink=foobar', tone: 'code', dy: 95 },
      ],
      packets: [{ path: ['users', 'app', 'db'], kind: 'hs', delay: 0, dur: 1.3 }, readDb(1.4)],
    },
    {
      short: 'Stockage',
      title: 'Le texte d’un côté, la fiche de l’autre',
      badge: 'À RETENIR',
      body: [
        'Le Primer conseille de ne pas ranger de gros **BLOB** (objet binaire) dans une base relationnelle, mais **l’endroit où le trouver**. Le texte part donc dans un **object storage** (stockage objet) géré, comme Amazon S3 ; la base ne garde qu’une petite fiche par paste.',
        'La table `pastes` du Primer : `shortlink` (clé primaire, ce qui crée l’index qui garantit l’unicité), `expiration_length_in_minutes`, `created_at` (avec un index en plus) et `paste_path`, le chemin du fichier. Quelques centaines d’octets par ligne, quelle que soit la taille du texte.',
        'À l’écriture, l’app range le texte dans l’object storage et la fiche dans la base. Selon le Primer, un object storage absorbe sans peine 12,7 Go de plus par mois. Pour l’envoi direct de gros fichiers, revois la leçon **object storage**.',
      ],
      show: withBlob,
      states: { db: { badge: 'shortlink · paste_path', status: 'ok' }, blob: { badge: '1 Ko par paste' } },
      labels: [{ id: 'l-path', node: 'blob', text: 'paste_path → pastes/foobar.txt', tone: 'code', dy: -100 }],
      packets: [...write(0), read(2.4)],
    },
    {
      short: 'Lecture',
      title: 'Servir les pastes populaires',
      badge: 'CONCEPT',
      body: [
        'Une lecture, selon le Primer : chercher le lien dans la base ; s’il existe, aller chercher le texte dans l’object storage ; sinon, renvoyer une erreur. Deux allers-retours par lecture.',
        'Comme quelques pastes concentrent les lectures, le Primer fait servir le contenu populaire par un **cache** en mémoire plutôt que par la base : il absorbe les pics et le trafic inégal. On peut aller plus loin avec un **CDN** : un **pull CDN** (CDN en mode tirage) va chercher la paste au premier lecteur, puis la sert lui-même pendant un **TTL** (time to live, durée de vie).',
        'Une paste n’est jamais modifiée (c’est hors périmètre) : sa copie en cache ne peut pas devenir fausse. Le seul piège, c’est l’expiration.',
      ],
      show: withCdn,
      states: { cdn: { badge: 'hit', status: 'ok' } },
      packets: [hit(0), hit(0.4), hit(0.8), miss(1.2)],
      metrics: [{ label: 'Lectures servies par le CDN', value: 90, unit: '%', tone: 'success' }],
    },
    {
      short: 'Expiration',
      title: 'Faire disparaître une paste partout',
      badge: 'PROBLÈME',
      body: [
        'Le Primer supprime les pastes expirées en parcourant la base à la recherche des fiches dont l’échéance est dépassée, puis en les effaçant ou en les marquant comme expirées. Un **worker** s’en charge, et efface aussi le texte. Côté S3, une **lifecycle rule** (règle de cycle de vie) peut aussi faire expirer des objets.',
        'Mais AWS précise que S3 supprime les objets expirés de façon **asynchrone**, avec un délai possible. Le nettoyage est donc du ménage : à la lecture, l’app compare elle-même `created_at` + `expiration_length_in_minutes` à l’heure actuelle, et répond « introuvable » si c’est dépassé.',
        'Et le CDN ? Il sert sa copie sans demander à l’app. `Cache-Control: max-age=N` dit qu’une réponse reste fraîche N secondes : l’app calcule N pour qu’il ne dépasse jamais le temps qui reste avant l’expiration.',
      ],
      show: withJob,
      states: { job: { badge: 'échéance dépassée ?', status: 'warn' } },
      labels: [{ id: 'l-age', node: 'cdn', text: 'max-age ≤ temps restant', tone: 'code', dy: -100 }],
      packets: [
        { path: ['job', 'db'], kind: 'hs', delay: 0, dur: 0.9 },
        { path: ['job', 'blob'], kind: 'hs', delay: 1, dur: 0.9 },
        { path: ['users', 'cdn', 'app', 'db', 'app', 'cdn', 'users'], kind: 'req', returnKind: 'err', delay: 1.8, dur: 2.6 },
      ],
    },
    {
      short: 'Échelle',
      title: 'Statistiques et montée en charge',
      badge: 'CONCEPT',
      body: [
        'Les statistiques n’ont pas besoin d’être en temps réel : le Primer compte les visites par mois avec un job **MapReduce** sur les **logs** (journaux) des serveurs web. Les résultats vont dans un **data warehouse** (entrepôt de données), comme Amazon Redshift ou Google BigQuery.',
        'Pour la base, le Primer estime que 4 écritures/s en moyenne tiennent sur une seule base principale avec réplication ; des **read replicas** (réplicas en lecture) absorbent les lectures qui ratent le cache. Au-delà, on retrouve le **sharding** et les autres techniques vues dans le cours.',
      ],
      show: full,
      packets: [hit(0), miss(0.5), { path: ['app', 'stats'], kind: 'hs', delay: 1.5, dur: 1 }],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['La différence avec l’URL shortener.'],
      show: full,
      quiz: {
        question: 'Dans la table `pastes`, que garde-t-on pour le contenu d’une paste ?',
        choices: [
          'Le texte complet, dans une colonne TEXT',
          'Le chemin du fichier dans l’object storage',
          'Un MD5 du texte',
          'Rien : le contenu est dans le cache',
        ],
        answer: 1,
        explanation:
          'La base garde une petite fiche (`shortlink`, dates, `paste_path`) ; le texte vit dans l’object storage. La table reste petite et rapide, quelle que soit la taille des pastes. Le cache n’est qu’une copie : on ne peut pas y ranger la seule version.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : un Pastebin',
      badge: 'EXERCICE',
      body: [],
      sandbox: pasteSim,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['Le déroulé type.'],
      cheatsheet: {
        title: 'Pastebin',
        sections: [
          {
            heading: 'Cadrage (hypothèses du Primer)',
            items: [
              '10 M écritures et 100 M lectures par mois : 4 écritures/s, 40 lectures/s.',
              '~1,27 Ko par paste, ~450 Go et 360 M de liens en 3 ans.',
              '`POST /api/v1/paste` · `GET /api/v1/paste?shortlink=…`.',
            ],
          },
          {
            heading: 'Écriture',
            items: [
              'Lien : 7 caractères base62, comme pour un URL shortener (raccourcisseur d’URL).',
              'Texte dans l’**object storage** (stockage objet), chemin en base.',
              'Table `pastes` : `shortlink` (clé primaire), expiration, `created_at`, `paste_path`.',
            ],
          },
          {
            heading: 'Lecture',
            items: [
              'Base, puis object storage ; erreur si le lien n’existe pas.',
              '**Cache** ou **CDN** devant les pastes populaires (trafic inégal).',
              'Pastes non modifiables : la copie en cache reste juste.',
            ],
          },
          {
            heading: 'Expiration et statistiques',
            items: [
              'L’app vérifie l’échéance à chaque lecture.',
              'Un worker efface les pastes expirées (S3 supprime de façon asynchrone).',
              'TTL (time to live, durée de vie) du CDN ≤ temps restant.',
              'Visites : MapReduce sur les logs, vers un data warehouse (entrepôt de données).',
            ],
          },
        ],
        questions: [
          {
            q: 'Pourquoi ne pas ranger le texte directement dans la base ?',
            a: 'Les lignes deviendraient lourdes et la base grossirait avec le contenu au lieu des métadonnées. On garde dans la base une petite fiche avec le chemin du fichier, et le texte dans un object storage fait pour ça (S3). Le System Design Primer donne la même règle générale : ne pas stocker de gros BLOB, mais l’endroit où les trouver.',
          },
          {
            q: 'Une paste expire dans 10 minutes et elle est très lue. Comment l’empêcher de survivre dans le CDN ?',
            a: 'L’app calcule le max-age de la réponse à partir de l’expiration : au plus 600 secondes ici. Le CDN l’oublie à temps, et la lecture suivante arrive à l’app, qui vérifie l’échéance et répond « introuvable ». Le worker de nettoyage efface ensuite le fichier et la fiche.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : la fiche en base, le texte à part',
      badge: 'PRATIQUE',
      body: [
        'Dans PostgreSQL, tu ranges 100 000 pastes de deux façons, texte compris ou chemin seulement, et tu compares la taille des tables. Puis tu crées une paste qui expire au bout d’une minute.',
      ],
      practice: {
        goal: 'Tu vois la table qui garde le texte peser plus de dix fois plus lourd que celle qui ne garde que `paste_path`. Tu vois aussi la lecture calculer le max-age, puis refuser la paste une fois l’échéance passée, et le worker récupérer le chemin du fichier à effacer.',
        needs: ['labo'],
        minutes: 15,
        steps: [
          { text: 'Démarre le labo et ouvre `psql`. Les commandes suivantes se collent dans `psql`.', code: 'cd lab\ndocker compose up -d --build --wait\ndocker compose exec db psql -U lab' },
          {
            text: "Deux tables de 100 000 pastes. `pastes_inline` garde le texte (1 024 caractères aléatoires par paste) dans une colonne ; `pastes` est la table du Primer, avec seulement le chemin du fichier qui serait dans l’object storage. Compte une dizaine de secondes.",
            code: "CREATE TABLE pastes_inline (shortlink text PRIMARY KEY, created_at timestamptz DEFAULT now(), expiration_length_in_minutes int, contents text);\nINSERT INTO pastes_inline (shortlink, contents) SELECT lpad(i::text, 7, '0'), (SELECT string_agg(md5(random()::text || i || n), '') FROM generate_series(1, 32) n) FROM generate_series(1, 100000) i;\nCREATE TABLE pastes (shortlink text PRIMARY KEY, created_at timestamptz DEFAULT now(), expiration_length_in_minutes int, paste_path text);\nINSERT INTO pastes (shortlink, paste_path) SELECT lpad(i::text, 7, '0'), 'pastes/' || lpad(i::text, 7, '0') || '.txt' FROM generate_series(1, 100000) i;",
          },
          {
            text: 'Compare la taille totale des deux tables, index compris.',
            code: "SELECT relname, pg_size_pretty(pg_total_relation_size(oid)) FROM pg_class WHERE relname IN ('pastes', 'pastes_inline');",
          },
          {
            text: "Une paste qui expire au bout d’une minute. La lecture vérifie l’échéance elle-même et calcule le `max-age` à donner au CDN : le temps qui reste, en secondes.",
            code: "INSERT INTO pastes (shortlink, expiration_length_in_minutes, paste_path) VALUES ('foobar1', 1, 'pastes/foobar1.txt');\nSELECT shortlink, paste_path, ceil(extract(epoch FROM created_at + expiration_length_in_minutes * interval '1 minute' - now())) AS max_age FROM pastes WHERE shortlink = 'foobar1' AND created_at + expiration_length_in_minutes * interval '1 minute' > now();",
          },
          {
            text: 'Attends une minute et relance la même lecture (flèche du haut). Puis joue le worker : il efface les fiches expirées et récupère le chemin des fichiers à supprimer dans l’object storage.',
            code: "DELETE FROM pastes WHERE created_at + expiration_length_in_minutes * interval '1 minute' < now() RETURNING paste_path;",
          },
        ],
        check: [
          '`pastes_inline` pèse plus de 100 Mo (114 Mo sur la machine de test), `pastes` moins de 10 Mo (8,9 Mo) : environ 12 fois moins, pour le même nombre de pastes.',
          'La première lecture renvoie `foobar1` avec un `max_age` de 60 ou un peu moins ; une minute plus tard, `(0 rows)`.',
          'Le worker renvoie `pastes/foobar1.txt` et `DELETE 1`. Les pastes sans expiration ne sont pas touchées.',
        ],
        more: [
          'Joue le cache : range la paste dans Redis avec `SET paste:foobar1 "texte" EX <max_age>` juste après la lecture, puis vérifie avec `TTL` qu’elle disparaît au moment de l’échéance.',
          'Mesure le temps d’un `SELECT` par `shortlink` dans chacune des deux tables avec `EXPLAIN ANALYZE`.',
        ],
      },
    },
  ],
}

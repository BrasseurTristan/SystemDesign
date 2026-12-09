import { BarChart3, Database, Hash, Laptop, Server, Zap } from 'lucide-react'
import type { Lesson } from '../lesson/types'
import type { PacketSpec } from '../iso/types'
import { shortener } from './sims/shortener'

const base = ['users', 'app', 'e-users-app', 'l-users']
const withDb = [...base, 'db', 'e-app-db']
const withIds = [...withDb, 'ids', 'e-app-ids']
const full = [...withIds, 'cache', 'e-app-cache', 'stats', 'e-app-stats']

const redirect = (delay: number, via: 'db' | 'cache' = 'db'): PacketSpec => ({
  path: ['users', 'app', via, 'app', 'users'],
  kind: 'req',
  returnKind: via === 'cache' ? 'hit' : 'res',
  delay,
  dur: via === 'cache' ? 1.8 : 2.4,
})

export const urlShortener: Lesson = {
  id: 'url-shortener',
  chapter: 'Études de cas',
  chapterIndex: 9,
  title: 'Concevoir un URL shortener',
  summary: 'Le grand classique d’entretien : des codes courts et uniques, des redirections en quelques millisecondes.',
  minutes: 15,
  level: 'Intermédiaire',
  scene: {
    nodes: [
      { id: 'users', shape: 'laptop', at: [-7, 2] },
      { id: 'app', shape: 'block', at: [-1, 2], icon: Server, title: 'App' },
      { id: 'db', shape: 'cylinder', at: [5, 2], icon: Database, title: 'Database (base)', subtitle: 'code → URL' },
      { id: 'ids', shape: 'block', at: [5, -4], icon: Hash, title: 'IDs', subtitle: 'plages', size: 1, height: 0.9 },
      { id: 'cache', shape: 'block', at: [-1, -4], icon: Zap, title: 'Cache', size: 1, height: 1 },
      { id: 'stats', shape: 'cylinder', at: [5, 8], icon: BarChart3, title: 'Clics' },
    ],
    edges: [
      { id: 'e-users-app', from: 'users', to: 'app', arrow: 'both' },
      { id: 'e-app-db', from: 'app', to: 'db', arrow: 'both' },
      { id: 'e-app-ids', from: 'app', to: 'ids', via: [[2, 2], [2, -4]], arrow: 'both' },
      { id: 'e-app-cache', from: 'app', to: 'cache', arrow: 'both' },
      { id: 'e-app-stats', from: 'app', to: 'stats', via: [[2, 2], [2, 8]], style: 'dashed' },
    ],
    labels: [{ id: 'l-users', node: 'users', text: 'navigateurs', icon: Laptop, dy: 92 }],
  },
  objectives: [
    { text: 'Cadrer : requirements et estimations', atStep: 2 },
    { text: 'Générer des codes courts et uniques', atStep: 5 },
    { text: '301 ou 302, et pourquoi c’est important', atStep: 6 },
    { text: 'Tenir 4 000 redirections/s', atStep: 8 },
  ],
  steps: [
    {
      short: 'Exigences',
      title: 'D’abord, poser les requirements',
      badge: 'CONCEPT',
      body: [
        '« Conçois un **URL shortener** (raccourcisseur d’URL) comme bit.ly. » Avant de dessiner, on clarifie à voix haute ce qu’il doit faire.',
        '**Functional requirements** (exigences fonctionnelles) : créer un lien court à partir d’une URL longue ; rediriger quand on l’ouvre ; compter les clics.',
        '**Non-functional requirements** (exigences non fonctionnelles) : la redirection doit être **très rapide** et **toujours disponible** (un lien cassé dans une campagne, c’est de l’argent perdu) ; les codes doivent être **courts** et **uniques**.',
      ],
      show: base,
      packets: [{ path: ['users', 'app', 'users'], kind: 'req', returnKind: 'res', delay: 0, dur: 1.6 }],
    },
    {
      short: 'Estimations',
      title: 'Les ordres de grandeur',
      badge: 'CONCEPT',
      body: [
        'Hypothèses de l’exercice : **100 M** de nouveaux liens par mois, soit 100 M ÷ 2,6 M s ≈ **40 créations/s**. On lit bien plus qu’on n’écrit : prenons un ratio **100 pour 1**, soit **4 000 redirections/s**.',
        'Sur 5 ans : 6 milliards de liens × ~500 octets = **3 To**. C’est un gros volume pour une seule machine, mais un petit pour un **key-value store** (stockage clé-valeur) distribué.',
      ],
      show: withDb,
      labels: [{ id: 'l-rw', node: 'db', text: '4 000 lectures : 40 écritures', tone: 'code', dy: 95 }],
      packets: [redirect(0), redirect(0.5), redirect(1), { path: ['users', 'app', 'db'], kind: 'hs', delay: 0.3, dur: 1.3 }],
      metrics: [
        { label: 'Créations', value: 40, unit: '/s' },
        { label: 'Redirections', value: 4000, unit: '/s' },
        { label: 'Stockage 5 ans', value: 3, unit: 'To' },
      ],
    },
    {
      short: 'API',
      title: 'L’API',
      badge: 'CONCEPT',
      body: [
        'Deux **endpoints** (points d’entrée) suffisent : `POST /api/urls` avec l’URL longue, qui renvoie `201` et le code ; et `GET /{code}`, qui renvoie une **redirection** avec l’en-tête `Location`.',
        'La base n’est qu’une grande table **code → URL**. Pas de jointure, pas de requête compliquée : un accès par clé.',
      ],
      show: withDb,
      labels: [
        { id: 'l-post', node: 'app', text: 'POST /api/urls → 201 { code: "aZ3x9Kq" }', tone: 'code', dy: -110 },
        { id: 'l-get', node: 'app', text: 'GET /aZ3x9Kq → 302 Location: …', tone: 'code', dy: 95 },
      ],
      packets: [{ path: ['users', 'app', 'db'], kind: 'hs', delay: 0, dur: 1.3 }, redirect(1.4)],
    },
    {
      short: 'Longueur',
      title: 'Combien de caractères ?',
      badge: 'ASTUCE',
      body: [
        'On encode en **base62** : `a-z`, `A-Z`, `0-9`, aucun caractère à échapper dans une URL. Chaque caractère offre 62 possibilités.',
        '6 caractères : 62⁶ ≈ **57 milliards**. 7 caractères : 62⁷ ≈ **3 500 milliards**. Pour 6 milliards de liens, 7 caractères laissent une marge énorme.',
      ],
      show: withDb,
      labels: [{ id: 'l-62', node: 'app', text: '62⁷ ≈ 3,5 × 10¹²', tone: 'code', dy: 95 }],
    },
    {
      short: 'Codes',
      title: 'Générer un code unique',
      badge: 'CONCEPT',
      body: [
        'Idée 1 : **hacher** (MD5 de l’URL, ou d’une IP + **timestamp** (horodatage)) et garder 7 caractères en base62. Tronquer un hash crée des **collisions** : avec des milliards de liens, le **birthday paradox** (paradoxe des anniversaires) en garantit des millions. Il faut donc chercher le code en base avant chaque création, et recommencer s’il existe. Ça marche, mais chaque écriture coûte une lecture de plus.',
        'Idée 2 : un **compteur** (1, 2, 3…) encodé en base62. Unique par construction. Mais un compteur unique en base devient un **bottleneck** (goulot d’étranglement), et un **single point of failure** (point de panne unique).',
        'Solution : un service distribue des **plages** (« prends 1 000 001 à 1 001 000 ») ; chaque serveur consomme sa plage en mémoire, sans parler à personne.',
      ],
      show: withIds,
      labels: [{ id: 'l-range', node: 'ids', text: 'plage 1 000 001 → 1 001 000', tone: 'code', dx: 0, dy: -100 }],
      packets: [{ path: ['app', 'ids', 'app'], kind: 'hs', delay: 0, dur: 1.4 }, { path: ['users', 'app', 'db'], kind: 'req', delay: 1.6, dur: 1.3 }],
    },
    {
      short: '301 / 302',
      title: '301 ou 302 ?',
      badge: 'À RETENIR',
      body: [
        '**301** (permanente) : la réponse peut être mise en cache par défaut ; le navigateur garde alors la redirection et ne repasse plus par le service. Moins de charge… mais **les clics suivants deviennent invisibles**.',
        '**302** (temporaire) : elle n’est pas mise en cache sans en-tête explicite, donc chaque clic repasse par le service, qui peut le compter. C’est le choix logique quand on vend des statistiques.',
        'Le comptage ne doit pas ralentir la redirection : on envoie un événement **asynchrone** (dans une **message queue**, ou file de messages) vers le stockage des clics. Si les chiffres n’ont pas besoin d’être en temps réel, un **batch processing** (traitement par lots) des **logs** (journaux) du serveur web suffit aussi.',
      ],
      show: [...withDb, 'stats', 'e-app-stats'],
      packets: [redirect(0), { path: ['app', 'stats'], kind: 'hs', delay: 1.3, dur: 1 }],
    },
    {
      short: 'Cache',
      title: 'Des redirections en quelques millisecondes',
      badge: 'CONCEPT',
      body: [
        'Les clics sont très inégalement répartis : un lien partagé dans un tweet populaire peut recevoir des millions de clics, la plupart presque aucun.',
        'Un **cache** (Redis, LRU) devant la base sert l’essentiel des redirections (**~90 %** dans cet exemple) en environ 1 ms. La base ne reçoit plus que les liens froids.',
      ],
      show: [...withDb, 'cache', 'e-app-cache'],
      states: { cache: { badge: '90 % hit', status: 'ok' }, db: { badge: '400 lectures/s' } },
      packets: [redirect(0, 'cache'), redirect(0.4, 'cache'), redirect(0.8, 'cache'), redirect(1.2)],
      metrics: [{ label: 'Redirection p95', value: 15, unit: 'ms', tone: 'success' }],
    },
    {
      short: 'Stockage',
      title: 'Où ranger 6 milliards de liens',
      badge: 'CONCEPT',
      body: [
        'Un **key-value store** ou une base **wide-column** (orientée colonnes), comme DynamoDB ou Cassandra, colle parfaitement : un accès par clé, des milliards de lignes, une croissance horizontale. Une base SQL utilisée comme une grande **hash table** (table de hachage), avec des **read replicas** (réplicas en lecture), tient aussi un bon moment.',
        'On **sharde par code** : comme les codes sont répartis uniformément, la charge l’est aussi. Les clics vont dans un stockage analytique séparé.',
        'Bonus d’entretien : expiration des liens, codes personnalisés (`/promo-noel`, à vérifier contre les doublons), filtrage des URL malveillantes.',
      ],
      show: full,
      packets: [redirect(0, 'cache'), redirect(0.6), { path: ['app', 'stats'], kind: 'hs', delay: 0.9, dur: 1 }],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['La question piège de cet entretien.'],
      show: full,
      quiz: {
        question: 'Pourquoi ne pas simplement utiliser les 7 premiers caractères du **MD5 de l’URL** comme code ?',
        choices: [
          'MD5 est trop lent',
          'Deux URL différentes finiront par avoir le même code',
          'Le code serait trop long',
          'Le même lien aurait des codes différents',
        ],
        answer: 1,
        explanation:
          'En tronquant le hash, on réduit l’espace à 3 500 milliards de valeurs. Avec des milliards de liens, le birthday paradox rend les collisions inévitables : il faut les détecter et réessayer. Un compteur encodé en base62 est unique par construction.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : un URL shortener',
      badge: 'EXERCICE',
      body: [],
      sandbox: shortener,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['Le déroulé type, en 45 minutes.'],
      cheatsheet: {
        title: 'URL shortener',
        sections: [
          {
            heading: 'Cadrage',
            items: [
              '40 créations/s, 4 000 redirections/s (ratio 100:1).',
              '6 milliards de liens sur 5 ans, ~3 To.',
              '`POST /api/urls` · `GET /{code}` → 302.',
            ],
          },
          {
            heading: 'Codes',
            items: [
              'Base62, **7 caractères** = 3 500 milliards.',
              'Hash tronqué → collisions. **Compteur + base62** → unique.',
              'Compteur distribué par **plages** (ou Snowflake) : pas de bottleneck (goulot d’étranglement).',
            ],
          },
          {
            heading: 'Lecture',
            items: [
              '**Cache** LRU devant la base (quelques liens concentrent les clics).',
              '**Key-value store** (stockage clé-valeur), shardé par code.',
              '**302** pour compter ; événements de clic **asynchrones**.',
            ],
          },
          {
            heading: 'Approfondissements',
            items: [
              'Codes personnalisés, expiration, liens malveillants.',
              'Codes séquentiels devinables : mélanger les bits avant l’encodage.',
            ],
          },
        ],
        questions: [
          {
            q: 'Comment gérer un lien qui devient viral (1 million de clics/min) ?',
            a: 'Il est servi par le cache, voire mis en cache au niveau du CDN pour quelques secondes (en 302 avec Cache-Control court). Les clics sont comptés de manière asynchrone et agrégés, pour ne pas écrire 1 million de lignes dans une seule partition.',
          },
          {
            q: 'Les codes séquentiels permettent-ils de deviner les liens des autres ?',
            a: 'Oui : aZ3x9Kq puis aZ3x9Kr. Pour l’éviter, on applique une permutation réversible (bijection) sur l’ID avant l’encodage, ou on tire des IDs aléatoires avec vérification d’unicité.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : hash tronqué contre compteur',
      badge: 'PRATIQUE',
      body: [
        'Dans PostgreSQL, tu génères un million de codes en tronquant un MD5, et tu comptes les collisions. Puis tu encodes un compteur en base62, et tu distribues des plages d’identifiants à deux serveurs.',
      ],
      practice: {
        goal: 'Tu vois le birthday paradox produire des dizaines de milliers de collisions sur un million de liens, et le compteur encodé en base62 n’en produire aucune, avec des codes plus courts.',
        needs: ['labo'],
        minutes: 15,
        steps: [
          { text: 'Démarre le labo et ouvre `psql`. Les commandes suivantes se collent dans `psql`.', code: 'cd lab\ndocker compose up -d --build --wait\ndocker compose exec db psql -U lab' },
          {
            text: "Idée 1 : un million d’URL différentes, et pour chacune les premiers caractères de son MD5. Le MD5 s’écrit en hexadécimal (16 symboles) : 6 caractères donnent 16⁶ ≈ 16,8 millions de codes possibles, 7 caractères 16⁷ ≈ 268 millions. Compte les codes en double.",
            code: "SELECT count(*) - count(DISTINCT left(md5('https://exemple.fr/page/' || i), 6)) AS collisions FROM generate_series(1, 1000000) i;\nSELECT count(*) - count(DISTINCT left(md5('https://exemple.fr/page/' || i), 7)) AS collisions FROM generate_series(1, 1000000) i;",
          },
          {
            text: 'Idée 2 : un compteur encodé en base62. Crée la fonction d’encodage (`a-z`, `A-Z`, `0-9`).',
            code: "CREATE FUNCTION base62(n bigint) RETURNS text LANGUAGE plpgsql IMMUTABLE AS $$\nDECLARE\n  chars text := '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';\n  s text := '';\nBEGIN\n  LOOP\n    s := substr(chars, (n % 62)::int + 1, 1) || s;\n    n := n / 62;\n    EXIT WHEN n = 0;\n  END LOOP;\n  RETURN s;\nEND $$;",
          },
          {
            text: 'Encode les compteurs de 1 à 1 million et compte les doublons. Puis regarde la longueur des codes : 1 million, 62⁶ − 1, 62⁶ et 62⁷ − 1.',
            code: 'SELECT count(*) - count(DISTINCT base62(i)) AS collisions FROM generate_series(1, 1000000) i;\nSELECT base62(1000000), base62(56800235583), base62(56800235584), base62(3521614606207);',
          },
          {
            text: "Un compteur unique en base devient un bottleneck. Une séquence qui avance de 1 000 à chaque appel joue le service de plages : chaque serveur prend sa plage, puis compte seul en mémoire.",
            code: "CREATE SEQUENCE id_ranges INCREMENT BY 1000;\nSELECT nextval('id_ranges') AS serveur_a, nextval('id_ranges') AS serveur_b;",
          },
        ],
        check: [
          'Avec 6 caractères de MD5, environ 29 000 collisions ; avec 7, environ 1 900 (29 111 et 1 857 sur la machine de test). C’est l’ordre de grandeur du calcul n² ÷ 2N, où n est le nombre de liens et N le nombre de codes possibles.',
          'Le compteur en base62 donne `0` collision. `1000000` devient `4c92` (4 caractères), 62⁶ − 1 donne `ZZZZZZ`, 62⁶ donne `1000000` (7 caractères), et 62⁷ − 1 donne `ZZZZZZZ`.',
          'La séquence renvoie `1` et `1001` : le serveur A compte de 1 à 1 000, le serveur B de 1 001 à 2 000, sans jamais se parler.',
        ],
        more: [
          'Avec la formule n² ÷ 2N, estime le nombre de collisions pour 6 milliards de liens et 7 caractères base62 tirés d’un hash : la vérification en base avant chaque création est-elle optionnelle ?',
          'Crée une table `urls (code text PRIMARY KEY, url text)` et remplis-la avec `base62(nextval(...))` : les codes qui se suivent se devinent-ils ?',
        ],
      },
    },
  ],
}

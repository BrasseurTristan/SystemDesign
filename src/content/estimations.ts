import { Database, HardDrive, Laptop, Radio, Server } from 'lucide-react'
import type { Lesson } from '../lesson/types'
import type { PacketSpec } from '../iso/types'

const base = ['users', 'app', 'e-users-app', 'l-users']
const withDb = [...base, 'db', 'e-app-db']
const all = [...withDb, 'objects', 'e-app-objects', 'cdn', 'e-users-cdn', 'e-cdn-objects']

function stream(path: string[], n: number, gap: number, start = 0, kind: PacketSpec['kind'] = 'req'): PacketSpec[] {
  return Array.from({ length: n }, (_, i) => ({ path, kind, delay: start + i * gap, dur: 1.4 }))
}

export const estimations: Lesson = {
  id: 'estimations',
  chapter: 'Fondamentaux',
  chapterIndex: 1,
  title: 'Back-of-the-envelope estimation',
  summary: 'Transformer des utilisateurs en requêtes, stockage et bande passante, en deux minutes et sans calculatrice : la back-of-the-envelope estimation (estimation au dos de l’enveloppe).',
  minutes: 10,
  level: 'Débutant',
  scene: {
    nodes: [
      { id: 'users', shape: 'laptop', at: [-6, 3] },
      { id: 'app', shape: 'block', at: [0, 3], icon: Server, title: 'App' },
      { id: 'db', shape: 'cylinder', at: [6, 3], icon: Database, title: 'Database (base)' },
      { id: 'objects', shape: 'cylinder', at: [6, -3.5], icon: HardDrive, title: 'Object storage (stockage objet)', subtitle: 'photos' },
      { id: 'cdn', shape: 'block', at: [-6, -3.5], icon: Radio, title: 'CDN', size: 1, height: 1 },
    ],
    edges: [
      { id: 'e-users-app', from: 'users', to: 'app', arrow: 'both' },
      { id: 'e-app-db', from: 'app', to: 'db', arrow: 'both' },
      { id: 'e-app-objects', from: 'app', to: 'objects', via: [[0, -3.5]], arrow: 'end' },
      { id: 'e-users-cdn', from: 'users', to: 'cdn', arrow: 'both' },
      { id: 'e-cdn-objects', from: 'cdn', to: 'objects', style: 'dashed' },
    ],
    labels: [{ id: 'l-users', node: 'users', text: '10 M utilisateurs / jour', icon: Laptop, dy: 92 }],
  },
  objectives: [
    { text: 'Passer d’utilisateurs par jour à des requests per second (requêtes par seconde)', atStep: 2 },
    { text: 'Dimensionner pour le pic, pas pour la moyenne', atStep: 3 },
    { text: 'Estimer le stockage et la bande passante', atStep: 6 },
    { text: 'Connaître les ordres de grandeur de latence', atStep: 7 },
  ],
  steps: [
    {
      short: 'Pourquoi',
      title: 'Pourquoi estimer avant de dessiner',
      badge: 'PROBLÈME',
      body: [
        'En entretien, on te demande : « Conçois une app de partage de photos. » Avant de dessiner la moindre boîte, il faut savoir **de quelle taille** est le problème.',
        '100 requêtes/s tiennent sur un seul serveur. 100 000 requêtes/s demandent des dizaines de machines, des caches et un CDN. **Le chiffre décide de l’architecture.**',
        'On ne cherche pas la précision : un **ordre de grandeur** juste, obtenu en deux minutes, vaut mieux qu’un calcul exact.',
      ],
      show: base,
      packets: stream(['users', 'app'], 6, 0.4),
    },
    {
      short: 'Req/s',
      title: 'Des utilisateurs aux requests per second',
      badge: 'CONCEPT',
      body: [
        'Hypothèse : **10 millions de daily active users** (DAU, utilisateurs actifs par jour), chacun fait environ **20 requêtes** (ouvrir l’app, faire défiler, liker).',
        '10 M × 20 = 200 M requêtes par jour. Une journée compte 86 400 secondes : arrondis à **100 000** pour calculer de tête.',
        '200 M ÷ 100 000 = **2 000 requests per second** (requêtes par seconde, req/s) en moyenne (le calcul exact donne 2 300 : même ordre de grandeur).',
      ],
      show: base,
      labels: [{ id: 'l-calc', node: 'app', text: '10 M × 20 ÷ 100 000 ≈ 2 000 req/s', tone: 'code', dy: 95 }],
      packets: stream(['users', 'app'], 10, 0.22),
      metrics: [
        { label: 'DAU', value: 10, unit: 'M' },
        { label: 'Requêtes / jour', value: 200, unit: 'M' },
        { label: 'Moyenne', value: 2000, unit: 'req/s', highlight: true },
      ],
    },
    {
      short: 'Pic',
      title: 'Dimensionner pour le pic',
      badge: 'ASTUCE',
      body: [
        'Le trafic n’est pas plat : faute d’historique, on suppose souvent que le pic vaut **2 à 3 fois la moyenne**. On dimensionne pour le pic : 2 000 × 3 ≈ **6 000 req/s**.',
        'Hypothèse : un serveur d’application traite **1 000 req/s** pour une requête simple (le vrai chiffre dépend du code, il se mesure). Il faut donc ~6 serveurs, et on en prévoit **8 à 10** pour encaisser une panne ou un déploiement.',
      ],
      show: base,
      states: { app: { status: 'hot', badge: '× 8 serveurs' } },
      labels: [{ id: 'l-peak', node: 'app', text: 'pic ≈ moyenne × 3', tone: 'note', dy: 95 }],
      packets: stream(['users', 'app'], 16, 0.14),
      metrics: [
        { label: 'Moyenne', value: 2000, unit: 'req/s' },
        { label: 'Pic', value: 6000, unit: 'req/s', tone: 'warn' },
        { label: 'Serveurs', value: 8, highlight: true },
      ],
    },
    {
      short: 'Lectures',
      title: 'Lectures contre écritures',
      badge: 'CONCEPT',
      body: [
        'Sur un réseau social, on **regarde** beaucoup plus qu’on ne **publie** : supposons un ratio de **100 lectures pour 1 écriture** (une hypothèse à valider avec les vraies données).',
        'Sur 6 000 req/s au pic, cela fait ~60 écritures/s seulement. La base encaisse facilement les écritures ; ce sont les **lectures** qu’il faudra soulager (cache, **replicas** ou répliques).',
        'Ce ratio oriente tout le reste de la conception : un système qui lit beaucoup et un système qui écrit beaucoup ne se construisent pas pareil.',
      ],
      show: withDb,
      labels: [{ id: 'l-ratio', node: 'db', text: '100 lectures : 1 écriture', tone: 'code', dy: 95 }],
      packets: [...stream(['app', 'db', 'app'], 8, 0.3), { path: ['app', 'db'], kind: 'hs', delay: 1.1, dur: 0.8 }],
      metrics: [
        { label: 'Lectures', value: 5940, unit: '/s' },
        { label: 'Écritures', value: 60, unit: '/s' },
      ],
    },
    {
      short: 'Stockage',
      title: 'Combien d’octets par jour ?',
      badge: 'CONCEPT',
      body: [
        'Les **métadonnées** (légende, auteur, date) pèsent ~1 Ko. Avec ~5 M publications par jour : **5 Go/jour**, moins de 2 To par an. Une base classique s’en sort.',
        'Les **photos** changent l’échelle : 1 M photos par jour × 500 Ko = **500 Go/jour**, soit ~**180 To par an**, et le triple avec les copies de sécurité.',
        'Conclusion : les photos ne vont pas dans la base, mais dans un **object storage** (stockage objet, type S3), et la base ne garde que leur adresse.',
      ],
      show: [...withDb, 'objects', 'e-app-objects'],
      labels: [
        { id: 'l-meta', node: 'db', text: '≈ 5 Go / jour', tone: 'code', dy: 95 },
        { id: 'l-photos', node: 'objects', text: '≈ 500 Go / jour', tone: 'code', dx: 150, dy: 0 },
      ],
      packets: [...stream(['app', 'objects'], 5, 0.5), ...stream(['app', 'db'], 3, 0.8, 0.2, 'hs')],
      metrics: [
        { label: 'Photos / jour', value: 500, unit: 'Go' },
        { label: 'Par an', value: 180, unit: 'To', tone: 'warn' },
      ],
    },
    {
      short: 'Bande passante',
      title: 'La bande passante sortante',
      badge: 'PROBLÈME',
      body: [
        'Chaque utilisateur voit ~50 photos par jour. 10 M × 50 × 500 Ko = **250 To servis par jour**.',
        '250 To ÷ 100 000 s ≈ **2,5 Go/s en moyenne**, soit **20 Gbit/s**, et le triple au pic. Aucun serveur d’application ne sert ça seul, et la facture de trafic depuis une seule région serait énorme.',
        'D’où le **CDN** : des serveurs proches des utilisateurs gardent les photos en cache et les servent à la place de l’**origin** (origine).',
      ],
      show: all,
      states: { cdn: { badge: '20 Gbit/s', status: 'ok' } },
      packets: [...stream(['users', 'cdn', 'users'], 10, 0.25, 0, 'hit'), { path: ['cdn', 'objects'], kind: 'hs', delay: 0.8, dur: 1 }],
      metrics: [
        { label: 'Servi / jour', value: 250, unit: 'To' },
        { label: 'Débit moyen', value: 20, unit: 'Gbit/s', tone: 'warn' },
      ],
    },
    {
      short: 'Latences',
      title: 'Les ordres de grandeur à connaître',
      badge: 'À RETENIR',
      body: [
        'D’après les chiffres popularisés par Jeff Dean : lire en **mémoire** : ~100 ns. Lire 4 Ko au hasard sur **SSD** : ~150 µs (plus de mille fois plus). Aller-retour **dans le même datacenter** : ~0,5 ms. Mesuré : **Paris ↔ New York** ≈ 75 ms.',
        'Ces chiffres expliquent la plupart des choix : on met en cache en mémoire parce que c’est plus de 1 000 fois plus rapide, et on rapproche les données des utilisateurs parce que la lumière ne va pas plus vite.',
      ],
      show: all,
      labels: [
        { id: 'l-ram', node: 'app', text: 'mémoire · 100 ns', tone: 'code', dy: 95 },
        { id: 'l-ssd', node: 'db', text: 'SSD · 150 µs', tone: 'code', dy: 95 },
        { id: 'l-dc', node: 'objects', text: 'même DC · 0,5 ms', tone: 'code', dx: 150, dy: 0 },
        { id: 'l-ocean', node: 'cdn', text: 'Paris ↔ NY · 75 ms', tone: 'code', dx: -150, dy: 0 },
      ],
    },
    {
      short: 'Quiz 1',
      title: 'À toi : les requests per second',
      badge: 'QUIZ',
      body: ['Calcule de tête, avec 1 jour ≈ 100 000 s.'],
      show: base,
      quiz: {
        question: 'Une messagerie a **50 M d’utilisateurs actifs par jour**, qui envoient chacun **10 messages**. Combien d’envois par seconde en moyenne ?',
        choices: ['≈ 500 /s', '≈ 5 000 /s', '≈ 50 000 /s', '≈ 500 000 /s'],
        answer: 1,
        explanation: '50 M × 10 = 500 M messages par jour. 500 M ÷ 100 000 = **5 000/s** (5 800 avec 86 400). Au pic du soir, on prévoit 10 000 à 15 000/s.',
      },
    },
    {
      short: 'Quiz 2',
      title: 'À toi : le stockage',
      badge: 'QUIZ',
      body: ['Même exercice, pour le disque.'],
      show: [...base, 'objects', 'e-app-objects'],
      quiz: {
        question: 'Les utilisateurs envoient **2 M de photos par jour**, de **500 Ko** en moyenne. Quel stockage faut-il prévoir pour **un an** (sans les copies) ?',
        choices: ['≈ 36 To', '≈ 365 To', '≈ 3,6 Po', '≈ 1 To'],
        answer: 1,
        explanation: '2 M × 500 Ko = 1 To par jour, donc **~365 To par an**. Avec 3 copies pour la durabilité, on approche le pétaoctet : c’est un object storage, pas une base de données.',
      },
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['Les chiffres et la méthode à dérouler en début d’entretien.'],
      cheatsheet: {
        title: 'Back-of-the-envelope estimation',
        sections: [
          {
            heading: 'La méthode',
            items: [
              'Poser les hypothèses à voix haute : **DAU** (daily active users), actions par utilisateur, taille d’un objet.',
              '**Req/s moyen** = DAU × actions ÷ 100 000.',
              '**Pic** = moyenne × 2 à 3 (plus pour un événement).',
              'Séparer **lectures** et **écritures** : le ratio oriente l’architecture.',
            ],
          },
          {
            heading: 'Raccourcis',
            items: [
              '1 jour ≈ **100 000 s** · 1 mois ≈ **2,5 M s** · 1 an ≈ **30 M s**.',
              '1 M/jour ≈ **12 /s** · 100 M/jour ≈ **1 200 /s**.',
              'Ko → Mo → Go → To → Po : ×1 000 à chaque fois.',
              '1 Go/s ≈ **8 Gbit/s**.',
            ],
          },
          {
            heading: 'Latences',
            items: [
              'Mémoire **100 ns** · SSD **150 µs** · disque dur **10 ms** (recherche).',
              'Même datacenter **0,5 ms** · même continent **~15–50 ms** · intercontinental **~70–200 ms**.',
              'Hypothèses d’entretien, à mesurer : un serveur web **~1 000 req/s** simples ; une base SQL, quelques milliers de requêtes indexées/s.',
            ],
          },
          {
            heading: 'Ce qu’on en déduit',
            items: [
              'Beaucoup de lectures → **cache**, **replicas** (répliques).',
              'Gros fichiers → **object storage** (stockage objet) + **CDN**.',
              'Données > 1 machine → **sharding**.',
            ],
          },
        ],
        questions: [
          {
            q: 'Estimez le nombre de serveurs pour un service de 100 M DAU.',
            a: 'Hypothèse de 10 requêtes/utilisateur : 1 Md/jour ÷ 100 000 = 10 000 req/s en moyenne, ~30 000 au pic. À ~1 000 req/s par serveur, ~30 serveurs, plus 30 % de marge et la redondance multi-zones : une cinquantaine. On le dit comme un ordre de grandeur, pas un chiffre exact.',
          },
          {
            q: 'Pourquoi arrondir 86 400 à 100 000 ?',
            a: 'Pour calculer de tête sans perdre l’ordre de grandeur (l’écart est d’environ 15 %). En entretien, l’important est la démarche et les hypothèses, pas la troisième décimale.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : mesurer la capacité d’un serveur',
      badge: 'PRATIQUE',
      body: ['Tu remplaces l’hypothèse « un serveur tient 1 000 req/s » par une mesure : tu montes la charge sur le labo jusqu’à trouver son plafond, puis tu en tires une estimation.'],
      practice: {
        goal: 'Trouver le débit à partir duquel le labo décroche (la latence s’envole, des requêtes échouent), en déduire la capacité d’une instance, et mesurer ce que pèse vraiment une ligne en base.',
        needs: ['labo', 'k6'],
        minutes: 20,
        steps: [
          { text: 'Démarre le labo : 3 instances de l’API derrière un load balancer.', code: 'cd lab\ndocker compose up -d --build --wait' },
          {
            text: 'Envoie **500 requests per second** pendant 15 s sur un produit. Dans le résumé de k6, note trois lignes : `http_reqs` (le débit réellement servi), `http_req_duration` (surtout `p(95)`) et `http_req_failed`.',
            code: 'docker compose run --rm -e TARGET=/items/1 -e RATE=500 -e DURATION=15s k6 run /scripts/load.js',
          },
          {
            text: 'Monte par paliers : relance la même commande avec `RATE=2000`, puis `RATE=4000`, puis `RATE=8000`. Une ligne `dropped_iterations` apparaît quand k6 n’arrive plus à envoyer au rythme demandé.',
            code: 'docker compose run --rm -e TARGET=/items/1 -e RATE=8000 -e DURATION=15s k6 run /scripts/load.js',
          },
          {
            text: 'Le plafond, c’est le débit où `http_reqs` cesse de suivre `RATE`. Divise-le par 3 pour avoir la capacité d’une instance. Attention : k6, nginx, la base et les 3 instances partagent ta machine, donc c’est une estimation basse.',
          },
          {
            text: 'Fais le calcul de la leçon avec ton chiffre : au pic de **6 000 req/s**, combien d’instances comme les tiennes faut-il, avec la marge pour une panne ?',
          },
          {
            text: 'Passe au stockage : la table `items` contient 10 000 produits. Mesure sa taille sur disque (index compris) et ce que pèse une ligne.',
            code: `docker compose exec db psql -U lab -c "SELECT pg_size_pretty(pg_total_relation_size('items')) AS taille, pg_total_relation_size('items') / 10000 AS octets_par_ligne"`,
          },
        ],
        check: [
          'À 500 et 2 000 req/s : `http_reqs` suit `RATE`, `http_req_failed` est à **0 %** et `p(95)` reste bas (**sous 5 ms** sur une machine au repos, quelques dizaines de ms si elle est occupée).',
          'À 8 000 req/s, sur la machine de test au repos : `http_reqs` plafonne vers **4 000/s** (vers 1 500/s quand d’autres programmes la chargeaient), `dropped_iterations` compte des **dizaines de milliers** d’envois manqués, `p(95)` passe à **plusieurs centaines de ms** et quelques % de requêtes échouent.',
          'Au repos, cela fait **un peu plus de 1 000 req/s par instance** : l’hypothèse de la leçon tient pour une requête aussi simple. Il faut alors 5 à 6 instances pour 6 000 req/s, plus une ou deux pour la marge. Ton chiffre peut être différent : c’est justement pour ça qu’on mesure.',
          'La table fait **environ 800 Ko**, soit **environ 80 octets par ligne** : 5 M de lignes par jour feraient environ 400 Mo par jour.',
        ],
        more: [
          'Refais la montée en charge avec `TARGET=random-items` (un produit au hasard) : le plafond change-t-il ?',
          'Avec ton chiffre de capacité, combien d’instances faudrait-il pour les 100 M DAU de la question d’entretien ?',
        ],
      },
    },
  ],
}

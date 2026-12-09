import { Bot, Globe, Hash, ListOrdered, Network, ScrollText } from 'lucide-react'
import type { Lesson } from '../lesson/types'
import type { PacketSpec } from '../iso/types'
import { crawlerSim } from './sims/crawlerSim'

const base = ['frontier', 'workers', 'web', 'e-fw', 'e-ww']
const withSeen = [...base, 'seen', 'e-fs', 'e-ws']
const withRobots = [...withSeen, 'robots', 'e-fr']
const full = [...withRobots, 'dns', 'e-wd']

const fetch = (delay: number, kind: PacketSpec['kind'] = 'req'): PacketSpec => ({
  path: ['frontier', 'workers', 'web', 'workers'],
  kind,
  returnKind: kind === 'err' ? 'err' : 'res',
  delay,
  dur: 2.2,
})
const seen = (delay: number): PacketSpec => ({ path: ['workers', 'seen', 'frontier'], kind: 'hs', delay, dur: 1.4 })

export const webCrawler: Lesson = {
  id: 'web-crawler',
  chapter: 'Études de cas',
  chapterIndex: 9,
  title: 'Concevoir un web crawler',
  summary: 'Parcourir des milliards de pages sans marteler les sites, sans tourner en rond et sans indexer deux fois la même page.',
  minutes: 15,
  level: 'Intermédiaire',
  scene: {
    nodes: [
      { id: 'frontier', shape: 'block', at: [-8, 0], icon: ListOrdered, title: 'URL frontier (file des URL)', subtitle: 'priorité + politeness' },
      { id: 'workers', shape: 'block', at: [-2, 0], icon: Bot, title: 'Workers', subtitle: 'fetch + parse' },
      { id: 'web', shape: 'block', at: [6, 0], icon: Globe, title: 'Sites web' },
      { id: 'seen', shape: 'cylinder', at: [-5, 6], icon: Hash, title: 'Seen (déjà vus)', subtitle: 'URL + signatures' },
      { id: 'robots', shape: 'block', at: [-8, -6], icon: ScrollText, title: 'robots.txt', subtitle: 'en cache', size: 1, height: 0.9 },
      { id: 'dns', shape: 'block', at: [-2, -6], icon: Network, title: 'DNS', subtitle: 'cache local', size: 1, height: 0.9 },
    ],
    edges: [
      { id: 'e-fw', from: 'frontier', to: 'workers', arrow: 'end' },
      { id: 'e-ww', from: 'workers', to: 'web', arrow: 'both' },
      { id: 'e-fs', from: 'frontier', to: 'seen', via: [[-8, 6]], arrow: 'both' },
      { id: 'e-ws', from: 'workers', to: 'seen', via: [[-2, 6]], arrow: 'both' },
      { id: 'e-fr', from: 'frontier', to: 'robots', arrow: 'both' },
      { id: 'e-wd', from: 'workers', to: 'dns', arrow: 'both' },
    ],
    labels: [],
  },
  objectives: [
    { text: 'Cadrer : requirements et estimations', atStep: 2 },
    { text: 'Organiser l’URL frontier pour la politeness', atStep: 5 },
    { text: 'Respecter robots.txt', atStep: 6 },
    { text: 'Ne pas tourner en rond : doublons et pièges', atStep: 8 },
  ],
  steps: [
    {
      short: 'Exigences',
      title: 'D’abord, poser les requirements',
      badge: 'CONCEPT',
      body: [
        '« Conçois un **web crawler** (robot d’exploration) pour un moteur de recherche. » Il part d’une liste d’URL, télécharge les pages, en extrait les liens, et recommence.',
        '**Functional requirements** (exigences fonctionnelles), dans la version du System Design Primer : parcourir une liste d’URL ; produire un **inverted index** (index inversé), qui associe chaque mot aux pages qui le contiennent ; produire un titre et un extrait par page.',
        '**Non-functional requirements** (exigences non fonctionnelles) : le service est hautement disponible, les pages sont **revisitées régulièrement** pour rester fraîches, et le crawler ne doit **jamais rester coincé dans une boucle infinie** : le web est un graphe, et il a des cycles.',
      ],
      show: base,
      packets: [fetch(0), fetch(0.8)],
    },
    {
      short: 'Estimations',
      title: 'Les ordres de grandeur',
      badge: 'CONCEPT',
      body: [
        'Hypothèses reprises du System Design Primer : **1 milliard** de liens, revisités en moyenne une fois par semaine, soit **4 milliards** de pages téléchargées par mois. Avec ~2,5 millions de secondes par mois : **1 600 écritures/s**.',
        'À **500 Ko** par page, ça fait **2 Po** de contenu par mois, et 72 Po en 3 ans. Le crawl consomme beaucoup de bande passante : il faut la prévoir, comme le stockage.',
      ],
      show: base,
      labels: [{ id: 'l-est', node: 'web', text: '4 × 10⁹ pages/mois × 500 Ko', tone: 'code', dy: 95 }],
      packets: [fetch(0), fetch(0.4), fetch(0.8), fetch(1.2)],
      metrics: [
        { label: 'Pages', value: 1600, unit: '/s' },
        { label: 'Contenu', value: 2, unit: 'Po/mois' },
      ],
    },
    {
      short: 'La boucle',
      title: 'La boucle d’un worker',
      badge: 'CONCEPT',
      body: [
        'L’**URL frontier** (file des URL à visiter) contient les URL découvertes et pas encore téléchargées. Chaque **worker** tourne en boucle : prendre une URL dans la frontier, télécharger la page (le **fetch**), en extraire les liens (le **parse**), puis vérifier si ce contenu a **déjà été vu**.',
        'Les liens extraits passent des filtres (robots.txt, domaines autorisés…) et un test « URL déjà vue ? » avant d’entrer dans la frontier. Les pages nouvelles partent vers l’indexation, en tâches asynchrones dans une **message queue** (file de messages).',
        'Le System Design Primer range tout ça dans un **key-value store** (stockage clé-valeur) : `links_to_crawl`, les liens à visiter classés par priorité (par exemple un sorted set Redis), et `crawled_links`, les liens visités avec la **signature** de leur page.',
      ],
      show: withSeen,
      labels: [{ id: 'l-loop', node: 'workers', text: 'fetch → parse → déjà vu ? → frontier', tone: 'code', dy: -105 }],
      packets: [fetch(0), seen(2.2)],
    },
    {
      short: 'Frontier',
      title: 'L’URL frontier : priorité et politeness',
      badge: 'CONCEPT',
      body: [
        'Une simple **priority queue** (file de priorité) ne suffit pas : la plupart des liens d’une page pointent vers **son propre site**. Les traiter dans l’ordre, c’est envoyer une rafale de requêtes au même serveur.',
        'Le crawler Mercator, décrit dans *Introduction to Information Retrieval* (Manning, Raghavan, Schütze), coupe la frontier en deux étages. Les **front queues** (files d’entrée) gèrent la **priorité** : chaque URL reçoit un niveau de 1 à K, par exemple selon la fréquence de changement observée aux crawls précédents (un site d’actualité est revisité plus souvent).',
        'Les **back queues** (files de sortie) gèrent la **politeness** (politesse) : ne pas solliciter un serveur trop souvent. C’est l’étape suivante.',
      ],
      show: withSeen,
      states: { frontier: { badge: 'K front · B back', status: 'ok' } },
      packets: [fetch(0), fetch(1.2)],
    },
    {
      short: 'Politeness',
      title: 'Une file par site, et une pause entre deux visites',
      badge: 'À RETENIR',
      body: [
        'Chaque back queue ne contient que des URL d’**un seul site** ; une table associe chaque site à sa file. Un **heap** (tas) garde, pour chaque file, **le moment le plus tôt** où son site peut être recontacté.',
        'Un worker prend la racine du heap, attend si ce moment n’est pas venu, télécharge la première URL de la file, puis recalcule le prochain créneau. Ce délai vient de la dernière visite et d’une heuristique : laisser entre deux requêtes un écart **bien plus long** que la durée du dernier téléchargement. Un seul worker par site ne suffit pas : sans pause, il enchaîne les requêtes.',
        'Le serveur donne aussi des signaux : Google indique que son crawler ralentit quand un site répond des erreurs `5xx` ou `429` (trop de requêtes).',
      ],
      show: withSeen,
      states: { web: { badge: '1 visite, puis pause', status: 'ok' } },
      labels: [{ id: 'l-heap', node: 'frontier', text: 'heap : site → prochain créneau', tone: 'code', dy: -110 }],
      packets: [fetch(0), fetch(1.4)],
    },
    {
      short: 'robots.txt',
      title: 'Respecter robots.txt',
      badge: 'CONCEPT',
      body: [
        'Le **Robots Exclusion Protocol** est standardisé depuis 2022 par la RFC 9309. Le fichier vit à la racine : `https://www.example.com/robots.txt`. Il contient des groupes `user-agent`, suivis de règles `allow` et `disallow` ; la règle la plus longue qui correspond l’emporte.',
        'Les cas d’erreur comptent : si le fichier renvoie une erreur `4xx`, le crawler **peut** tout visiter ; s’il est injoignable (erreur `5xx`, réseau), il **doit** tout considérer comme interdit. Le fichier peut être gardé en cache, mais pas plus de **24 heures** en principe, et il faut en lire au moins **500 Kio**.',
        'Ce n’est pas un contrôle d’accès : la RFC le rappelle, robots.txt ne protège rien. Et la directive `crawl-delay` ne fait pas partie du standard : Google l’ignore. La pause entre deux requêtes reste au crawler.',
      ],
      show: withRobots,
      labels: [{ id: 'l-robots', node: 'robots', text: 'user-agent: * · disallow: /agenda/', tone: 'code', dy: -95 }],
      packets: [{ path: ['frontier', 'robots', 'frontier'], kind: 'hs', delay: 0, dur: 1.2 }, fetch(1.2)],
    },
    {
      short: 'Doublons',
      title: 'Ne pas visiter deux fois',
      badge: 'CONCEPT',
      body: [
        'D’abord les **URL** : un lien relatif comme `/wiki/Accueil` est **normalisé** en URL absolue, puis on vérifie qu’il n’est pas déjà passé par la frontier. Pour dédoublonner une liste d’un milliard de liens, le System Design Primer propose un job **MapReduce** qui ne garde que les URL vues une seule fois.',
        'Puis le **contenu** : la même page existe souvent sous plusieurs URL. Après le téléchargement, on calcule une **signature** de la page, un **fingerprint** (empreinte) ; si elle est déjà connue, on ne traite pas la page plus loin.',
        'Pour les pages **presque** identiques, une signature exacte ne suffit pas : il faut une mesure de **similarité**. Le System Design Primer cite l’indice de Jaccard et la similarité cosinus. Une méthode classique découpe chaque page en **shingles** (suites de quelques mots consécutifs, qui se chevauchent) et compare les deux ensembles avec Jaccard.',
      ],
      show: withRobots,
      states: { seen: { badge: 'déjà vu', status: 'warn' } },
      packets: [fetch(0), seen(2.2), { path: ['workers', 'seen'], kind: 'err', delay: 3, dur: 0.8 }],
    },
    {
      short: 'Pièges',
      title: 'Les pièges à crawler',
      badge: 'PROBLÈME',
      body: [
        'Certains sites génèrent des URL **sans fin**, parfois exprès : ce sont les **spider traps** (pièges à crawler). L’exemple classique, selon Google : un calendrier avec un lien « mois suivant ». Google cite aussi la **faceted navigation** (navigation à facettes) : chaque combinaison de filtres donne une nouvelle URL, et l’espace d’URL devient infini.',
        'Le coût est double : le crawler perd son temps sur des pages inutiles, et il en a moins pour découvrir les pages nouvelles.',
        'Les défenses se combinent : respecter les `disallow` de robots.txt (c’est ce que Google recommande aux sites pour ces URL), dédoublonner par signature, et, comme le System Design Primer, **baisser la priorité** d’un lien dont la page ressemble à une page déjà vue plutôt que de le suivre.',
      ],
      show: withRobots,
      states: { web: { badge: '/agenda/?mois=…', status: 'hot' } },
      packets: [fetch(0, 'err'), fetch(0.7, 'err'), fetch(1.4, 'err')],
    },
    {
      short: 'Échelle',
      title: 'DNS, connexions et plusieurs machines',
      badge: 'CONCEPT',
      body: [
        'Chaque nouveau site demande une résolution **DNS**. Elle peut prendre jusqu’à quelques secondes, et les implémentations courantes des systèmes d’exploitation la font de façon **bloquante**. D’où un **cache** DNS propre au crawler, rafraîchi périodiquement, et un résolveur qui envoie les requêtes par lots.',
        'Garder de nombreuses connexions ouvertes, avec un **connection pool** (pool de connexions), améliore le débit et réduit la mémoire utilisée.',
        'Une seule machine ne suffit pas. On **partitionne les sites** entre les nœuds avec un hash du nom d’hôte : chaque site appartient à un seul nœud, qui gère seul sa politeness. Un lien vers un site d’un autre nœud lui est envoyé. Mercator recommande environ **trois back queues par thread** de crawl, pour que tous restent occupés.',
      ],
      show: full,
      states: { dns: { badge: 'hit', status: 'ok' } },
      packets: [{ path: ['workers', 'dns', 'workers'], kind: 'hit', delay: 0, dur: 0.9 }, fetch(0.9), fetch(1.5)],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Un robots.txt qui ne répond pas.'],
      show: full,
      quiz: {
        question: 'Le crawler demande `/robots.txt` à un site, qui répond `503 Service Unavailable`. Selon la RFC 9309, que fait-il ?',
        choices: [
          'Il considère qu’il n’y a aucune règle et visite tout',
          'Il considère tout le site comme interdit',
          'Il visite le site en ajoutant un délai de 10 s',
          'Il ignore robots.txt pour ce site pendant 24 heures',
        ],
        answer: 1,
        explanation:
          'Une erreur 5xx rend le fichier « injoignable » : le crawler doit supposer que tout est interdit. C’est l’inverse pour une erreur 4xx (fichier absent), où il peut tout visiter. Si l’erreur dure longtemps (la RFC cite 30 jours), il peut reprendre une copie en cache ou traiter le fichier comme absent.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : un web crawler',
      badge: 'EXERCICE',
      body: [],
      sandbox: crawlerSim,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['Le déroulé type, en 45 minutes.'],
      cheatsheet: {
        title: 'Web crawler',
        sections: [
          {
            heading: 'Cadrage',
            items: [
              '1 milliard de liens, revisités chaque semaine : 4 × 10⁹ pages/mois, ~1 600/s.',
              '500 Ko par page : 2 Po par mois.',
              'Ne jamais tourner en boucle : le web a des cycles.',
            ],
          },
          {
            heading: 'URL frontier (file des URL)',
            items: [
              '**Front queues** (files d’entrée) : priorité (fraîcheur, importance).',
              '**Back queues** (files de sortie) : un seul site par file, et un **heap** (tas) du prochain créneau.',
              'Pause entre deux requêtes au même site, et ralentir sur `429` ou `5xx`.',
            ],
          },
          {
            heading: 'Politeness (politesse)',
            items: [
              '`/robots.txt` (RFC 9309) : la règle la plus longue gagne.',
              '`4xx` : tout permis ; `5xx` : tout interdit.',
              'Cache 24 h au plus ; `crawl-delay` hors standard.',
            ],
          },
          {
            heading: 'Doublons et pièges',
            items: [
              'URL normalisée + test « déjà vue ».',
              'Signature du contenu : fingerprint (empreinte) ; similarité (Jaccard, cosinus) pour le presque identique.',
              'Spider traps (pièges à crawler) : robots.txt, signature, priorité réduite.',
            ],
          },
          {
            heading: 'Échelle',
            items: ['Cache DNS local, résolution par lots.', 'Connection pool (pool de connexions).', 'Sites partitionnés par hash du nom d’hôte entre les nœuds.'],
          },
        ],
        questions: [
          {
            q: 'Comment éviter de marteler un site alors que 100 workers tournent en parallèle ?',
            a: 'La frontier a une back queue par site, et chaque site n’est géré que par un nœud (partition par hash du nom d’hôte). Un heap donne le prochain moment où chaque site peut être recontacté ; un worker prend la file dont le tour est venu, et l’écart entre deux requêtes est bien plus long que le dernier téléchargement. On ralentit encore si le site répond 429 ou 5xx.',
          },
          {
            q: 'Deux URL différentes renvoient la même page. Comment le détecter ?',
            a: 'Après le téléchargement, on calcule une signature du contenu et on la cherche dans la table des pages vues. Si elle existe, on n’indexe pas la page et on ne suit pas ses liens (ou on baisse leur priorité). Pour les pages presque identiques, il faut une mesure de similarité, comme l’indice de Jaccard.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : un crawler poli',
      badge: 'PRATIQUE',
      body: [
        'Tu lis un vrai robots.txt, puis tu crawles l’API du labo, protégée par un rate limiting (limitation de débit), d’abord en rafale, puis avec une pause entre deux pages. Enfin, tu montes une URL frontier et un test « déjà vu » dans Redis, et tu repères deux URL qui renvoient la même page.',
      ],
      practice: {
        goal: 'Tu vois le site répondre `429` au crawler pressé et tout accepter du crawler qui fait une pause. Tu vois aussi la frontier sortir l’URL la plus prioritaire, et deux URL différentes donner le même fingerprint.',
        needs: ['labo', 'curl'],
        minutes: 15,
        steps: [
          {
            text: 'Démarre le labo avec un rate limiting de 5 requêtes par seconde et une rafale de 10 : il joue un site qui se protège.',
            code: 'cd lab\nRATE_LIMIT=5 RATE_BURST=10 docker compose up -d --build --wait',
          },
          {
            text: 'Lis le début d’un vrai robots.txt, celui de Google. Repère les groupes `User-agent`, puis les règles `Disallow` et `Allow`.',
            code: 'curl -s "https://www.google.com/robots.txt" | head -6',
          },
          {
            text: 'Le crawler pressé : 40 pages du même site, sans pause. Compte les codes HTTP reçus.',
            code: 'for i in $(seq 1 40); do curl -s -o /dev/null -w "%{http_code}\\n" "localhost:8089/items/$i"; done | sort | uniq -c',
          },
          {
            text: 'Le crawler poli : 40 autres pages, avec une pause de 0,25 s entre deux requêtes, soit 4 par seconde, sous la limite du site.',
            code: 'for i in $(seq 41 80); do sleep 0.25; curl -s -o /dev/null -w "%{http_code}\\n" "localhost:8089/items/$i"; done | sort | uniq -c',
          },
          {
            text: 'L’URL frontier et le test « déjà vu », comme dans le System Design Primer : `links_to_crawl` est un sorted set (le score le plus bas sort en premier), `crawled_links` un ensemble. Ajoute trois liens, sors le plus prioritaire, puis marque deux fois la même URL comme visitée.',
            code: 'docker compose exec cache redis-cli ZADD links_to_crawl 1 "/items/7" 5 "/items/3" 2 "/items/9"\ndocker compose exec cache redis-cli ZPOPMIN links_to_crawl\ndocker compose exec cache redis-cli SADD crawled_links "/items/42"\ndocker compose exec cache redis-cli SADD crawled_links "/items/42"',
          },
          {
            text: 'Deux URL différentes, une même page ? Calcule le fingerprint SHA-256 du contenu de trois URL (sous Linux, remplace `shasum -a 256` par `sha256sum`).',
            code: 'for u in "/items/42" "/items/0042" "/items/43"; do curl -s "localhost:8089$u" | shasum -a 256; done',
          },
          { text: 'Remets l’API dans ses réglages par défaut.', code: 'docker compose up -d --wait api' },
        ],
        check: [
          'Le robots.txt de Google contient `User-agent: *`, `Disallow: /search` et `Allow: /search/about` : la règle la plus longue gagne, donc `/search/about` est permis et `/search?q=…` interdit.',
          'Le crawler pressé reçoit une dizaine de `200` (la rafale), puis des `429` : 12 et 28 sur la machine de test.',
          'Le crawler poli reçoit 40 `200`, en un peu plus de 10 secondes.',
          '`ZPOPMIN` sort `/items/7` (score 1) ; le premier `SADD` répond `(integer) 1`, le second `(integer) 0` : l’URL est déjà vue.',
          '`/items/42` et `/items/0042` donnent le même SHA-256, `/items/43` un autre : le test sur l’URL laisse passer le doublon, la signature du contenu l’attrape.',
        ],
        more: [
          'Le `429` porte un en-tête `Retry-After` : affiche-le avec `curl -si`, et fais attendre ton crawler ce temps-là avant de reprendre.',
          'Écris une boucle qui vide `links_to_crawl` avec `ZPOPMIN`, télécharge chaque page avec une pause, et saute celles déjà présentes dans `crawled_links`.',
        ],
      },
    },
  ],
}

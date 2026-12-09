import { Laptop, Radio, Server } from 'lucide-react'
import type { Lesson } from '../lesson/types'
import { cdnWorld } from './sims/cdnWorld'

const far = ['u-paris', 'origin', 'e-paris-origin', 'l-paris', 'l-origin']
const withEdge = ['u-paris', 'origin', 'edge-paris', 'e-paris-edge', 'e-edge-origin', 'l-paris', 'l-origin', 'l-edge']
const world = [...withEdge, 'u-tokyo', 'edge-tokyo', 'e-tokyo-edge', 'e-tokyo-origin', 'l-tokyo']

export const cdn: Lesson = {
  id: 'cdn',
  chapter: 'Scaling',
  chapterIndex: 2,
  title: 'Le CDN',
  summary: 'Servir chaque utilisateur depuis une machine proche de lui, sans servir de vieux prix.',
  minutes: 12,
  level: 'Débutant',
  scene: {
    nodes: [
      { id: 'u-paris', shape: 'laptop', at: [-7, 3] },
      { id: 'edge-paris', shape: 'block', at: [-2, 3], icon: Radio, title: 'Edge', subtitle: 'Paris', size: 1, height: 1 },
      { id: 'origin', shape: 'block', at: [6, 3], icon: Server, title: 'Origin (origine)', subtitle: 'Virginie', height: 1.6 },
      { id: 'u-tokyo', shape: 'laptop', at: [6, -9] },
      { id: 'edge-tokyo', shape: 'block', at: [6, -4], icon: Radio, title: 'Edge', subtitle: 'Tokyo', size: 1, height: 1 },
    ],
    edges: [
      { id: 'e-paris-origin', from: 'u-paris', to: 'origin', arrow: 'both' },
      { id: 'e-paris-edge', from: 'u-paris', to: 'edge-paris', arrow: 'both' },
      { id: 'e-edge-origin', from: 'edge-paris', to: 'origin', arrow: 'both', style: 'dashed' },
      { id: 'e-tokyo-edge', from: 'u-tokyo', to: 'edge-tokyo', arrow: 'both' },
      { id: 'e-tokyo-origin', from: 'edge-tokyo', to: 'origin', arrow: 'both', style: 'dashed' },
    ],
    labels: [
      { id: 'l-paris', node: 'u-paris', text: 'Paris', icon: Laptop, dy: 92 },
      { id: 'l-tokyo', node: 'u-tokyo', text: 'Tokyo', icon: Laptop, dx: 120, dy: 10 },
      { id: 'l-origin', node: 'origin', text: '90 ms de Paris', tone: 'code', dy: 100 },
      { id: 'l-edge', node: 'edge-paris', text: '5 ms de Paris', tone: 'code', dy: 90 },
    ],
  },
  objectives: [
    { text: 'Pourquoi la distance coûte plusieurs allers-retours', atStep: 1 },
    { text: 'Hit et miss sur un edge server', atStep: 3 },
    { text: 'Cache-Control, URLs versionnées et purge', atStep: 5 },
    { text: 'Ce qu’un CDN apporte aux pages dynamiques', atStep: 6 },
  ],
  steps: [
    {
      short: 'Distance',
      title: 'L’origin est loin',
      badge: 'PROBLÈME',
      body: [
        'Le serveur de la boutique, l’**origin** (origine), est hébergé en **Virginie**. Un client à Paris est à environ **90 ms** d’aller-retour : la lumière dans la fibre ne va pas plus vite.',
        'Et une page, ce n’est pas un aller-retour : connexion TCP, négociation TLS, puis la requête, soit **3 allers-retours** avant le premier octet. Puis des dizaines d’images, de CSS et de JS : la page médiane fait environ 70 requêtes.',
        'Résultat : **~300 ms avant que quoi que ce soit s’affiche**, et la page complète prend plus d’une seconde.',
      ],
      show: far,
      packets: [
        { path: ['u-paris', 'origin', 'u-paris'], kind: 'hs', delay: 0, dur: 1.6 },
        { path: ['u-paris', 'origin', 'u-paris'], kind: 'hs', delay: 1.7, dur: 1.6 },
        { path: ['u-paris', 'origin', 'u-paris'], kind: 'req', returnKind: 'res', delay: 3.4, dur: 1.6 },
      ],
      metrics: [
        { label: 'Aller-retour', value: 90, unit: 'ms' },
        { label: 'Premier octet', value: 290, unit: 'ms', tone: 'danger' },
      ],
    },
    {
      short: 'Edge',
      title: 'Un serveur près de chez toi',
      badge: 'CONCEPT',
      body: [
        'Un **CDN** (Content Delivery Network) possède des centaines d’**edge servers** (serveurs de périphérie) répartis dans le monde. Le DNS (ou l’anycast) envoie chaque client vers un edge proche.',
        'L’edge de Paris est à **5 ms**. Les **handshakes** (poignées de main) TCP et TLS se font avec lui : 3 allers-retours ne coûtent plus que 15 ms.',
      ],
      show: withEdge,
      packets: [
        { path: ['u-paris', 'edge-paris', 'u-paris'], kind: 'hs', delay: 0, dur: 0.8 },
        { path: ['u-paris', 'edge-paris', 'u-paris'], kind: 'hs', delay: 0.85, dur: 0.8 },
        { path: ['u-paris', 'edge-paris', 'u-paris'], kind: 'req', returnKind: 'hit', delay: 1.7, dur: 0.8 },
      ],
      metrics: [
        { label: 'Aller-retour', value: 5, unit: 'ms', tone: 'success' },
        { label: 'Premier octet', value: 17, unit: 'ms', tone: 'success' },
      ],
    },
    {
      short: 'Miss',
      title: 'Le premier visiteur paie (miss)',
      badge: 'CONCEPT',
      body: [
        'La première fois qu’on demande `logo.png` à Paris, l’edge ne l’a pas : c’est un **miss**. Il va le chercher à l’origin, le renvoie au client **et le garde**.',
        'Tous les visiteurs suivants de la région l’obtiennent directement depuis l’edge : c’est un **hit**.',
        'Comme les edges sont nombreux, chacun fait ses propres miss. Beaucoup de CDN ajoutent un niveau intermédiaire, l’**origin shield** (bouclier d’origine), qui regroupe les miss : dans le meilleur cas, l’origin ne reçoit qu’une demande par fichier.',
      ],
      show: withEdge,
      labels: [{ id: 'l-miss', node: 'edge-paris', text: 'MISS', tone: 'danger', dx: 0, dy: -95 }],
      packets: [
        { path: ['u-paris', 'edge-paris', 'origin', 'edge-paris', 'u-paris'], kind: 'req', returnKind: 'res', delay: 0, dur: 2.8 },
        { path: ['u-paris', 'edge-paris', 'u-paris'], kind: 'req', returnKind: 'hit', delay: 3.2, dur: 0.9 },
        { path: ['u-paris', 'edge-paris', 'u-paris'], kind: 'req', returnKind: 'hit', delay: 3.7, dur: 0.9 },
      ],
    },
    {
      short: 'Hit',
      title: 'Le monde entier, servi localement',
      body: [
        'Même chose à Tokyo, à environ 150 ms de la Virginie : l’edge local répond aux hits en quelques millisecondes.',
        'Avec un **hit ratio** (taux de hit) de 90 %, l’origin ne voit plus qu’**une requête sur dix**. Elle a besoin de moins de serveurs, et sa facture de bande passante sortante s’effondre (le CDN, lui, a son propre coût).',
      ],
      show: world,
      states: { 'edge-paris': { badge: '92 % hit', status: 'ok' }, 'edge-tokyo': { badge: '88 % hit', status: 'ok' }, origin: { badge: '10 % du trafic' } },
      packets: [
        ...Array.from({ length: 4 }, (_, i) => ({ path: ['u-paris', 'edge-paris', 'u-paris'], kind: 'req' as const, returnKind: 'hit' as const, delay: i * 0.5, dur: 0.9 })),
        ...Array.from({ length: 4 }, (_, i) => ({ path: ['u-tokyo', 'edge-tokyo', 'u-tokyo'], kind: 'req' as const, returnKind: 'hit' as const, delay: 0.25 + i * 0.5, dur: 0.9 })),
        { path: ['u-tokyo', 'edge-tokyo', 'origin', 'edge-tokyo', 'u-tokyo'], kind: 'req', returnKind: 'res', delay: 1.2, dur: 2.8 },
      ],
      metrics: [
        { label: 'Hit ratio', value: 90, unit: '%', tone: 'success' },
        { label: 'Trafic origin', value: 10, unit: '%', tone: 'success' },
      ],
    },
    {
      short: 'Cache-Control',
      title: 'C’est l’origin qui décide',
      badge: 'À RETENIR',
      body: [
        'L’edge ne devine pas combien de temps garder un fichier : l’origin le lui dit avec l’en-tête **`Cache-Control`**.',
        'Pour les fichiers statiques, on met une empreinte dans le nom : `app.3f9a2c.js`. Le contenu ne change jamais sous ce nom, donc on peut le cacher **un an** : `max-age=31536000, immutable`.',
        'Nouveau déploiement ? Nouveau nom (`app.81bd07.js`), donc nouvelle URL : pas besoin d’invalider quoi que ce soit.',
      ],
      show: withEdge,
      labels: [
        { id: 'l-cc', node: 'origin', text: 'Cache-Control: max-age=31536000, immutable', tone: 'code', dy: -105 },
        { id: 'l-hash', node: 'edge-paris', text: 'app.3f9a2c.js', tone: 'code', dy: -95 },
      ],
      packets: [{ path: ['origin', 'edge-paris', 'u-paris'], kind: 'res', delay: 0, dur: 1.8 }],
    },
    {
      short: 'Dynamique',
      title: 'Et les pages dynamiques ?',
      badge: 'CONCEPT',
      body: [
        'Une fiche produit contient un prix et un stock : la cacher un jour, c’est afficher de vieux prix. Mais la cacher **une minute** (`s-maxage=60`) absorbe déjà l’essentiel du trafic d’une page populaire.',
        'Même ce qui ne se cache pas du tout (panier, paiement) profite de l’edge : il termine TLS près du client, et garde des **connexions chaudes** vers l’origin. Il reste un seul aller-retour long au lieu de trois.',
        'Pour corriger une erreur tout de suite, on peut aussi **purger** une URL sur tous les edges : Fastly et Cloudflare annoncent moins de 150 ms, d’autres CDN prennent plus longtemps.',
      ],
      show: withEdge,
      labels: [{ id: 'l-smax', node: 'origin', text: 'Cache-Control: s-maxage=60', tone: 'code', dy: -105 }],
      packets: [
        { path: ['u-paris', 'edge-paris', 'u-paris'], kind: 'hs', delay: 0, dur: 0.8 },
        { path: ['u-paris', 'edge-paris', 'origin', 'edge-paris', 'u-paris'], kind: 'req', returnKind: 'res', delay: 0.9, dur: 2.6 },
      ],
      metrics: [{ label: 'Panier', value: 105, unit: 'ms', tone: 'success' }],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Un vrai ticket de support.'],
      show: world,
      quiz: {
        question: 'Après un déploiement, certains utilisateurs ont **l’ancien CSS avec le nouveau HTML** : la page est cassée. Quelle est la meilleure correction durable ?',
        choices: [
          'Désactiver le cache du CDN pour le CSS',
          'Mettre une empreinte du contenu dans le nom des fichiers statiques',
          'Purger tout le CDN à chaque déploiement',
          'Réduire le max-age du CSS à 5 minutes',
        ],
        answer: 1,
        explanation:
          'Avec `style.css`, l’ancien et le nouveau partagent la même URL : les edges servent l’ancien tant qu’il n’a pas expiré. Avec `style.a1b2c3.css`, le nouveau HTML pointe vers une nouvelle URL que personne n’a en cache, et on peut tout cacher un an.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : une boutique mondiale',
      badge: 'EXERCICE',
      body: [],
      sandbox: cdnWorld,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['Ce qu’il faut savoir dire sur un CDN.'],
      cheatsheet: {
        title: 'Le CDN',
        sections: [
          {
            heading: 'Principe',
            items: [
              'Des **edge servers** (serveurs de périphérie) partout dans le monde ; le DNS (ou l’anycast) envoie vers le plus proche.',
              '**Hit** : servi par l’edge. **Miss** : l’edge va à l’**origin** (origine) et garde la copie.',
              '**Origin shield** (bouclier d’origine) : un niveau intermédiaire qui regroupe les miss.',
            ],
          },
          {
            heading: 'Gains',
            items: [
              'Latence : **handshakes** (poignées de main) TCP/TLS près du client.',
              'Charge et **bande passante** de l’origin divisées par le **hit ratio** (taux de hit).',
              'Absorbe les pics et une partie des attaques DDoS.',
            ],
          },
          {
            heading: 'Contrôle du cache',
            items: [
              '`Cache-Control: max-age`, `s-maxage` (caches partagés seulement, dont le CDN), `no-store`.',
              'Statiques : **nom avec empreinte** + cache d’un an + `immutable`.',
              'Pages : cache court ou `stale-while-revalidate`. Purge pour les urgences.',
            ],
          },
          {
            heading: 'Pièges',
            items: [
              'Ne jamais cacher une réponse **personnalisée** sans la clé qui va avec (cookie, langue).',
              'Une purge globale fait revenir tout le trafic sur l’origin d’un coup.',
            ],
          },
        ],
        questions: [
          {
            q: 'Comment servir des vidéos à des millions d’utilisateurs ?',
            a: 'Découper les vidéos en segments de quelques secondes (HLS/DASH) en plusieurs qualités, stockés dans un **object storage** (stockage objet) et servis par un CDN. Les segments sont immuables, donc cachables longtemps ; le client choisit la qualité selon son débit (**adaptive bitrate**, ABR). L’origin ne sert presque que les miss.',
          },
          {
            q: 'Pull CDN ou push CDN ?',
            a: 'Pull : l’edge va chercher le fichier à l’origin au premier miss, simple et adapté à la plupart des sites ; à chaque expiration du TTL, il le redemande, même inchangé. Push : on téléverse le contenu sur le CDN à l’avance, utile pour de gros fichiers peu demandés ou un lancement prévu, au prix de plus de stockage.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : voir un edge passer de MISS à HIT',
      badge: 'PRATIQUE',
      body: ['Tu interroges le CDN jsDelivr (servi en Europe par Fastly) avec `curl` : en-têtes de cache, URL versionnée ou non, et un fichier peu demandé qui passe de MISS à HIT.'],
      practice: {
        goal: 'Lire dans les en-têtes ce que l’origin a décidé (`Cache-Control`), quels edge servers ont répondu (`X-Served-By`) et s’ils avaient le fichier (`X-Cache`), puis voir le temps de réponse chuter du miss au hit.',
        needs: ['curl'],
        minutes: 15,
        steps: [
          {
            text: 'Un fichier **versionné** : `react@18.3.1` ne changera jamais. Regarde sa durée de cache et les caches traversés.',
            code: 'curl -sI "https://cdn.jsdelivr.net/npm/react@18.3.1/package.json" | grep -iE "^(cache-control|age|x-cache|x-served-by):"',
          },
          {
            text: 'Le même fichier **sans version précise** : `react@18` désigne la dernière 18.x, qui peut changer. Compare `cache-control`.',
            code: 'curl -sI "https://cdn.jsdelivr.net/npm/react@18/package.json" | grep -iE "^(cache-control|age|x-cache|x-served-by):"',
          },
          {
            text: 'Lis `x-served-by` : deux noms de serveurs, avec un code de ville (par exemple `FRA` et `PAR`). Le premier joue le rôle d’**origin shield**, le second est l’edge proche de toi. `x-cache` donne le résultat de chacun, dans le même ordre. (Si ces en-têtes manquent, un autre CDN du réseau jsDelivr t’a répondu : regarde alors `cf-cache-status` ou `x-cache` seul.)',
          },
          {
            text: 'Un fichier **peu demandé**, deux fois de suite. `ttfb` est le temps jusqu’au premier octet. Si tu vois déjà `HIT` la première fois, change de version (`1.1.0`, `1.1.1`, `1.2.0`).',
            code: 'curl -s -o /dev/null -D - -w "ttfb=%{time_starttransfer}\\n" "https://cdn.jsdelivr.net/npm/left-pad@1.0.0/index.js" | grep -iE "^(age|x-cache|x-served-by)|ttfb"\ncurl -s -o /dev/null -D - -w "ttfb=%{time_starttransfer}\\n" "https://cdn.jsdelivr.net/npm/left-pad@1.0.0/index.js" | grep -iE "^(age|x-cache|x-served-by)|ttfb"',
          },
        ],
        check: [
          'Le fichier versionné porte `cache-control: public, max-age=31536000, s-maxage=31536000, immutable` : un an, et un `age` de plusieurs jours.',
          'La version flottante porte un cache bien plus court : `max-age=604800, s-maxage=43200` lors du test (7 jours pour le navigateur, 12 h pour le CDN).',
          'Le premier appel au fichier peu demandé affiche `x-cache: MISS, MISS` et un `ttfb` **au-dessus de 100 ms** ; le second `x-cache: MISS, HIT` et un `ttfb` **environ trois à quatre fois plus court** (de 160 à 40 ms lors du test, depuis Paris).',
        ],
        more: [
          'Ajoute `?v=123` à l’URL du fichier versionné : est-ce un miss ? Qu’en déduis-tu sur la clé de cache de jsDelivr ?',
          'Fais l’étape 4 depuis un autre réseau (partage de connexion du téléphone) : est-ce le même edge dans `x-served-by` ?',
        ],
      },
    },
  ],
}

import { Database, Globe, Lock, MapPin, Radio, Server, User } from 'lucide-react'
import type { Lesson } from '../lesson/types'
import type { PacketSpec } from '../iso/types'

const base = ['client', 'l-url', 'l-you']
const withDns = [...base, 'dns', 'e-dns']
const withServer = [...withDns, 'server', 'e-srv', 'l-loc']
const all = [...withServer, 'db', 'e-db', 'l-db']

/** Poignée de main : n allers-retours client ⇄ serveur. */
function handshake(roundTrips: number, start: number, oneWay: number): PacketSpec[] {
  const out: PacketSpec[] = []
  for (let i = 0; i < roundTrips; i++) {
    out.push({ path: ['client', 'server'], kind: 'hs', delay: start + i * 2 * oneWay, dur: oneWay })
    out.push({ path: ['server', 'client'], kind: 'hs', delay: start + (i * 2 + 1) * oneWay, dur: oneWay })
  }
  return out
}

function fullRequest(start: number, oneWay: number): PacketSpec[] {
  return [
    { path: ['client', 'server'], kind: 'req', delay: start, dur: oneWay },
    { path: ['server', 'db', 'server'], kind: 'req', returnKind: 'res', delay: start + oneWay + 0.15, dur: 0.9 },
    { path: ['server', 'client'], kind: 'res', delay: start + oneWay + 1.15, dur: oneWay },
    { path: ['server', 'client'], kind: 'res', delay: start + oneWay + 1.4, dur: oneWay },
    { path: ['server', 'client'], kind: 'res', delay: start + oneWay + 1.65, dur: oneWay },
  ]
}

const M = (dns: number, conn: number, req: number, dl: number, totalHighlight = true) => [
  { label: 'Requête DNS', value: dns, unit: 'ms' },
  { label: 'Connexion', value: conn, unit: 'ms' },
  { label: 'Requête + serveur', value: req, unit: 'ms' },
  { label: 'Téléchargement', value: dl, unit: 'ms' },
  { label: 'Total', value: dns + conn + req + dl, unit: 'ms', highlight: totalHighlight },
]

const paris = [
  { id: 'l-you', node: 'client', text: 'vous · Paris', icon: User, dy: 92 },
  { id: 'l-loc', node: 'server', text: 'Francfort', icon: MapPin, dx: 150, dy: -30 },
]
const sydney = [
  { id: 'l-you', node: 'client', text: 'vous · Sydney', icon: User, dy: 92 },
  { id: 'l-loc', node: 'server', text: 'Virginie', icon: MapPin, dx: 140, dy: -30 },
]

export const requestLifecycle: Lesson = {
  id: 'trajet-requete',
  chapter: 'Fondamentaux',
  chapterIndex: 1,
  title: 'Le trajet d’une requête',
  summary: 'Suivez le chargement d’une page étape par étape, et découvrez où passe vraiment le temps.',
  minutes: 10,
  level: 'Débutant',
  scene: {
    nodes: [
      { id: 'client', shape: 'laptop', at: [0, 9] },
      { id: 'dns', shape: 'block', at: [0, 2], color: 'amber', icon: Globe, title: 'DNS', subtitle: 'resolver' },
      { id: 'server', shape: 'block', at: [4.5, 4.5], color: 'sky', icon: Server, title: 'Web server\n(serveur web)', height: 1.5 },
      { id: 'db', shape: 'cylinder', at: [4.5, -1.5], color: 'lilac', icon: Database },
      { id: 'edge', shape: 'block', at: [-4.5, 5.5], color: 'mint', icon: Radio, title: 'Edge', subtitle: 'Sydney', size: 1, height: 1.1 },
    ],
    edges: [
      { id: 'e-dns', from: 'client', to: 'dns', style: 'dashed', arrow: 'both' },
      { id: 'e-srv', from: 'client', to: 'server', via: [[4.5, 9]], arrow: 'both' },
      { id: 'e-db', from: 'server', to: 'db', arrow: 'both' },
      { id: 'e-edge', from: 'client', to: 'edge', via: [[-4.5, 9]], arrow: 'both' },
      { id: 'e-edge-srv', from: 'edge', to: 'server', via: [[-4.5, 4.5]], style: 'dashed', arrow: 'both' },
    ],
    labels: [
      { id: 'l-url', node: 'client', text: 'https://shop.example', icon: Globe, dx: 0, dy: -98 },
      { id: 'l-cache', at: [0, 5.6], text: 'en cache · 5 min', dx: 70, dy: 0 },
      { id: 'l-rtt', at: [2.4, 9], text: '≈ 20 ms par aller-retour', tone: 'note', dx: 70, dy: 12 },
      { id: 'l-sql', node: 'db', text: 'SELECT … FROM products', tone: 'code', dx: 175, dy: 50 },
      { id: 'l-db', node: 'db', text: 'base de données', icon: Database, dx: 155, dy: -10 },
      { id: 'l-tls', node: 'server', text: 'TLS 1.3', icon: Lock, dx: 135, dy: 18, tone: 'success' },
    ],
  },
  objectives: [
    { text: 'Ce que fait le DNS et pourquoi il est mis en cache', atStep: 3 },
    { text: 'Pourquoi ouvrir une connexion coûte des allers-retours', atStep: 5 },
    { text: 'Le chemin : navigateur → serveur → base de données → retour', atStep: 8 },
    { text: 'Où part vraiment le temps de chargement d’une page', atStep: 10 },
    { text: 'Comment rapprocher le contenu de l’utilisateur', atStep: 11 },
  ],
  steps: [
    {
      short: 'L’adresse',
      title: 'Vous tapez une adresse',
      badge: 'CONCEPT',
      body: [
        'Vous tapez `shop.example` et appuyez sur Entrée. Pour vous, la page « s’affiche ». Pour le navigateur, c’est une petite expédition en **quatre étapes**.',
        'Trouver l’adresse du serveur, ouvrir une connexion, envoyer la requête, recevoir la réponse. Chacune coûte du temps, et ce temps dépend surtout de la **distance**.',
        'Suivons une requête de bout en bout, en chronométrant chaque étape.',
      ],
      show: base,
      labels: [paris[0]],
    },
    {
      short: 'DNS',
      title: 'Trouver l’IP : le DNS',
      badge: 'CONCEPT',
      body: [
        'Un navigateur ne sait pas joindre « shop.example » : il lui faut une **adresse IP** (par exemple `203.0.113.42`). C’est le rôle du **DNS**, l’annuaire d’Internet.',
        'Le navigateur interroge un **resolver** (résolveur, souvent celui de votre FAI). S’il ne connaît pas la réponse, le resolver demande aux **root servers** (serveurs racine), puis à ceux de `.example`, puis à ceux du domaine.',
        'Première visite, dans notre exemple : **~40 ms** avant même d’avoir contacté la boutique.',
      ],
      show: withDns,
      labels: [paris[0]],
      packets: [{ path: ['client', 'dns', 'client'], kind: 'req', returnKind: 'res', dur: 1.6 }],
      metrics: [{ label: 'Requête DNS', value: 40, unit: 'ms' }],
    },
    {
      short: 'Cache DNS',
      title: 'La réponse est mise en cache',
      badge: 'ASTUCE',
      body: [
        'Chaque réponse DNS porte une durée de vie, le **TTL** (ici 5 minutes). Le navigateur, le système et le resolver la gardent en mémoire jusque-là.',
        'Visite suivante : l’IP est déjà connue, la recherche DNS coûte **0 ms**.',
        'Revers de la médaille : si vous changez l’IP de votre serveur, certains clients continueront d’utiliser l’ancienne jusqu’à expiration du TTL. On baisse donc le TTL **avant** une migration.',
      ],
      show: [...withDns, 'l-cache'],
      labels: [paris[0]],
      states: { dns: { badge: 'TTL 300 s', status: 'ok' } },
      metrics: [{ label: 'DNS (visite suivante)', value: 0, unit: 'ms', tone: 'success' }],
    },
    {
      short: 'TCP',
      title: 'Ouvrir la connexion : TCP',
      badge: 'CONCEPT',
      body: [
        'Avec l’IP en poche, le navigateur ouvre une connexion **TCP** vers le serveur, à Francfort. C’est un **handshake** (poignée de main) en trois temps : `SYN`, `SYN-ACK`, `ACK`.',
        'Le client ne peut rien envoyer d’utile avant la fin de cet échange : cela coûte **un aller-retour complet** (RTT), ici environ 20 ms.',
      ],
      show: [...withServer, 'l-rtt'],
      labels: paris,
      packets: [
        { path: ['client', 'server'], kind: 'hs', delay: 0, dur: 1 },
        { path: ['server', 'client'], kind: 'hs', delay: 1, dur: 1 },
        { path: ['client', 'server'], kind: 'hs', delay: 2, dur: 1 },
      ],
      metrics: M(40, 20, 0, 0, false),
    },
    {
      short: 'TLS',
      title: 'Sécuriser : TLS',
      badge: 'CONCEPT',
      body: [
        'Le `s` de `https` : avant d’échanger des données, client et serveur se mettent d’accord sur des clés de chiffrement et le serveur prouve son identité avec son **certificat**.',
        'Avec **TLS 1.3**, c’est **un aller-retour de plus**. (Avec l’ancien TLS 1.2, c’était deux.)',
        'Bilan : deux allers-retours de connexion avant le premier octet utile.',
      ],
      show: [...withServer, 'l-rtt', 'l-tls'],
      labels: paris,
      packets: handshake(1, 0, 1),
      metrics: M(40, 40, 0, 0, false),
    },
    {
      short: 'Requête',
      title: 'La requête HTTP part',
      body: [
        'Le navigateur envoie enfin `GET /products`. Encore **un aller-retour**, plus le temps de traitement du serveur.',
        'Le serveur décode la requête, vérifie la session, prépare la page… ici **15 ms** de travail.',
      ],
      show: [...withServer, 'l-rtt'],
      labels: [...paris, { id: 'l-get', node: 'client', text: 'GET /products', tone: 'code', dx: 150, dy: -30 }],
      states: { server: { badge: '15 ms de calcul', status: 'warn' } },
      packets: [
        { path: ['client', 'server'], kind: 'req', delay: 0, dur: 1 },
        { path: ['server', 'client'], kind: 'res', delay: 1.8, dur: 1 },
      ],
      metrics: M(40, 40, 35, 0, false),
    },
    {
      short: 'Base',
      title: 'Le serveur interroge la base',
      body: [
        'Le serveur ne connaît pas la liste des produits par cœur : il la demande à la **base de données**, via une requête SQL.',
        'Le serveur et la base sont dans le même **datacenter** (centre de données) : l’aller-retour est **rapide (~0,5 ms)**, mais la requête elle-même prend ici ~10 ms.',
        'C’est souvent ici que naissent les lenteurs « mystérieuses » : une requête sans index, ou cent petites requêtes au lieu d’une.',
      ],
      show: [...all, 'l-sql'],
      labels: paris,
      packets: [
        { path: ['client', 'server'], kind: 'req', delay: 0, dur: 1 },
        { path: ['server', 'db', 'server'], kind: 'req', returnKind: 'res', delay: 1.1, dur: 1.2 },
        { path: ['server', 'client'], kind: 'res', delay: 2.4, dur: 1 },
      ],
      metrics: M(40, 40, 45, 0, false),
    },
    {
      short: 'Réponse',
      title: 'La réponse arrive',
      body: [
        'Le serveur renvoie la page. Elle ne tient pas dans un seul paquet : elle arrive en plusieurs morceaux, et TCP démarre prudemment (**slow start**) avant d’accélérer.',
        'Total pour notre visiteur parisien : **≈ 155 ms**. Rapide ! Mais regardez la répartition : DNS et connexion pèsent déjà plus que le travail du serveur.',
      ],
      show: all,
      labels: paris,
      packets: fullRequest(0, 1),
      metrics: M(40, 40, 45, 30),
    },
    {
      short: 'Quiz',
      title: 'À vous : où part le temps ?',
      badge: 'QUIZ',
      body: ['Testez votre intuition avant de voir le cas suivant.'],
      show: all,
      labels: paris,
      focus: ['client', 'server', 'e-srv', 'l-you', 'l-loc'],
      quiz: {
        question:
          'On déménage le serveur en **Virginie** : l’aller-retour passe de 20 ms à 100 ms. Quelle partie du chargement grossit le plus ?',
        choices: [
          'La requête DNS',
          'L’ouverture de la connexion (TCP + TLS)',
          'Le travail du serveur',
          'La requête à la base de données',
        ],
        answer: 1,
        explanation:
          'La connexion coûte **deux allers-retours** (TCP puis TLS) : elle passe de 40 à 200 ms. Le travail du serveur et la base, eux, ne bougent pas : ils sont dans le même datacenter. La latence réseau se **multiplie** par le nombre d’allers-retours.',
      },
      metrics: M(40, 40, 45, 30),
    },
    {
      short: 'Loin',
      title: 'Cas : un utilisateur à Sydney',
      badge: 'PROBLÈME',
      body: [
        'Même page, mais l’utilisateur est à **Sydney** et le serveur en **Virginie** : chaque aller-retour prend environ **200 ms** au lieu de 20.',
        'Deux allers-retours de handshake, plus celui de la requête, plus le téléchargement : dans cet exemple, **705 ms** avant que la page ne s’affiche.',
        'Le serveur n’est pas plus lent. C’est la **vitesse de la lumière** dans la fibre (~200 000 km/s) qui fixe la limite : on ne l’optimise pas, on la contourne.',
      ],
      show: [...all, 'l-sql'],
      labels: [...sydney, { id: 'l-rtt', at: [2.4, 9], text: '≈ 200 ms par aller-retour', tone: 'note', dx: 70, dy: 12 }],
      packets: [...handshake(2, 0, 1.8), ...fullRequest(7.4, 1.8)],
      states: { client: {} },
      metrics: M(20, 400, 225, 60),
    },
    {
      short: 'Solutions',
      title: 'Rapprocher le contenu',
      badge: 'ASTUCE',
      body: [
        'Un **CDN** place des **edge servers** (serveurs de périphérie) près des utilisateurs. Le handshake se fait avec l’edge de Sydney (10 ms d’aller-retour), qui garde une connexion **déjà ouverte** vers la Virginie.',
        'Si la page est cacheable, l’edge répond directement : **< 50 ms**. Sinon, on a quand même économisé les handshakes : **≈ 295 ms** au lieu de 705.',
        'Autres leviers : réutiliser les connexions (keep-alive), **HTTP/3** (connexion + chiffrement en un seul aller-retour), et réduire le nombre d’allers-retours vers la base.',
      ],
      show: [...all, 'edge', 'e-edge', 'e-edge-srv'],
      labels: sydney,
      packets: [
        { path: ['client', 'edge'], kind: 'hs', delay: 0, dur: 0.5 },
        { path: ['edge', 'client'], kind: 'hs', delay: 0.5, dur: 0.5 },
        { path: ['client', 'edge'], kind: 'req', delay: 1.1, dur: 0.5 },
        { path: ['edge', 'server'], kind: 'req', delay: 1.6, dur: 1.4 },
        { path: ['server', 'db', 'server'], kind: 'req', returnKind: 'res', delay: 3.05, dur: 0.9 },
        { path: ['server', 'edge'], kind: 'res', delay: 4, dur: 1.4 },
        { path: ['edge', 'client'], kind: 'res', delay: 5.4, dur: 0.5 },
      ],
      metrics: M(20, 20, 225, 30),
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: [
        'Les points clés à ressortir en entretien quand on vous demande « que se passe-t-il quand je tape une URL ? ».',
        'Imprimez-la ou gardez-la sous le coude.',
      ],
      cheatsheet: {
        title: 'Le trajet d’une requête',
        sections: [
          {
            heading: 'Les étapes',
            items: [
              '**DNS** : nom → IP, mis en cache selon le TTL.',
              '**TCP** : handshake (poignée de main), 1 aller-retour.',
              '**TLS 1.3** : clés et certificat, 1 aller-retour (2 en TLS 1.2).',
              '**HTTP** : requête + traitement serveur + base.',
              '**Téléchargement** : plusieurs paquets, slow start TCP.',
            ],
          },
          {
            heading: 'Ordres de grandeur',
            items: [
              'Même datacenter (centre de données) : **~0,5 ms** d’aller-retour.',
              'Même continent : **~15–50 ms**.',
              'Transatlantique : **~70–110 ms**.',
              'Sydney ↔ Virginie : **~200 ms**.',
              'Requête SQL indexée : **1–10 ms**, à titre indicatif (à mesurer sur votre base).',
            ],
          },
          {
            heading: 'Réduire la latence',
            items: [
              '**CDN / edge** près des utilisateurs.',
              'Réutiliser les connexions (**keep-alive**, **connection pool**).',
              '**HTTP/3 (QUIC)** : connexion + chiffrement en 1 aller-retour.',
              'Moins d’allers-retours vers la base (pas de requêtes N+1).',
            ],
          },
          {
            heading: 'Pièges',
            items: [
              'Le temps serveur est souvent **minoritaire** face au réseau.',
              'TTL DNS trop long : migrations lentes à se propager.',
              'Une page = des dizaines de ressources : chaque domaine en plus = DNS + connexion en plus.',
            ],
          },
        ],
        questions: [
          {
            q: 'Que se passe-t-il quand je tape une URL et appuie sur Entrée ?',
            a: 'Résolution DNS (souvent en cache), connexion TCP (1 RTT), négociation TLS (1 RTT en 1.3), requête HTTP, traitement serveur (souvent avec appels à la base ou à d’autres services), puis téléchargement de la réponse et rendu, qui déclenche lui-même d’autres requêtes (CSS, JS, images).',
          },
          {
            q: 'Pourquoi une page est-elle lente pour des utilisateurs à l’autre bout du monde ?',
            a: 'La latence se multiplie par le nombre d’allers-retours (DNS, TCP, TLS, requête, slow start). À 200 ms par aller-retour, 4 allers-retours font déjà 800 ms. Solutions : CDN, connexions réutilisées, HTTP/3, replicas régionaux.',
          },
          {
            q: 'À quoi sert le TTL d’un enregistrement DNS ?',
            a: 'Il dit combien de temps une réponse peut être gardée en cache. Long = moins de requêtes DNS, mais changements lents à se propager. On le baisse avant une migration, puis on le remonte.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : chronométrer une vraie requête',
      badge: 'PRATIQUE',
      body: ['Tu découpes le temps d’une vraie requête HTTPS avec `curl`, étape par étape, puis tu regardes ce qui disparaît quand le DNS et la connexion sont déjà prêts.'],
      practice: {
        goal: 'Voir les étapes de la leçon (DNS, TCP, TLS, premier octet) chiffrées en millisecondes, le TTL DNS qui décompte, et une connexion réutilisée qui saute les deux handshakes.',
        needs: ['curl', 'dig', 'labo'],
        minutes: 15,
        steps: [
          {
            text: 'Chronomètre une requête vers Wikipédia. `curl -w` affiche des temps **cumulés** depuis le départ, en secondes : fin du DNS (`dns`), de la connexion TCP (`tcp`), du handshake TLS (`tls`), arrivée du premier octet (`ttfb`) et fin du téléchargement (`total`). Lance-la deux ou trois fois.',
            code: 'curl -s -o /dev/null -w "dns=%{time_namelookup} tcp=%{time_connect} tls=%{time_appconnect} ttfb=%{time_starttransfer} total=%{time_total}\\n" "https://www.wikipedia.org/"',
          },
          {
            text: 'Calcule chaque étape par différence : TCP = `tcp − dns`, TLS = `tls − tcp`, requête = `ttfb − tls`. Ces trois-là coûtent chacune environ un aller-retour (RTT) : c’est la distance qui fixe le prix.',
          },
          {
            text: 'Regarde le TTL de la réponse DNS (le nombre juste après le nom), deux fois à cinq secondes d’écart. Il décompte : ton resolver sert sa copie en cache jusqu’à ce qu’il tombe à zéro.',
            code: 'dig +noall +answer www.wikipedia.org\nsleep 5\ndig +noall +answer www.wikipedia.org',
          },
          {
            text: 'Demande deux fois la même page **dans la même commande** : `curl` garde la connexion ouverte (keep-alive) et la réutilise. `new` compte les connexions ouvertes pour chaque requête.',
            code: 'curl -s -o /dev/null -o /dev/null -w "tcp=%{time_connect} tls=%{time_appconnect} total=%{time_total} new=%{num_connects}\\n" "https://www.wikipedia.org/" "https://www.wikipedia.org/"',
          },
          {
            text: 'Compare avec le labo, qui tourne sur ta machine : ni DNS ni TLS, et un réseau local. Ici, c’est le serveur et la base qui prennent le temps : `/db-slow?ms=100` attend 100 ms dans PostgreSQL.',
            code: 'cd lab\ndocker compose up -d --build --wait\ncurl -s -o /dev/null -w "tcp=%{time_connect} ttfb=%{time_starttransfer} total=%{time_total}\\n" "localhost:8089/db-slow?ms=100"',
          },
        ],
        check: [
          'Vers Wikipédia, depuis la France : TCP et TLS prennent chacun **environ 20 à 30 ms**, et le total tourne autour de **130 à 170 ms**. Le DNS passe de quelques dizaines de ms à **quelques ms** une fois en cache.',
          'Le TTL affiché par `dig` a baissé d’environ 5 entre les deux appels.',
          'Sur la deuxième ligne de l’étape 4 : `tcp=0.000000 tls=0.000000 new=0`, et un total d’environ **40 ms au lieu de 140 ms** : les deux handshakes ont disparu.',
          'Dans le labo, `tcp` reste **sous la milliseconde** et `ttfb` dépasse à peine **0,1 s** : tout le temps est passé côté serveur.',
        ],
        more: [
          'Refais l’étape 1 vers un site hébergé loin de toi, sur un autre continent : quelle étape grossit, et de combien ?',
          'Dans les DevTools de ton navigateur, onglet Réseau, survole la colonne « Waterfall » d’une requête : retrouves-tu les mêmes étapes ?',
        ],
      },
    },
  ],
}

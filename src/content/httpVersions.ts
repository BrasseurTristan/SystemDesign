import { Smartphone } from 'lucide-react'
import type { Lesson } from '../lesson/types'
import type { IsoEdge, PacketSpec } from '../iso/types'
import { DOMAINS, http, httpNodes } from './sims/httpSim'

const edges: IsoEdge[] = [...http.edges({ placed: {}, settings: { domains: 'one' } }), ...http.edges({ placed: {}, settings: { domains: 'shard' } })]
const one = ['phone', 'www', 'l-phone', 'e-www']
const shard = ['phone', 'l-phone', ...DOMAINS, ...DOMAINS.map((d) => `e-${d}`)]

/** Requêtes en série sur quelques connexions (HTTP/1.1). */
const serial = (target: string, lanes: number): PacketSpec[] =>
  Array.from({ length: lanes * 2 }, (_, i) => ({ path: ['phone', target, 'phone'], kind: 'req', returnKind: 'res', delay: (i % lanes) * 0.12 + Math.floor(i / lanes) * 1.6, dur: 1.5 }))
/** Beaucoup de flux entrelacés sur une connexion (HTTP/2, HTTP/3). */
const multiplexed = (n = 8, delay = 0): PacketSpec[] =>
  Array.from({ length: n }, (_, i) => ({ path: ['phone', 'www', 'phone'], kind: 'req', returnKind: 'res', delay: delay + i * 0.12, dur: 1.4 }))

export const httpVersions: Lesson = {
  id: 'http-versions',
  chapter: 'Fondamentaux',
  chapterIndex: 1,
  title: 'HTTP/2 et HTTP/3',
  summary: 'Charger une page de 80 ressources sur un réseau mobile qui perd des paquets.',
  minutes: 12,
  level: 'Intermédiaire',
  scene: { nodes: httpNodes, edges, labels: [{ id: 'l-phone', node: 'phone', text: 'mobile · 4G', icon: Smartphone, dy: 80 }] },
  objectives: [
    { text: 'Les limites de HTTP/1.1', atStep: 3 },
    { text: 'Le multiplexing de HTTP/2', atStep: 4 },
    { text: 'QUIC et HTTP/3', atStep: 6 },
    { text: 'Compresser le texte', atStep: 7 },
  ],
  steps: [
    {
      short: 'HTTP/1.1',
      title: 'Une requête à la fois',
      badge: 'PROBLÈME',
      body: [
        'En HTTP/1.1, une connexion porte **une requête à la fois** : la suivante attend la réponse. Le pipelining, qui permettait d’en enchaîner plusieurs, n’est activé par défaut dans aucun navigateur moderne.',
        'Pour aller plus vite, les navigateurs ouvrent **6 connexions par domaine** (c’est la limite de Chromium). Une page de 80 ressources demande donc environ 14 allers-retours successifs.',
      ],
      show: one,
      states: { phone: { badge: '6 connexions', status: 'warn' } },
      packets: serial('www', 3),
    },
    {
      short: 'Astuces',
      title: 'Les astuces de l’époque',
      badge: 'CONCEPT',
      body: [
        'Pour contourner la limite, on a fait du **domain sharding** (répartir les ressources sur plusieurs domaines : `static1`, `static2`…) : 6 connexions de plus par domaine. On a aussi concaténé les fichiers et assemblé les icônes en une seule image.',
        'Ça marche, mais chaque domaine coûte une résolution DNS et de nouveaux **handshakes** (poignées de main), et chaque connexion repart avec un débit prudent.',
      ],
      show: shard,
      packets: DOMAINS.flatMap((d, i) => [
        { path: ['phone', d, 'phone'], kind: 'hs', delay: i * 0.15, dur: 1.2 } as PacketSpec,
        { path: ['phone', d, 'phone'], kind: 'req', returnKind: 'res', delay: 1.3 + i * 0.15, dur: 1.4 } as PacketSpec,
      ]),
    },
    {
      short: 'HTTP/2',
      title: 'HTTP/2 : tout sur une connexion',
      badge: 'CONCEPT',
      body: [
        'HTTP/2 (RFC 9113) **entrelace** les messages de plusieurs requêtes sur **une seule connexion** : chaque requête devient un flux, et toutes avancent en même temps : c’est le **multiplexing** (multiplexage). Les en-têtes, très répétitifs, sont compressés avec HPACK (RFC 7541).',
        'Les astuces de l’époque deviennent inutiles, voire nuisibles : le domain sharding recrée des connexions dont HTTP/2 n’a plus besoin.',
      ],
      show: one,
      states: { phone: { badge: '1 connexion, 80 flux', status: 'ok' } },
      packets: multiplexed(),
    },
    {
      short: 'Pertes',
      title: 'Le head-of-line blocking',
      badge: 'PROBLÈME',
      body: [
        'HTTP/2 tourne sur TCP, qui livre les octets **dans l’ordre**. Si un paquet est perdu, tout ce qui suit attend sa retransmission… y compris les flux qui n’avaient rien à voir.',
        'La RFC 9113 le reconnaît : ce **head-of-line blocking** (blocage en tête de ligne) n’est pas réglé par HTTP/2. Sur un réseau mobile qui perd des paquets, une seule connexion peut alors faire moins bien que six.',
      ],
      show: one,
      states: { phone: { badge: 'paquet perdu : tous les flux attendent', status: 'hot' } },
      packets: [{ path: ['phone', 'www'], kind: 'err', delay: 0, dur: 1.2, stopAt: 0.6 }, ...multiplexed(5, 1.6)],
    },
    {
      short: 'HTTP/3',
      title: 'HTTP/3 sur QUIC',
      badge: 'À RETENIR',
      body: [
        'HTTP/3 (RFC 9114) remplace TCP par **QUIC** (RFC 9000), transporté dans des datagrammes UDP. Les flux QUIC sont **indépendants** : un paquet perdu ne bloque que les flux dont il transportait des données.',
        'QUIC intègre TLS 1.3 : connexion et chiffrement s’établissent en **un aller-retour**, et une connexion reprise peut même envoyer des données dès le premier paquet (0-RTT, au risque d’être rejouées). Grâce aux identifiants de connexion, elle survit aussi à un changement de réseau, du Wi-Fi à la 4G.',
      ],
      show: one,
      states: { phone: { badge: 'QUIC : flux indépendants', status: 'ok' } },
      packets: [{ path: ['phone', 'www'], kind: 'err', delay: 0, dur: 1.2, stopAt: 0.6 }, ...multiplexed(6, 0.2)],
      metrics: [
        { label: 'TCP + TLS 1.3', value: 2, unit: 'allers-retours' },
        { label: 'QUIC', value: 1, unit: 'aller-retour', tone: 'success' },
      ],
    },
    {
      short: 'Compression',
      title: 'Envoyer moins d’octets',
      badge: 'ASTUCE',
      body: [
        'Le protocole le plus rapide ne compense pas des fichiers trop lourds. Le HTML, le CSS et le JavaScript se compressent très bien : avec gzip, ou mieux avec **Brotli** (RFC 7932). À son lancement, Google annonçait des fichiers 20 à 26 % plus petits qu’avec Zopfli, le meilleur compresseur compatible gzip.',
        'Les images et vidéos, elles, sont déjà compressées : les recompresser ne gagne rien. On choisit plutôt un format plus efficace et la bonne taille.',
      ],
      show: one,
      labels: [{ id: 'l-enc', node: 'www', text: 'Content-Encoding: br', tone: 'code', dx: 0, dy: -110 }],
      packets: multiplexed(6),
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Une question de protocole.'],
      show: one,
      quiz: {
        question: 'Sur un réseau qui perd beaucoup de paquets, pourquoi HTTP/3 fait-il mieux que HTTP/2 ?',
        choices: [
          'Il compresse mieux les images',
          'Ses flux sont indépendants : une perte ne bloque que le flux concerné',
          'Il ouvre 6 connexions par domaine',
          'Il n’utilise pas de chiffrement',
        ],
        answer: 1,
        explanation:
          'HTTP/2 multiplexe tout sur une connexion TCP, qui livre les octets dans l’ordre : une perte bloque tous les flux. QUIC gère les flux séparément, donc la perte d’un paquet ne retarde que les flux dont il transportait des données.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : la page d’accueil sur mobile',
      badge: 'EXERCICE',
      body: [],
      sandbox: http,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['L’essentiel sur HTTP/2 et HTTP/3.'],
      cheatsheet: {
        title: 'HTTP/2 et HTTP/3',
        sections: [
          {
            heading: 'HTTP/1.1',
            items: ['Une requête à la fois par connexion.', '~6 connexions par domaine dans les navigateurs.', 'Pipelining désactivé par défaut.'],
          },
          {
            heading: 'HTTP/2',
            items: ['Flux multiplexés sur une connexion TCP.', 'En-têtes compressés (HPACK).', 'Head-of-line blocking (blocage en tête de ligne) TCP en cas de perte.'],
          },
          {
            heading: 'HTTP/3',
            items: ['QUIC sur UDP, TLS 1.3 intégré.', 'Flux indépendants, 1 aller-retour, 0-RTT en reprise.', 'Survit à un changement de réseau.'],
          },
          {
            heading: 'Octets',
            items: ['Brotli ou gzip pour le texte.', 'Pas de recompression des images.', 'Un seul domaine avec HTTP/2 et HTTP/3.'],
          },
        ],
        questions: [
          {
            q: 'Qu’apporte HTTP/2 par rapport à HTTP/1.1 ?',
            a: 'Le multiplexing (multiplexage) : toutes les requêtes partagent une connexion et avancent en parallèle, au lieu d’attendre chacune leur tour sur 6 connexions. Plus la compression des en-têtes. Les astuces comme le domain sharding (découpage sur plusieurs domaines) deviennent inutiles.',
          },
          {
            q: 'Pourquoi HTTP/3 abandonne-t-il TCP ?',
            a: 'Parce que TCP livre tout dans l’ordre : une perte bloque tous les flux HTTP/2. QUIC, sur UDP, gère des flux indépendants, intègre TLS 1.3 pour se connecter en un aller-retour, et garde la connexion quand l’adresse du client change.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : compter les connexions de HTTP/1.1 et HTTP/2',
      badge: 'PRATIQUE',
      body: ['Tu envoies dix requêtes en parallèle vers un vrai site, en HTTP/1.1 puis en HTTP/2, et tu comptes les connexions ouvertes. Puis tu repères HTTP/3 et la compression.'],
      practice: {
        goal: 'Voir HTTP/1.1 ouvrir une connexion par requête parallèle, et HTTP/2 tout faire passer par une seule grâce au multiplexing. Puis voir le navigateur passer en HTTP/3, et Brotli diviser une page par huit.',
        needs: ['curl', 'navigateur'],
        minutes: 15,
        steps: [
          {
            text: 'Regarde la négociation : pendant le handshake TLS, `curl` propose `h2` et `http/1.1` (ALPN), et le serveur choisit.',
            code: 'curl -sv -o /dev/null "https://www.cloudflare.com/" 2>&1 | grep -iE "ALPN|using HTTP"',
          },
          {
            text: 'Dix requêtes en parallèle (`-Z`) en **HTTP/1.1**. `[1-10]` fabrique dix URL ; pour chacune, `curl` affiche la version et le nombre de connexions qu’il a dû ouvrir.',
            code: 'curl -s -Z --http1.1 "https://www.cloudflare.com/favicon.ico?[1-10]" -w "%{stderr}HTTP/%{http_version} nouvelles connexions : %{num_connects}\\n" > /dev/null',
          },
          {
            text: 'Les mêmes dix requêtes en **HTTP/2**.',
            code: 'curl -s -Z --http2 "https://www.cloudflare.com/favicon.ico?[1-10]" -w "%{stderr}HTTP/%{http_version} nouvelles connexions : %{num_connects}\\n" > /dev/null',
          },
          {
            text: 'Le serveur annonce aussi HTTP/3 dans l’en-tête `alt-svc`. Le `curl` livré avec macOS ne parle pas QUIC (`curl --version` ne liste pas `HTTP3`) : c’est le navigateur qui va s’en servir.',
            code: 'curl -sI "https://www.cloudflare.com/" | grep -i alt-svc',
          },
          {
            text: 'Ouvre `https://www.cloudflare.com/` dans Chrome ou Firefox, **recharge la page**, puis tape ceci dans la console des DevTools : le protocole de la page, puis celui de chacune de ses ressources.',
            code: 'performance.getEntriesByType("navigation")[0].nextHopProtocol\nperformance.getEntriesByType("resource").map((e) => e.nextHopProtocol)',
          },
          {
            text: 'Enfin, la compression : demande la même page sans compression, en gzip puis en Brotli, et compare les octets reçus.',
            code: 'for e in identity gzip br; do curl -s -o /dev/null -H "Accept-Encoding: $e" -w "$e : %{size_download} octets\\n" "https://www.cloudflare.com/"; done',
          },
        ],
        check: [
          'Étape 1 : `ALPN: server accepted h2` puis `using HTTP/2`.',
          'En HTTP/1.1, les dix lignes affichent `nouvelles connexions : 1` : **dix connexions**, donc dix handshakes TCP et TLS.',
          'En HTTP/2, **une seule** ligne affiche `1`, les neuf autres `0` : les dix requêtes sont passées en flux sur la même connexion.',
          '`alt-svc: h3=":443"` est présent, et après rechargement la console affiche `"h3"` pour la page et ses ressources (au tout premier chargement, le navigateur ne connaît pas encore `alt-svc` et peut utiliser `h2` ; un réseau qui bloque UDP le fait aussi).',
          'Lors du test, la page pesait **environ 1,3 Mo** sans compression, **environ 300 Ko** en gzip et **environ 160 Ko** en Brotli.',
        ],
        more: [
          'Dans l’onglet Réseau des DevTools, affiche la colonne « Protocole » et compare deux sites : lesquels servent encore du HTTP/1.1 ?',
          'Relance les étapes 2 et 3 avec `?[1-50]` et mesure la durée totale avec `time` : l’écart est-il celui que tu attendais ?',
        ],
      },
    },
  ],
}

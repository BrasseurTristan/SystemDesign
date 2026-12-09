import type { Lesson } from '../lesson/types'
import type { IsoEdge, PacketSpec } from '../iso/types'
import { geoRoute, geoRouteLabels, geoRouteNodes } from './sims/geoRoute'

const Y = { eu: -6, us: 0, as: 6 }
const edges: IsoEdge[] = [
  { id: 'd-eu', from: 'u-eu', to: 'r-us', via: [[-2, Y.eu], [-2, 0]], arrow: 'both' },
  { id: 'd-as', from: 'u-as', to: 'r-us', via: [[-2, Y.as], [-2, 0]], arrow: 'both' },
  { id: 'e-eu', from: 'u-eu', to: 'r-eu', arrow: 'both' },
  { id: 'e-us', from: 'u-us', to: 'r-us', arrow: 'both' },
  { id: 'e-as', from: 'u-as', to: 'r-as', arrow: 'both' },
  ...(['eu', 'us', 'as'] as const).map((z) => ({ id: `e-dns-${z}`, from: 'dns', to: `u-${z}`, via: [[-12, 0], [-12, Y[z]]] as [number, number][], style: 'dashed' as const, arrow: 'none' as const })),
  { id: 'e-failover', from: 'u-us', to: 'r-eu', via: [[-2, 0], [-2, -3], [1, -3], [1, -6]], style: 'dashed', arrow: 'end' },
]

const users = ['u-eu', 'u-us', 'u-as', 'l-eu', 'l-us', 'l-as']
const oneRegion = [...users, 'r-us', 'd-eu', 'd-as', 'e-us']
const threeRegions = [...users, 'r-eu', 'r-us', 'r-as', 'e-eu', 'e-us', 'e-as']
const withDns = [...threeRegions, 'dns', 'e-dns-eu', 'e-dns-us', 'e-dns-as']

const local = (delay = 0): PacketSpec[] =>
  (['eu', 'us', 'as'] as const).map((z, i) => ({ path: [`u-${z}`, `r-${z}`, `u-${z}`], kind: 'req', returnKind: 'res', delay: delay + i * 0.35, dur: 1.2 }))
const lookup = (delay = 0): PacketSpec[] =>
  (['eu', 'us', 'as'] as const).map((z, i) => ({ path: [`u-${z}`, 'dns', `u-${z}`], kind: 'hs', delay: delay + i * 0.3, dur: 1.4 }))

export const geoRouting: Lesson = {
  id: 'geo-routing',
  chapter: 'Production & multi-region',
  chapterIndex: 7,
  title: 'Servir le monde entier',
  summary: 'Envoyer chaque client vers la région la plus proche, et ailleurs quand elle tombe.',
  minutes: 13,
  level: 'Intermédiaire',
  scene: { nodes: geoRouteNodes, edges, labels: geoRouteLabels },
  objectives: [
    { text: 'Pourquoi la distance coûte cher', atStep: 2 },
    { text: 'Latency-based routing et anycast', atStep: 5 },
    { text: 'Health checks et failover', atStep: 6 },
    { text: 'Le piège du TTL', atStep: 7 },
  ],
  steps: [
    {
      short: 'Une région',
      title: 'Tout le monde en Virginie',
      badge: 'PROBLÈME',
      body: [
        'L’application tourne dans une seule région, en Virginie. Pour un client de Paris, chaque aller-retour traverse l’Atlantique. Pour un client de Singapour, c’est encore plus loin.',
        'La lumière va environ **5 µs par kilomètre** dans une fibre, soit deux tiers de sa vitesse dans le vide. Paris–New York fait environ 5 800 km : au moins **58 ms** d’aller-retour, et on en mesure environ **73 ms** en pratique. Aucune optimisation du code ne descend en dessous.',
      ],
      show: oneRegion,
      states: { 'r-us': { badge: 'seule région' } },
      packets: [
        { path: ['u-us', 'r-us', 'u-us'], kind: 'req', returnKind: 'res', delay: 0, dur: 1.2 },
        { path: ['u-eu', 'r-us', 'u-eu'], kind: 'req', returnKind: 'res', delay: 0.3, dur: 2.2 },
        { path: ['u-as', 'r-us', 'u-as'], kind: 'req', returnKind: 'res', delay: 0.6, dur: 3 },
      ],
      metrics: [
        { label: 'Amérique', value: 20, unit: 'ms' },
        { label: 'Europe', value: 90, unit: 'ms', tone: 'warn' },
        { label: 'Asie', value: 210, unit: 'ms', tone: 'danger' },
      ],
    },
    {
      short: 'Trois régions',
      title: 'Se rapprocher des clients',
      badge: 'CONCEPT',
      body: [
        'On fait du **geo-routing** (routage géographique) : on déploie la même application dans **trois régions** : Paris, Virginie, Singapour. Chaque client fait maintenant un aller-retour court, sur son propre continent.',
        'Deux questions restent. Comment chaque client trouve-t-il **sa** région, alors qu’il ne connaît qu’un nom de domaine ? Et que se passe-t-il quand une région tombe ? (Les données, elles, posent leurs propres problèmes : c’est la leçon suivante.)',
      ],
      show: threeRegions,
      packets: local(),
      metrics: [
        { label: 'Amérique', value: 20, unit: 'ms', tone: 'success' },
        { label: 'Europe', value: 20, unit: 'ms', tone: 'success' },
        { label: 'Asie', value: 25, unit: 'ms', tone: 'success' },
      ],
    },
    {
      short: 'DNS',
      title: 'Le DNS répond selon le client',
      badge: 'CONCEPT',
      body: [
        'Le DNS ne donne pas la même adresse à tout le monde. Avec le **latency-based routing** (routage par latence) de Route 53, il répond avec la région AWS qui offre la plus faible latence au client, d’après des mesures qu’AWS collecte en continu.',
        'D’autres politiques existent : **geolocation** (géolocalisation, selon le pays du client, utile pour des raisons légales), **geoproximity** (proximité géographique), ou **weighted** (pondérée). Toutes reposent sur le même principe : la réponse DNS choisit la région.',
      ],
      show: withDns,
      states: { dns: { badge: 'par latence' } },
      packets: [...lookup(), ...local(1.4)],
    },
    {
      short: 'Anycast',
      title: 'Une seule adresse, partout à la fois',
      badge: 'CONCEPT',
      body: [
        'Autre approche : l’**anycast** (diffusion vers le site le plus proche, RFC 4786). La même adresse IP est annoncée depuis plusieurs sites, et le routage d’Internet amène chaque paquet vers l’un d’eux, en général un site proche.',
        'Le load balancer global de Google Cloud donne ainsi **une seule IP** pour le monde entier, et le réseau de Cloudflare annonce les mêmes adresses depuis tous ses **datacenters** (centres de données). Avantage : si un site disparaît, le routage s’adapte sans attendre qu’un cache DNS expire.',
      ],
      show: threeRegions,
      labels: [{ id: 'l-ip', node: 'r-us', text: 'même IP annoncée × 3', tone: 'code', dx: 240, dy: 0 }],
      packets: local(),
    },
    {
      short: 'Health checks',
      title: 'Savoir qu’une région est tombée',
      badge: 'CONCEPT',
      body: [
        'Le DNS doit savoir qu’une région ne répond plus. Les **health checks** (contrôles de santé) de Route 53 l’interrogent depuis plusieurs régions, par défaut **toutes les 30 secondes** (10 en option), et la déclarent en panne après **3 échecs consécutifs** par défaut.',
        'Une région en panne est retirée des réponses : c’est le **failover** (basculement), les clients américains reçoivent l’adresse de Paris. Plus lent pour eux, mais le service tient.',
      ],
      show: [...withDns, 'e-failover'],
      states: { 'r-us': { status: 'down', badge: 'en panne' }, dns: { badge: 'Virginie retirée', status: 'warn' } },
      packets: [
        { path: ['u-eu', 'r-eu', 'u-eu'], kind: 'req', returnKind: 'res', delay: 0, dur: 1.2 },
        { path: ['u-us', 'r-eu', 'u-us'], kind: 'req', returnKind: 'res', delay: 0.4, dur: 2.4 },
        { path: ['u-as', 'r-as', 'u-as'], kind: 'req', returnKind: 'res', delay: 0.8, dur: 1.2 },
      ],
    },
    {
      short: 'TTL',
      title: 'Le piège du cache DNS',
      badge: 'PROBLÈME',
      body: [
        'Chaque réponse DNS a un **TTL** : la durée pendant laquelle les **resolvers** (résolveurs DNS) peuvent la garder en cache. Avec un TTL d’une heure, un client qui a reçu l’adresse de Virginie continue d’y aller pendant une heure, même après le failover.',
        'AWS recommande un TTL de **60 secondes ou moins** pour un **record** (enregistrement DNS) associé à un health check. Le prix : plus de requêtes DNS. C’est aussi pourquoi l’anycast bascule plus vite.',
      ],
      show: [...withDns, 'e-failover'],
      states: { 'r-us': { status: 'down', badge: 'en panne' }, 'u-us': { badge: 'cache : Virginie, encore 52 min', status: 'hot' } },
      packets: [
        { path: ['u-us', 'r-us'], kind: 'err', delay: 0, dur: 1.4, stopAt: 0.9 },
        { path: ['u-us', 'r-us'], kind: 'err', delay: 1, dur: 1.4, stopAt: 0.9 },
      ],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Une question de routage.'],
      show: [...withDns, 'e-failover'],
      quiz: {
        question:
          'Ta région Virginie est tombée il y a 20 minutes. Le DNS l’a retirée grâce aux health checks, mais des clients y arrivent encore. Pourquoi ?',
        choices: [
          'Les health checks sont trop rares',
          'Les resolvers gardent l’ancienne réponse jusqu’à la fin du TTL',
          'Le latency-based routing ignore les pannes',
          'Il faudrait une quatrième région',
        ],
        answer: 1,
        explanation:
          'Le failover a eu lieu en ~1,5 min, mais une réponse en cache reste valable jusqu’à la fin de son TTL. Avec un TTL d’une heure, certains clients restent bloqués une heure. D’où la recommandation d’un TTL court sur les records surveillés.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : un site sur trois continents',
      badge: 'EXERCICE',
      body: [],
      sandbox: geoRoute,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['L’essentiel sur le routage multi-région.'],
      cheatsheet: {
        title: 'Servir le monde entier',
        sections: [
          {
            heading: 'Distance',
            items: ['Lumière dans la fibre : ~5 µs/km.', 'Paris–New York : ≥ 58 ms aller-retour, ~73 ms mesurés.', 'Se rapprocher des clients : plusieurs régions, avec du **geo-routing** (routage géographique).'],
          },
          {
            heading: 'Trouver sa région',
            items: [
              '**Latency-based routing** (DNS par latence) : la réponse dépend du client.',
              '**Geolocation** (géolocalisation) : selon le pays (règles légales).',
              '**Anycast** (diffusion vers le site le plus proche) : une IP annoncée depuis plusieurs sites.',
            ],
          },
          {
            heading: 'Failover',
            items: ['**Health checks** (contrôles de santé) : 30 s (ou 10 s), 3 échecs (Route 53).', '**Failover** (basculement) : région en panne retirée des réponses DNS.'],
          },
          {
            heading: 'TTL',
            items: ['Les **resolvers** (résolveurs) gardent la réponse pendant le TTL.', '≤ 60 s si le **record** (enregistrement) est surveillé (AWS).', 'L’anycast ne dépend pas du cache DNS.'],
          },
        ],
        questions: [
          {
            q: 'Comment envoies-tu les utilisateurs vers la région la plus proche ?',
            a: 'Avec un DNS qui répond selon le client (latence ou géolocalisation), ou avec une adresse anycast annoncée depuis toutes les régions. Dans les deux cas, des health checks retirent une région en panne, et un TTL court limite le temps pendant lequel les clients gardent une ancienne réponse.',
          },
          {
            q: 'Geo-DNS ou anycast ?',
            a: 'Le DNS est simple et fin (règles par pays, pondérations), mais un failover attend l’expiration des caches. L’anycast bascule au rythme du routage et ne donne qu’une adresse, mais demande son propre réseau ou celui d’un fournisseur (CDN, load balancer global).',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : le DNS qui répond selon le client',
      badge: 'PRATIQUE',
      body: ['Tu interroges le DNS de CloudFront, le CDN d’AWS, comme si tu étais à Paris, à New York puis à Tokyo, et tu mesures la distance jusqu’à chaque adresse reçue.'],
      practice: {
        goal: 'Le même nom de domaine donne une adresse différente selon le pays du client, et l’aller-retour vers un site lointain coûte bien plus cher que vers le site proche. Tu verras aussi le TTL baisser dans le cache de ton resolver, et l’anycast répondre depuis le site le plus proche.',
        needs: ['dig', 'curl'],
        minutes: 15,
        steps: [
          {
            text: 'Pas besoin du labo. `dig` pose la question à Google Public DNS (`@8.8.8.8`), et l’option `+subnet` (**EDNS Client Subnet**, extension qui transmet le réseau du client, RFC 7871) lui fait croire que tu viens d’un réseau en France (`90.0.0.0/24`), aux États-Unis (`24.0.0.0/24`) ou au Japon (`126.0.0.0/24`). Le reverse DNS (`dig -x`) de chaque adresse donne le nom du serveur CloudFront, qui contient le code d’aéroport de son site.',
            code: 'for s in 90.0.0.0/24 24.0.0.0/24 126.0.0.0/24; do ip=$(dig +short d1.awsstatic.com @8.8.8.8 +subnet=$s | head -1); echo "$s -> $ip $(dig +short -x $ip)"; done',
          },
          {
            text: 'Mesure la distance depuis chez toi vers chacun de ces sites. `--resolve` force `curl` à joindre l’adresse choisie, et `time_connect` est la durée de l’ouverture TCP : un aller-retour réseau.',
            code: 'for s in 90.0.0.0/24 24.0.0.0/24 126.0.0.0/24; do ip=$(dig +short d1.awsstatic.com @8.8.8.8 +subnet=$s | head -1); curl -o /dev/null -s -w "$s -> %{time_connect} s\\n" --resolve "d1.awsstatic.com:443:$ip" "https://d1.awsstatic.com/"; done',
          },
          {
            text: 'Regarde le TTL (deuxième colonne) dans la réponse de ton propre resolver, deux fois à 5 secondes d’écart. Tant qu’il n’est pas à zéro, ton resolver resservira la même adresse sans redemander.',
            code: 'dig +noall +answer d1.awsstatic.com | head -1; sleep 5; dig +noall +answer d1.awsstatic.com | head -1',
          },
          {
            text: 'Passe à l’anycast : 1.1.1.1, le resolver de Cloudflare, est la même adresse pour tout le monde. Demande-lui quel site t’a répondu.',
            code: 'dig +short CH TXT id.server @1.1.1.1\ncurl -s "https://1.1.1.1/cdn-cgi/trace" | grep colo',
          },
        ],
        check: [
          'Étape 1 : trois adresses différentes, dont le nom contient un code d’aéroport proche du réseau annoncé, par exemple `cdg` (Paris), `jfk` (New York) et `nrt` (Tokyo).',
          'Étape 2 : depuis la France, on a mesuré environ 0,01 s vers `cdg`, 0,09 s vers `jfk` et plus de 0,2 s vers `nrt`. Tes chiffres dépendent d’où tu es, mais le site le plus proche de toi est de loin le plus rapide.',
          'Étape 3 : le TTL vaut au plus 60 et baisse d’environ 5 entre les deux réponses : l’adresse est servie depuis le cache.',
          'Étape 4 : un code de site proche de toi, par exemple `"cdg08"` et `colo=CDG` depuis Paris, alors que tout le monde interroge la même adresse.',
        ],
        more: [
          'Ajoute le réseau australien `1.120.0.0/24` à la boucle de l’étape 1 : quel site obtiens-tu, et combien coûte l’aller-retour jusqu’à lui ?',
          'Lance l’étape 3 plusieurs fois jusqu’à ce que le TTL revienne à 60 : l’adresse a-t-elle changé ?',
        ],
      },
    },
  ],
}

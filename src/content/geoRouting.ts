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
  chapter: 'Multi-région',
  chapterIndex: 13,
  title: 'Servir le monde entier',
  summary: 'Envoyer chaque client vers la région la plus proche, et ailleurs quand elle tombe.',
  minutes: 13,
  level: 'Intermédiaire',
  scene: { nodes: geoRouteNodes, edges, labels: geoRouteLabels },
  objectives: [
    { text: 'Pourquoi la distance coûte cher', atStep: 2 },
    { text: 'DNS par latence et anycast', atStep: 5 },
    { text: 'Contrôles de santé et bascule', atStep: 6 },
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
        'On déploie la même application dans **trois régions** : Paris, Virginie, Singapour. Chaque client fait maintenant un aller-retour court, sur son propre continent.',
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
        'Le DNS ne donne pas la même adresse à tout le monde. Avec le **routage par latence** de Route 53, il répond avec la région AWS qui offre la plus faible latence au client, d’après des mesures qu’AWS collecte en continu.',
        'D’autres politiques existent : par **géolocalisation** (selon le pays du client, utile pour des raisons légales), par **proximité géographique**, ou **pondérée**. Toutes reposent sur le même principe : la réponse DNS choisit la région.',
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
        'Autre approche : l’**anycast** (RFC 4786). La même adresse IP est annoncée depuis plusieurs sites, et le routage d’Internet amène chaque paquet vers l’un d’eux, en général un site proche.',
        'Le load balancer global de Google Cloud donne ainsi **une seule IP** pour le monde entier, et le réseau de Cloudflare annonce les mêmes adresses depuis tous ses centres de données. Avantage : si un site disparaît, le routage s’adapte sans attendre qu’un cache DNS expire.',
      ],
      show: threeRegions,
      labels: [{ id: 'l-ip', node: 'r-us', text: 'même IP annoncée × 3', tone: 'code', dx: 240, dy: 0 }],
      packets: local(),
    },
    {
      short: 'Santé',
      title: 'Savoir qu’une région est tombée',
      badge: 'CONCEPT',
      body: [
        'Le DNS doit savoir qu’une région ne répond plus. Les **contrôles de santé** de Route 53 l’interrogent depuis plusieurs régions, par défaut **toutes les 30 secondes** (10 en option), et la déclarent en panne après **3 échecs consécutifs** par défaut.',
        'Une région en panne est retirée des réponses : les clients américains reçoivent l’adresse de Paris. Plus lent pour eux, mais le service tient.',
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
        'Chaque réponse DNS a un **TTL** : la durée pendant laquelle les résolveurs peuvent la garder en cache. Avec un TTL d’une heure, un client qui a reçu l’adresse de Virginie continue d’y aller pendant une heure, même après la bascule.',
        'AWS recommande un TTL de **60 secondes ou moins** pour un enregistrement associé à un contrôle de santé. Le prix : plus de requêtes DNS. C’est aussi pourquoi l’anycast bascule plus vite.',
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
          'Ta région Virginie est tombée il y a 20 minutes. Le DNS l’a retirée grâce aux contrôles de santé, mais des clients y arrivent encore. Pourquoi ?',
        choices: [
          'Les contrôles de santé sont trop rares',
          'Les résolveurs gardent l’ancienne réponse jusqu’à la fin du TTL',
          'Le routage par latence ignore les pannes',
          'Il faudrait une quatrième région',
        ],
        answer: 1,
        explanation:
          'La bascule a eu lieu en ~1,5 min, mais une réponse en cache reste valable jusqu’à la fin de son TTL. Avec un TTL d’une heure, certains clients restent bloqués une heure. D’où la recommandation d’un TTL court sur les enregistrements surveillés.',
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
            items: ['Lumière dans la fibre : ~5 µs/km.', 'Paris–New York : ≥ 58 ms aller-retour, ~73 ms mesurés.', 'Se rapprocher des clients : plusieurs régions.'],
          },
          {
            heading: 'Trouver sa région',
            items: [
              '**DNS par latence** : la réponse dépend du client.',
              'Géolocalisation : selon le pays (règles légales).',
              '**Anycast** : une IP annoncée depuis plusieurs sites.',
            ],
          },
          {
            heading: 'Bascule',
            items: ['**Contrôles de santé** : 30 s (ou 10 s), 3 échecs (Route 53).', 'Région en panne retirée des réponses DNS.'],
          },
          {
            heading: 'TTL',
            items: ['Les résolveurs gardent la réponse pendant le TTL.', '≤ 60 s si l’enregistrement est surveillé (AWS).', 'L’anycast ne dépend pas du cache DNS.'],
          },
        ],
        questions: [
          {
            q: 'Comment envoies-tu les utilisateurs vers la région la plus proche ?',
            a: 'Avec un DNS qui répond selon le client (latence ou géolocalisation), ou avec une adresse anycast annoncée depuis toutes les régions. Dans les deux cas, des contrôles de santé retirent une région en panne, et un TTL court limite le temps pendant lequel les clients gardent une ancienne réponse.',
          },
          {
            q: 'DNS géographique ou anycast ?',
            a: 'Le DNS est simple et fin (règles par pays, pondérations), mais une bascule attend l’expiration des caches. L’anycast bascule au rythme du routage et ne donne qu’une adresse, mais demande son propre réseau ou celui d’un fournisseur (CDN, load balancer global).',
          },
        ],
      },
    },
  ],
}

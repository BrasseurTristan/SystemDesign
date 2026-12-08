import { KeyRound, Laptop } from 'lucide-react'
import type { IsoEdge, PacketSpec } from '../iso/types'
import type { Lesson } from '../lesson/types'
import { BACKENDS, gateway, gatewayNodes } from './sims/gateway'

const cfg = (entry: string) => gateway.edges({ placed: {}, settings: { entry, discovery: 'registry' } })
const edges = [...new Map<string, IsoEdge>([...cfg('direct'), ...cfg('gateway')].map((e) => [e.id, e])).values()]

const backends = BACKENDS.flatMap((b) => [b])
const direct = ['phone', 'l-phone', ...backends, ...BACKENDS.map((b) => `d-${b}`)]
const viaGw = ['phone', 'l-phone', 'gw', 'e-phone', ...backends, ...BACKENDS.map((b) => `e-${b}`)]
const withRegistry = [...viaGw, 'registry', 'e-registry']

const directCall = (b: string, delay: number): PacketSpec => ({ path: ['phone', b, 'phone'], kind: 'req', returnKind: 'res', delay, dur: 2.4 })
const gwCall = (b: string, delay: number, kind: PacketSpec['kind'] = 'req'): PacketSpec =>
  kind === 'err' ? { path: ['phone', 'gw', b], kind, delay, dur: 1.6, stopAt: 0.85 } : { path: ['phone', 'gw', b, 'gw', 'phone'], kind, returnKind: 'res', delay, dur: 2.6 }
const fanOut = (delay: number): PacketSpec[] => [
  { path: ['phone', 'gw'], kind: 'req', delay, dur: 0.8 },
  ...BACKENDS.map((b) => ({ path: ['gw', b, 'gw'], kind: 'req' as const, returnKind: 'res' as const, delay: delay + 0.8, dur: 1.2 })),
  { path: ['gw', 'phone'], kind: 'res', delay: delay + 2.1, dur: 0.8 },
]

export const apiGateway: Lesson = {
  id: 'api-gateway',
  chapter: 'Architecture',
  chapterIndex: 6,
  title: 'Passerelle d’API et découverte de services',
  summary: 'Une seule porte d’entrée pour les clients, et des services qui se trouvent entre eux même quand ils bougent.',
  minutes: 13,
  level: 'Intermédiaire',
  scene: { nodes: gatewayNodes, edges, labels: [{ id: 'l-phone', node: 'phone', text: 'appli mobile · 4G', icon: Laptop, dy: 88 }] },
  objectives: [
    { text: 'Le rôle d’une passerelle', atStep: 2 },
    { text: 'Agréger par écran (BFF)', atStep: 4 },
    { text: 'L’annuaire de services', atStep: 6 },
    { text: 'Service mesh et pièges', atStep: 7 },
  ],
  steps: [
    {
      short: 'Tout le monde',
      title: 'Le client parle à tous les services',
      badge: 'PROBLÈME',
      body: [
        'L’application mobile appelle directement 4 services. Chacun doit être exposé sur Internet, gérer TLS, l’authentification, la limitation de débit, CORS…',
        'Et si l’équipe découpe un service en deux, il faut publier une nouvelle version de l’application et attendre que tout le monde la mette à jour.',
      ],
      show: direct,
      packets: BACKENDS.map((b, i) => directCall(b, i * 0.4)),
    },
    {
      short: 'Passerelle',
      title: 'Une seule porte d’entrée',
      badge: 'CONCEPT',
      body: [
        'Une **passerelle d’API** (Kong, Envoy, AWS API Gateway…) reçoit tous les appels et les **route** : `/api/panier/*` vers le panier, `/api/catalogue/*` vers le catalogue.',
        'Elle centralise ce qui est commun : terminaison TLS, authentification, limitation de débit, journaux, en-têtes de traçage. Les services restent sur le réseau interne.',
      ],
      show: viaGw,
      packets: BACKENDS.map((b, i) => gwCall(b, i * 0.45)),
    },
    {
      short: 'Identité',
      title: 'Vérifier l’identité une fois',
      badge: 'À RETENIR',
      body: [
        'La passerelle vérifie le jeton (signature, expiration) et transmet l’identité aux services dans un en-tête interne. Un service oublié ne laisse plus passer d’inconnus.',
        'Attention : l’**authentification** (qui es-tu ?) se fait à l’entrée, mais l’**autorisation** (as-tu le droit de voir cette commande ?) reste dans le service, qui connaît ses données.',
      ],
      show: viaGw,
      labels: [{ id: 'l-jwt', node: 'gw', text: 'Authorization: Bearer eyJhbGci…', icon: KeyRound, tone: 'code', dx: 0, dy: -110 }],
      states: { gw: { badge: 'jeton vérifié', status: 'ok' } },
      packets: [gwCall('cart', 0), { path: ['phone', 'gw', 'phone'], kind: 'err', delay: 1, dur: 1.4 }],
    },
    {
      short: 'BFF',
      title: 'Un appel par écran',
      badge: 'CONCEPT',
      body: [
        'Sur un réseau 4G, chaque aller-retour coûte souvent de 30 à 100 ms, parfois bien plus (on compte ici ~150 ms). Plutôt que 4 appels depuis le téléphone, la passerelle expose `/ecran-accueil`, interroge les 4 services **sur le réseau interne** (un aller-retour dans un datacenter prend ~0,5 ms), et renvoie un seul résultat.',
        'C’est le motif **Backend for Frontend** : une passerelle par type de client (mobile, web), chacune taillée pour ses écrans. GraphQL répond au même besoin.',
      ],
      show: viaGw,
      packets: fanOut(0),
      metrics: [
        { label: '4 appels en 4G', value: 950, unit: 'ms', tone: 'danger' },
        { label: '1 appel agrégé', value: 320, unit: 'ms', tone: 'success' },
      ],
    },
    {
      short: 'Où sont-ils ?',
      title: 'Les services bougent',
      badge: 'PROBLÈME',
      body: [
        'Avec l’autoscaling et les déploiements, les instances peuvent apparaître et disparaître plusieurs fois par jour, avec de nouvelles adresses.',
        'Des adresses écrites dans un fichier de configuration sont fausses au premier redéploiement : les appels partent vers des machines qui n’existent plus.',
      ],
      show: viaGw,
      states: { catalog: { badge: 'introuvable', status: 'hot' }, cart: { badge: 'introuvable', status: 'hot' } },
      packets: [gwCall('catalog', 0, 'err'), gwCall('cart', 0.5, 'err'), gwCall('profile', 1)],
    },
    {
      short: 'Annuaire',
      title: 'L’annuaire de services',
      badge: 'À RETENIR',
      body: [
        'Chaque instance s’**enregistre** au démarrage dans un **annuaire** (Consul, etcd, ou le DNS interne de Kubernetes), qui vérifie régulièrement qu’elle est en bonne santé et retire les mortes.',
        'Pour appeler le panier, on demande à l’annuaire (ou à un répartiteur qui le consulte) les instances vivantes. Dans Kubernetes, un simple nom DNS (`panier.default.svc`) fait ce travail.',
      ],
      show: withRegistry,
      packets: [{ path: ['gw', 'registry', 'gw'], kind: 'hs', delay: 0, dur: 1.2 }, gwCall('cart', 1.2)],
    },
    {
      short: 'Mesh',
      title: 'Entre services : le service mesh',
      badge: 'ASTUCE',
      body: [
        'La passerelle gère le trafic qui **entre**. Pour les appels **entre** services, un **service mesh** (Istio, Linkerd) place un proxy à côté de chaque service (ou un par machine, comme le mode « ambient » d’Istio) : chiffrement mutuel (mTLS), délais, relances, métriques, sans toucher au code.',
        'Deux pièges : la passerelle est un point de passage unique, donc **répliquée** comme le reste ; et elle ne doit pas accumuler la logique métier, sinon on recrée un monolithe à l’entrée.',
      ],
      show: withRegistry,
      packets: [gwCall('profile', 0), gwCall('recos', 0.6), gwCall('catalog', 1.2)],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Une question de conception.'],
      show: withRegistry,
      quiz: {
        question: 'Où vérifier que l’utilisateur 42 a le droit de lire **la commande 812** ?',
        choices: ['À la passerelle, comme le jeton', 'Dans le service Commandes', 'Dans l’application mobile', 'Dans l’annuaire de services'],
        answer: 1,
        explanation:
          'La passerelle sait qui est l’utilisateur (authentification), mais seul le service Commandes sait à qui appartient la commande 812. L’autorisation sur une donnée se vérifie là où vit la donnée.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : l’écran d’accueil mobile',
      badge: 'EXERCICE',
      body: [],
      sandbox: gateway,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['L’essentiel sur la passerelle et la découverte.'],
      cheatsheet: {
        title: 'Passerelle et découverte',
        sections: [
          {
            heading: 'Passerelle',
            items: ['Routage, TLS, authentification, limitation, journaux.', 'Services sur le réseau interne.', 'Répliquée, sans logique métier.'],
          },
          {
            heading: 'BFF',
            items: ['Un appel par écran, assemblé côté serveur.', 'Une passerelle par type de client.', 'GraphQL : même besoin.'],
          },
          {
            heading: 'Découverte',
            items: ['Annuaire : enregistrement + contrôles de santé.', 'Côté client ou via un répartiteur.', 'Kubernetes : DNS des Services.'],
          },
          {
            heading: 'Entre services',
            items: ['**Service mesh** : mTLS, relances, délais, métriques.', 'Authentification à l’entrée, autorisation dans le service.'],
          },
        ],
        questions: [
          {
            q: 'À quoi sert une passerelle d’API ?',
            a: 'À donner aux clients une seule porte d’entrée stable, qui route vers les services internes et centralise TLS, authentification, limitation de débit et observabilité. Les services peuvent évoluer ou se découper sans casser les clients.',
          },
          {
            q: 'Comment un service en trouve-t-il un autre ?',
            a: 'Par un annuaire où les instances s’enregistrent et sont surveillées : on y résout un nom en adresses vivantes, directement ou via un répartiteur. Dans Kubernetes, c’est le DNS interne et les Services qui s’en chargent.',
          },
        ],
      },
    },
  ],
}

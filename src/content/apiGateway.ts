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
  chapter: 'Architecture & sécurité',
  chapterIndex: 5,
  title: 'API gateway et service discovery',
  summary: 'Une seule porte d’entrée pour les clients, et des services qui se trouvent entre eux même quand ils bougent.',
  minutes: 13,
  level: 'Intermédiaire',
  scene: { nodes: gatewayNodes, edges, labels: [{ id: 'l-phone', node: 'phone', text: 'appli mobile · 4G', icon: Laptop, dy: 88 }] },
  objectives: [
    { text: 'Le rôle d’une API gateway', atStep: 2 },
    { text: 'Agréger par écran (BFF)', atStep: 4 },
    { text: 'Le service registry', atStep: 6 },
    { text: 'Service mesh et pièges', atStep: 7 },
  ],
  steps: [
    {
      short: 'Tout le monde',
      title: 'Le client parle à tous les services',
      badge: 'PROBLÈME',
      body: [
        'L’application mobile appelle directement 4 services. Chacun doit être exposé sur Internet, gérer TLS, l’**authentication** (authentification), le **rate limiting** (limitation de débit), CORS…',
        'Et si l’équipe découpe un service en deux, il faut publier une nouvelle version de l’application et attendre que tout le monde la mette à jour.',
      ],
      show: direct,
      packets: BACKENDS.map((b, i) => directCall(b, i * 0.4)),
    },
    {
      short: 'API gateway',
      title: 'Une seule porte d’entrée',
      badge: 'CONCEPT',
      body: [
        'Une **API gateway** (passerelle d’API), comme Kong, Envoy ou AWS API Gateway, reçoit tous les appels et fait le **routing** (routage) : `/api/panier/*` vers le panier, `/api/catalogue/*` vers le catalogue.',
        'Elle centralise ce qui est commun : **TLS termination** (terminaison TLS), authentication, rate limiting, **logs** (journaux), **tracing headers** (en-têtes de traçage). Les services restent sur le réseau interne.',
      ],
      show: viaGw,
      packets: BACKENDS.map((b, i) => gwCall(b, i * 0.45)),
    },
    {
      short: 'Identité',
      title: 'Vérifier l’identité une fois',
      badge: 'À RETENIR',
      body: [
        'L’API gateway vérifie le **token** (jeton) : signature, expiration. Elle transmet l’identité aux services dans un en-tête interne. Un service oublié ne laisse plus passer d’inconnus.',
        'Attention : l’**authentication** (qui es-tu ?) se fait à l’entrée, mais l’**authorization** (autorisation : as-tu le droit de voir cette commande ?) reste dans le service, qui connaît ses données.',
      ],
      show: viaGw,
      labels: [{ id: 'l-jwt', node: 'gw', text: 'Authorization: Bearer eyJhbGci…', icon: KeyRound, tone: 'code', dx: 0, dy: -110 }],
      states: { gw: { badge: 'token vérifié', status: 'ok' } },
      packets: [gwCall('cart', 0), { path: ['phone', 'gw', 'phone'], kind: 'err', delay: 1, dur: 1.4 }],
    },
    {
      short: 'BFF',
      title: 'Un appel par écran',
      badge: 'CONCEPT',
      body: [
        'Sur un réseau 4G, chaque **round trip** (aller-retour) coûte souvent de 30 à 100 ms, parfois bien plus (on compte ici ~150 ms). Plutôt que 4 appels depuis le téléphone, l’API gateway expose `/ecran-accueil`, interroge les 4 services **sur le réseau interne** (un round trip dans un datacenter prend ~0,5 ms), et renvoie un seul résultat : c’est l’**aggregation** (agrégation).',
        'C’est le pattern **Backend for Frontend** (BFF) : une API gateway par type de client (mobile, web), chacune taillée pour ses écrans. GraphQL répond au même besoin.',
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
      short: 'Registry',
      title: 'Le service registry',
      badge: 'À RETENIR',
      body: [
        'Chaque instance s’**enregistre** au démarrage dans un **service registry** (annuaire de services) : Consul, etcd, ou le DNS interne de Kubernetes. Il fait régulièrement un **health check** (vérification de santé) et retire les instances mortes. C’est la **service discovery** (découverte de services).',
        'Pour appeler le panier, on demande au service registry (ou à un **load balancer** (répartiteur de charge) qui le consulte) les instances vivantes. Dans Kubernetes, un simple nom DNS (`panier.default.svc`) fait ce travail.',
      ],
      show: withRegistry,
      packets: [{ path: ['gw', 'registry', 'gw'], kind: 'hs', delay: 0, dur: 1.2 }, gwCall('cart', 1.2)],
    },
    {
      short: 'Mesh',
      title: 'Entre services : le service mesh',
      badge: 'ASTUCE',
      body: [
        'L’API gateway gère le trafic qui **entre**. Pour les appels **entre** services, un **service mesh** (Istio, Linkerd) place un proxy à côté de chaque service (ou un par machine, comme le mode « ambient » d’Istio) : chiffrement mutuel (mTLS), **timeouts** (délais d’expiration), **retries** (nouvelles tentatives), **metrics** (métriques), sans toucher au code.',
        'Deux pièges : l’API gateway est un point de passage unique, donc **répliquée** comme le reste ; et elle ne doit pas accumuler la logique métier, sinon on recrée un **monolith** (monolithe) à l’entrée.',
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
        choices: ['À l’API gateway, comme le token', 'Dans le service Commandes', 'Dans l’application mobile', 'Dans le service registry'],
        answer: 1,
        explanation:
          'L’API gateway sait qui est l’utilisateur (authentication), mais seul le service Commandes sait à qui appartient la commande 812. L’authorization sur une donnée se vérifie là où vit la donnée.',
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
      body: ['L’essentiel sur l’API gateway et la service discovery.'],
      cheatsheet: {
        title: 'API gateway et service discovery',
        sections: [
          {
            heading: 'API gateway',
            items: ['**API gateway** (passerelle d’API) : routing, TLS, authentication, rate limiting (limitation de débit), logs.', 'Services sur le réseau interne.', 'Répliquée, sans logique métier.'],
          },
          {
            heading: 'BFF',
            items: ['**Backend for Frontend** : un appel par écran, assemblé côté serveur.', 'Une API gateway par type de client.', 'GraphQL : même besoin.'],
          },
          {
            heading: 'Service discovery',
            items: ['**Service registry** (annuaire de services) : enregistrement + **health checks** (vérifications de santé).', 'Côté client ou via un **load balancer** (répartiteur de charge).', 'Kubernetes : DNS des Services.'],
          },
          {
            heading: 'Entre services',
            items: ['**Service mesh** : mTLS, retries, timeouts, metrics.', '**Authentication** à l’entrée, **authorization** (autorisation) dans le service.'],
          },
        ],
        questions: [
          {
            q: 'À quoi sert une API gateway ?',
            a: 'À donner aux clients une seule porte d’entrée stable, qui route vers les services internes et centralise TLS, authentication, rate limiting et **observability** (observabilité). Les services peuvent évoluer ou se découper sans casser les clients.',
          },
          {
            q: 'Comment un service en trouve-t-il un autre ?',
            a: 'Par un service registry où les instances s’enregistrent et sont surveillées : on y résout un nom en adresses vivantes, directement ou via un load balancer. Dans Kubernetes, c’est le DNS interne et les Services qui s’en chargent.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : la service discovery par le DNS',
      badge: 'PRATIQUE',
      body: ['Dans le labo, nginx joue l’API gateway et le DNS interne de Docker joue le service registry. Tu ajoutes des instances, tu en arrêtes une, et tu regardes qui s’en aperçoit.'],
      practice: {
        goal: 'Voir le service registry suivre les instances qui apparaissent et disparaissent, alors que l’API gateway garde les adresses lues au démarrage tant qu’on ne la relance pas.',
        needs: ['labo'],
        minutes: 15,
        steps: [
          {
            text: 'Démarre le labo et regarde les ports : seule l’API gateway (`lb`) est joignable depuis ta machine ; les instances de l’API n’ont qu’un port interne, `3000/tcp`.',
            code: 'cd lab\ndocker compose up -d --build --wait\ndocker compose ps --format "{{.Service}}  {{.Ports}}"',
          },
          {
            text: 'Demande au DNS de Docker les adresses du service `api`, depuis le conteneur de l’API gateway.',
            code: 'docker compose exec lb nslookup api',
          },
          {
            text: 'L’autoscaling en petit : passe à 5 instances. Le DNS les connaît-il ? Et l’API gateway ? Compte les instances qui répondent sur 12 requêtes.',
            code: 'docker compose up -d --wait --scale api=5\ndocker compose exec lb nslookup api | grep -c "^Name"\nfor i in $(seq 1 12); do curl -s "localhost:8089/whoami"; echo; done | sort | uniq -c',
          },
          {
            text: 'nginx n’a résolu le nom `api` qu’à son démarrage. Relance-le, puis compte de nouveau.',
            code: 'docker compose restart lb\nfor i in $(seq 1 12); do curl -s "localhost:8089/whoami"; echo; done | sort | uniq -c',
          },
          {
            text: 'Une instance meurt. Le DNS la retire ; l’API gateway, elle, essaie encore son ancienne adresse. Regarde les codes de réponse, puis les adresses `upstream` dans les logs de nginx.',
            code: 'docker stop $(docker compose ps -q api | head -1)\ndocker compose exec lb nslookup api | grep -c "^Name"\nfor i in $(seq 1 12); do curl -s -o /dev/null -w "%{http_code} " "localhost:8089/whoami"; done; echo\ndocker compose logs lb --tail 12',
          },
          {
            text: 'Reviens à 3 instances et relance l’API gateway.',
            code: 'docker compose up -d --wait\ndocker compose restart lb',
          },
        ],
        check: [
          '`nslookup api` renvoie **3** adresses au départ, **5** après le `--scale`, **4** après l’arrêt d’une instance.',
          'Juste après le passage à 5, les 12 requêtes ne touchent que **3** instances ; après `restart lb`, **5**.',
          'Après l’arrêt d’une instance, les 12 requêtes répondent toutes `200`, et une ligne de log au moins porte **deux** adresses `upstream` : nginx a essayé l’instance morte, puis il est passé à la suivante. Cette requête a pris environ 1 s (`rt=1.00…`), le `proxy_connect_timeout` de nginx.',
        ],
        more: [
          'Dans `nginx/nginx.conf`, cherche les directives `resolver` et `resolve` dans la documentation de nginx : que changeraient-elles à l’étape 3 ?',
          'Dans Kubernetes, qui joue le rôle du DNS de Docker, et qui fait le health check ?',
        ],
      },
    },
  ],
}

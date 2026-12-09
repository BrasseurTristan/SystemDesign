import { Laptop } from 'lucide-react'
import type { IsoEdge, PacketSpec } from '../iso/types'
import type { Lesson } from '../lesson/types'
import { SERVICES, splitMonolith, splitNodes } from './sims/splitMonolith'

const cfg = (archi: string, db: string, comm: string) => splitMonolith.edges({ placed: {}, settings: { archi, db, comm } })
const edges = [...new Map<string, IsoEdge>([...cfg('monolith', 'shared', 'sync'), ...cfg('domain', 'shared', 'sync'), ...cfg('domain', 'own', 'async')].map((e) => [e.id, e])).values()]

const front = ['users', 'gw', 'e-users', 'l-users']
const mono = [...front, 'mono', 'db', 'e-mono', 'e-mono-db']
const svc = [...front, ...SERVICES.flatMap((s) => [s, `e-${s}`])]
const shared = [...svc, 'db', ...SERVICES.map((s) => `e-sh-${s}`)]
const own = [...svc, ...SERVICES.flatMap((s) => [`db-${s}`, `e-db-${s}`])]
const evented = [...own, 'bus', 'e-bus-cat', 'e-bus-order']

const monoReq = (delay: number, kind: PacketSpec['kind'] = 'req'): PacketSpec =>
  kind === 'err' ? { path: ['users', 'gw', 'mono', 'gw', 'users'], kind, delay, dur: 2 } : { path: ['users', 'gw', 'mono', 'db', 'mono', 'gw', 'users'], kind, returnKind: 'res', delay, dur: 2.6 }
const svcReq = (s: string, delay: number, dbId?: string, kind: PacketSpec['kind'] = 'req'): PacketSpec =>
  kind === 'err'
    ? { path: ['users', 'gw', s, 'gw', 'users'], kind, delay, dur: 2 }
    : { path: ['users', 'gw', s, ...(dbId ? [dbId, s] : []), 'gw', 'users'], kind, returnKind: 'res', delay, dur: 2.6 }

export const microservices: Lesson = {
  id: 'microservices',
  chapter: 'Architecture & sécurité',
  chapterIndex: 5,
  title: 'Monolith ou microservices',
  summary: 'Quand découper une application, où tracer les frontières, et ce que ça coûte vraiment.',
  minutes: 14,
  level: 'Intermédiaire',
  scene: { nodes: splitNodes, edges, labels: [{ id: 'l-users', node: 'users', text: 'clients', icon: Laptop, dy: 88 }] },
  objectives: [
    { text: 'Les forces du monolith', atStep: 1 },
    { text: 'Découper par business domain', atStep: 4 },
    { text: 'Une base par service', atStep: 5 },
    { text: 'Le prix du réseau, et les événements', atStep: 7 },
  ],
  steps: [
    {
      short: 'Monolith',
      title: 'Le monolith, un bon départ',
      badge: 'CONCEPT',
      body: [
        'Un **monolith** (monolithe), c’est toute l’application dans **un seul déployable**, avec une seule base. Les appels entre modules sont de simples appels de fonction, une commande tient dans **une transaction**, et on débogue tout au même endroit.',
        'Pour une équipe de quelques personnes, c’est presque toujours le bon choix : simple à développer, à tester et à exploiter.',
      ],
      show: mono,
      packets: [monoReq(0), monoReq(0.9), monoReq(1.8)],
    },
    {
      short: 'Il grandit',
      title: 'Quand il devient trop gros',
      badge: 'PROBLÈME',
      body: [
        '60 développeurs dans le même code : conflits, tests qui durent une heure, **une mise en production par jour** pour tout le monde. Un bug dans un module bloque la livraison des autres.',
        'Un **memory leak** (fuite mémoire) dans le catalogue fait tomber **tout le site**. Et pour encaisser le pic de la recherche, il faut dupliquer l’application entière.',
      ],
      show: mono,
      states: { mono: { status: 'hot', badge: 'tout est tombé' } },
      packets: [monoReq(0, 'err'), monoReq(0.8, 'err')],
    },
    {
      short: 'Modulaire',
      title: 'D’abord, un modular monolith',
      badge: 'ASTUCE',
      body: [
        'Avant de découper en services, on découpe **le code** : des modules aux frontières strictes, chacun avec ses tables, qui ne se parlent que par des interfaces publiques. C’est le **modular monolith** (monolithe modulaire).',
        'Certaines entreprises s’arrêtent là, avec succès : Shopify a ainsi structuré son grand monolith en composants plutôt que de le découper en microservices. Et si un jour il faut extraire un service, les frontières sont déjà tracées.',
      ],
      show: mono,
      states: { mono: { badge: 'catalogue · panier · commandes · recherche' } },
      packets: [monoReq(0), monoReq(1)],
    },
    {
      short: 'Par domaine',
      title: 'Des services par business domain',
      badge: 'À RETENIR',
      body: [
        'Un **microservice** correspond à un **business domain** (domaine métier) : catalogue, panier, commandes, recherche, avec **une équipe** propriétaire. Il se déploie seul, et se met à l’échelle seul : la recherche peut avoir 20 instances, le panier 3.',
        'Le piège : découper par fonction technique (« le service qui calcule la TVA »). On se retrouve avec 30 services qui s’appellent les uns les autres pour chaque requête.',
      ],
      show: shared,
      states: { search: { badge: '×20 instances', status: 'ok' } },
      packets: [svcReq('cat', 0, 'db'), svcReq('order', 0.6, 'db'), svcReq('search', 1.2, 'db')],
    },
    {
      short: 'Données',
      title: 'Chacun ses données',
      badge: 'À RETENIR',
      body: [
        'Si tous les services lisent les mêmes tables, renommer une colonne demande l’accord de toutes les équipes : le **coupling** (couplage) est revenu, en caché.',
        'Chaque service **possède** ses données. Les autres passent par son API, ou reçoivent ses événements. Conséquence : plus de **join** (jointure) ni de transaction entre services (voir les sagas).',
      ],
      show: own,
      packets: SERVICES.map((s, i) => svcReq(s, i * 0.5, `db-${s}`)),
    },
    {
      short: 'Le prix',
      title: 'Ce que coûtent les microservices',
      badge: 'PROBLÈME',
      body: [
        'Chaque appel passe par le **réseau** : plus lent, et il peut échouer. Si la commande appelle le catalogue, puis le panier, puis la recherche, et que ces quatre services sont chacun disponibles à 99,9 %, elle n’est plus qu’à ~99,6 % (0,999⁴).',
        'Il faut aussi du **distributed tracing** (traçage distribué), des déploiements automatisés, des sagas pour la cohérence… C’est un coût d’organisation autant que technique.',
      ],
      show: own,
      states: { cat: { status: 'down' }, order: { badge: 'attend le catalogue', status: 'hot' } },
      packets: [svcReq('order', 0, undefined, 'err'), { path: ['order', 'gw', 'cat'], kind: 'err', delay: 0.6, dur: 1, stopAt: 0.9 }],
      metrics: [{ label: '4 services à 99,9 %', value: 99.6, unit: '%', decimals: 1, tone: 'warn' }],
    },
    {
      short: 'Événements',
      title: 'Synchrone ou par événements',
      badge: 'CONCEPT',
      body: [
        'Au lieu d’appeler le catalogue à chaque commande, le service Commandes **écoute** ses événements (« prix modifié ») et garde une **copie** des prix dont il a besoin.',
        'Si le catalogue tombe, les commandes continuent. En échange, la copie peut avoir un peu de retard (quelques secondes, par exemple) : une **eventual consistency** (cohérence à terme), acceptable pour beaucoup de données.',
      ],
      show: evented,
      states: { cat: { status: 'down' }, order: { badge: 'copie locale des prix', status: 'ok' } },
      packets: [svcReq('order', 0, 'db-order'), { path: ['cat', 'bus', 'order'], kind: 'hs', delay: 0.4, dur: 1.6 }, svcReq('order', 1.4, 'db-order')],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Un conseil d’architecture.'],
      show: evented,
      quiz: {
        question: 'Une jeune entreprise de **4 développeurs** lance son produit. Quelle architecture ?',
        choices: ['15 microservices dès le départ', 'Un monolith bien organisé en modules', 'Un service par table de la base', 'Des fonctions serverless pour chaque route'],
        answer: 1,
        explanation:
          'Avec 4 personnes, les microservices ajoutent le coût du réseau, des déploiements et de la cohérence sans bénéfice d’autonomie : il n’y a qu’une équipe. Un modular monolith va vite, et garde la porte ouverte à un découpage plus tard.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : découper la boutique',
      badge: 'EXERCICE',
      body: [],
      sandbox: splitMonolith,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['L’essentiel sur le découpage.'],
      cheatsheet: {
        title: 'Monolith ou microservices',
        sections: [
          {
            heading: 'Monolith',
            items: ['Simple, rapide, une transaction, un débogueur.', 'Le bon départ pour une petite équipe.', '**Modular monolith** (monolithe modulaire) : frontières strictes, une seule livraison.'],
          },
          {
            heading: 'Microservices',
            items: [
              'Un service = un **business domain** (domaine métier) = une équipe.',
              'Déploiement et scaling indépendants.',
              '**Une base par service**, jamais de tables partagées.',
            ],
          },
          {
            heading: 'Le prix',
            items: ['Latence et pannes réseau.', '**Eventual consistency** (cohérence à terme), sagas.', '**Observability** (observabilité) et automatisation obligatoires.'],
          },
          {
            heading: 'Communication',
            items: ['Synchrone : simple, mais disponibilités multipliées.', 'Événements : **decoupling** (découplage), copies locales, retard.'],
          },
        ],
        questions: [
          {
            q: 'Quand passerais-tu aux microservices ?',
            a: 'Quand plusieurs équipes se gênent pour livrer, ou qu’une partie a des besoins de charge très différents du reste. Je commence par un modular monolith, puis j’extrais un domaine à la fois, en lui donnant ses propres données.',
          },
          {
            q: 'Comment découpes-tu les services ?',
            a: 'Par business domain, autour des données qu’un domaine possède, de façon qu’une fonctionnalité courante ne touche qu’un service. Si chaque requête traverse cinq services, le découpage est mauvais.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : le prix du réseau, et une copie locale',
      badge: 'PRATIQUE',
      body: ['Tu mesures ce que coûte un appel réseau par rapport à un appel de fonction, puis tu fais tomber la base du « catalogue » pour voir ce qui survit grâce à une copie locale.'],
      practice: {
        goal: 'Chiffrer l’écart entre un appel de fonction (monolith) et un appel HTTP entre conteneurs, puis voir une copie locale des prix servir encore quand le catalogue est tombé, avec un peu de retard une fois qu’il revient.',
        needs: ['labo'],
        minutes: 20,
        steps: [
          { text: 'Démarre le labo.', code: 'cd lab\ndocker compose up -d --build --wait' },
          {
            text: 'Depuis un conteneur de l’API, chronomètre un million d’appels de fonction, puis mille appels HTTP vers le load balancer (répartiteur de charge), sur le réseau Docker.',
            code: `docker compose exec api node --input-type=module -e "
const f = (x) => x + 1
let s = 0, t = performance.now()
for (let i = 0; i < 1e6; i++) s = f(s)
console.log('appel de fonction :', ((performance.now() - t) * 1000 / 1e6).toFixed(3), 'µs')
t = performance.now()
for (let i = 0; i < 1000; i++) await (await fetch('http://lb/whoami')).text()
console.log('appel réseau      :', ((performance.now() - t) * 1000 / 1000).toFixed(0), 'µs')
"`,
          },
          {
            text: 'Active une copie locale des produits dans Redis, gardée 20 s, et lis le produit 1 deux fois : la première lecture va à la base, la seconde à la copie.',
            code: 'CACHE_MODE=aside CACHE_TTL=20 docker compose up -d --wait api\nfor i in 1 2; do curl -s -w " %header{x-cache}\\n" "localhost:8089/items/1"; done',
          },
          {
            text: 'Fais tomber la base du catalogue, puis demande le produit 1 (copié), le produit 2 (jamais copié) et une route qui n’a pas besoin de la base.',
            code: 'docker compose stop db\ncurl -s -w " %{http_code} %header{x-cache}\\n" "localhost:8089/items/1"\ncurl -s -w " %{http_code}\\n" "localhost:8089/items/2"\ncurl -s -w " %{http_code}\\n" "localhost:8089/whoami"',
          },
          {
            text: 'Relance la base, change le prix du produit 1 directement dans le catalogue, et relis-le tout de suite, puis 20 s plus tard.',
            code: 'docker compose up -d --wait db\ndocker compose exec db psql -U lab -c "UPDATE items SET price = 999 WHERE id = 1"\ncurl -s -w " %header{x-cache}\\n" "localhost:8089/items/1"',
          },
          { text: 'Remets l’API à ses réglages par défaut.', code: 'docker compose up -d --wait api' },
        ],
        check: [
          'Un appel de fonction coûte **quelques millièmes de µs** ; un appel réseau, même entre conteneurs de la même machine, de **quelques centaines de µs à 2 ms environ** : plus de 100 000 fois plus.',
          'Base arrêtée : le produit 1 répond `200 HIT`, le produit 2 répond `500` avec `getaddrinfo ENOTFOUND db`, et `/whoami` répond `200`.',
          'Juste après la modification, le produit 1 affiche encore **`"price":1001` avec `HIT`** ; au plus 20 s plus tard, **`"price":999` avec `MISS`** : l’eventual consistency, mesurée.',
        ],
        more: [
          'Dans le script de l’étape 2, enchaîne 4 appels réseau par « commande » au lieu d’un : combien de commandes par seconde un seul thread peut-il encore traiter ?',
          'Ici, la copie se rafraîchit à l’expiration du TTL. Avec des événements « prix modifié », de quoi dépendrait le retard ?',
        ],
      },
    },
  ],
}

import { Database, Laptop, Unplug } from 'lucide-react'
import type { Lesson } from '../lesson/types'
import type { PacketSpec } from '../iso/types'
import { partition } from './sims/partition'

const all = ['u-eu', 'u-us', 'eu', 'us', 'link', 'e-ueu', 'e-uus', 'e-eu-link', 'e-link-us', 'l-eu', 'l-us']

const write = (who: 'eu' | 'us', delay: number, kind: PacketSpec['kind'] = 'req'): PacketSpec => ({ path: [`u-${who}`, who], kind, delay, dur: 0.9 })
const sync = (delay: number, ok = true): PacketSpec => ({ path: ['eu', 'link', 'us'], kind: ok ? 'hs' : 'err', delay, dur: 1.4, stopAt: ok ? undefined : 0.45 })
const refused = (delay: number): PacketSpec => ({ path: ['u-eu', 'eu', 'u-eu'], kind: 'err', delay, dur: 1.3 })

export const consistency: Lesson = {
  id: 'consistency',
  chapter: 'Databases',
  chapterIndex: 3,
  title: 'Consistency & théorème CAP',
  summary: 'Quand le réseau coupe, il faut choisir : répondre, ou répondre juste. Et le bon choix dépend de la donnée.',
  minutes: 15,
  level: 'Avancé',
  scene: {
    nodes: [
      { id: 'u-eu', shape: 'laptop', at: [-7, -3] },
      { id: 'u-us', shape: 'laptop', at: [11, 7] },
      { id: 'eu', shape: 'cylinder', at: [-1, -3], icon: Database, title: 'Europe' },
      { id: 'us', shape: 'cylinder', at: [5, 7], icon: Database, title: 'États-Unis' },
      { id: 'link', shape: 'block', at: [2, 2], icon: Unplug, title: 'Câble', size: 0.7, height: 0.5 },
    ],
    edges: [
      { id: 'e-ueu', from: 'u-eu', to: 'eu', arrow: 'both' },
      { id: 'e-uus', from: 'u-us', to: 'us', arrow: 'both' },
      { id: 'e-eu-link', from: 'eu', to: 'link', style: 'dashed' },
      { id: 'e-link-us', from: 'link', to: 'us', style: 'dashed' },
    ],
    labels: [
      { id: 'l-eu', node: 'u-eu', text: 'clients européens', icon: Laptop, dy: 88 },
      { id: 'l-us', node: 'u-us', text: 'clients américains', icon: Laptop, dy: 88 },
    ],
  },
  objectives: [
    { text: 'Pourquoi les network partitions sont inévitables', atStep: 2 },
    { text: 'Le choix CP ou AP pendant une partition', atStep: 5 },
    { text: 'Réconcilier des versions divergentes', atStep: 6 },
    { text: 'PACELC et les niveaux de consistency', atStep: 8 },
  ],
  steps: [
    {
      short: 'Deux copies',
      title: 'Une base sur deux continents',
      badge: 'CONCEPT',
      body: [
        'Pour être rapide partout et survivre à la perte d’un datacenter, la boutique garde **une copie en Europe** et **une aux États-Unis**. Chaque écriture d’un côté est envoyée de l’autre.',
        'Tant que le câble fonctionne, les deux copies restent d’accord (à quelques dizaines de millisecondes près).',
      ],
      show: all,
      packets: [write('eu', 0), sync(0.9), write('us', 1.6), { path: ['us', 'link', 'eu'], kind: 'hs', delay: 2.5, dur: 1.4 }],
    },
    {
      short: 'Coupure',
      title: 'Le câble est coupé',
      badge: 'PROBLÈME',
      body: [
        'Un câble sous-marin endommagé, un routeur mal configuré, une panne chez un opérateur : les deux datacenters **ne se voient plus**, mais chacun reste joignable par ses propres clients. C’est une **network partition** (partition réseau).',
        'Ce n’est pas une hypothèse d’école : dans un système réparti, les partitions **arrivent**. La seule question est ce que fait le système pendant qu’elles durent.',
      ],
      show: all,
      states: { link: { status: 'down', badge: 'coupé' } },
      packets: [write('eu', 0), sync(0.9, false), write('us', 0.5)],
    },
    {
      short: 'CAP',
      title: 'Le théorème CAP',
      badge: 'À RETENIR',
      body: [
        'Un client européen modifie une donnée. Pendant la partition, l’Europe ne peut pas prévenir les États-Unis. Deux options seulement :',
        '**Refuser** l’écriture pour ne jamais diverger : on garde la **consistency** (C, cohérence), on perd l’**availability** (A, disponibilité). Ou **accepter** et laisser les copies diverger : on garde A, on perd C.',
        'Le théorème **CAP** le dit ainsi : en cas de **partition** (P), un système choisit entre **C** et **A**. On ne choisit pas « deux lettres sur trois » : P n’est pas une option.',
      ],
      show: all,
      states: { link: { status: 'down' } },
      labels: [{ id: 'l-cap', node: 'link', text: 'partition → C ou A', tone: 'note', dy: 80 }],
      packets: [write('eu', 0), sync(0.9, false)],
    },
    {
      short: 'CP',
      title: 'Choisir la consistency (CP)',
      badge: 'CONCEPT',
      body: [
        'En **CP**, seul le côté qui a la **majorité** des copies continue d’accepter les écritures. Le côté minoritaire répond « réessayez plus tard ».',
        'Des clients sont gênés, mais personne ne lit ou n’écrit une valeur fausse. C’est le bon choix pour un **stock**, un **solde**, une **réservation**, un **verrou** : tout ce où deux décisions contradictoires coûteraient cher.',
      ],
      show: all,
      states: { link: { status: 'down' }, eu: { status: 'hot', badge: 'refuse' }, us: { status: 'ok', badge: 'majoritaire' } },
      packets: [refused(0), write('us', 0.4), refused(1.4), write('us', 1.8)],
    },
    {
      short: 'AP',
      title: 'Choisir l’availability (AP)',
      badge: 'CONCEPT',
      body: [
        'En **AP**, chaque côté continue d’accepter les écritures sur sa propre copie. Tout le monde est servi… mais les deux copies **divergent**.',
        'C’est le bon choix pour un **panier**, des **likes**, un **profil**, un **fil** : ce qui peut être réconcilié après coup, et où une erreur temporaire gêne moins qu’une page indisponible.',
      ],
      show: all,
      states: { link: { status: 'down' }, eu: { badge: 'panier v1', status: 'warn' }, us: { badge: 'panier v2', status: 'warn' } },
      packets: [write('eu', 0), write('us', 0.3), write('eu', 1), write('us', 1.3)],
    },
    {
      short: 'Réconcilier',
      title: 'Quand le câble revient',
      badge: 'CONCEPT',
      body: [
        'Le câble est réparé : chaque côté a sa version du panier. Il faut **réconcilier**.',
        '**Last write wins** (LWW, la dernière écriture gagne) : simple, mais on jette l’autre version entière, et les articles ajoutés de l’autre côté disparaissent. **Fusionner** selon la donnée : l’**union** des articles d’un panier, l’addition des compteurs. Les **CRDT** sont des structures conçues pour fusionner sans conflit.',
        'Sinon, on garde les deux versions et on laisse l’application ou l’utilisateur trancher.',
      ],
      show: all,
      states: { eu: { badge: 'v1 ∪ v2', status: 'ok' }, us: { badge: 'v1 ∪ v2', status: 'ok' } },
      packets: [sync(0), { path: ['us', 'link', 'eu'], kind: 'hs', delay: 0.2, dur: 1.4 }],
    },
    {
      short: 'PACELC',
      title: 'Et quand tout va bien ?',
      badge: 'ASTUCE',
      body: [
        'CAP ne parle que des partitions. **PACELC** complète : s’il y a **P**artition, choisir entre **A** et **C** ; **E**lse (sinon), choisir entre **L**atency (latence) et **C**onsistency (cohérence).',
        'Attendre que l’autre continent confirme chaque écriture coûte ~80 ms à chaque fois. Répondre tout de suite est rapide, mais une lecture de l’autre côté peut être un instant en retard. Ce compromis-là se paie **tous les jours**, pas seulement pendant les pannes.',
      ],
      show: all,
      packets: [{ path: ['u-eu', 'eu', 'link', 'us', 'link', 'eu', 'u-eu'], kind: 'req', returnKind: 'res', delay: 0, dur: 3.4 }],
      metrics: [
        { label: 'Écriture locale', value: 5, unit: 'ms', tone: 'success' },
        { label: 'Écriture confirmée aux US', value: 85, unit: 'ms', tone: 'warn' },
      ],
    },
    {
      short: 'Niveaux',
      title: 'Des niveaux de consistency',
      badge: 'À RETENIR',
      body: [
        '**Strong consistency** (cohérence forte, linéarisable) : chaque lecture voit la dernière écriture, comme s’il n’y avait qu’une copie. **Read-your-writes** (lire ses propres écritures) : chacun voit au moins ses modifications. **Eventual consistency** (cohérence à terme) : les copies finiront par converger. **Weak consistency** (cohérence faible) : aucune garantie, au mieux (un cache, un appel vidéo).',
        'Beaucoup de bases permettent de choisir **par requête** (Cassandra : `ONE`, `QUORUM`, `ALL`). En entretien, on choisit **donnée par donnée** et on le justifie.',
      ],
      show: all,
      packets: [write('eu', 0), sync(0.9), write('us', 1.4)],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Donnée par donnée.'],
      show: all,
      quiz: {
        question: 'Pendant une partition, lequel de ces éléments doit **plutôt refuser les écritures** (CP) ?',
        choices: ['Le compteur de vues d’une vidéo', 'La liste d’envies d’un client', 'Le solde d’un porte-monnaie électronique', 'La photo de profil'],
        answer: 2,
        explanation:
          'Si deux côtés débitent le même solde indépendamment, l’argent peut être dépensé deux fois, et on ne peut pas « réconcilier » ça proprement. Les vues, la liste d’envies et la photo se fusionnent ou tolèrent un retard.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : la coupure transatlantique',
      badge: 'EXERCICE',
      body: [],
      sandbox: partition,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['L’essentiel sur la consistency.'],
      cheatsheet: {
        title: 'Consistency & CAP',
        sections: [
          {
            heading: 'CAP',
            items: [
              'Pendant une **network partition** (partition réseau), choisir **consistency** (cohérence) ou **availability** (disponibilité).',
              'Les partitions arrivent : « CA » n’existe pas en réparti.',
              '**PACELC** : sinon, latence contre consistency.',
            ],
          },
          {
            heading: 'CP ou AP',
            items: [
              '**CP** : stock, argent, réservations, verrous, **leader election** (élection du meneur).',
              '**AP** : paniers, likes, profils, fils, compteurs.',
              'Le choix se fait **par donnée**, pas pour tout le système.',
            ],
          },
          {
            heading: 'Réconcilier',
            items: [
              '**Last write wins** (LWW, la dernière écriture gagne) : simple, perd des écritures.',
              '**Fusion métier** : union, addition, maximum.',
              '**CRDT** : fusion automatique sans conflit.',
              '**Vector clocks** (horloges vectorielles) pour détecter les écritures concurrentes.',
            ],
          },
          {
            heading: 'Niveaux',
            items: ['**Strong** (forte, linéarisable) · **read-your-writes** (lire ses écritures) · **monotonic reads** (lectures monotones) · **eventual** (à terme) · **weak** (faible).', 'Quorums : W + R > N pour une lecture à jour.'],
          },
        ],
        questions: [
          {
            q: 'Ta base est-elle CP ou AP ?',
            a: 'Ça dépend souvent de la configuration. Cassandra avec QUORUM en lecture et écriture se comporte de façon plutôt cohérente ; avec ONE, plutôt disponible. Une base **single-leader** (à meneur unique) n’est pas disponible au sens de CAP (le côté coupé du leader ne peut plus écrire), mais ses lectures sur **replicas** (répliques) asynchrones ne sont pas non plus strictement cohérentes. On répond pour un cas d’usage précis, pas pour un produit.',
          },
          {
            q: 'Comment Amazon garde-t-il les paniers toujours disponibles ?',
            a: 'D’après le papier Dynamo (2007) : le panier est stocké en mode AP, chaque replica accepte les écritures, même pendant une partition. Les versions divergentes sont détectées (vector clocks) et fusionnées par l’application. Un article supprimé peut réapparaître, mais un ajout au panier n’est jamais perdu : c’est le compromis voulu.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : couper le réseau, choisir AP ou CP',
      badge: 'PRATIQUE',
      body: ['Tu coupes le réseau entre un leader Redis et sa replica, puis tu règles les deux côtés pour rester disponibles (AP) ou cohérents (CP).'],
      practice: {
        goal: 'Pendant la network partition, tu vois d’abord les deux côtés répondre avec des paniers différents (AP). Puis, après deux réglages, le leader refuse les écritures et la replica refuse les lectures (CP). Quand le réseau revient, la replica rattrape le leader.',
        needs: ['labo', 'replica'],
        minutes: 20,
        steps: [
          { text: 'Démarre le labo avec la replica Redis (`cache-replica`), qui suit le leader `cache`.', code: 'cd lab\ndocker compose --profile replica up -d --build --wait' },
          {
            text: 'Écris le panier d’Alice sur le leader et lis-le sur la replica. Réduis aussi à 5 s le délai au bout duquel la replica déclare le lien perdu (60 s par défaut).',
            code: 'docker compose exec cache redis-cli SET panier:alice "livre"\ndocker compose exec cache-replica redis-cli GET panier:alice\ndocker compose exec cache-replica redis-cli CONFIG SET repl-timeout 5',
          },
          {
            text: 'Coupe le câble : retire la replica du réseau Docker du labo, et attends 10 s.',
            code: 'docker network disconnect blueprint-lab_default $(docker compose ps -q cache-replica)\nsleep 10',
          },
          {
            text: 'Le comportement AP, celui de Redis par défaut : chaque côté continue de répondre. Ajoute un article sur le leader, puis lis le panier des deux côtés.',
            code: 'docker compose exec cache redis-cli SET panier:alice "livre,stylo"\ndocker compose exec cache redis-cli GET panier:alice\ndocker compose exec cache-replica redis-cli GET panier:alice\ndocker compose exec cache-replica redis-cli INFO replication | grep master_link_status',
          },
          {
            text: 'Passe en CP. Le leader exige au moins une replica à jour pour écrire (« à jour » : moins de 10 s de retard, la valeur par défaut de `min-replicas-max-lag`), et la replica refuse de servir des données périmées.',
            code: 'docker compose exec cache redis-cli CONFIG SET min-replicas-to-write 1\ndocker compose exec cache redis-cli SET panier:alice "livre,stylo,cahier"\ndocker compose exec cache-replica redis-cli CONFIG SET replica-serve-stale-data no\ndocker compose exec cache-replica redis-cli GET panier:alice',
          },
          {
            text: 'Répare le câble, laisse la replica se reconnecter, puis relis et réécris.',
            code: 'docker network connect blueprint-lab_default $(docker compose ps -q cache-replica)\nsleep 10\ndocker compose exec cache-replica redis-cli GET panier:alice\ndocker compose exec cache redis-cli SET panier:alice "livre,stylo,cahier"',
          },
          {
            text: 'Rends à Redis ses réglages par défaut.',
            code: 'docker compose exec cache redis-cli CONFIG SET min-replicas-to-write 0\ndocker compose --profile replica up -d --force-recreate --wait cache-replica',
          },
        ],
        check: [
          'Pendant la coupure, le leader rend `"livre,stylo"` et la replica `"livre"`, avec `master_link_status:down` : tout le monde est servi, mais les deux copies divergent.',
          "En CP, le leader répond `NOREPLICAS Not enough good replicas to write.` et la replica `MASTERDOWN Link with MASTER is down and replica-serve-stale-data is set to 'no'.`",
          'Après la réparation, la replica rend `"livre,stylo"` et le leader accepte de nouveau le `SET` (`OK`).',
        ],
        more: [
          'Ici, seul le leader accepte les écritures : la replica est seulement en retard. Si deux leaders avaient chacun ajouté un article, comment fusionnerais-tu les deux paniers ? Compare last write wins et l’union.',
          'Règle `min-replicas-max-lag` à 2 sur le leader, recoupe le réseau, et mesure au bout de combien de temps il commence à refuser les écritures.',
        ],
      },
    },
  ],
}

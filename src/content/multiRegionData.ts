import type { Lesson } from '../lesson/types'
import type { IsoEdge, PacketSpec } from '../iso/types'
import { multiRegion, multiRegionLabels, multiRegionNodes } from './sims/multiRegion'

const edges: IsoEdge[] = [
  { id: 'd-eu', from: 'u-eu', to: 'r-us', via: [[-2, -6], [-2, 0]], arrow: 'both' },
  { id: 'd-as', from: 'u-as', to: 'r-us', via: [[-2, 6], [-2, 0]], arrow: 'both' },
  { id: 'e-eu', from: 'u-eu', to: 'r-eu', arrow: 'both' },
  { id: 'e-us', from: 'u-us', to: 'r-us', arrow: 'both' },
  { id: 'e-as', from: 'u-as', to: 'r-as', arrow: 'both' },
  { id: 'e-shared', from: 'u-eu', to: 'r-us', via: [[-2, -6], [-2, -3], [1, -3], [1, 0]], style: 'dashed', arrow: 'both' },
  { id: 'rep-eu-us', from: 'r-eu', to: 'r-us', via: [[10, -6], [10, 0]], style: 'dashed', arrow: 'both' },
  { id: 'rep-us-as', from: 'r-us', to: 'r-as', via: [[10, 0], [10, 6]], style: 'dashed', arrow: 'both' },
  { id: 'rep-eu-as', from: 'r-eu', to: 'r-as', via: [[12, -6], [12, 6]], style: 'dashed', arrow: 'both' },
]

const users = ['u-eu', 'u-us', 'u-as', 'l-eu', 'l-us', 'l-as']
const dbs = ['r-eu', 'r-us', 'r-as']
const reps = ['rep-eu-us', 'rep-us-as', 'rep-eu-as']
const remote = [...users, ...dbs, 'd-eu', 'd-as', 'e-us', 'rep-eu-us', 'rep-us-as']
const local = [...users, ...dbs, 'e-eu', 'e-us', 'e-as', ...reps]

const w = (z: 'eu' | 'us' | 'as', r: 'eu' | 'us' | 'as', delay: number, dur = 1.2, kind: PacketSpec['kind'] = 'req'): PacketSpec => ({
  path: [`u-${z}`, `r-${r}`, `u-${z}`],
  kind,
  returnKind: 'res',
  delay,
  dur,
})
const rep = (from: 'eu' | 'us' | 'as', delay: number): PacketSpec[] =>
  (['eu', 'us', 'as'] as const).filter((o) => o !== from).map((o, i) => ({ path: [`r-${from}`, `r-${o}`], kind: 'hs', delay: delay + i * 0.2, dur: 1.4 }))

export const multiRegionData: Lesson = {
  id: 'multi-region-data',
  chapter: 'Production & multi-region',
  chapterIndex: 7,
  title: 'Des données sur plusieurs régions',
  summary: 'Écrire près de chaque utilisateur sans perdre de données ni créer de conflits.',
  minutes: 15,
  level: 'Avancé',
  scene: { nodes: multiRegionNodes, edges, labels: multiRegionLabels },
  objectives: [
    { text: 'Read replicas entre régions', atStep: 3 },
    { text: 'Synchrone ou asynchrone : le prix de chacun', atStep: 5 },
    { text: 'Active-active et conflits', atStep: 6 },
    { text: 'La home region', atStep: 7 },
  ],
  steps: [
    {
      short: 'Une base',
      title: 'Les serveurs sont partout, la base non',
      badge: 'PROBLÈME',
      body: [
        'L’application tourne dans trois régions, mais la base est restée en **Virginie**. Chaque lecture et chaque écriture traverse à nouveau un océan : on a déplacé le problème sans le régler.',
        'Copier une base d’une région à l’autre n’est pas comme copier des serveurs **stateless** (sans état) : il faut décider **qui écrit où**, et ce qu’on accepte de perdre.',
      ],
      show: remote,
      states: { 'r-us': { badge: 'seule base' } },
      packets: [w('us', 'us', 0), w('eu', 'us', 0.3, 2.2), w('as', 'us', 0.6, 3)],
      metrics: [
        { label: 'Amérique', value: 20, unit: 'ms' },
        { label: 'Europe', value: 90, unit: 'ms', tone: 'warn' },
        { label: 'Asie', value: 210, unit: 'ms', tone: 'danger' },
      ],
    },
    {
      short: 'Replicas',
      title: 'Lire sur place, écrire au loin',
      badge: 'CONCEPT',
      body: [
        'Première étape : une **read replica** (réplique en lecture) dans chaque région. Les lectures sont locales ; les écritures partent toujours vers la **primary region** (région principale), puis reviennent par réplication.',
        'C’est le modèle d’**Aurora Global Database** : une primary region qui écrit, des régions secondaires en lecture, répliquées avec un **replication lag** (retard de réplication) **généralement inférieur à une seconde**. Parfait quand on lit bien plus qu’on n’écrit.',
      ],
      show: [...local, 'd-eu', 'd-as'],
      states: { 'r-us': { badge: 'primary' }, 'r-eu': { badge: 'read replica' }, 'r-as': { badge: 'read replica' } },
      packets: [w('eu', 'eu', 0), w('as', 'as', 0.4), w('eu', 'us', 1, 2.2), ...rep('us', 2.4)],
    },
    {
      short: 'Synchrone',
      title: 'Attendre toutes les régions ?',
      badge: 'PROBLÈME',
      body: [
        'Pour ne rien perdre, on peut répliquer en **synchrone** : la base ne confirme l’écriture qu’une fois la copie écrite ailleurs. C’est ce que fait PostgreSQL quand on configure `synchronous_standby_names` : chaque **commit** (validation) attend la confirmation de la **replica** (réplique).',
        'Entre continents, chaque écriture paie alors un aller-retour vers la région la plus lointaine : **plus de 200 ms** dans notre exemple. La vitesse de la lumière ne se négocie pas.',
      ],
      show: local,
      states: { 'r-eu': { badge: 'attend Singapour', status: 'warn' } },
      packets: [w('eu', 'eu', 0, 3.2), ...rep('eu', 0.6)],
      metrics: [
        { label: 'Écriture locale', value: 20, unit: 'ms' },
        { label: '+ attente', value: 170, unit: 'ms', tone: 'danger' },
      ],
    },
    {
      short: 'Asynchrone',
      title: 'Asynchrone : rapide, mais pas gratuit',
      badge: 'À RETENIR',
      body: [
        'En **asynchrone**, la base confirme tout de suite et copie ensuite. Rapide, mais si la région tombe juste après, les dernières écritures confirmées n’ont pas encore été copiées : elles sont **perdues**. La documentation de PostgreSQL le dit en toutes lettres.',
        'La quantité perdue correspond au **replication lag** : quelques secondes au plus pour DynamoDB en mode global. C’est le **RPO** (objectif de point de reprise), qu’on retrouvera dans la leçon sur le **disaster recovery** (reprise après sinistre).',
      ],
      show: local,
      states: { 'r-eu': { status: 'down', badge: 'région perdue' }, 'r-us': { badge: '2 dernières s manquantes', status: 'warn' } },
      packets: [w('us', 'us', 0), w('as', 'as', 0.4), { path: ['r-eu', 'r-us'], kind: 'err', delay: 0.2, dur: 1.4, stopAt: 0.5 }],
    },
    {
      short: 'Active-active',
      title: 'Écrire partout : les conflits',
      badge: 'PROBLÈME',
      body: [
        'Et si chaque région acceptait les écritures ? C’est l’**active-active** (actif-actif) des **global tables** (tables globales) de DynamoDB : chacun écrit près de chez lui, la réplication suit en général en moins d’une seconde.',
        'Mais deux personnes peuvent modifier **le même élément** dans deux régions au même moment. DynamoDB garde alors la modification avec l’horodatage le plus récent, élément par élément : c’est le **last write wins** (la dernière écriture gagne), et l’autre disparaît sans erreur.',
      ],
      show: local,
      states: { 'r-us': { badge: 'conflit : une version écrasée', status: 'hot' } },
      packets: [w('eu', 'eu', 0), w('us', 'us', 0), { path: ['r-eu', 'r-us'], kind: 'err', delay: 1.2, dur: 1.4 }],
    },
    {
      short: 'Home region',
      title: 'Une home region par donnée',
      badge: 'ASTUCE',
      body: [
        'La solution classique : chaque utilisateur, et chaque donnée, a une **home region** (région d’attache), la seule qui l’écrit. Un Européen écrit à Paris en ~20 ms ; ses données sont répliquées ailleurs pour la lecture et pour la reprise.',
        'Une note partagée avec un collègue américain appartient à une seule région : l’un des deux paie un aller-retour, mais aucune écriture n’est jamais écrasée. Autre option récente : le mode multi-région en **strong consistency** (cohérence forte) de DynamoDB (disponible depuis juin 2025) réplique chaque écriture de façon synchrone et refuse les écritures concurrentes, au prix de la latence.',
      ],
      show: [...local, 'e-shared'],
      states: { 'r-us': { badge: 'home region de la note partagée', status: 'ok' } },
      packets: [w('eu', 'eu', 0), w('as', 'as', 0.3), w('eu', 'us', 0.9, 2.2), ...rep('us', 3)],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Une question de réplication.'],
      show: local,
      quiz: {
        question: 'Deux régions acceptent les écritures et se répliquent en asynchrone, en last write wins (« dernière écriture gagne »). Que risque-t-on ?',
        choices: [
          'Des écritures très lentes',
          'Qu’une modification concurrente soit écrasée sans erreur',
          'Que les lectures soient toujours périmées',
          'Que la réplication s’arrête',
        ],
        answer: 1,
        explanation:
          'Chaque région confirme localement. Si le même élément est modifié des deux côtés avant que la réplication passe, une seule version survit, celle à l’horodatage le plus récent. L’autre est perdue, et personne n’est prévenu.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : des notes sur trois continents',
      badge: 'EXERCICE',
      body: [],
      sandbox: multiRegion,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['L’essentiel sur les données multi-région.'],
      cheatsheet: {
        title: 'Des données sur plusieurs régions',
        sections: [
          {
            heading: 'Une région écrit',
            items: ['**Read replicas** (répliques en lecture) ailleurs.', 'Aurora Global Database : **replication lag** (retard de réplication) généralement < 1 s.', 'Écritures lointaines pour les autres régions.'],
          },
          {
            heading: 'Synchrone / asynchrone',
            items: ['**Synchrone** : rien de perdu, + 1 aller-retour inter-régions.', '**Asynchrone** : rapide, perd le replication lag.'],
          },
          {
            heading: 'Active-active',
            items: ['**Active-active** (actif-actif) : écritures locales partout.', 'Conflits : **last write wins** (la dernière écriture gagne, DynamoDB).', 'Ou CRDT, fusion selon la donnée.'],
          },
          {
            heading: 'Home region',
            items: ['**Home region** (région d’attache) : un seul rédacteur par donnée.', 'Écritures locales pour presque tout le monde.', 'Données partagées : écrites chez elles.'],
          },
        ],
        questions: [
          {
            q: 'Comment concevrais-tu une base pour des utilisateurs sur trois continents ?',
            a: 'Je donne à chaque utilisateur une home region, où ses données sont écrites, et je les réplique en asynchrone vers les autres régions pour la lecture et la reprise. Les écritures restent locales, il n’y a qu’un rédacteur par donnée donc pas de conflit, et j’accepte de perdre quelques secondes d’écritures si une région disparaît.',
          },
          {
            q: 'Pourquoi ne pas répliquer en synchrone entre continents ?',
            a: 'Parce que chaque écriture attendrait un aller-retour vers la région la plus lointaine : 100 à 200 ms de plus, imposés par la distance. On le réserve aux données qui ne doivent rien perdre, ou à des régions proches.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : synchrone ou asynchrone, mesuré',
      badge: 'PRATIQUE',
      body: ['Tu places un « océan » de 200 ms aller-retour entre un Redis et sa replica, puis tu mesures ce que coûte l’attente de la copie, et ce que perd la réplication asynchrone quand la région de la primary tombe.'],
      practice: {
        goal: 'En asynchrone, l’écriture répond tout de suite mais la replica la voit en retard. Attendre la replica coûte un aller-retour entier. Et une écriture confirmée disparaît si la primary tombe avant de l’avoir copiée.',
        needs: ['labo', 'replica', 'chaos'],
        minutes: 25,
        steps: [
          {
            text: 'Démarre le labo avec la replica Redis (profil `replica`) et Toxiproxy (profil `chaos`).',
            code: 'cd lab\ndocker compose --profile replica --profile chaos up -d --build --wait',
          },
          {
            text: 'Crée l’« océan » : un proxy Toxiproxy entre les deux Redis, avec 100 ms de latence dans chaque sens. Puis branche la replica dessus avec `REPLICAOF`, et vérifie que le lien est établi.',
            code: 'curl -s -X POST "localhost:8474/proxies" -d \'{"name":"ocean","listen":"0.0.0.0:16379","upstream":"cache:6379"}\'\ncurl -s -X POST "localhost:8474/proxies/ocean/toxics" -d \'{"type":"latency","stream":"downstream","attributes":{"latency":100}}\'\ncurl -s -X POST "localhost:8474/proxies/ocean/toxics" -d \'{"type":"latency","stream":"upstream","attributes":{"latency":100}}\'\ndocker compose exec cache-replica redis-cli REPLICAOF toxiproxy 16379\nsleep 3; docker compose exec cache-replica redis-cli INFO replication | grep master_link_status',
          },
          {
            text: 'Écris sur la primary, lis tout de suite sur la replica, puis relis une seconde plus tard. Redis réplique en asynchrone : il confirme sans attendre la copie.',
            code: `docker compose exec cache sh -c 'redis-cli SET note v1; redis-cli -h cache-replica GET note; sleep 1; redis-cli -h cache-replica GET note'`,
          },
          {
            text: 'Compare une écriture seule et une écriture suivie de `WAIT 1 5000`, qui attend qu’une replica confirme avoir reçu la copie (5 s au plus) : c’est le prix d’une réplication synchrone.',
            code: `docker compose exec cache sh -c 'time redis-cli SET note v2'\ndocker compose exec cache sh -c 'printf "SET note v3\\nWAIT 1 5000\\n" | time redis-cli'`,
          },
          {
            text: 'La région de la primary va tomber. Coupe d’abord l’océan : la replica ne reçoit plus rien. Écris un panier, que Redis confirme. Puis arrête la primary et promeus la replica avec `REPLICAOF NO ONE`, comme lors d’un failover.',
            code: 'curl -s -X POST "localhost:8474/proxies/ocean" -d \'{"enabled":false}\'\ndocker compose exec cache redis-cli SET panier:alice 3\ndocker compose stop cache\ndocker compose exec cache-replica redis-cli REPLICAOF NO ONE\ndocker compose exec cache-replica redis-cli GET panier:alice',
          },
          {
            text: 'Remets le labo en état : la primary revient, et la replica redémarre avec sa configuration d’origine.',
            code: 'docker compose up -d --wait\ndocker compose restart cache-replica',
          },
        ],
        check: [
          'Étape 2 : `master_link_status:up`.',
          'Étape 3 : `OK`, puis `(nil)` (la replica n’a pas encore la valeur), puis `"v1"` une seconde plus tard : c’est le replication lag.',
          'Étape 4 : l’écriture seule prend environ `0m 0.00s` ; avec `WAIT`, environ `0m 0.20s`, un aller-retour complet par l’océan, et `WAIT` répond `(integer) 1` (une replica a confirmé).',
          'Étape 5 : Redis a répondu `OK` au `SET`, mais la replica promue ne connaît pas `panier:alice` (`(nil)`) : une écriture confirmée est perdue. C’est le RPO de la réplication asynchrone.',
        ],
        more: [
          'Refais l’étape 5 en écrivant avec `printf "SET panier:bob 1\\nWAIT 1 2000\\n"` : que répond `WAIT` quand l’océan est coupé, et que devrait faire une application qui exige une copie avant de confirmer ?',
          'Mets 20 ms de latence au lieu de 100, comme entre deux régions proches, et mesure à nouveau le coût de `WAIT`.',
        ],
      },
    },
  ],
}

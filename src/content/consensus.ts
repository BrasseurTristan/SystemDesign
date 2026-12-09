import { Laptop } from 'lucide-react'
import type { Lesson } from '../lesson/types'
import type { PacketSpec } from '../iso/types'
import { MEMBERS, election, electionNodes } from './sims/election'

const edges = election.edges({ placed: {}, settings: {} })
const group = (n: number) => ['client', 'net', 'e-client', 'l-client', ...MEMBERS.slice(0, n).flatMap((m) => [m, `e-${m}`])]
const three = group(3)
const all = group(5)

const write = (leader: string, followers: string[], delay: number): PacketSpec[] => [
  { path: ['client', 'net', leader], kind: 'req', delay, dur: 1 },
  ...followers.map((f) => ({ path: [leader, 'net', f], kind: 'hs' as const, delay: delay + 1, dur: 1 })),
  { path: [leader, 'net', 'client'], kind: 'res', delay: delay + 2.1, dur: 1 },
]
const vote = (from: string, to: string, delay: number): PacketSpec => ({ path: [from, 'net', to], kind: 'hs', delay, dur: 1 })

export const consensus: Lesson = {
  id: 'consensus',
  chapter: 'Databases',
  chapterIndex: 3,
  title: 'Consensus et leader election',
  summary: 'Comment plusieurs machines se mettent d’accord sur un seul leader, même quand le réseau ou les machines lâchent.',
  minutes: 15,
  level: 'Avancé',
  scene: { nodes: electionNodes, edges, labels: [{ id: 'l-client', node: 'client', text: 'services', icon: Laptop, dy: 88 }] },
  objectives: [
    { text: 'Le danger du double leader', atStep: 2 },
    { text: 'Quorum majoritaire et 2f + 1', atStep: 3 },
    { text: 'Raft : leader election et log', atStep: 5 },
    { text: 'Fencing tokens, et ne pas le coder soi-même', atStep: 7 },
  ],
  steps: [
    {
      short: 'Un leader',
      title: 'Un seul nœud décide',
      badge: 'CONCEPT',
      body: [
        'Pour garder la configuration, les verrous ou l’ordre des écritures, le plus simple est qu’**un seul nœud décide** : le **leader** (meneur). Il reçoit les écritures et les recopie aux **followers** (suiveurs).',
        'Mais s’il tombe, qui le remplace ? Et comment tout le monde le sait-il ?',
      ],
      show: three,
      states: { n1: { badge: 'leader', status: 'ok' } },
      packets: write('n1', ['n2', 'n3'], 0),
    },
    {
      short: 'Double leader',
      title: 'Le piège du double leader',
      badge: 'PROBLÈME',
      body: [
        'Idée naïve : « si je n’entends plus le leader depuis 3 secondes, je prends sa place ». Mais un nœud ne peut pas distinguer un leader **mort** d’un leader **injoignable**.',
        'Une **network partition** (coupure réseau) sépare le groupe en deux : chaque côté croit l’autre mort et élit son leader. Deux leaders acceptent des écritures contradictoires : c’est le **split brain**.',
      ],
      show: three,
      states: { n1: { badge: 'leader ?!', status: 'hot' }, n2: { badge: 'isolé', status: 'warn' }, n3: { badge: 'leader ?!', status: 'hot' } },
      packets: [
        { path: ['client', 'net', 'n1'], kind: 'req', delay: 0, dur: 1 },
        { path: ['client', 'net', 'n3'], kind: 'req', delay: 0.3, dur: 1 },
        { path: ['n1', 'net', 'n3'], kind: 'err', delay: 1.2, dur: 1, stopAt: 0.45 },
      ],
    },
    {
      short: 'Quorum',
      title: 'La majorité : un seul gagnant possible',
      badge: 'À RETENIR',
      body: [
        'Règle : pour devenir leader, et pour valider une écriture, il faut l’accord d’une **majorité** du groupe. Deux majorités ont toujours **au moins un nœud en commun** : il ne peut pas y avoir deux leaders en même temps.',
        'Le côté minoritaire d’une coupure s’arrête simplement. Avec **2f + 1** nœuds, on survit à **f** pannes : 3 nœuds en tolèrent 1, 5 en tolèrent 2. Un nombre pair n’apporte rien (4 en tolèrent toujours 1).',
      ],
      show: all,
      states: { n1: { badge: 'isolé', status: 'warn' }, n2: { badge: 'isolé', status: 'warn' }, n3: { badge: 'leader', status: 'ok' } },
      packets: write('n3', ['n4', 'n5'], 0),
      metrics: [
        { label: '3 nœuds', value: 1, unit: 'panne', tone: 'warn' },
        { label: '5 nœuds', value: 2, unit: 'pannes', tone: 'success' },
      ],
    },
    {
      short: 'Élection',
      title: 'Raft : la leader election',
      badge: 'CONCEPT',
      body: [
        '**Raft** est un algorithme de consensus conçu pour être facile à comprendre, qui gère la **leader election** (élection du meneur). Le temps est découpé en **terms** (mandats) numérotés. Le leader envoie des **heartbeats** (battements de cœur) ; un follower qui n’en reçoit plus pendant un **timeout** (délai) **tiré au hasard** se déclare **candidate** (candidat) pour le term suivant.',
        'Il demande les votes ; chaque nœud vote **une seule fois par term**. Avec la majorité, il devient leader. Le hasard des timeouts évite que tout le monde se présente en même temps.',
      ],
      show: all,
      states: { n1: { status: 'down' }, n3: { badge: 'candidate · term 8', status: 'warn' } },
      packets: [vote('n3', 'n2', 0), vote('n3', 'n4', 0), vote('n3', 'n5', 0), vote('n2', 'n3', 1.1), vote('n4', 'n3', 1.1), vote('n5', 'n3', 1.1)],
    },
    {
      short: 'Log',
      title: 'Raft : le replicated log',
      badge: 'CONCEPT',
      body: [
        'Chaque écriture est ajoutée au **log** (journal) du leader, puis envoyée aux followers : c’est le **replicated log** (journal répliqué). Le **commit** (validation) a lieu dès qu’une majorité l’a enregistrée, et seulement alors le client reçoit sa réponse.',
        'Un candidate dont le log est en retard ne reçoit pas les votes : le nouveau leader a forcément toutes les écritures validées. Rien de confirmé n’est perdu.',
      ],
      show: all,
      states: { n1: { status: 'down' }, n3: { badge: 'leader · term 8', status: 'ok' } },
      packets: write('n3', ['n2', 'n4', 'n5'], 0),
    },
    {
      short: 'Zombie',
      title: 'Le vieux leader qui revient',
      badge: 'ASTUCE',
      body: [
        'Un ancien leader, figé par une longue pause (**garbage collector**, ou ramasse-miettes ; machine virtuelle suspendue), se réveille et croit encore commander. Il envoie une écriture au stockage.',
        'Parade : chaque term donne un **fencing token** (jeton de clôture) croissant. Le stockage refuse toute écriture portant un token plus ancien que le dernier vu.',
      ],
      show: all,
      states: { n1: { badge: 'term 7 : refusé', status: 'hot' }, n3: { badge: 'term 8', status: 'ok' } },
      packets: [{ path: ['n1', 'net', 'n4'], kind: 'err', delay: 0, dur: 1.2 }, ...write('n3', ['n2', 'n4', 'n5'], 0.8)],
    },
    {
      short: 'Outils',
      title: 'Ne pas le coder soi-même',
      badge: 'À RETENIR',
      body: [
        'Le consensus est notoirement difficile à implémenter correctement. On utilise **etcd** (Raft, au cœur de Kubernetes), **ZooKeeper** (ZAB) ou **Consul** (Raft), et Kafka embarque son propre Raft (KRaft), seul mode possible depuis la version 4.0.',
        'Chaque écriture coûte un aller-retour vers une majorité : on garde le groupe petit (3 ou 5 ; etcd déconseille d’aller au-delà de 7) et on y met des **métadonnées** (qui est leader, configuration, verrous), pas le gros des données métier.',
      ],
      show: all,
      packets: write('n1', ['n2', 'n3', 'n4', 'n5'], 0),
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Une question de dimensionnement.'],
      show: all,
      quiz: {
        question: 'Un cluster etcd doit continuer à fonctionner si **deux** nœuds tombent en même temps. Combien de nœuds au minimum ?',
        choices: ['2', '3', '4', '5'],
        answer: 3,
        explanation: 'Il faut 2f + 1 nœuds pour tolérer f pannes : 5 nœuds gardent une majorité de 3 après deux pannes. Avec 4, la majorité est 3 aussi, mais il n’en reste que 2.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : un leader, pas deux',
      badge: 'EXERCICE',
      body: [],
      sandbox: election,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['L’essentiel sur le consensus.'],
      cheatsheet: {
        title: 'Consensus et leader election',
        sections: [
          {
            heading: 'Le risque',
            items: ['Mort ou injoignable : impossible à distinguer.', '**Split brain** : deux **leaders** (meneurs), écritures contradictoires.'],
          },
          {
            heading: 'Quorum',
            items: ['Majorité pour élire et pour valider.', '**2f + 1** nœuds tolèrent **f** pannes.', 'Le côté minoritaire s’arrête.'],
          },
          {
            heading: 'Raft',
            items: [
              '**Terms** (mandats), **timeouts** (délais) aléatoires, un vote par term.',
              '**Replicated log** (journal répliqué), commit à la majorité.',
              'Seul un **candidate** (candidat) à jour peut gagner.',
            ],
          },
          {
            heading: 'En pratique',
            items: ['**Fencing tokens** (jetons de clôture) contre les anciens leaders.', 'etcd, ZooKeeper, Consul.', 'Groupe de 3 ou 5, pour des métadonnées.'],
          },
        ],
        questions: [
          {
            q: 'Comment évites-tu deux leaders après une **network partition** (coupure réseau) ?',
            a: 'J’exige une majorité pour élire et pour valider chaque écriture : deux majorités se recoupent, donc un seul côté peut avancer. J’ajoute des fencing tokens pour qu’un ancien leader réveillé soit refusé par le stockage.',
          },
          {
            q: 'Pourquoi 3 ou 5 nœuds, et pas 4 ou 10 ?',
            a: 'Un nombre pair n’augmente pas la tolérance (4 tolère 1 panne comme 3) et ajoute un nœud à attendre. Au-delà de 5, chaque écriture doit attendre plus de réponses : la latence augmente pour un gain de tolérance rarement utile.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : un cluster etcd de 3 nœuds',
      badge: 'PRATIQUE',
      body: ['Tu lances trois nœuds etcd, qui s’accordent avec Raft, puis tu en arrêtes un, puis deux, pour voir la leader election et le quorum à l’œuvre.'],
      practice: {
        goal: 'Tu vois un leader élu, puis, quand il tombe, un nouveau leader élu en quelques secondes avec un term plus grand. Avec deux nœuds sur trois arrêtés, tu vois le dernier refuser les écritures : sans majorité, rien n’avance.',
        needs: ['etcd'],
        minutes: 20,
        steps: [
          {
            text: 'Pas besoin du labo, seulement de Docker. Crée un réseau et lance trois nœuds etcd avec l’image officielle du projet ; chacun connaît les deux autres.',
            code: 'docker network create raft\nfor i in 1 2 3; do docker run -d --name etcd$i --network raft gcr.io/etcd-development/etcd:v3.6.4 etcd --name etcd$i --initial-advertise-peer-urls http://etcd$i:2380 --listen-peer-urls http://0.0.0.0:2380 --advertise-client-urls http://etcd$i:2379 --listen-client-urls http://0.0.0.0:2379 --initial-cluster etcd1=http://etcd1:2380,etcd2=http://etcd2:2380,etcd3=http://etcd3:2380; done',
          },
          {
            text: 'Crée un raccourci `etcdctl` : le client tourne dans un conteneur jetable et parle aux trois nœuds. Regarde l’état du cluster (colonnes `IS LEADER` et `RAFT TERM`), puis écris une donnée de configuration.',
            code: 'alias etcdctl="docker run --rm --network raft gcr.io/etcd-development/etcd:v3.6.4 etcdctl --endpoints=etcd1:2379,etcd2:2379,etcd3:2379"\netcdctl endpoint status -w table\netcdctl put config/db-primaire db-1',
          },
          {
            text: 'Arrête le nœud leader (remplace `etcd1` par le numéro du tien), attends 3 s et relis l’état. Les messages d’erreur sur le nœud arrêté sont normaux. Puis écris.',
            code: 'docker stop etcd1\nsleep 3\netcdctl endpoint status -w table\netcdctl put config/db-primaire db-2',
          },
          {
            text: 'Arrête un deuxième nœud, ici `etcd2` (prends l’autre si c’est lui que tu as déjà arrêté). Il n’en reste qu’un sur trois : plus de majorité. Essaie d’écrire, de lire normalement, puis de lire en mode `serializable`, qui répond avec la copie locale du nœud sans consulter la majorité.',
            code: 'docker stop etcd2\netcdctl put config/db-primaire db-3\netcdctl get config/db-primaire\netcdctl get --consistency=s config/db-primaire',
          },
          {
            text: 'Redémarre un des nœuds arrêtés (adapte le numéro) : deux sur trois, la majorité revient.',
            code: 'docker start etcd1\nsleep 3\netcdctl put config/db-primaire db-3\netcdctl endpoint status -w table',
          },
          { text: 'Fais le ménage.', code: 'docker rm -f etcd1 etcd2 etcd3\ndocker network rm raft\nunalias etcdctl' },
        ],
        check: [
          'Au départ, un seul nœud a `IS LEADER` à `true`, et les trois ont le même `RAFT TERM`.',
          'Leader arrêté : quelques secondes plus tard, un autre nœud est `true` et le `RAFT TERM` a augmenté. Le `put` répond toujours `OK`.',
          'Un seul nœud restant : le `put` et la lecture normale échouent au bout de 5 s environ avec `context deadline exceeded`. Seul `--consistency=s` rend une valeur : la dernière connue du nœud, qui pourrait être périmée.',
          'Après le redémarrage, un leader est de nouveau élu, avec un `RAFT TERM` encore plus grand, et le `put` répond `OK`.',
        ],
        more: [
          'Relance le cluster avec 5 nœuds et vérifie qu’il survit à deux arrêts, mais pas à trois.',
          '`etcdctl elect` construit une leader election pour tes propres services au-dessus de Raft : lance `etcdctl elect chef serveur-a` dans un terminal, `etcdctl elect chef serveur-b` dans un autre, puis arrête le premier avec Ctrl+C.',
        ],
      },
    },
  ],
}

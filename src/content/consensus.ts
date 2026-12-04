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
  chapter: 'Systèmes distribués',
  chapterIndex: 5,
  title: 'Consensus et élection de meneur',
  summary: 'Comment plusieurs machines se mettent d’accord sur un seul meneur, même quand le réseau ou les machines lâchent.',
  minutes: 15,
  level: 'Avancé',
  scene: { nodes: electionNodes, edges, labels: [{ id: 'l-client', node: 'client', text: 'services', icon: Laptop, dy: 88 }] },
  objectives: [
    { text: 'Le danger du double meneur', atStep: 2 },
    { text: 'Quorum majoritaire et 2f + 1', atStep: 3 },
    { text: 'Raft : élection et journal', atStep: 5 },
    { text: 'Jetons de clôture, et ne pas le coder soi-même', atStep: 7 },
  ],
  steps: [
    {
      short: 'Un meneur',
      title: 'Un seul nœud décide',
      badge: 'CONCEPT',
      body: [
        'Pour garder la configuration, les verrous ou l’ordre des écritures, le plus simple est qu’**un seul nœud décide** : le **meneur**. Il reçoit les écritures et les recopie aux **suiveurs**.',
        'Mais s’il tombe, qui le remplace ? Et comment tout le monde le sait-il ?',
      ],
      show: three,
      states: { n1: { badge: 'meneur', status: 'ok' } },
      packets: write('n1', ['n2', 'n3'], 0),
    },
    {
      short: 'Double meneur',
      title: 'Le piège du double meneur',
      badge: 'PROBLÈME',
      body: [
        'Idée naïve : « si je n’entends plus le meneur depuis 3 secondes, je prends sa place ». Mais un nœud ne peut pas distinguer un meneur **mort** d’un meneur **injoignable**.',
        'Une coupure réseau sépare le groupe en deux : chaque côté croit l’autre mort et élit son meneur. Deux meneurs acceptent des écritures contradictoires : c’est le **split brain**.',
      ],
      show: three,
      states: { n1: { badge: 'meneur ?!', status: 'hot' }, n2: { badge: 'isolé', status: 'warn' }, n3: { badge: 'meneur ?!', status: 'hot' } },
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
        'Règle : pour devenir meneur, et pour valider une écriture, il faut l’accord d’une **majorité** du groupe. Deux majorités ont toujours **au moins un nœud en commun** : il ne peut pas y avoir deux meneurs en même temps.',
        'Le côté minoritaire d’une coupure s’arrête simplement. Avec **2f + 1** nœuds, on survit à **f** pannes : 3 nœuds en tolèrent 1, 5 en tolèrent 2. Un nombre pair n’apporte rien (4 en tolèrent toujours 1).',
      ],
      show: all,
      states: { n1: { badge: 'isolé', status: 'warn' }, n2: { badge: 'isolé', status: 'warn' }, n3: { badge: 'meneur', status: 'ok' } },
      packets: write('n3', ['n4', 'n5'], 0),
      metrics: [
        { label: '3 nœuds', value: 1, unit: 'panne', tone: 'warn' },
        { label: '5 nœuds', value: 2, unit: 'pannes', tone: 'success' },
      ],
    },
    {
      short: 'Élection',
      title: 'Raft : l’élection',
      badge: 'CONCEPT',
      body: [
        '**Raft** est un algorithme de consensus conçu pour être facile à comprendre. Le temps est découpé en **mandats** numérotés. Le meneur envoie des battements de cœur ; un suiveur qui n’en reçoit plus pendant un délai **tiré au hasard** se déclare **candidat** pour le mandat suivant.',
        'Il demande les votes ; chaque nœud vote **une seule fois par mandat**. Avec la majorité, il devient meneur. Le hasard des délais évite que tout le monde se présente en même temps.',
      ],
      show: all,
      states: { n1: { status: 'down' }, n3: { badge: 'candidat · mandat 8', status: 'warn' } },
      packets: [vote('n3', 'n2', 0), vote('n3', 'n4', 0), vote('n3', 'n5', 0), vote('n2', 'n3', 1.1), vote('n4', 'n3', 1.1), vote('n5', 'n3', 1.1)],
    },
    {
      short: 'Journal',
      title: 'Raft : le journal répliqué',
      badge: 'CONCEPT',
      body: [
        'Chaque écriture est ajoutée au **journal** du meneur, puis envoyée aux suiveurs. Elle est **validée** (commit) dès qu’une majorité l’a enregistrée, et seulement alors le client reçoit sa réponse.',
        'Un candidat dont le journal est en retard ne reçoit pas les votes : le nouveau meneur a forcément toutes les écritures validées. Rien de confirmé n’est perdu.',
      ],
      show: all,
      states: { n1: { status: 'down' }, n3: { badge: 'meneur · mandat 8', status: 'ok' } },
      packets: write('n3', ['n2', 'n4', 'n5'], 0),
    },
    {
      short: 'Zombie',
      title: 'Le vieux meneur qui revient',
      badge: 'ASTUCE',
      body: [
        'Un ancien meneur, figé par une longue pause (ramasse-miettes, machine virtuelle suspendue), se réveille et croit encore commander. Il envoie une écriture au stockage.',
        'Parade : chaque mandat donne un **jeton de clôture** croissant (fencing token). Le stockage refuse toute écriture portant un jeton plus ancien que le dernier vu.',
      ],
      show: all,
      states: { n1: { badge: 'mandat 7 : refusé', status: 'hot' }, n3: { badge: 'mandat 8', status: 'ok' } },
      packets: [{ path: ['n1', 'net', 'n4'], kind: 'err', delay: 0, dur: 1.2 }, ...write('n3', ['n2', 'n4', 'n5'], 0.8)],
    },
    {
      short: 'Outils',
      title: 'Ne pas le coder soi-même',
      badge: 'À RETENIR',
      body: [
        'Le consensus est notoirement difficile à implémenter correctement. On utilise **etcd** (Raft, au cœur de Kubernetes), **ZooKeeper** (ZAB) ou **Consul** (Raft), et Kafka embarque son propre Raft (KRaft), seul mode possible depuis la version 4.0.',
        'Chaque écriture coûte un aller-retour vers une majorité : on garde le groupe petit (3 ou 5 ; etcd déconseille d’aller au-delà de 7) et on y met des **métadonnées** (qui est meneur, configuration, verrous), pas le gros des données métier.',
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
      title: 'Construis-le : un meneur, pas deux',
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
        title: 'Consensus et élection',
        sections: [
          {
            heading: 'Le risque',
            items: ['Mort ou injoignable : impossible à distinguer.', '**Split brain** : deux meneurs, écritures contradictoires.'],
          },
          {
            heading: 'Quorum',
            items: ['Majorité pour élire et pour valider.', '**2f + 1** nœuds tolèrent **f** pannes.', 'Le côté minoritaire s’arrête.'],
          },
          {
            heading: 'Raft',
            items: [
              'Mandats, délais aléatoires, un vote par mandat.',
              'Journal répliqué, commit à la majorité.',
              'Seul un candidat à jour peut gagner.',
            ],
          },
          {
            heading: 'En pratique',
            items: ['**Jetons de clôture** contre les anciens meneurs.', 'etcd, ZooKeeper, Consul.', 'Groupe de 3 ou 5, pour des métadonnées.'],
          },
        ],
        questions: [
          {
            q: 'Comment évites-tu deux meneurs après une coupure réseau ?',
            a: 'J’exige une majorité pour élire et pour valider chaque écriture : deux majorités se recoupent, donc un seul côté peut avancer. J’ajoute des jetons de clôture pour qu’un ancien meneur réveillé soit refusé par le stockage.',
          },
          {
            q: 'Pourquoi 3 ou 5 nœuds, et pas 4 ou 10 ?',
            a: 'Un nombre pair n’augmente pas la tolérance (4 tolère 1 panne comme 3) et ajoute un nœud à attendre. Au-delà de 5, chaque écriture doit attendre plus de réponses : la latence augmente pour un gain de tolérance rarement utile.',
          },
        ],
      },
    },
  ],
}

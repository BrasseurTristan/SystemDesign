import type { PacketSpec } from '../iso/types'
import type { Lesson } from '../lesson/types'
import { CONSUMERS, logNodes, logSim } from './sims/logSim'

const edges = logSim.edges({ placed: {}, settings: {} })
const one = ['shop', 'log', 'c1', 'e-shop', 'e-c1']
const all = ['shop', 'log', ...CONSUMERS, 'e-shop', ...CONSUMERS.map((c) => `e-${c}`)]

const write = (delay: number, kind: PacketSpec['kind'] = 'req'): PacketSpec => ({ path: ['shop', 'log'], kind, delay, dur: 0.8 })
const read = (c: string, delay: number, kind: PacketSpec['kind'] = 'hs'): PacketSpec => ({ path: ['log', c], kind, delay, dur: 1.2 })

export const eventLog: Lesson = {
  id: 'event-log',
  chapter: 'Traitement de données',
  chapterIndex: 10,
  title: 'Le journal d’événements',
  summary: 'Un journal partagé où chaque service écrit ce qui s’est passé, et où chacun relit à son rythme : le cœur de Kafka.',
  minutes: 14,
  level: 'Avancé',
  scene: { nodes: logNodes, edges, labels: [] },
  objectives: [
    { text: 'File ou journal', atStep: 2 },
    { text: 'Partitions et clé de partition', atStep: 4 },
    { text: 'Groupes de consommateurs', atStep: 5 },
    { text: 'Positions et rejeu', atStep: 7 },
  ],
  steps: [
    {
      short: 'Événements',
      title: 'Raconter ce qui s’est passé',
      badge: 'CONCEPT',
      body: [
        'Une commande est créée, payée, expédiée. Le stock, la facturation, les e-mails, l’analyse et la détection de fraude veulent tous le savoir.',
        'Plutôt que d’appeler chacun, le service des commandes publie des **événements** (`commande 812 payée`) dans un **journal**. Chacun les lit de son côté, sans que le producteur sache qui écoute.',
      ],
      show: one,
      packets: [write(0), read('c1', 0.8), write(0.6), read('c1', 1.4)],
    },
    {
      short: 'Journal',
      title: 'Une file ou un journal ?',
      badge: 'À RETENIR',
      body: [
        'Dans une **file** classique, un message lu et acquitté **disparaît**. Dans un **journal** (Kafka, Kinesis), les événements sont **ajoutés à la fin** et **restent**, lus ou non, pendant la durée de rétention (7 jours par défaut dans Kafka, voire sans limite ; 24 h par défaut dans Kinesis).',
        'Chaque lecteur retient sa **position** (offset) : il peut lire en retard, relire depuis le début, et un nouveau service peut rejouer tout l’historique.',
      ],
      show: one,
      labels: [{ id: 'l-offsets', node: 'log', text: '… 4810 · 4811 · 4812 ← le consommateur est à 4811', tone: 'code', dx: 0, dy: -105 }],
      packets: [write(0), write(0.4), read('c1', 0.8)],
    },
    {
      short: 'Débit',
      title: 'Un journal ne suffit plus',
      badge: 'PROBLÈME',
      body: [
        '10 000 événements par seconde arrivent ; un consommateur en traite 2 500. Le **retard** (lag) grimpe de 7 500 par seconde.',
        'Lancer d’autres consommateurs sur le même journal ? Ils liraient les mêmes événements, ou se marcheraient dessus. Il faut découper le journal.',
      ],
      show: one,
      states: { c1: { status: 'hot', badge: '120 k en retard', load: 1.2 } },
      packets: [write(0), write(0.2), write(0.4), write(0.6), read('c1', 0.8)],
    },
    {
      short: 'Partitions',
      title: 'Les partitions',
      badge: 'À RETENIR',
      body: [
        'Un sujet (topic) est découpé en **partitions** : plusieurs journaux indépendants, répartis sur plusieurs machines. Le producteur choisit la partition grâce à une **clé** : `hachage(clé) mod 12` (Kafka utilise le hachage murmur2).',
        'L’**ordre n’est garanti que dans une partition**. Avec la clé `commande_id`, tous les événements d’une commande tombent dans la même partition et restent dans l’ordre ; sans clé, « payée » peut être traitée avant « créée ».',
      ],
      show: all,
      labels: [{ id: 'l-key', node: 'shop', text: 'clé = commande 812 → partition 7', tone: 'code', dx: 0, dy: -105 }],
      states: { log: { badge: '12 partitions', status: 'ok' } },
      packets: [write(0), read('c1', 0.8), write(0.3), read('c2', 1.1), write(0.6), read('c3', 1.4)],
    },
    {
      short: 'Groupes',
      title: 'Les groupes de consommateurs',
      badge: 'CONCEPT',
      body: [
        'Les consommateurs d’un même **groupe** se partagent les partitions : chacune est lue par **un seul** membre du groupe. 12 partitions, 3 consommateurs : 4 chacun. Un consommateur tombe ? Ses partitions sont **réattribuées** aux autres.',
        'Conséquence : on ne peut pas avoir plus de lecteurs utiles que de partitions. On en prévoit donc assez dès le départ. Un autre groupe (la facturation) relit tout de son côté, avec ses propres positions. (Kafka 4 ajoute des « groupes de partage » qui lèvent cette limite, au prix de l’ordre.)',
      ],
      show: all,
      states: { c1: { badge: 'partitions 0 à 3', status: 'ok' }, c2: { badge: 'partitions 4 à 7', status: 'ok' }, c3: { badge: 'partitions 8 à 11', status: 'ok' } },
      packets: CONSUMERS.flatMap((c, i) => [write(i * 0.3), read(c, 0.8 + i * 0.3)]),
    },
    {
      short: 'Position',
      title: 'Quand enregistrer sa position ?',
      badge: 'PROBLÈME',
      body: [
        'Le consommateur enregistre sa position (commit d’offset). **Avant** de traiter : s’il plante au milieu, il repart après des événements jamais traités, **perdus**. **Après** : s’il plante, il retraite quelques événements, **en double**.',
        'On choisit presque toujours « après », avec un traitement **idempotent** : une clé d’événement pour ignorer ce qui est déjà fait.',
      ],
      show: all,
      states: { c2: { status: 'down', badge: 'redémarre' } },
      packets: [write(0), read('c1', 0.8), read('c2', 1, 'err'), read('c3', 1.2)],
    },
    {
      short: 'Rejouer',
      title: 'Rejouer l’historique',
      badge: 'ASTUCE',
      body: [
        'Un bug dans le calcul des points de fidélité ? On corrige, on **remet la position à hier** et on relit : les points sont recalculés. Un nouveau service de recommandations ? Il lit tout depuis le début.',
        'Le journal devient la **source de vérité** des événements ; les bases des services n’en sont que des vues. C’est l’idée derrière l’event sourcing et la capture de changements (CDC).',
      ],
      show: all,
      packets: [read('c1', 0), read('c1', 0.3), read('c1', 0.6), read('c2', 0.2), read('c3', 0.4)],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Une question de dimensionnement.'],
      show: all,
      quiz: {
        question: 'Un sujet a **6 partitions**. Tu lances **10 consommateurs** dans le même groupe. Combien travaillent ?',
        choices: ['10', '6 : les 4 autres attendent sans rien lire', '1 seul', '60'],
        answer: 1,
        explanation:
          'Une partition n’est lue que par un membre du groupe à la fois. Avec 6 partitions, 6 consommateurs travaillent et 4 restent en réserve : ils prendront le relais si l’un tombe. Pour paralléliser plus, il faut plus de partitions.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : le journal des commandes',
      badge: 'EXERCICE',
      body: [],
      sandbox: logSim,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['L’essentiel sur les journaux d’événements.'],
      cheatsheet: {
        title: 'Journal d’événements',
        sections: [
          {
            heading: 'Principe',
            items: ['Ajout à la fin, **rétention** longue.', 'Chaque lecteur garde sa **position**.', 'Rejouer, ajouter un lecteur sans toucher au producteur.'],
          },
          {
            heading: 'Partitions',
            items: ['Parallélisme = nombre de partitions.', '**Ordre par partition** seulement.', 'Clé de partition = l’entité qui doit rester ordonnée.'],
          },
          {
            heading: 'Consommateurs',
            items: ['Un groupe se partage les partitions.', 'Un groupe par usage (facturation, analyse…).', 'Position enregistrée **après** traitement, traitement idempotent.'],
          },
          {
            heading: 'File ou journal',
            items: ['**File** : tâches à faire une fois (e-mails, transcodage).', '**Journal** : faits à diffuser et relire (événements métier, CDC).'],
          },
        ],
        questions: [
          {
            q: 'Kafka ou RabbitMQ ?',
            a: 'RabbitMQ est d’abord une file (il propose aussi des « streams » en journal) : chaque message est une tâche, distribuée puis supprimée, avec du routage fin. Kafka est un journal : les événements restent, plusieurs groupes les relisent à leur rythme, avec un débit très élevé et un ordre par partition. Je prends Kafka pour diffuser des événements métier, une file pour répartir des tâches.',
          },
          {
            q: 'Comment garantir l’ordre des événements d’un utilisateur ?',
            a: 'J’utilise l’identifiant de l’utilisateur comme clé de partition : tous ses événements vont dans la même partition, lue par un seul consommateur, dans l’ordre. L’ordre global n’existe pas, mais il est rarement nécessaire.',
          },
        ],
      },
    },
  ],
}

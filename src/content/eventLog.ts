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
  chapter: 'Async & fiabilité',
  chapterIndex: 4,
  title: 'L’event log',
  summary: 'Un log partagé où chaque service écrit ce qui s’est passé, et où chacun relit à son rythme : le cœur de Kafka.',
  minutes: 14,
  level: 'Avancé',
  scene: { nodes: logNodes, edges, labels: [] },
  objectives: [
    { text: 'Message queue ou event log', atStep: 2 },
    { text: 'Partitions et partition key', atStep: 4 },
    { text: 'Consumer groups', atStep: 5 },
    { text: 'Offsets et replay', atStep: 7 },
  ],
  steps: [
    {
      short: 'Événements',
      title: 'Raconter ce qui s’est passé',
      badge: 'CONCEPT',
      body: [
        'Une commande est créée, payée, expédiée. Le stock, la facturation, les e-mails, l’analyse et la détection de fraude veulent tous le savoir.',
        'Plutôt que d’appeler chacun, le service des commandes publie des **événements** (`commande 812 payée`) dans un **event log** (journal d’événements). Chacun les lit de son côté, sans que le **producer** (producteur) sache qui écoute.',
      ],
      show: one,
      packets: [write(0), read('c1', 0.8), write(0.6), read('c1', 1.4)],
    },
    {
      short: 'Log',
      title: 'Une message queue ou un event log ?',
      badge: 'À RETENIR',
      body: [
        'Dans une **message queue** (file de messages) classique, un message lu et acquitté **disparaît**. Dans un event log (Kafka, Kinesis), les événements sont **ajoutés à la fin** et **restent**, lus ou non, pendant la durée de **retention** (rétention) : 7 jours par défaut dans Kafka, voire sans limite ; 24 h par défaut dans Kinesis.',
        'Chaque lecteur retient sa position, l’**offset** : il peut lire en retard, relire depuis le début, et un nouveau service peut rejouer tout l’historique.',
      ],
      show: one,
      labels: [{ id: 'l-offsets', node: 'log', text: '… 4810 · 4811 · 4812 ← le consumer est à 4811', tone: 'code', dx: 0, dy: -105 }],
      packets: [write(0), write(0.4), read('c1', 0.8)],
    },
    {
      short: 'Débit',
      title: 'Un log ne suffit plus',
      badge: 'PROBLÈME',
      body: [
        '10 000 événements par seconde arrivent ; un **consumer** (consommateur) en traite 2 500. Le **consumer lag** (retard) grimpe de 7 500 par seconde.',
        'Lancer d’autres consumers sur le même log ? Ils liraient les mêmes événements, ou se marcheraient dessus. Il faut découper le log.',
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
        'Un **topic** (sujet) est découpé en **partitions** : plusieurs logs indépendants, répartis sur plusieurs machines. Le producer choisit la partition grâce à une **partition key** (clé de partition) : `hachage(clé) mod 12` (Kafka utilise le **hash** (hachage) murmur2).',
        'L’**ordre n’est garanti que dans une partition**. Avec la clé `commande_id`, tous les événements d’une commande tombent dans la même partition et restent dans l’ordre ; sans clé, « payée » peut être traitée avant « créée ».',
      ],
      show: all,
      labels: [{ id: 'l-key', node: 'shop', text: 'key = commande 812 → partition 7', tone: 'code', dx: 0, dy: -105 }],
      states: { log: { badge: '12 partitions', status: 'ok' } },
      packets: [write(0), read('c1', 0.8), write(0.3), read('c2', 1.1), write(0.6), read('c3', 1.4)],
    },
    {
      short: 'Groupes',
      title: 'Les consumer groups',
      badge: 'CONCEPT',
      body: [
        'Les consumers d’un même **consumer group** (groupe de consommateurs) se partagent les partitions : chacune est lue par **un seul** membre du groupe. 12 partitions, 3 consumers : 4 chacun. Un consumer tombe ? Ses partitions sont **réattribuées** aux autres : c’est le **rebalancing** (rééquilibrage).',
        'Conséquence : on ne peut pas avoir plus de lecteurs utiles que de partitions. On en prévoit donc assez dès le départ. Un autre groupe (la facturation) relit tout de son côté, avec ses propres offsets. (Kafka 4 ajoute des **share groups** (groupes de partage) qui lèvent cette limite, au prix de l’ordre.)',
      ],
      show: all,
      states: { c1: { badge: 'partitions 0 à 3', status: 'ok' }, c2: { badge: 'partitions 4 à 7', status: 'ok' }, c3: { badge: 'partitions 8 à 11', status: 'ok' } },
      packets: CONSUMERS.flatMap((c, i) => [write(i * 0.3), read(c, 0.8 + i * 0.3)]),
    },
    {
      short: 'Position',
      title: 'Quand enregistrer son offset ?',
      badge: 'PROBLÈME',
      body: [
        'Le consumer enregistre sa position : c’est l’**offset commit** (validation de l’offset). **Avant** de traiter : s’il plante au milieu, il repart après des événements jamais traités, **perdus**. **Après** : s’il plante, il retraite quelques événements, **en double**.',
        'On choisit presque toujours « après » (**at-least-once**, au moins une fois), avec un traitement **idempotent** : une clé d’événement pour ignorer ce qui est déjà fait. C’est l’**idempotency** (idempotence).',
      ],
      show: all,
      states: { c2: { status: 'down', badge: 'redémarre' } },
      packets: [write(0), read('c1', 0.8), read('c2', 1, 'err'), read('c3', 1.2)],
    },
    {
      short: 'Replay',
      title: 'Le replay de l’historique',
      badge: 'ASTUCE',
      body: [
        'Un bug dans le calcul des points de fidélité ? On corrige, on **remet l’offset à hier** et on relit : c’est le **replay** (rejeu), et les points sont recalculés. Un nouveau service de recommandations ? Il lit tout depuis le début.',
        'Le log devient la **source of truth** (source de vérité) des événements ; les bases des services n’en sont que des vues. C’est l’idée derrière l’event sourcing et le **change data capture** (CDC, capture de changements).',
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
        question: 'Un topic a **6 partitions**. Tu lances **10 consumers** dans le même consumer group. Combien travaillent ?',
        choices: ['10', '6 : les 4 autres attendent sans rien lire', '1 seul', '60'],
        answer: 1,
        explanation:
          'Une partition n’est lue que par un membre du groupe à la fois. Avec 6 partitions, 6 consumers travaillent et 4 restent en réserve : ils prendront le relais si l’un tombe. Pour paralléliser plus, il faut plus de partitions.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : l’event log des commandes',
      badge: 'EXERCICE',
      body: [],
      sandbox: logSim,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['L’essentiel sur les event logs.'],
      cheatsheet: {
        title: 'Event log (journal d’événements)',
        sections: [
          {
            heading: 'Principe',
            items: ['Ajout à la fin, **retention** (rétention) longue.', 'Chaque lecteur garde son **offset** (position).', '**Replay** (rejeu), ajouter un lecteur sans toucher au **producer** (producteur).'],
          },
          {
            heading: 'Partitions',
            items: ['Parallélisme = nombre de partitions.', '**Ordre par partition** seulement.', '**Partition key** (clé de partition) = l’entité qui doit rester ordonnée.'],
          },
          {
            heading: 'Consumers',
            items: ['Un **consumer group** (groupe de consommateurs) se partage les partitions.', 'Un groupe par usage (facturation, analyse…).', 'Offset enregistré **après** traitement (at-least-once), traitement idempotent.'],
          },
          {
            heading: 'Message queue ou event log',
            items: ['**Message queue** (file de messages) : tâches à faire une fois (e-mails, transcoding).', '**Event log** : faits à diffuser et relire (événements métier, CDC).'],
          },
        ],
        questions: [
          {
            q: 'Kafka ou RabbitMQ ?',
            a: 'RabbitMQ est d’abord une message queue (il propose aussi des « streams » en log) : chaque message est une tâche, distribuée puis supprimée, avec un **routing** (routage) fin. Kafka est un event log : les événements restent, plusieurs groupes les relisent à leur rythme, avec un débit très élevé et un ordre par partition. Je prends Kafka pour diffuser des événements métier, une queue pour répartir des tâches.',
          },
          {
            q: 'Comment garantir l’ordre des événements d’un utilisateur ?',
            a: 'J’utilise l’identifiant de l’utilisateur comme partition key : tous ses événements vont dans la même partition, lue par un seul consumer, dans l’ordre. L’ordre global n’existe pas, mais il est rarement nécessaire.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : partitions, consumer groups et replay',
      badge: 'PRATIQUE',
      body: ['Tu crées un topic de 3 partitions dans Redpanda (compatible Kafka), tu y écris les événements de trois commandes, puis tu les lis à plusieurs et tu les relis depuis le début.'],
      practice: {
        goal: 'Voir chaque commande rester dans sa partition et dans l’ordre, deux consumers du même groupe se partager les partitions, et un replay relire tout l’historique.',
        needs: ['stream'],
        minutes: 20,
        steps: [
          {
            text: 'Démarre Redpanda, puis crée le topic `commandes` avec 3 partitions. Si `rpk` répond `connection refused`, attends quelques secondes : Redpanda finit de démarrer.',
            code: 'cd lab\ndocker compose --profile stream up -d --wait redpanda\ndocker compose exec redpanda rpk topic create commandes -p 3',
          },
          {
            text: 'Le producer écrit 9 événements. Sur chaque ligne, le premier mot est la partition key (l’id de commande), le reste est l’événement.',
            code: 'printf "c812 créée\\nc907 créée\\nc812 payée\\nc455 créée\\nc907 payée\\nc812 expédiée\\nc455 payée\\nc907 expédiée\\nc455 expédiée\\n" | docker compose exec -T redpanda rpk topic produce commandes -f "%k %v\\n"',
          },
          {
            text: 'Lis-les en affichant la partition et l’offset de chacun. Lance la commande deux fois : contrairement à une message queue, rien n’a disparu.',
            code: 'docker compose exec redpanda rpk topic consume commandes -n 9 -f "partition %p · offset %o · %k %v\\n"',
          },
          {
            text: 'Ouvre deux autres terminaux (dans le dossier `lab`) et lance dans chacun un consumer du consumer group `analyse`. Le premier lit l’historique ; le second attend.',
            code: 'docker compose exec redpanda rpk topic consume commandes -g analyse -f "%p/%o %k %v\\n"',
          },
          {
            text: 'Dans ton premier terminal, regarde à quel membre (colonne `MEMBER-ID`) chaque partition est attribuée, puis écris trois nouveaux événements et observe dans quel terminal ils arrivent.',
            code: 'docker compose exec redpanda rpk group describe analyse\nprintf "c812 remboursée\\nc907 annulée\\nc455 notée\\n" | docker compose exec -T redpanda rpk topic produce commandes -f "%k %v\\n"',
          },
          {
            text: 'Arrête l’un des deux consumers avec Ctrl+C et décris de nouveau le groupe : c’est le rebalancing.',
            code: 'docker compose exec redpanda rpk group describe analyse',
          },
          {
            text: 'Arrête aussi l’autre consumer (Ctrl+C) : on ne peut déplacer l’offset que d’un groupe vide. Remets l’offset du groupe au début, puis relis : c’est le replay.',
            code: 'docker compose exec redpanda rpk group seek analyse --to start\ndocker compose exec redpanda rpk topic consume commandes -g analyse -n 12 -f "%p/%o %k %v\\n"',
          },
        ],
        check: [
          'Les trois événements d’une même commande sont dans **la même partition**, aux offsets 0, 1 et 2, dans l’ordre créée → payée → expédiée.',
          'Avec deux consumers, `rpk group describe` montre **deux** `MEMBER-ID` différents : l’un a deux partitions, l’autre une. Chaque nouvel événement n’apparaît que dans **un** des deux terminaux.',
          'Après le Ctrl+C, les **3 partitions** sont attribuées au même membre.',
          'Après `seek --to start`, le groupe relit les **12** événements, l’historique complet.',
        ],
        more: [
          'Lance 4 consumers dans le même groupe pour 3 partitions : que fait le quatrième d’après `rpk group describe` ?',
          'Lis le topic avec un autre groupe, `facturation` : ses offsets dépendent-ils de ceux du groupe `analyse` ?',
        ],
      },
    },
  ],
}

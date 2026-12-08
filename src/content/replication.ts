import { Copy, Crown, Database, Laptop } from 'lucide-react'
import type { Lesson } from '../lesson/types'
import type { PacketSpec } from '../iso/types'
import { replicaLag } from './sims/replicaLag'

const single = ['app', 'leader', 'e-app-leader', 'l-app']
const replicated = [...single, 'r1', 'r2', 'e-rep-r1', 'e-rep-r2']
const reading = [...replicated, 'e-app-r1', 'e-app-r2']

const write = (delay: number, lag = 0.6): PacketSpec[] => [
  { path: ['app', 'leader'], kind: 'req', delay, dur: 0.9 },
  { path: ['leader', 'r1'], kind: 'hs', delay: delay + 0.9 + lag, dur: 1 },
  { path: ['leader', 'r2'], kind: 'hs', delay: delay + 0.9 + lag, dur: 1.1 },
]

const reads = (n: number, gap: number, start = 0): PacketSpec[] =>
  Array.from({ length: n }, (_, i) => ({
    path: ['app', i % 2 ? 'r2' : 'r1', 'app'],
    kind: 'req' as const,
    returnKind: 'res' as const,
    delay: start + i * gap,
    dur: 1.6,
  }))

export const replication: Lesson = {
  id: 'replication',
  chapter: 'Données',
  chapterIndex: 3,
  title: 'La réplication',
  summary: 'Copier la base pour lire plus et survivre aux pannes, et vivre avec le retard des copies.',
  minutes: 15,
  level: 'Intermédiaire',
  scene: {
    nodes: [
      { id: 'app', shape: 'laptop', at: [-6, 2], title: 'App' },
      { id: 'leader', shape: 'cylinder', at: [1, -4], icon: Crown, title: 'Meneur' },
      { id: 'r1', shape: 'cylinder', at: [7, 0], icon: Copy, title: 'Réplique 1' },
      { id: 'r2', shape: 'cylinder', at: [7, 5], icon: Copy, title: 'Réplique 2' },
      { id: 'solo', shape: 'cylinder', at: [1, -4], icon: Database, title: 'BDD' },
    ],
    edges: [
      { id: 'e-app-leader', from: 'app', to: 'leader', via: [[-3, 2], [-3, -4]], arrow: 'end' },
      { id: 'e-app-r1', from: 'app', to: 'r1', via: [[-3, 2], [-3, 0]], arrow: 'both' },
      { id: 'e-app-r2', from: 'app', to: 'r2', via: [[-3, 2], [-3, 5]], arrow: 'both' },
      { id: 'e-rep-r1', from: 'leader', to: 'r1', via: [[10, -4], [10, 0]], style: 'dashed', arrow: 'end' },
      { id: 'e-rep-r2', from: 'leader', to: 'r2', via: [[10, -4], [10, 5]], style: 'dashed', arrow: 'end' },
    ],
    labels: [{ id: 'l-app', node: 'app', text: 'serveurs d’application', icon: Laptop, dy: 92 }],
  },
  objectives: [
    { text: 'Meneur, suiveurs et journal de réplication', atStep: 2 },
    { text: 'Le retard de réplication et « lire ses propres écritures »', atStep: 5 },
    { text: 'Synchrone ou asynchrone', atStep: 7 },
    { text: 'Basculement, split-brain et quorum', atStep: 9 },
  ],
  steps: [
    {
      short: 'SPOF',
      title: 'Une seule base, un seul point de panne',
      badge: 'PROBLÈME',
      body: [
        'Toutes les données vivent sur **une seule machine**. Le jour où son disque lâche, ou qu’elle redémarre pour une mise à jour, **toute l’application s’arrête**.',
        'Et même quand elle va bien, elle ne peut servir qu’un nombre limité de lectures par seconde.',
      ],
      show: ['app', 'solo', 'l-app'],
      states: { solo: { status: 'down', badge: 'panne disque' } },
      packets: Array.from({ length: 3 }, (_, i) => ({ path: ['app', 'solo'], kind: 'err' as const, delay: i * 0.7, dur: 1, stopAt: 0.9 })),
    },
    {
      short: 'Meneur',
      title: 'Un meneur, des suiveurs',
      badge: 'CONCEPT',
      body: [
        'On garde des **copies complètes** de la base sur d’autres machines : les **répliques**.',
        'Une seule machine accepte les écritures : le **meneur** (leader, ou primaire). Il note chaque modification dans un **journal**, qu’il envoie aux répliques. Chacune rejoue le journal dans le même ordre et obtient les mêmes données.',
      ],
      show: replicated,
      labels: [{ id: 'l-log', node: 'leader', text: 'journal : INSERT, UPDATE…', tone: 'code', dx: 0, dy: 100 }],
      packets: [...write(0), ...write(2)],
    },
    {
      short: 'Lectures',
      title: 'Lire sur les répliques',
      badge: 'CONCEPT',
      body: [
        'La plupart des applications lisent beaucoup plus qu’elles n’écrivent. On envoie donc les **écritures au meneur** et les **lectures aux répliques**.',
        'Avec deux répliques, on double à peu près la capacité de lecture. On peut en ajouter pour lire encore plus, mais pas sans fin : chacune doit rejouer toutes les écritures, et plus il y en a, plus le retard de réplication tend à grandir.',
      ],
      show: reading,
      states: { r1: { load: 0.5 }, r2: { load: 0.5 }, leader: { load: 0.2 } },
      packets: [...write(0.4), ...reads(8, 0.35)],
      metrics: [
        { label: 'Lectures', value: 300, unit: '/s' },
        { label: 'Écritures', value: 30, unit: '/s' },
      ],
    },
    {
      short: 'Retard',
      title: 'Les répliques sont en retard',
      badge: 'CONCEPT',
      body: [
        'En général, le meneur répond « OK » **sans attendre** les répliques : c’est la réplication **asynchrone**. Les écritures restent rapides.',
        'Conséquence : pendant un court instant (en général moins d’une seconde, parfois des secondes voire des minutes sous forte charge ou en cas de souci réseau), les répliques ont **une version en retard**. C’est le **retard de réplication**.',
      ],
      show: reading,
      states: { r1: { badge: 'retard 0,5 s', status: 'warn' }, r2: { badge: 'retard 0,5 s', status: 'warn' } },
      packets: [...write(0, 1.6), ...write(2.2, 1.6)],
    },
    {
      short: 'Relire',
      title: '« J’ai modifié mon profil… et rien n’a changé »',
      badge: 'PROBLÈME',
      body: [
        'Un utilisateur change sa photo de profil. L’écriture part au meneur. La page se recharge aussitôt et **lit sur une réplique**… qui n’a pas encore reçu la modification.',
        'Il voit **l’ancienne photo**, pense que ça n’a pas marché, et recommence. Le système finira cohérent, mais l’utilisateur, lui, voit un bug.',
      ],
      show: reading,
      states: { r1: { badge: 'ancienne photo', status: 'warn' } },
      packets: [
        { path: ['app', 'leader'], kind: 'req', delay: 0, dur: 0.9 },
        { path: ['app', 'r1', 'app'], kind: 'req', returnKind: 'err', delay: 1, dur: 1.4 },
        { path: ['leader', 'r1'], kind: 'hs', delay: 2.6, dur: 1 },
      ],
    },
    {
      short: 'Solutions',
      title: 'Lire ses propres écritures',
      badge: 'ASTUCE',
      body: [
        'On ne demande pas que **tout le monde** voie la modification immédiatement : seulement **celui qui l’a faite**.',
        'Solution courante : pendant quelques secondes après une écriture, les lectures de cet utilisateur partent **au meneur**. Les autres continuent sur les répliques.',
        'Variante : retenir la position du journal de sa dernière écriture, et ne lire que sur une réplique qui l’a atteinte.',
      ],
      show: reading,
      packets: [
        { path: ['app', 'leader'], kind: 'req', delay: 0, dur: 0.9 },
        { path: ['app', 'leader', 'app'], kind: 'req', returnKind: 'hit', delay: 1, dur: 1.6 },
        { path: ['leader', 'r1'], kind: 'hs', delay: 2.4, dur: 1 },
        ...reads(3, 0.6, 1.2),
      ],
    },
    {
      short: 'Synchrone',
      title: 'Synchrone ou asynchrone ?',
      badge: 'CONCEPT',
      body: [
        'En **synchrone**, le meneur attend que les répliques confirment avant de répondre : aucune donnée perdue s’il tombe, mais chaque écriture va **à la vitesse de la réplique la plus lente** (dans cet exemple, 45 ms au lieu de 5), et une réplique en panne bloque tout.',
        'Le compromis courant, **semi-synchrone** : attendre l’accusé d’**une** réplique (MySQL attend par défaut la première qui confirme), les autres en asynchrone. On a toujours au moins deux copies à jour.',
      ],
      show: reading,
      states: { r1: { badge: 'synchrone', status: 'ok' }, r2: { badge: 'asynchrone', status: 'warn' } },
      packets: [
        { path: ['app', 'leader'], kind: 'req', delay: 0, dur: 0.9 },
        { path: ['leader', 'r1', 'leader'], kind: 'hs', delay: 0.9, dur: 1.6 },
        { path: ['leader', 'app'], kind: 'res', delay: 2.5, dur: 0.9 },
        { path: ['leader', 'r2'], kind: 'hs', delay: 2.8, dur: 1 },
      ],
      metrics: [
        { label: 'Écriture (async)', value: 5, unit: 'ms' },
        { label: 'Écriture (sync)', value: 45, unit: 'ms', tone: 'warn' },
      ],
    },
    {
      short: 'Basculement',
      title: 'Quand le meneur tombe',
      badge: 'CONCEPT',
      body: [
        'Le meneur ne répond plus. Passé un délai (par exemple 30 s), le système **promeut une réplique** (la plus à jour) comme nouveau meneur, et l’application y envoie ses écritures : c’est le **basculement** (failover).',
        'Danger : si l’ancien meneur n’était qu’isolé du réseau, il peut se croire encore meneur. Deux meneurs acceptent des écritures contradictoires : c’est le **split-brain**. On l’évite avec un vote à la majorité et en coupant l’accès de l’ancien (fencing).',
      ],
      show: [...reading],
      states: { leader: { status: 'down', badge: 'injoignable' }, r1: { badge: 'nouveau meneur', status: 'ok' } },
      packets: [
        { path: ['app', 'leader'], kind: 'err', delay: 0, dur: 1, stopAt: 0.9 },
        { path: ['app', 'r1', 'app'], kind: 'req', returnKind: 'res', delay: 1.4, dur: 1.6 },
      ],
    },
    {
      short: 'Quorum',
      title: 'Plusieurs meneurs, ou aucun',
      badge: 'CONCEPT',
      body: [
        '**Multi-meneur** : un meneur par région, chacun accepte les écritures localement. Rapide partout, mais deux régions peuvent modifier la même ligne : il faut **résoudre les conflits**, et choisir entre une cohérence lâche et des écritures plus lentes.',
        '**Sans meneur** (Cassandra, Riak, dans l’esprit du papier Dynamo d’Amazon) : on écrit sur W copies et on lit sur R copies parmi N. Si **W + R > N**, chaque lecture croise au moins une copie à jour. Avec N = 3, W = 2, R = 2 : on tolère une panne sans rien perdre.',
      ],
      show: reading,
      labels: [{ id: 'l-quorum', node: 'r1', text: 'W + R > N', tone: 'code', dx: 140, dy: 0 }],
      packets: [
        { path: ['app', 'leader'], kind: 'req', delay: 0, dur: 1 },
        { path: ['app', 'r1'], kind: 'req', delay: 0, dur: 1 },
        { path: ['app', 'r2'], kind: 'req', delay: 0, dur: 1, stopAt: 0.6 },
      ],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Un bug signalé par le support.'],
      show: reading,
      quiz: {
        question: 'Un utilisateur publie un commentaire, la page se recharge et **son commentaire n’apparaît pas**. Il réapparaît une seconde plus tard. Quelle est la cause la plus probable ?',
        choices: [
          'Le cache du navigateur',
          'La lecture est partie vers une réplique en retard',
          'Le meneur a perdu l’écriture',
          'Un problème de sharding',
        ],
        answer: 1,
        explanation:
          'L’écriture est bien arrivée au meneur, mais la relecture immédiate a été servie par une réplique asynchrone qui n’avait pas encore rejoué le journal. La correction : lire ses propres écritures sur le meneur pendant quelques secondes.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : le profil qui ne se met pas à jour',
      badge: 'EXERCICE',
      body: [],
      sandbox: replicaLag,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['Ce qu’il faut savoir dire sur la réplication.'],
      cheatsheet: {
        title: 'La réplication',
        sections: [
          {
            heading: 'Pourquoi',
            items: [
              '**Disponibilité** : survivre à la perte d’une machine ou d’une zone.',
              '**Lectures** : répartir la charge sur plusieurs copies.',
              '**Latence** : une copie proche des utilisateurs.',
            ],
          },
          {
            heading: 'Meneur / suiveurs',
            items: [
              'Écritures sur le meneur, journal rejoué par les répliques.',
              '**Asynchrone** : rapide, retard, perte possible au basculement.',
              '**Synchrone** : sûr mais lent ; **semi-synchrone** : une copie confirmée.',
            ],
          },
          {
            heading: 'Retard de réplication',
            items: [
              '**Lire ses propres écritures** : meneur juste après une écriture.',
              '**Lectures monotones** : toujours la même réplique pour un utilisateur.',
              'Surveiller le retard ; retirer une réplique trop en retard.',
            ],
          },
          {
            heading: 'Pannes',
            items: [
              '**Basculement** : promouvoir la réplique la plus à jour.',
              '**Split-brain** : majorité + fencing de l’ancien meneur.',
              '**Quorum** sans meneur : W + R > N.',
            ],
          },
        ],
        questions: [
          {
            q: 'La réplication remplace-t-elle les sauvegardes ?',
            a: 'Non. Une réplique copie aussi les erreurs : un `DELETE` accidentel est rejoué partout presque aussitôt. Il faut des sauvegardes régulières et le journal archivé pour revenir à un instant précis.',
          },
          {
            q: 'Comment faire évoluer une base très sollicitée en lecture ?',
            a: 'D’abord un cache devant la base, puis des répliques en lecture derrière un routage lectures/écritures. On traite le retard de réplication pour les cas sensibles (lire ses propres écritures). Si ce sont les écritures ou le volume qui saturent, la réplication ne suffit plus : il faut partitionner (sharding).',
          },
        ],
      },
    },
  ],
}

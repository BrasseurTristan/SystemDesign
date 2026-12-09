import { Laptop } from 'lucide-react'
import type { Lesson } from '../lesson/types'
import type { PacketSpec } from '../iso/types'
import { saga, sagaNodes } from './sims/saga'

const edges = saga.edges({ placed: {}, settings: {} })
const all = ['client', 'orders', 'pay', 'stock', 'ship', 'e-client', 'e-pay', 'e-stock', 'e-ship', 'l-client']

const step = (svc: string, delay: number, kind: PacketSpec['kind'] = 'req'): PacketSpec =>
  kind === 'err' ? { path: ['orders', svc], kind: 'err', delay, dur: 1, stopAt: 0.9 } : { path: ['orders', svc, 'orders'], kind, returnKind: kind === 'hs' ? 'hs' : 'res', delay, dur: 1.4 }
const order = (delay: number): PacketSpec => ({ path: ['client', 'orders'], kind: 'req', delay, dur: 0.8 })

export const sagas: Lesson = {
  id: 'sagas',
  chapter: 'Distributed systems',
  chapterIndex: 5,
  title: 'Distributed transactions et sagas',
  summary: 'Garder une commande cohérente quand le paiement, le stock et la livraison ont chacun leur base.',
  minutes: 15,
  level: 'Avancé',
  scene: { nodes: sagaNodes, edges, labels: [{ id: 'l-client', node: 'client', text: 'client', icon: Laptop, dy: 88 }] },
  objectives: [
    { text: 'Le two-phase commit et ses limites', atStep: 3 },
    { text: 'Sagas et compensating transactions', atStep: 4 },
    { text: 'Orchestration ou choreography', atStep: 5 },
    { text: 'Idempotency et transactional outbox', atStep: 7 },
  ],
  steps: [
    {
      short: 'Trois bases',
      title: 'Une commande, trois bases',
      badge: 'PROBLÈME',
      body: [
        'Passer commande, c’est **débiter** le client, **réserver** l’article et **planifier** la livraison. Dans une architecture en services, chacun a **sa propre base** : pas de `BEGIN … COMMIT` qui englobe les trois. Il faudrait une **distributed transaction** (transaction distribuée).',
        'Si la livraison échoue après le débit, le client a payé pour rien. Comment garder l’ensemble cohérent ?',
      ],
      show: all,
      states: { pay: { badge: 'débité', status: 'ok' }, stock: { badge: 'réservé', status: 'ok' }, ship: { badge: 'échec', status: 'hot' } },
      packets: [order(0), step('pay', 0.8), step('stock', 2.2), step('ship', 3.6, 'err')],
    },
    {
      short: '2PC',
      title: 'Le two-phase commit (2PC)',
      badge: 'CONCEPT',
      body: [
        'Le **two-phase commit** (commit en deux phases) fonctionne ainsi : un **coordinator** (coordinateur) demande d’abord à chacun « peux-tu valider ? » (**prepare**, préparation). Chaque participant verrouille ses données et vote. Si tous disent oui, il envoie « validez » ; sinon, « annulez ».',
        'C’est atomique : tout ou rien. Plusieurs bases relationnelles le savent faire (`PREPARE TRANSACTION` dans PostgreSQL), pilotées par un **transaction manager** (gestionnaire de transactions) externe, souvent via le standard XA.',
      ],
      show: all,
      states: { orders: { badge: 'coordinator' } },
      packets: [step('pay', 0, 'hs'), step('stock', 0, 'hs'), step('ship', 0, 'hs'), step('pay', 1.6), step('stock', 1.6), step('ship', 1.6)],
    },
    {
      short: '2PC bloque',
      title: 'Le 2PC attend tout le monde',
      badge: 'PROBLÈME',
      body: [
        'Entre le vote et la décision, les participants gardent leurs **locks** (verrous). Si la livraison est lente ou en panne, le paiement et le stock restent bloqués. Si le coordinator tombe à ce moment, ils attendent… jusqu’à son retour.',
        'La disponibilité du tout devient celle du **plus fragile**. C’est pourquoi le 2PC est rare entre services indépendants.',
      ],
      show: all,
      states: { pay: { badge: 'verrouillé…', status: 'warn' }, stock: { badge: 'verrouillé…', status: 'warn' }, ship: { status: 'down' } },
      packets: [step('pay', 0, 'hs'), step('stock', 0, 'hs'), step('ship', 0, 'err')],
    },
    {
      short: 'Saga',
      title: 'La saga : avancer, puis compenser',
      badge: 'À RETENIR',
      body: [
        'Une **saga** enchaîne des **local transactions** (transactions locales), chacune validée tout de suite dans son service. Chaque étape a une **compensating transaction** (transaction compensatoire) : rembourser pour le débit, libérer pour la réservation.',
        'Si une étape échoue, on exécute les compensating transactions des étapes déjà faites, **en sens inverse**. Pas de lock global : chaque service reste disponible. Mais pendant un instant, l’état intermédiaire est visible (le client voit un débit puis un remboursement).',
      ],
      show: all,
      states: { ship: { badge: 'échec', status: 'hot' }, stock: { badge: 'libéré', status: 'warn' }, pay: { badge: 'remboursé', status: 'warn' } },
      packets: [step('pay', 0), step('stock', 1.4), step('ship', 2.8, 'err'), step('stock', 3.9, 'hs'), step('pay', 5.3, 'hs')],
    },
    {
      short: 'Orchestrer',
      title: 'Orchestration ou choreography',
      badge: 'CONCEPT',
      body: [
        '**Orchestration** : un service (ici Commandes) pilote la saga, appelle chaque étape et décide des compensating transactions. Le déroulé est lisible à un seul endroit (outils : Temporal, Step Functions).',
        '**Choreography** (chorégraphie) : chaque service réagit aux événements des autres (« paiement accepté » → le stock réserve). Moins de couplage, mais le scénario complet n’est écrit nulle part : difficile à suivre quand les étapes se multiplient.',
      ],
      show: all,
      states: { orders: { badge: 'orchestrator', status: 'ok' } },
      packets: [order(0), step('pay', 0.8), step('stock', 2.2), step('ship', 3.6)],
    },
    {
      short: 'Idempotency',
      title: 'Les retries : l’idempotency',
      badge: 'À RETENIR',
      body: [
        'Une réponse se perd : le paiement a-t-il débité ou non ? On fait un **retry** (nouvelle tentative), forcément. Sans précaution, le client est débité deux fois.',
        'Chaque demande porte une **idempotency key** (clé d’idempotence), ici l’id de commande. Le service enregistre les clés traitées et, pour une clé déjà vue, renvoie le premier résultat sans rien refaire. C’est l’**idempotency** (idempotence) : toute étape et toute compensating transaction d’une saga doivent être idempotentes.',
      ],
      show: all,
      labels: [{ id: 'l-idem', node: 'pay', text: 'Idempotency-Key: commande-812', tone: 'code', dx: 200, dy: 0 }],
      states: { pay: { badge: 'déjà traité', status: 'ok' } },
      packets: [
        { path: ['orders', 'pay'], kind: 'req', delay: 0, dur: 0.8 },
        { path: ['pay', 'orders'], kind: 'err', delay: 0.8, dur: 0.8, stopAt: 0.5 },
        { path: ['orders', 'pay', 'orders'], kind: 'req', returnKind: 'hit', delay: 1.8, dur: 1.4 },
      ],
    },
    {
      short: 'Outbox',
      title: 'Écrire et prévenir, sans rien perdre',
      badge: 'ASTUCE',
      body: [
        'Le paiement enregistre le débit, puis publie « paiement accepté ». S’il plante entre les deux, la base dit oui, mais personne n’est prévenu.',
        'Avec la **transactional outbox** (boîte d’envoi transactionnelle), on écrit le débit **et** le message dans une table `outbox`, dans la même local transaction. Un **relay** (relais) lit cette table et publie les messages, quitte à les renvoyer : d’où, encore, l’idempotency côté récepteur.',
      ],
      show: all,
      labels: [{ id: 'l-outbox', node: 'pay', text: 'INSERT paiement + INSERT outbox · COMMIT', tone: 'code', dx: 0, dy: -110 }],
      packets: [step('pay', 0), { path: ['pay', 'orders', 'stock'], kind: 'hs', delay: 1.4, dur: 1.4 }],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Une question de conception.'],
      show: all,
      quiz: {
        question: 'Dans une saga de réservation de voyage (vol, hôtel, voiture), la location de voiture échoue. Que se passe-t-il ?',
        choices: [
          'Les trois bases annulent ensemble, comme une transaction SQL',
          'On annule l’hôtel puis le vol, avec leurs compensations',
          'On garde le vol et l’hôtel, le client se débrouille',
          'On réessaie la voiture indéfiniment',
        ],
        answer: 1,
        explanation:
          'Le vol et l’hôtel ont déjà été validés dans leurs propres bases : on ne peut pas les « défaire ». On exécute leurs compensating transactions (annulation, remboursement), dans l’ordre inverse. Quelques retries de la voiture sont raisonnables, mais pas à l’infini.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : une commande, trois services',
      badge: 'EXERCICE',
      body: [],
      sandbox: saga,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['L’essentiel sur les distributed transactions.'],
      cheatsheet: {
        title: 'Distributed transactions (transactions distribuées)',
        sections: [
          {
            heading: '2PC',
            items: ['**Two-phase commit** (commit en deux phases) : prepare (vote), puis commit.', 'Atomique, mais locks (verrous) et blocage.', 'Disponibilité du plus fragile.'],
          },
          {
            heading: 'Saga',
            items: [
              '**Local transactions** (transactions locales) enchaînées.',
              '**Compensating transactions** (transactions compensatoires) en sens inverse en cas d’échec.',
              'États intermédiaires visibles : **eventual consistency** (cohérence à terme).',
            ],
          },
          {
            heading: 'Pilotage',
            items: ['**Orchestration** : un chef d’orchestre, déroulé lisible.', '**Choreography** (chorégraphie) : événements, moins de couplage, plus dur à suivre.'],
          },
          {
            heading: 'Fiabilité',
            items: ['**Idempotency keys** (clés d’idempotence) sur chaque étape.', '**Transactional outbox** (boîte d’envoi transactionnelle) : donnée et message dans la même transaction.', '**Retries** (nouvelles tentatives) avec **exponential backoff** (attente exponentielle).'],
          },
        ],
        questions: [
          {
            q: 'Comment garantis-tu qu’une commande ne débite pas sans être livrée ?',
            a: 'Une saga orchestrée : débit, réservation, livraison, chaque étape validée localement. Si la livraison échoue, la saga libère le stock et rembourse. Chaque appel porte une idempotency key, et les événements passent par une transactional outbox pour ne pas se perdre.',
          },
          {
            q: 'Pourquoi pas le two-phase commit ?',
            a: 'Il verrouille les données de tous les participants jusqu’à la décision : un service lent ou un coordinator en panne bloque tout le monde. Entre services indépendants, on préfère des sagas, et on accepte l’eventual consistency.',
          },
        ],
      },
    },
  ],
}

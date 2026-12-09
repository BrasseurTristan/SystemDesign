import { BellRing, Database, Radio, Waypoints } from 'lucide-react'
import type { Lesson } from '../lesson/types'
import type { PacketSpec } from '../iso/types'
import { chatRouting } from './sims/chatRouting'

const one = ['alice', 'bob', 'g1', 'e-alice-g1', 'e-bob-g1']
const two = ['alice', 'bob', 'g1', 'g2', 'e-alice-g1', 'e-bob-g2']
const routed = [...two, 'bus', 'e-g1-bus', 'e-g2-bus']
const full = [...routed, 'store', 'e-bus-store', 'push', 'e-bus-push']

const send = (delay: number, kind: PacketSpec['kind'] = 'req'): PacketSpec => ({ path: ['alice', 'g1', 'bus', 'g2', 'bob'], kind, delay, dur: 2.6 })

export const chat: Lesson = {
  id: 'chat',
  chapter: 'Études de cas',
  chapterIndex: 9,
  title: 'Concevoir une messagerie',
  summary: 'Livrer un message en quelques centaines de millisecondes à quelqu’un connecté sur un autre serveur, ou pas connecté du tout.',
  minutes: 16,
  level: 'Avancé',
  scene: {
    nodes: [
      { id: 'alice', shape: 'laptop', at: [-7, -4], title: 'Alice' },
      { id: 'bob', shape: 'laptop', at: [-7, 6], title: 'Bob' },
      { id: 'g1', shape: 'block', at: [0, -4], icon: Radio, title: 'Serveur 1', size: 1.05, height: 1.1 },
      { id: 'g2', shape: 'block', at: [0, 6], icon: Radio, title: 'Serveur 2', size: 1.05, height: 1.1 },
      { id: 'bus', shape: 'block', at: [6, 1], icon: Waypoints, title: 'Pub/sub', subtitle: 'presence', size: 1, height: 1 },
      { id: 'store', shape: 'cylinder', at: [12, 1], icon: Database, title: 'Messages' },
      { id: 'push', shape: 'block', at: [12, 7], icon: BellRing, title: 'Notifications', size: 1, height: 0.9 },
    ],
    edges: [
      { id: 'e-alice-g1', from: 'alice', to: 'g1', arrow: 'both' },
      { id: 'e-bob-g2', from: 'bob', to: 'g2', arrow: 'both' },
      { id: 'e-bob-g1', from: 'bob', to: 'g1', via: [[-3, 6], [-3, -4]], arrow: 'both' },
      { id: 'e-g1-bus', from: 'g1', to: 'bus', via: [[3, -4], [3, 1]], arrow: 'both' },
      { id: 'e-g2-bus', from: 'g2', to: 'bus', via: [[3, 6], [3, 1]], arrow: 'both' },
      { id: 'e-bus-store', from: 'bus', to: 'store', arrow: 'both' },
      { id: 'e-bus-push', from: 'bus', to: 'push', via: [[9, 1], [9, 7]] },
    ],
    labels: [],
  },
  objectives: [
    { text: 'Polling contre WebSocket', atStep: 3 },
    { text: 'Router un message entre serveurs de connexion', atStep: 5 },
    { text: 'Stocker, ordonner et livrer aux absents', atStep: 7 },
    { text: 'Receipts d’envoi, de réception et de lecture', atStep: 8 },
  ],
  steps: [
    {
      short: 'Exigences',
      title: 'Ce qu’on construit',
      badge: 'CONCEPT',
      body: [
        '« Conçois une messagerie comme WhatsApp. » Conversations à deux et en groupe, messages reçus **en temps réel**, **historique** sur tous les appareils, messages livrés même si le destinataire est **hors ligne**, **read receipts** (accusés de lecture).',
        'Ordres de grandeur supposés pour l’exercice : des dizaines de millions de connectés en même temps, des centaines de milliers de messages par seconde, une livraison en **moins d’une demi-seconde**.',
      ],
      show: one,
      packets: [{ path: ['alice', 'g1', 'bob'], kind: 'req', delay: 0, dur: 1.6 }],
    },
    {
      short: 'Polling',
      title: '« Des nouveaux messages ? »',
      badge: 'PROBLÈME',
      body: [
        'En HTTP classique, c’est toujours le client qui demande. Bob doit donc interroger régulièrement : `GET /messages?since=…` toutes les 5 secondes.',
        'Un message attend en moyenne **2,5 s** avant d’être vu, et 1 million de connectés génèrent **200 000 requêtes/s**, presque toutes vides. Raccourcir l’intervalle aggrave encore la charge.',
      ],
      show: one,
      packets: [
        { path: ['alice', 'g1'], kind: 'req', delay: 0, dur: 0.9 },
        ...[0.3, 1.5, 2.7].map((d) => ({ path: ['bob', 'g1', 'bob'], kind: 'hs' as const, delay: d, dur: 1.2 })),
      ],
      metrics: [
        { label: 'Latence moyenne', value: 2500, unit: 'ms', tone: 'danger' },
        { label: 'Requêtes vides', value: 98, unit: '%', tone: 'warn' },
      ],
    },
    {
      short: 'WebSocket',
      title: 'Une connexion qui reste ouverte',
      badge: 'CONCEPT',
      body: [
        'Avec une **WebSocket**, le client ouvre une connexion et la **garde ouverte**. Le serveur peut alors **pousser** le message à Bob dès qu’il arrive, le temps d’un trajet réseau : souvent quelques dizaines de millisecondes.',
        'Entre les deux, le **long polling** (le serveur retient la requête jusqu’à ce qu’il y ait quelque chose) est un **fallback** (repli) utile quand les WebSockets sont bloquées par un proxy.',
      ],
      show: one,
      states: { g1: { badge: '2 connexions ouvertes', status: 'ok' } },
      packets: [{ path: ['alice', 'g1', 'bob'], kind: 'req', delay: 0, dur: 1.4 }, { path: ['bob', 'g1', 'alice'], kind: 'req', delay: 1.6, dur: 1.4 }],
      metrics: [{ label: 'Latence', value: 80, unit: 'ms', tone: 'success' }],
    },
    {
      short: 'Connexions',
      title: 'Des serveurs stateful',
      badge: 'CONCEPT',
      body: [
        'Un serveur bien réglé tient des centaines de milliers de connexions ouvertes, voire plus (WhatsApp en annonçait 2 millions en 2012). Pour des millions d’utilisateurs, il en faut **plusieurs** : Alice se retrouve sur le serveur 1, Bob sur le serveur 2.',
        'Contrairement aux serveurs web habituels, ceux-ci sont **stateful** (avec état) : ils savent qui est connecté chez eux. Si l’un redémarre, ses clients se reconnectent ailleurs.',
      ],
      show: two,
      states: { g1: { badge: '250 k connexions' }, g2: { badge: '250 k connexions' } },
      packets: [{ path: ['alice', 'g1'], kind: 'req', delay: 0, dur: 0.9 }],
    },
    {
      short: 'Routage',
      title: 'Alice et Bob sur deux serveurs',
      badge: 'PROBLÈME',
      body: [
        'Alice envoie un message à Bob. Le serveur 1 le reçoit… mais Bob n’est pas chez lui. Comment savoir **où** est Bob ?',
        'On tient un **presence registry** (registre de présence : `bob → serveur 2`, dans Redis), mis à jour à chaque connexion. Chaque serveur s’abonne à un canal **pub/sub** à son nom ; le serveur 1 publie le message sur le canal du serveur 2, qui le pousse à Bob.',
      ],
      show: routed,
      states: { bus: { badge: 'bob → serveur 2', status: 'ok' } },
      packets: [send(0), send(1.4)],
    },
    {
      short: 'Stocker',
      title: 'Stocker avant de livrer',
      badge: 'CONCEPT',
      body: [
        'Un message n’est confirmé à Alice qu’une fois **écrit durablement**. Sinon, une panne au mauvais moment le perdrait.',
        'Stockage : une base qui écrit vite et partitionne bien (Cassandra chez Discord, HBase chez Facebook Messages), avec la **conversation** comme **partition key** (clé de partition). Afficher l’historique d’une conversation ne touche qu’une partition.',
        'L’**ordre** vient d’un **sequence number** (numéro de séquence) par conversation, pas de l’horloge des téléphones, qui n’est pas fiable.',
      ],
      show: [...routed, 'store', 'e-bus-store'],
      labels: [{ id: 'l-seq', node: 'store', text: 'conv_42 · seq 1087', tone: 'code', dx: 0, dy: 95 }],
      packets: [{ path: ['alice', 'g1', 'bus', 'store'], kind: 'req', delay: 0, dur: 1.8 }, { path: ['bus', 'g2', 'bob'], kind: 'req', delay: 1.9, dur: 1.2 }],
    },
    {
      short: 'Hors ligne',
      title: 'Bob n’est pas connecté',
      badge: 'CONCEPT',
      body: [
        'Bob a fermé l’app. Le presence registry ne le connaît pas : on envoie une **push notification** (notification push) (via les services d’Apple et de Google) pour le prévenir.',
        'Quand il rouvre l’app, son téléphone demande « tout ce qui suit le message **1087** » dans chacune de ses conversations, et se remet à jour.',
      ],
      show: [...routed, 'store', 'e-bus-store', 'push', 'e-bus-push'].filter((id) => id !== 'e-bob-g2'),
      states: { bob: { status: 'down', badge: 'hors ligne' } },
      packets: [{ path: ['alice', 'g1', 'bus', 'store'], kind: 'req', delay: 0, dur: 1.8 }, { path: ['bus', 'push'], kind: 'hs', delay: 1.9, dur: 1 }],
    },
    {
      short: 'Receipts',
      title: 'Envoyé, reçu, lu',
      badge: 'ASTUCE',
      body: [
        '✓ **envoyé** : le serveur a stocké le message. ✓✓ **reçu** : le téléphone de Bob l’a reçu et l’a confirmé. Puis **lu**, quand Bob ouvre la conversation.',
        'Ces receipts (accusés) sont eux-mêmes de petits messages qui font le chemin inverse. Dans un groupe de 200 personnes, on les **agrège** plutôt que d’en envoyer 200 à chacun.',
      ],
      show: full,
      packets: [send(0), { path: ['bob', 'g2', 'bus', 'g1', 'alice'], kind: 'res', delay: 2.7, dur: 2.4 }],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Une question de suivi fréquente.'],
      show: full,
      quiz: {
        question: 'Dans une conversation, deux messages envoyés presque en même temps **apparaissent dans un ordre différent** chez Alice et chez Bob. Que fais-tu ?',
        choices: [
          'Trier par l’heure du téléphone de l’expéditeur',
          'Attribuer côté serveur un sequence number par conversation',
          'Envoyer les messages deux fois',
          'Utiliser un seul serveur de connexion',
        ],
        answer: 1,
        explanation:
          'Les horloges des téléphones divergent et les messages empruntent des chemins différents. Un sequence number croissant, attribué par la partition de la conversation, donne le même ordre à tout le monde.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : Alice écrit à Bob',
      badge: 'EXERCICE',
      body: [],
      sandbox: chatRouting,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['Le déroulé type.'],
      cheatsheet: {
        title: 'Messagerie en temps réel',
        sections: [
          {
            heading: 'Transport',
            items: [
              '**WebSocket** : connexion persistante, le serveur pousse.',
              '**Long polling** en fallback (repli) ; le polling simple ne tient pas.',
              'Heartbeats (battements de cœur) pour détecter les connexions mortes.',
            ],
          },
          {
            heading: 'Routage',
            items: [
              'Serveurs de connexion **stateful** (avec état), derrière un load balancer (répartiteur de charge).',
              '**Presence registry** (registre de présence : utilisateur → serveur).',
              '**Pub/sub** par serveur, pas de broadcast (diffusion à tous).',
            ],
          },
          {
            heading: 'Données',
            items: [
              'Écrire **avant** de confirmer l’envoi.',
              'Partition par **conversation**, **sequence number** (numéro de séquence) par conversation.',
              'Synchronisation « depuis le dernier numéro vu » à la reconnexion.',
            ],
          },
          {
            heading: 'Extras',
            items: [
              'Hors ligne → **push notification** (notification push, via APNs / FCM).',
              'Receipts (accusés) envoyé / reçu / lu, agrégés dans les groupes.',
              'End-to-end encryption (chiffrement de bout en bout) : le serveur ne voit que des octets.',
            ],
          },
        ],
        questions: [
          {
            q: 'Comment gérer les groupes de 100 000 membres ?',
            a: 'On ne pousse pas chaque message à 100 000 personnes par des chemins séparés. Le message est stocké une fois ; chaque serveur de connexion abonné au groupe le relaie à ses membres connectés. Pour les très grands groupes, les membres inactifs lisent à la demande (pull), comme les célébrités d’un news feed.',
          },
          {
            q: 'Que se passe-t-il quand un serveur de connexion tombe ?',
            a: 'Ses clients détectent la coupure et se reconnectent à un autre serveur, qui met à jour le presence registry. Ils demandent ensuite les messages depuis leur dernier sequence number : rien n’est perdu, puisque tout est stocké avant d’être livré.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : router un message avec Redis',
      badge: 'PRATIQUE',
      body: [
        'Avec deux terminaux et Redis, tu joues les serveurs de connexion : un presence registry, un canal pub/sub par serveur, puis un historique numéroté pour Bob quand il revient.',
      ],
      practice: {
        goal: 'Tu vois un message publié sur le canal du serveur de Bob arriver aussitôt dans l’autre terminal, puis se perdre quand personne n’écoute. Tu vois ensuite Bob récupérer, grâce au sequence number, exactement les messages qui lui manquent.',
        needs: ['labo'],
        minutes: 15,
        steps: [
          { text: 'Démarre le labo.', code: 'cd lab\ndocker compose up -d --build --wait' },
          {
            text: 'Ouvre un deuxième terminal : c’est le **serveur 2**, où Bob est connecté. Il s’abonne à son propre canal. Laisse-le ouvert.',
            code: 'cd lab\ndocker compose exec cache redis-cli SUBSCRIBE serveur:2',
          },
          {
            text: 'Dans le premier terminal, tu es le **serveur 1**, celui d’Alice. Bob s’enregistre dans le presence registry ; le serveur 1 cherche où il est, puis publie le message d’Alice sur le canal de ce serveur.',
            code: 'docker compose exec cache redis-cli HSET presence bob serveur:2\ndocker compose exec cache redis-cli HGET presence bob\ndocker compose exec cache redis-cli PUBLISH serveur:2 "alice: salut Bob"',
          },
          {
            text: 'Bob ferme l’app : arrête l’abonnement du deuxième terminal avec Ctrl+C, et retire Bob du registre. Alice écrit encore.',
            code: 'docker compose exec cache redis-cli HDEL presence bob\ndocker compose exec cache redis-cli PUBLISH serveur:2 "alice: on se voit ce soir ?"',
          },
          {
            text: 'La bonne méthode : stocker avant de livrer. Chaque message reçoit un sequence number de la conversation (`INCR`), puis il est rangé dans un sorted set, trié par ce numéro.',
            code: 'for m in "alice: salut Bob" "bob: salut Alice" "alice: dispo ce soir ?"; do s=$(docker compose exec -T cache redis-cli INCR seq:conv:42); docker compose exec -T cache redis-cli ZADD conv:42 "$s" "$m"; done',
          },
          {
            text: 'Bob revient. Le dernier message qu’il a reçu porte le numéro 1 : il demande tout ce qui suit (`(1` veut dire « strictement après 1 »).',
            code: 'docker compose exec cache redis-cli ZRANGE conv:42 "(1" +inf BYSCORE WITHSCORES',
          },
        ],
        check: [
          'Le deuxième terminal affiche aussitôt `message`, `serveur:2` et `alice: salut Bob` ; `PUBLISH` répond `(integer) 1` : un abonné l’a reçu.',
          'Abonnement arrêté, `PUBLISH` répond `(integer) 0` : personne n’a reçu le message, et pub/sub ne le garde pas.',
          'La reprise renvoie seulement `bob: salut Alice` (2) et `alice: dispo ce soir ?` (3), dans l’ordre des sequence numbers.',
        ],
        more: [
          'Abonne un troisième terminal à `serveur:1` et fais répondre Bob à Alice en passant par le presence registry.',
          'Ajoute les read receipts : enregistre le dernier numéro lu par Bob (`HSET lu:conv:42 bob 3`) et sers-t’en comme point de reprise.',
        ],
      },
    },
  ],
}

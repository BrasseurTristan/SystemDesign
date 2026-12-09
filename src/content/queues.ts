import { Inbox, Laptop, Mail, Server, Skull } from 'lucide-react'
import type { Lesson } from '../lesson/types'
import type { PacketSpec } from '../iso/types'
import { queueRush } from './sims/queueRush'

const W = ['w1', 'w2', 'w3']
const Y = [-2.5, 2, 6.5]
const head = ['users', 'api', 'e-users-api', 'l-users']
const sync = [...head, 'w1', 'e-api-w1']
const queued = (n: number) => [...head, 'queue', 'e-api-queue', ...W.slice(0, n).flatMap((w) => [w, `e-q-${w}`])]

const orders = (n: number, gap: number, start = 0): PacketSpec[] =>
  Array.from({ length: n }, (_, i) => ({ path: ['users', 'api', 'queue'], kind: 'req' as const, delay: start + i * gap, dur: 1.1 }))
const consume = (w: string, delay: number, dur = 0.9): PacketSpec => ({ path: ['queue', w], kind: 'hs', delay, dur })

export const queues: Lesson = {
  id: 'queues',
  chapter: 'Async & fiabilité',
  chapterIndex: 4,
  title: 'Les message queues',
  summary: 'Répondre tout de suite, faire le travail plus tard, et ne rien perdre quand un worker plante.',
  minutes: 14,
  level: 'Intermédiaire',
  scene: {
    nodes: [
      { id: 'users', shape: 'laptop', at: [-7, 2] },
      { id: 'api', shape: 'block', at: [-1, 2], icon: Server, title: 'API', subtitle: 'commandes' },
      { id: 'queue', shape: 'slab', at: [4.5, 2], icon: Inbox, title: 'Message queue (file)' },
      ...W.map((id, i) => ({ id, shape: 'block' as const, at: [11, Y[i]] as [number, number], icon: Mail, title: 'Worker', height: 1.1 })),
      { id: 'dlq', shape: 'slab', at: [4.5, -4.5], icon: Skull, title: 'DLQ (lettres mortes)', size: 1.1 },
    ],
    edges: [
      { id: 'e-users-api', from: 'users', to: 'api', arrow: 'both' },
      { id: 'e-api-w1', from: 'api', to: 'w1', via: [[8, 2], [8, -2.5]], arrow: 'both' },
      { id: 'e-api-queue', from: 'api', to: 'queue' },
      ...W.map((w, i) => ({ id: `e-q-${w}`, from: 'queue', to: w, via: [[8, 2], [8, Y[i]]] as [number, number][] })),
      { id: 'e-q-dlq', from: 'queue', to: 'dlq', style: 'dashed' },
    ],
    labels: [{ id: 'l-users', node: 'users', text: 'clients', icon: Laptop, dy: 92 }],
  },
  objectives: [
    { text: 'Découpler : répondre avant de faire le travail', atStep: 2 },
    { text: 'Absorber les pics et répartir entre workers', atStep: 4 },
    { text: 'Ack, livraison at-least-once et idempotency', atStep: 6 },
    { text: 'Dead letter queue, et message queue contre pub/sub', atStep: 8 },
  ],
  steps: [
    {
      short: 'Synchrone',
      title: 'Tout faire pendant la requête',
      badge: 'PROBLÈME',
      body: [
        'Quand un client passe commande, l’API enregistre la commande… puis **envoie l’e-mail de confirmation** avant de répondre.',
        'Le serveur d’e-mails met 2 secondes à répondre ce soir : chaque commande prend 2 secondes de plus. S’il tombe, **la commande échoue**, pour un simple e-mail.',
      ],
      show: sync,
      states: { w1: { status: 'hot', badge: '2 s' } },
      packets: [
        { path: ['users', 'api', 'w1', 'api', 'users'], kind: 'req', returnKind: 'res', delay: 0, dur: 3.6 },
        { path: ['users', 'api', 'w1', 'api', 'users'], kind: 'req', returnKind: 'err', delay: 1.8, dur: 3.6 },
      ],
      metrics: [{ label: 'Temps de commande', value: 2100, unit: 'ms', tone: 'danger' }],
    },
    {
      short: 'Queue',
      title: 'Déposer un message et répondre',
      badge: 'CONCEPT',
      body: [
        'On place une **message queue** (file de messages), comme RabbitMQ, SQS ou Kafka, entre les deux. L’API, le **producer** (producteur), y dépose « envoyer la confirmation de la commande 812 » et **répond aussitôt** au client.',
        'Un **worker**, le **consumer** (consommateur), lit la queue et envoie l’e-mail à son rythme. L’API n’a plus besoin de savoir qui fait le travail, ni quand : on dit que les deux sont **découplés**.',
      ],
      show: queued(1),
      packets: [
        { path: ['users', 'api', 'users'], kind: 'req', returnKind: 'res', delay: 0, dur: 1.4 },
        { path: ['api', 'queue'], kind: 'req', delay: 0.6, dur: 0.6 },
        consume('w1', 1.5),
      ],
      metrics: [{ label: 'Temps de commande', value: 60, unit: 'ms', tone: 'success' }],
    },
    {
      short: 'Pic',
      title: 'Absorber un pic',
      badge: 'CONCEPT',
      body: [
        'Pendant une rafale, les commandes arrivent plus vite que le worker n’envoie d’e-mails. Ce n’est pas grave : **la queue s’allonge**, puis se vide quand la rafale passe.',
        'Le client n’attend pas, et le serveur d’e-mails n’est jamais submergé. La queue transforme un pic en **retard**, au lieu d’erreurs.',
        'À condition de la **borner** : une queue qui grossit sans fin finit par déborder de la mémoire. Au-delà d’une taille, on refuse (`503`) et le client réessaie plus tard, avec un **exponential backoff** (attente exponentielle) : c’est la **back pressure** (contre-pression).',
      ],
      show: queued(1),
      states: { queue: { badge: '1 200 en attente', status: 'warn' } },
      packets: [...orders(10, 0.2), consume('w1', 1), consume('w1', 2), consume('w1', 3)],
      metrics: [
        { label: 'Arrivées', value: 500, unit: '/s' },
        { label: 'Traitement', value: 100, unit: '/s' },
        { label: 'Retard', value: 12, unit: 's', tone: 'warn' },
      ],
    },
    {
      short: 'Workers',
      title: 'Plusieurs workers se partagent la queue',
      badge: 'CONCEPT',
      body: [
        'Pour vider la queue plus vite, on ajoute des workers. Chaque message est donné à **un seul** d’entre eux : ce sont des **competing consumers** (consommateurs concurrents).',
        'La longueur de la queue est un excellent signal pour l’**autoscaling** : elle grandit, on ajoute des workers ; elle est vide, on en retire.',
      ],
      show: queued(3),
      states: { queue: { badge: '80 en attente', status: 'ok' } },
      packets: [...orders(6, 0.3), ...W.map((w, i) => consume(w, 0.9 + i * 0.3)), ...W.map((w, i) => consume(w, 2 + i * 0.3))],
    },
    {
      short: 'Ack',
      title: 'Quand un worker plante',
      badge: 'CONCEPT',
      body: [
        'Un worker prend un message, commence l’envoi… et plante. Si la queue avait déjà oublié le message, **l’e-mail est perdu**.',
        'D’où l’**ack** (acquittement) : le worker ne confirme qu’**après** avoir fini. Tant qu’il n’a pas confirmé, la queue garde le message ; si le worker disparaît, elle le **redonne à un autre**.',
      ],
      show: queued(3),
      states: { w1: { status: 'down', badge: 'planté' } },
      labels: [{ id: 'l-ack', node: 'w2', text: 'ack après l’envoi', tone: 'code', dx: 150, dy: 0 }],
      packets: [consume('w1', 0), { path: ['queue', 'w2'], kind: 'hs', delay: 1.6, dur: 0.9 }, { path: ['w2', 'queue'], kind: 'hit', delay: 2.8, dur: 0.8 }],
    },
    {
      short: 'At-least-once',
      title: 'At-least-once… donc parfois deux fois',
      badge: 'À RETENIR',
      body: [
        'Et si le worker plante **après** avoir envoyé l’e-mail mais **avant** d’acquitter ? La queue redonne le message, et le client reçoit **deux e-mails**.',
        'C’est la garantie habituelle : l’**at-least-once delivery** (livraison au moins une fois). Le traitement doit donc garantir l’**idempotency** (idempotence) : le worker note l’identifiant des messages traités et ignore les doublons.',
        'L’**exactly-once** (exactement une fois) de bout en bout n’existe pas gratuitement : on l’obtient avec at-least-once + dédoublonnage.',
      ],
      show: queued(3),
      labels: [{ id: 'l-dedup', node: 'w2', text: 'déjà traité : msg_812 → ignoré', tone: 'code', dx: 190, dy: 0 }],
      packets: [consume('w1', 0), consume('w2', 1.4), consume('w2', 2.6)],
    },
    {
      short: 'Dead letter queue',
      title: 'Le poison message',
      badge: 'ASTUCE',
      body: [
        'Un message mal formé, le **poison message** (message empoisonné), fait planter le worker à chaque fois. Il est redonné, replante, est redonné… et bloque le travail de tout le monde.',
        'On limite le nombre de **retries** (nouvelles tentatives), par exemple 5 avec un délai croissant, puis on range le message dans une **dead letter queue** (DLQ, file des messages en échec). Un humain ou un outil l’examinera plus tard ; les autres messages continuent.',
      ],
      show: [...queued(3), 'dlq', 'e-q-dlq'],
      states: { dlq: { badge: '1 message', status: 'warn' } },
      packets: [consume('w1', 0), consume('w2', 1), consume('w3', 2), { path: ['queue', 'dlq'], kind: 'err', delay: 3, dur: 0.9 }],
    },
    {
      short: 'Pub/sub',
      title: 'Une message queue, ou un event log ?',
      badge: 'CONCEPT',
      body: [
        'Dans une **queue**, chaque message est traité par **un** worker, puis disparaît.',
        'Avec le **pub/sub** (publication/abonnement : Kafka, SNS…), l’API publie un événement « commande 812 créée », et **chaque service abonné** en reçoit une copie : e-mail, stock, statistiques. Ajouter un abonné ne demande aucun changement dans l’API.',
        'Kafka est en plus un **event log** (journal d’événements) qui garde les événements après leur lecture, pendant une durée réglable par topic (7 jours par défaut) : un nouveau service peut les **relire depuis le début** de cette période.',
      ],
      show: queued(3),
      labels: [
        { id: 'l-mail', node: 'w1', text: 'e-mail', tone: 'code', dx: 110, dy: 0 },
        { id: 'l-stock', node: 'w2', text: 'stock', tone: 'code', dx: 110, dy: 0 },
        { id: 'l-stats', node: 'w3', text: 'statistiques', tone: 'code', dx: 125, dy: 0 },
      ],
      packets: [{ path: ['users', 'api', 'queue'], kind: 'req', delay: 0, dur: 1.1 }, ...W.map((w) => consume(w, 1.2))],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Un incident vu en production.'],
      show: queued(3),
      quiz: {
        question: 'Des clients reçoivent **deux fois** le même e-mail de confirmation, surtout pendant les déploiements des workers. Que fais-tu ?',
        choices: [
          'Acquitter les messages dès leur réception',
          'Rendre l’envoi idempotent : ignorer un identifiant de message déjà traité',
          'Passer à un seul worker',
          'Supprimer la queue et revenir au synchrone',
        ],
        answer: 1,
        explanation:
          'Un worker arrêté pendant un déploiement n’a pas acquitté ses messages en cours : la queue les redonne. C’est normal en at-least-once. Acquitter tout de suite remplacerait les doublons par des pertes ; la bonne réponse est de dédoublonner côté worker.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : les e-mails de confirmation',
      badge: 'EXERCICE',
      body: [],
      sandbox: queueRush,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['Ce qu’il faut savoir dire sur les message queues.'],
      cheatsheet: {
        title: 'Les message queues',
        sections: [
          {
            heading: 'Pourquoi',
            items: [
              'Répondre vite et faire le travail lent **en arrière-plan**.',
              '**Absorber les pics** : un pic devient du retard, pas des erreurs.',
              '**Découpler** : **producer** (producteur) et **consumer** (consommateur) évoluent et tombent indépendamment.',
              '**Borner** la queue : au-delà, `503` + exponential backoff (attente exponentielle) : c’est la **back pressure** (contre-pression).',
              'Inutile pour un calcul rapide ou du temps réel : la queue ajoute du délai et de la complexité.',
            ],
          },
          {
            heading: 'Garanties',
            items: [
              'Envoyer l’**ack** (acquittement) **après traitement**, sinon un crash perd le message.',
              '**At-least-once delivery** (livraison au moins une fois) → consumers **idempotents**.',
              'Ordre garanti seulement par partition / groupe de messages.',
            ],
          },
          {
            heading: 'Exploitation',
            items: [
              'Surveiller la **longueur** et l’**âge** du plus vieux message.',
              'Autoscaler les workers sur la longueur de la queue.',
              '**Retries** (nouvelles tentatives) limités + délai croissant, puis **dead letter queue** (file des messages en échec).',
            ],
          },
          {
            heading: 'Outils',
            items: [
              '**Message queue** (SQS, RabbitMQ) : un message → un consumer.',
              '**Event log / pub-sub** (Kafka) : un événement → chaque abonné, rejouable.',
            ],
          },
        ],
        questions: [
          {
            q: 'Comment garantir qu’une commande n’est envoyée à la queue que si elle est bien enregistrée ?',
            a: 'Écrire la commande et le message dans la même transaction en base, dans une table « outbox » : c’est le pattern **transactional outbox** (boîte d’envoi transactionnelle). Un processus séparé lit l’outbox et publie dans la queue. On évite ainsi la commande enregistrée sans message, ou le message sans commande.',
          },
          {
            q: 'Kafka ou RabbitMQ ?',
            a: 'RabbitMQ (ou SQS) pour distribuer des tâches à des workers : routage souple, ack par message. Kafka pour un flux d’événements à fort débit, lu par plusieurs services, conservé et rejouable, avec l’ordre garanti par partition.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : une message queue RabbitMQ',
      badge: 'PRATIQUE',
      body: ['Tu déposes une rafale de commandes dans une queue RabbitMQ, tu la vides comme un worker, puis tu fais planter le worker et tu envoies un poison message.'],
      practice: {
        goal: 'Tu vois 200 messages attendre dans la queue sans qu’aucun worker ne tourne, un message non acquitté revenir avec `redelivered` à `true`, et un poison message finir dans la dead letter queue après 4 livraisons.',
        needs: ['labo', 'queue'],
        minutes: 20,
        steps: [
          { text: 'Démarre le labo avec RabbitMQ.', code: 'cd lab\ndocker compose --profile queue up -d --build --wait' },
          {
            text: 'Crée deux queues : `orders.dlq`, la dead letter queue, puis `orders`. Une quorum queue de RabbitMQ compte les livraisons de chaque message : au-delà de 3 retries (`x-delivery-limit`), elle l’envoie dans `orders.dlq`.',
            code: `docker compose exec rabbitmq rabbitmqadmin declare queue --name orders.dlq --type quorum --durable true\ndocker compose exec rabbitmq rabbitmqadmin declare queue --name orders --type quorum --durable true --arguments '{"x-delivery-limit": 3, "x-dead-letter-exchange": "", "x-dead-letter-routing-key": "orders.dlq"}'`,
          },
          {
            text: 'Le pic : sans aucun worker, l’API dépose 200 demandes de confirmation d’affilée (la boucle tourne dans le conteneur et prend quelques secondes). Attends 5 s, le temps que les compteurs se mettent à jour, puis regarde les queues.',
            code: `docker compose exec rabbitmq sh -c 'for i in $(seq 1 200); do rabbitmqadmin publish message --routing-key orders --payload "confirmation commande $i" > /dev/null; done'\nsleep 5\ndocker compose exec rabbitmq rabbitmqctl -q list_queues name messages`,
          },
          {
            text: 'Un worker passe : il prend 50 messages et envoie l’ack de chacun (`ack_requeue_false`). Dans le tableau, la colonne `message_count` indique combien de messages restent derrière. Vide ensuite la queue pour la suite.',
            code: 'docker compose exec rabbitmq rabbitmqadmin get messages --queue orders --count 50 --ack-mode ack_requeue_false | tail -3\ndocker compose exec rabbitmq rabbitmqadmin purge queue --name orders',
          },
          {
            text: 'Le worker plante avant l’ack : `reject_requeue_true` rend le message à la queue sans l’avoir traité. Il le reprend, plante encore, puis un autre worker le traite et envoie l’ack.',
            code: 'docker compose exec rabbitmq rabbitmqadmin publish message --routing-key orders --payload "confirmation commande 812"\ndocker compose exec rabbitmq rabbitmqadmin get messages --queue orders --ack-mode reject_requeue_true\ndocker compose exec rabbitmq rabbitmqadmin get messages --queue orders --ack-mode reject_requeue_true\ndocker compose exec rabbitmq rabbitmqadmin get messages --queue orders --ack-mode ack_requeue_false',
          },
          {
            text: 'Le poison message : le worker plante à chaque fois. Le même rejet est rejoué cinq fois ; suis l’en-tête `x-delivery-count`.',
            code: 'docker compose exec rabbitmq rabbitmqadmin publish message --routing-key orders --payload "commande illisible"\nfor i in 1 2 3 4 5; do docker compose exec rabbitmq rabbitmqadmin get messages --queue orders --ack-mode reject_requeue_true; done',
          },
          {
            text: 'Regarde où il est passé.',
            code: 'sleep 5\ndocker compose exec rabbitmq rabbitmqctl -q list_queues name messages\ndocker compose exec rabbitmq rabbitmqadmin get messages --queue orders.dlq --ack-mode ack_requeue_true',
          },
        ],
        check: [
          '`list_queues` affiche `orders` avec `200` messages : la rafale est absorbée et rien n’est perdu, même sans worker.',
          'Après le passage du worker, la dernière ligne du tableau affiche `150` dans `message_count`.',
          'Le message rejeté revient : `redelivered` passe de `false` à `true`, et l’en-tête `x-delivery-count` apparaît.',
          'Le poison message est livré 4 fois (`x-delivery-count` monte jusqu’à 3), puis la 5e lecture ne trouve plus rien. `list_queues` affiche `orders.dlq` avec `1` message, qui porte un en-tête `x-death` avec la raison `delivery_limit`.',
        ],
        more: [
          'Ouvre l’interface de RabbitMQ sur `localhost:15672` (guest / guest) et regarde le graphique de la queue `orders` pendant que tu relances la rafale.',
          'Chaque message pourrait porter un identifiant de commande. Comment le worker s’en servirait-il pour garantir l’idempotency quand un message revient ?',
        ],
      },
    },
  ],
}

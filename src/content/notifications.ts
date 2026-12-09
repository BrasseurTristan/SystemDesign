import type { Lesson } from '../lesson/types'
import type { IsoEdge, PacketSpec } from '../iso/types'
import { notifyEdges, notifyLessonNodes, notifyNodes, notifySandbox } from './sims/notifySim'

const lessonEdges: IsoEdge[] = [
  ...notifyEdges({ shared: false, dlq: true, dedup: true }),
  { id: 'e-prefs', from: 'notif', to: 'prefs', via: [[-8, -7]], arrow: 'both' },
  { id: 'e-tpl', from: 'notif', to: 'tpl', arrow: 'both' },
  { id: 'e-track-push', from: 'apns', to: 'track', via: [[15, -5]], style: 'dashed' },
  { id: 'e-track-mail', from: 'mail', to: 'track', style: 'dashed' },
  { id: 'e-track-sms', from: 'sms', to: 'track', via: [[15, 5]], style: 'dashed' },
]

const chan = (c: 'push' | 'mail' | 'sms', provider: string) => [`q-${c}`, `w-${c}`, provider, `e-notif-q-${c}`, `e-q-w-${c}`, `e-w-${c}`]
const core = ['svc', 'notif', 'e-svc']
const pipeline = [...core, ...chan('push', 'apns'), ...chan('mail', 'mail'), ...chan('sms', 'sms')]
const withPrefs = [...pipeline, 'prefs', 'e-prefs']
const withTpl = [...withPrefs, 'tpl', 'e-tpl']
const withDlq = [...withTpl, 'dlq', 'e-dlq']
const withKeys = [...withDlq, 'dedup', 'e-dedup']
const full = [...withKeys, 'track', 'e-track-push', 'e-track-mail', 'e-track-sms']

const push = (delay: number, kind: PacketSpec['kind'] = 'req'): PacketSpec => ({ path: ['svc', 'notif', 'q-push', 'w-push', 'apns'], kind, delay, dur: 2.2 })
const mail = (delay: number): PacketSpec => ({ path: ['svc', 'notif', 'q-mail', 'w-mail', 'mail'], kind: 'req', delay, dur: 2.2 })
const sms = (delay: number, fail = false): PacketSpec => ({
  path: ['svc', 'notif', 'q-sms', 'w-sms', 'sms'],
  kind: fail ? 'err' : 'req',
  delay,
  dur: 2.2,
  stopAt: fail ? 0.95 : undefined,
})

export const notifications: Lesson = {
  id: 'notifications',
  chapter: 'Études de cas',
  chapterIndex: 9,
  title: 'Concevoir un système de notifications',
  summary: 'Push, e-mail et SMS : une queue par canal, des retries qui attendent la fin de la panne, et jamais deux fois la même notification.',
  minutes: 15,
  level: 'Intermédiaire',
  scene: { nodes: [...notifyNodes, ...notifyLessonNodes], edges: lessonEdges, labels: [] },
  objectives: [
    { text: 'Cadrer : requirements, estimations et API', atStep: 2 },
    { text: 'Respecter l’utilisateur : opt-out, limites, templates', atStep: 4 },
    { text: 'Isoler les canaux et réessayer sans noyer personne', atStep: 6 },
    { text: 'Ne jamais notifier deux fois, et suivre chaque envoi', atStep: 8 },
  ],
  steps: [
    {
      short: 'Exigences',
      title: 'D’abord, poser les requirements',
      badge: 'CONCEPT',
      body: [
        '« Conçois le système qui envoie les notifications d’une application : push mobile, e-mail et SMS. » Les autres services (commandes, messagerie, marketing) ne parlent pas eux-mêmes à Apple ou à l’opérateur SMS : ils publient un **événement**, et le service de notifications s’occupe du reste.',
        '**Functional requirements** (exigences fonctionnelles) : envoyer sur un ou plusieurs canaux ; respecter les choix de l’utilisateur ; suivre chaque notification (envoyée, délivrée, ouverte).',
        '**Non-functional requirements** (exigences non fonctionnelles) : ne **rien perdre**, ne **rien envoyer deux fois**, des push en quelques secondes, et une panne sur un canal ne doit pas bloquer les autres.',
      ],
      show: pipeline,
      packets: [push(0), mail(0.6), sms(1.2)],
    },
    {
      short: 'Estimations',
      title: 'Les ordres de grandeur',
      badge: 'CONCEPT',
      body: [
        'Hypothèses de l’exercice : **10 M** d’utilisateurs actifs, **5 notifications** par jour en moyenne, soit 50 M par jour ≈ **580/s**. Le soir, une campagne marketing multiplie le débit par 10 : **~6 000/s** au pic.',
        'On suppose 80 % de push, 18 % d’e-mails et 2 % de SMS. Les SMS sont peu nombreux mais chers, et ce sont souvent les plus urgents (codes de connexion).',
        'Côté fournisseur, FCM (Firebase Cloud Messaging) applique par défaut un quota de **600 000 messages par minute** et par projet, soit 10 000/s : notre pic tient dedans, mais sans grande marge. Au-delà, FCM répond `429`.',
      ],
      show: pipeline,
      packets: [push(0), push(0.3), push(0.6), push(0.9), mail(0.4), sms(1.1)],
      metrics: [
        { label: 'Moyenne', value: 580, unit: '/s' },
        { label: 'Pic', value: 6000, unit: '/s', highlight: true },
        { label: 'Quota FCM', value: 10000, unit: '/s' },
      ],
    },
    {
      short: 'API',
      title: 'L’API : accepter vite, envoyer plus tard',
      badge: 'CONCEPT',
      body: [
        'Un seul **endpoint** (point d’entrée) : `POST /v1/notifications` avec l’utilisateur, le type (`order_shipped`), l’identifiant de l’événement et les données utiles. L’API ne contacte aucun fournisseur : elle valide, puis répond `202 Accepted`, le code HTTP qui dit « reçu, traitement plus tard ».',
        'Envoyer un e-mail ou un SMS prend du temps et peut échouer. Tout ce qui suit l’API est donc **asynchrone** : le service émetteur n’attend jamais Apple ou l’opérateur SMS.',
      ],
      show: core,
      labels: [{ id: 'l-api', node: 'notif', text: 'POST /v1/notifications → 202', tone: 'code', dy: -110 }],
      packets: [{ path: ['svc', 'notif', 'svc'], kind: 'req', returnKind: 'res', delay: 0, dur: 1.4 }],
    },
    {
      short: 'Préférences',
      title: 'Préférences, opt-out et limites par utilisateur',
      badge: 'CONCEPT',
      body: [
        'Avant d’envoyer quoi que ce soit, l’API lit les **preferences** (préférences) : quels canaux pour quel type de notification, et les **opt-out** (désinscriptions). On garde aussi les **device tokens** (jetons d’appareil) : un utilisateur peut avoir plusieurs téléphones.',
        'Ce n’est pas qu’une politesse. Gmail exige des expéditeurs de plus de 5 000 messages par jour un **désabonnement en un clic** pour les e-mails marketing (en-têtes `List-Unsubscribe` et `List-Unsubscribe-Post`, RFC 8058), et un taux de spam signalé sous **0,30 %**. Chez Twilio, un destinataire qui répond « STOP » bloque les SMS suivants (erreur `21610`) jusqu’à ce qu’il réponde « START ».',
        'Enfin, un **rate limiting** (limitation de débit) **par utilisateur** : dans l’exercice, au plus 3 push marketing par jour, et des regroupements (« 5 nouveaux messages ») plutôt que cinq alertes. Les fournisseurs limitent aussi : FCM accepte au plus 240 messages par minute vers un même appareil Android, et APNs répond `429 TooManyRequests` quand trop de requêtes se suivent vers le même token.',
      ],
      show: withPrefs,
      states: { prefs: { badge: 'opt-out e-mail', status: 'ok' } },
      packets: [{ path: ['notif', 'prefs', 'notif'], kind: 'hs', delay: 0, dur: 1 }, push(0.6), sms(1.1)],
    },
    {
      short: 'Templates',
      title: 'Un template par type, canal et langue',
      badge: 'CONCEPT',
      body: [
        'Les services n’envoient pas de texte, mais un type et des données. Le **template** (modèle) transforme `order_shipped` + `{ "order": 48213 }` en titre de push, en e-mail HTML ou en SMS de quelques mots, dans la langue de l’utilisateur.',
        'Chaque canal a ses contraintes : le contenu d’un push APNs ne dépasse pas **4 Ko** (4 096 octets), et FCM fixe la même limite pour la plupart des messages. On garde le texte court et on met un lien vers l’app plutôt que tout le détail.',
        'Changer un texte ne doit pas demander un déploiement : les templates sont des données, versionnées, que l’équipe produit peut modifier.',
      ],
      show: withTpl,
      labels: [{ id: 'l-tpl', node: 'tpl', text: 'Ta commande {{order}} est en route', tone: 'code', dy: 90 }],
      packets: [{ path: ['notif', 'tpl', 'notif'], kind: 'hs', delay: 0, dur: 1 }, push(0.5), mail(0.9)],
    },
    {
      short: 'Queues',
      title: 'Une message queue et des workers par canal',
      badge: 'À RETENIR',
      body: [
        'Après l’API, chaque notification va dans une **message queue** (file de messages) **propre à son canal** : une pour les push, une pour les e-mails, une pour les SMS. Des **workers** la vident en appelant le fournisseur. Les queues absorbent les pics : la campagne du soir attend dans la file au lieu de faire tomber l’API.',
        'Pourquoi une file par canal ? Si le fournisseur SMS ne répond plus, ses workers restent bloqués sur des **timeouts** (délais d’expiration). Avec une file et des workers communs, les push attendraient derrière des SMS qui ne partiront pas. Séparer les canaux, c’est le **bulkhead** (cloison) vu dans la leçon « Timeouts & circuit breakers » : une panne reste dans son compartiment.',
        'Chaque canal a aussi son propre rythme : on règle le nombre de workers selon les limites de chaque fournisseur.',
      ],
      show: pipeline,
      states: { sms: { status: 'down', badge: 'timeout' }, 'w-sms': { status: 'hot', badge: 'bloqués' }, 'w-push': { status: 'ok', badge: 'push à l’heure' } },
      packets: [push(0), push(0.5), mail(0.8), sms(0.3, true), push(1.1)],
    },
    {
      short: 'Retries',
      title: 'Retries, exponential backoff et dead letter queue',
      badge: 'CONCEPT',
      body: [
        'D’abord, trier les erreurs. **Passagères** : FCM répond `503 UNAVAILABLE` ou `500 INTERNAL`, et demande de réessayer avec un **exponential backoff** (attente exponentielle), en respectant l’en-tête `Retry-After` s’il est présent. Pour `429 QUOTA_EXCEEDED`, FCM demande d’attendre au moins **1 minute** avant le premier **retry** (nouvel essai).',
        '**Définitives** : réessayer ne sert à rien. Si FCM répond `404 UNREGISTERED`, il faut supprimer le token et ne plus l’utiliser. APNs répond `410 Unregistered` avec la date à laquelle le token est devenu invalide : on arrête d’envoyer jusqu’à ce que l’appareil enregistre un token plus récent.',
        'Après un nombre maximal d’essais, le message part dans une **dead letter queue** (file des messages en échec), ou DLQ. Chez Amazon SQS, c’est le `maxReceiveCount` qui fixe ce nombre ; la DLQ isole les messages pour comprendre l’échec, puis les réinjecter (*redrive*). Les retries eux-mêmes suivent les règles de la leçon « Débiter une seule fois » : backoff et **jitter** (gigue).',
      ],
      show: withDlq,
      states: { sms: { status: 'down', badge: '503' }, 'q-sms': { status: 'warn', badge: 'retry dans 2 min' } },
      labels: [{ id: 'l-backoff', node: 'w-sms', text: '30 s · 1 · 2 · 4 · 8 min → DLQ', tone: 'code', dy: 95 }],
      packets: [sms(0, true), { path: ['w-sms', 'q-sms'], kind: 'hs', delay: 1.6, dur: 0.7 }, { path: ['w-sms', 'dlq'], kind: 'err', delay: 2.4, dur: 0.8 }, push(0.4)],
    },
    {
      short: 'Idempotency',
      title: 'Ne jamais notifier deux fois',
      badge: 'CONCEPT',
      body: [
        'Les doublons viennent de partout : le service émetteur republie un événement après un timeout, et une queue comme Amazon SQS (file standard) peut livrer **le même message plus d’une fois**. AWS le dit clairement : l’application doit être **idempotente**.',
        'On applique l’**idempotency** (idempotence) vue dans « Débiter une seule fois » : une **idempotency key** (clé d’idempotence) construite à partir de **l’événement** (`event_id` + canal + utilisateur), enregistrée avant l’envoi. Une clé déjà vue : on ignore. Une clé tirée au hasard à chaque mise en file ne reconnaîtrait pas la copie d’un événement.',
        'Reste un cas limite : le worker plante entre l’appel au fournisseur et l’enregistrement du résultat. Il faut choisir entre risquer un doublon (réessayer) ou risquer une perte (ne pas réessayer). Pour un code de connexion, un doublon est un moindre mal. À côté, APNs propose `apns-collapse-id` : les notifications avec le même identifiant s’affichent comme **une seule**. Utile pour remplacer une alerte, mais ça ne remplace pas la clé.',
      ],
      show: withKeys,
      states: { dedup: { badge: 'déjà vue → ignorée', status: 'ok' } },
      labels: [{ id: 'l-key', node: 'dedup', text: 'evt-9182:push:u-42', tone: 'code', dy: -95 }],
      packets: [
        { path: ['notif', 'dedup', 'notif'], kind: 'hs', delay: 0, dur: 0.8 },
        push(0.6),
        { path: ['svc', 'notif', 'dedup'], kind: 'err', delay: 1.6, dur: 1.2, stopAt: 0.95 },
      ],
    },
    {
      short: 'Suivi',
      title: 'Envoyé, délivré, ouvert',
      badge: 'CONCEPT',
      body: [
        'Chaque notification a un statut, et chaque étape a sa source. **Envoyé** : le fournisseur a accepté la requête. **Délivré** : c’est le fournisseur qui le dit, plus tard. Chez Twilio, `sent` signifie que l’opérateur a accepté le SMS, `delivered` qu’il a confirmé la livraison, `undelivered` qu’elle a échoué ; Twilio envoie un `POST` à ton URL `StatusCallback` à chaque changement.',
        '**Ouvert** : pour un e-mail, Amazon SES insère une image transparente de 1 × 1 pixel et compte son téléchargement. Ça ne marche qu’en HTML, et les protections de la vie privée ou le cache d’images faussent le chiffre. Pour un push, c’est l’app qui signale l’ouverture.',
        'Pour APNs, l’en-tête `apns-expiration` décide si une notification est gardée pour un appareil hors ligne : une date non nulle, APNs la stocke et réessaie ; `0`, il ne la stocke pas. Et les tokens vieillissent : FCM considère par défaut un token comme périmé après **un mois** sans connexion, et le supprime sur Android après **270 jours** d’inactivité.',
      ],
      show: full,
      packets: [push(0), { path: ['apns', 'track'], kind: 'hs', delay: 2, dur: 1 }, sms(0.5), { path: ['sms', 'track'], kind: 'hs', delay: 2.6, dur: 1 }, mail(1)],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Une erreur à bien classer.'],
      show: full,
      quiz: {
        question: 'APNs répond `410 Unregistered` à un push. Que fait le worker ?',
        choices: [
          'Il réessaie avec un exponential backoff',
          'Il envoie le message dans la DLQ pour le réessayer demain',
          'Il arrête d’envoyer à ce token et le marque comme invalide',
          'Il bascule l’utilisateur sur les SMS',
        ],
        answer: 2,
        explanation:
          'C’est une erreur définitive : le token n’est plus actif. Apple demande d’arrêter les envois jusqu’à ce que l’appareil enregistre un token plus récent. Réessayer ou passer par la DLQ ne ferait que gaspiller des appels. Le backoff est pour les erreurs passagères (503, 500, 429).',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : les notifications du soir',
      badge: 'EXERCICE',
      body: [],
      sandbox: notifySandbox,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['Le déroulé type, en 45 minutes.'],
      cheatsheet: {
        title: 'Système de notifications',
        sections: [
          {
            heading: 'Cadrage',
            items: [
              'Push, e-mail, SMS, déclenchés par des événements.',
              'Hypothèse : 50 M/jour, ~580/s, pic ~6 000/s.',
              '`POST /v1/notifications` → `202`, tout le reste en asynchrone.',
            ],
          },
          {
            heading: 'Architecture',
            items: [
              'Preferences (préférences) et opt-out (désinscriptions) lus avant l’envoi.',
              'Templates (modèles) par type × canal × langue ; push ≤ 4 Ko.',
              'Une **message queue** (file de messages) et des workers **par canal** : bulkhead (cloison).',
            ],
          },
          {
            heading: 'Fiabilité',
            items: [
              'Erreur passagère (503, 500, 429) : exponential backoff (attente exponentielle), `Retry-After`.',
              'Erreur définitive (FCM 404, APNs 410) : supprimer le token.',
              'Après N essais : dead letter queue (file des messages en échec).',
              'Idempotency key (clé d’idempotence) = `event_id` + canal + utilisateur.',
            ],
          },
          {
            heading: 'Utilisateur et suivi',
            items: [
              'Rate limiting (limitation de débit) par utilisateur, regroupements.',
              'Gmail : désabonnement en un clic, spam < 0,30 %. SMS : « STOP ».',
              'Statuts : envoyé → délivré (callbacks) → ouvert (pixel, app).',
            ],
          },
        ],
        questions: [
          {
            q: 'Le fournisseur SMS tombe pendant une heure. Que se passe-t-il ?',
            a: 'Seuls les SMS sont touchés : ils ont leur queue et leurs workers. Les envois échoués repartent avec un exponential backoff et du jitter ; au-delà du nombre maximal d’essais, ils vont dans la DLQ, d’où on les réinjecte après la panne. Pour les codes de connexion, on peut aussi basculer sur un second fournisseur SMS.',
          },
          {
            q: 'Comment évites-tu d’envoyer deux fois la même notification ?',
            a: 'Les queues livrent au moins une fois et les émetteurs republient : les doublons sont normaux. Chaque notification porte une idempotency key tirée de l’événement (event_id + canal + utilisateur), enregistrée avant l’envoi ; une clé déjà vue est ignorée. Le cas limite (plantage entre l’appel et l’enregistrement) se tranche selon le coût d’un doublon et celui d’une perte.',
          },
          {
            q: 'Comment mesures-tu si une notification a été lue ?',
            a: 'En plusieurs étapes : acceptée par le fournisseur, délivrée selon ses callbacks (Twilio StatusCallback, événements d’e-mail), ouverte selon un pixel de suivi (HTML seulement, chiffres faussés par la vie privée) ou un événement envoyé par l’app.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : une queue par canal et une DLQ',
      badge: 'PRATIQUE',
      body: [
        'Avec RabbitMQ, tu crées une queue pour les push et une pour les SMS, tu envoies une campagne pendant que le fournisseur SMS est en panne, puis tu fais échouer un SMS jusqu’à la dead letter queue. Redis te sert à écarter un doublon.',
      ],
      practice: {
        goal: 'Tu vois les push partir pendant que les SMS attendent dans leur propre queue, un SMS rejeté revenir marqué comme relivré puis finir dans la DLQ, et une idempotency key refuser la seconde copie d’un événement.',
        needs: ['labo', 'queue'],
        minutes: 20,
        steps: [
          {
            text: 'Démarre le labo et RabbitMQ (profil `queue`). RabbitMQ met quelques secondes à s’initialiser après le démarrage de son conteneur : la dernière ligne attend que son interface web réponde.',
            code: 'cd lab\ndocker compose up -d --build --wait\ndocker compose --profile queue up -d --wait rabbitmq\nuntil curl -s -o /dev/null "localhost:15672"; do sleep 2; done; echo "RabbitMQ est prêt"',
          },
          {
            text: 'Crée les queues. `notif.sms` reçoit deux arguments : un message rejeté sans remise en file part, par l’exchange par défaut (`""`), vers `notif.sms.dlq`.',
            code: `docker compose exec rabbitmq rabbitmqadmin declare queue --name notif.push --durable true\ndocker compose exec rabbitmq rabbitmqadmin declare queue --name notif.sms.dlq --durable true\ndocker compose exec rabbitmq rabbitmqadmin declare queue --name notif.sms --durable true --arguments '{"x-dead-letter-exchange": "", "x-dead-letter-routing-key": "notif.sms.dlq"}'`,
          },
          {
            text: 'La campagne du soir : 5 événements, chacun sur les deux canaux. Puis compte les messages en attente.',
            code: 'for i in 1 2 3 4 5; do docker compose exec rabbitmq rabbitmqadmin publish message --routing-key notif.push --payload "evt-${i}:push:u-42"; docker compose exec rabbitmq rabbitmqadmin publish message --routing-key notif.sms --payload "evt-${i}:sms:u-42"; done\ndocker compose exec rabbitmq rabbitmqctl list_queues name messages',
          },
          {
            text: 'Le fournisseur SMS est en panne : personne ne consomme `notif.sms`. Le worker push, lui, vide sa queue (lecture avec accusé de réception, `ack`). Recompte.',
            code: 'docker compose exec rabbitmq rabbitmqadmin get messages --queue notif.push --count 5 --ack-mode ack_requeue_false\ndocker compose exec rabbitmq rabbitmqctl list_queues name messages',
          },
          {
            text: 'Un worker SMS essaie quand même : le fournisseur répond `503`, il rejette le message en le remettant en file pour un retry. Au deuxième échec, il le rejette sans remise en file. Regarde la colonne `redelivered`, puis recompte.',
            code: 'docker compose exec rabbitmq rabbitmqadmin get messages --queue notif.sms --ack-mode reject_requeue_true\ndocker compose exec rabbitmq rabbitmqadmin get messages --queue notif.sms --ack-mode reject_requeue_false\ndocker compose exec rabbitmq rabbitmqctl list_queues name messages',
          },
          {
            text: 'Le service émetteur republie `evt-9182` après un timeout. Avant l’envoi, le worker enregistre la clé de l’événement, seulement si elle est absente (`NX`), pour 24 heures.',
            code: 'docker compose exec cache redis-cli SET dedup:evt-9182:push:u-42 1 NX EX 86400\ndocker compose exec cache redis-cli SET dedup:evt-9182:push:u-42 1 NX EX 86400',
          },
        ],
        check: [
          'Après la campagne : 5 messages dans `notif.push` et 5 dans `notif.sms`.',
          'Après le worker push : `notif.push 0`, `notif.sms 5`, `notif.sms.dlq 0`. La panne SMS n’a pas retenu les push.',
          'Les deux lectures SMS renvoient le même `evt-1:sms:u-42`, avec `redelivered` à `false` puis à `true`. Ensuite : `notif.sms 4` et `notif.sms.dlq 1`.',
          'Le premier `SET … NX` répond `OK`, le second `(nil)` : la copie est ignorée.',
        ],
        more: [
          'Lis le message de la DLQ avec `get messages --queue notif.sms.dlq --ack-mode ack_requeue_true` : son en-tête `x-death` indique la queue d’origine et le nombre de passages.',
          'Fais un redrive : une fois la panne finie, republie le message de la DLQ dans `notif.sms`, puis vide la DLQ.',
        ],
      },
    },
  ],
}

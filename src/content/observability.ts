import { Laptop } from 'lucide-react'
import type { Lesson } from '../lesson/types'
import type { PacketSpec } from '../iso/types'
import { incident, incidentNodes } from './sims/incident'

const edges = incident.edges({ placed: {}, settings: {} })
const base = ['users', 'gw', 'orders', 'pay', 'psp', 'e-users-gw', 'e-gw-orders', 'e-orders-pay', 'e-pay-psp', 'l-users']
const all = [...base, 'oncall', 'e-alert', 'l-oncall']
const TRIP = ['users', 'gw', 'orders', 'pay', 'psp', 'pay', 'orders', 'gw', 'users']

const trip = (delay: number, slow = false): PacketSpec => ({ path: TRIP, kind: slow ? 'err' : 'req', returnKind: slow ? 'err' : 'res', delay, dur: slow ? 4.4 : 2.6 })
const toOncall = (from: string, delay: number, kind: PacketSpec['kind'] = 'hs'): PacketSpec => ({ path: [from, 'oncall'], kind, delay, dur: 1 })

export const observability: Lesson = {
  id: 'observability',
  chapter: 'Production & multi-region',
  chapterIndex: 7,
  title: 'Observability : logs, metrics, traces',
  summary: 'Savoir qu’un problème existe, et où il se trouve, avant que les clients ne l’écrivent au support.',
  minutes: 14,
  level: 'Intermédiaire',
  scene: {
    nodes: incidentNodes,
    edges,
    labels: [
      { id: 'l-users', node: 'users', text: 'clients', icon: Laptop, dy: 88 },
      { id: 'l-oncall', node: 'oncall', text: 'on-call', icon: Laptop, dy: 88 },
    ],
  },
  objectives: [
    { text: 'Pourquoi les moyennes mentent', atStep: 4 },
    { text: 'Les trois signaux : logs, metrics, traces', atStep: 5 },
    { text: 'Alerter sur les symptômes', atStep: 6 },
    { text: 'Maîtriser le coût (sampling, cardinality)', atStep: 7 },
  ],
  steps: [
    {
      short: 'Lent, où ?',
      title: '« Le site est lent »',
      badge: 'PROBLÈME',
      body: [
        'Un client écrit au support : le paiement est lent. Une requête traverse **quatre services** et un **payment provider (PSP)** (prestataire de paiement) externe. Lequel est en cause ? Depuis quand ? Pour combien de clients ?',
        'Sans réponse rapide, l’équipe ouvre des terminaux au hasard. L’**observability** (observabilité), c’est pouvoir répondre à ces questions **depuis l’extérieur**, sans ajouter de code pendant l’incident.',
      ],
      show: base,
      states: { psp: { status: 'hot', badge: '3 s ?' } },
      packets: [trip(0), trip(0.9, true), trip(1.8)],
    },
    {
      short: 'Logs',
      title: 'Les logs : ce qui s’est passé',
      badge: 'CONCEPT',
      body: [
        'Un **log** (journal) raconte un événement : « paiement refusé pour la commande 812 ». Utile pour le détail, mais une phrase libre se cherche mal parmi des millions.',
        'On écrit des **structured logs** (logs structurés, en JSON, avec des champs), et on y ajoute un **request ID** (identifiant de requête) transmis d’un service à l’autre : on retrouve alors toutes les lignes d’une même requête.',
      ],
      show: base,
      labels: [{ id: 'l-log', node: 'pay', text: '{"niveau":"warn","request_id":"a91f","psp_ms":3012}', tone: 'code', dx: 250, dy: -50 }],
      packets: [trip(0, true)],
    },
    {
      short: 'Metrics',
      title: 'Les metrics : combien, à quelle vitesse',
      badge: 'CONCEPT',
      body: [
        'Une **metric** (métrique) est un nombre mesuré dans le temps : **requests per second (req/s)** (requêtes par seconde), erreurs, latence, mémoire. Peu coûteuse, elle sert aux **dashboards** (tableaux de bord) et aux **alerts** (alertes).',
        'Pour chaque service, trois metrics suffisent souvent à commencer, la méthode **RED** : **R**ate (débit), **E**rrors (erreurs), **D**uration (latence).',
      ],
      show: base,
      states: { gw: { badge: '1 200 req/s' }, orders: { badge: '0,1 % erreurs' }, pay: { badge: 'p99 3 s', status: 'warn' } },
      packets: [trip(0), trip(0.8), trip(1.6, true)],
    },
    {
      short: 'Percentiles',
      title: 'Les moyennes mentent',
      badge: 'À RETENIR',
      body: [
        'Si **5 %** des paiements prennent 3 secondes, la moyenne passe de 120 à 264 ms : rien d’alarmant. Pourtant, un client sur vingt attend.',
        'On mesure des **percentiles** : le **p99** est la latence sous laquelle tombent 99 % des requêtes. Ici, il passe de 180 ms à **3 s**. Et un utilisateur qui charge une page faisant 20 appels a de bonnes chances d’en subir au moins un lent.',
      ],
      show: base,
      states: { psp: { status: 'hot', badge: '3 s pour 5 %' } },
      packets: [trip(0), trip(0.6), trip(1.2, true), trip(1.8)],
      metrics: [
        { label: 'Moyenne', value: 264, unit: 'ms', tone: 'success' },
        { label: 'p99', value: 3000, unit: 'ms', tone: 'danger' },
      ],
    },
    {
      short: 'Traces',
      title: 'Les traces : le trajet d’une requête',
      badge: 'CONCEPT',
      body: [
        'Une **trace** suit une requête à travers tous les services. Chaque étape est un **span**, avec son début et sa durée ; un **trace ID** (identifiant de trace) est transmis dans les en-têtes (`traceparent`, standard **W3C Trace Context**, utilisé par défaut par **OpenTelemetry**).',
        'Affichée en cascade, elle montre d’un coup d’œil où le temps est passé : ici, 3 s sur 3,1 s chez le PSP. C’est le **distributed tracing** (traçage distribué).',
      ],
      show: base,
      labels: [
        { id: 'l-s1', node: 'gw', text: 'gateway ▕██████████▏ 3,1 s', tone: 'code', dx: 0, dy: -110 },
        { id: 'l-s2', node: 'psp', text: 'PSP ▕█████████▏ 3,0 s', tone: 'danger', dx: 210, dy: 0 },
      ],
      packets: [trip(0, true)],
    },
    {
      short: 'Alerts',
      title: 'Alerter sur ce que vivent les clients',
      badge: 'ASTUCE',
      body: [
        'Pendant cet incident, le CPU reste à 40 % : les serveurs **attendent**, ils ne calculent pas. Une alert « CPU > 80 % » ne sonne jamais.',
        'On alerte sur les **symptômes** (latence, erreurs, côté client), et on garde les **causes** (CPU, disque, queues) pour les dashboards qui aident à diagnostiquer. Chaque alert doit demander une **action** humaine.',
      ],
      show: all,
      states: { gw: { badge: 'CPU 40 %', status: 'ok' }, orders: { badge: 'CPU 38 %', status: 'ok' }, oncall: { badge: 'p99 > 500 ms', status: 'hot' } },
      packets: [trip(0, true), toOncall('orders', 1.4, 'err')],
    },
    {
      short: 'Coût',
      title: 'L’observability a un coût',
      badge: 'À RETENIR',
      body: [
        'Tracer 100 % des requêtes et tout journaliser coûte cher (dans cet exemple, 12 000 € par mois). On fait du **sampling** (échantillonnage) : garder 1 % des traces au hasard, et **toutes** celles qui sont lentes ou en erreur (**tail-based sampling**, échantillonnage en fin de trace).',
        'Attention aussi à la **cardinality** (cardinalité) des metrics : un **label** (étiquette) `user_id` crée une série par utilisateur. Prometheus déconseille ces labels à valeurs illimitées : on garde service, route, code HTTP.',
      ],
      show: all,
      packets: [trip(0), trip(0.6), toOncall('gw', 0.3), toOncall('pay', 0.9)],
      metrics: [
        { label: '100 % des traces', value: 12000, unit: '€/mois', tone: 'danger' },
        { label: '1 % + lentes', value: 900, unit: '€/mois', tone: 'success' },
      ],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Une question d’on-call (astreinte).'],
      show: all,
      quiz: {
        question: 'Le dashboard (tableau de bord) affiche une latence **moyenne** stable à 150 ms, mais des clients se plaignent de lenteurs. Que regarder en premier ?',
        choices: ['Le CPU des serveurs', 'Le p99 de la latence', 'Le nombre de lignes de log', 'La mémoire de la base'],
        answer: 1,
        explanation:
          'Une moyenne stable peut cacher une petite part de requêtes très lentes. Le p99 (ou p99,9) montre ce que vivent les clients les moins bien servis ; une trace d’une de ces requêtes dira ensuite où passe le temps.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : le paiement qui traîne',
      badge: 'EXERCICE',
      body: [],
      sandbox: incident,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['L’essentiel sur l’observability.'],
      cheatsheet: {
        title: 'Observability',
        sections: [
          {
            heading: 'Trois signaux',
            items: [
              '**Logs** (journaux) : événements détaillés, structurés, avec un **request ID** (id de requête).',
              '**Metrics** (métriques) : nombres dans le temps, peu coûteux, pour **alerts** (alertes) et **dashboards** (tableaux de bord).',
              '**Traces** : le trajet d’une requête, span par span (OpenTelemetry), c’est le **distributed tracing** (traçage distribué).',
            ],
          },
          {
            heading: 'Mesurer',
            items: [
              '**RED** par service : débit, erreurs, durée.',
              '**USE** par ressource : utilisation, saturation, erreurs.',
              'Percentiles (**p50, p99**), jamais seulement la moyenne.',
            ],
          },
          {
            heading: 'Alerts',
            items: ['Sur les **symptômes** vus par les clients.', 'Chaque alert demande une action.', 'Les causes vont dans les dashboards.'],
          },
          {
            heading: 'Coût',
            items: ['**Sampling** (échantillonnage) des traces : garder les lentes et les erreurs.', 'Limiter la **cardinality** (cardinalité) des **labels** (étiquettes).', 'Durées de **retention** (rétention) différentes par signal.'],
          },
        ],
        questions: [
          {
            q: 'Comment trouves-tu le service lent dans une architecture de microservices ?',
            a: 'Je pars de l’alert sur le p99 côté **API gateway** (passerelle d’API), je prends une trace d’une requête lente et je regarde le span le plus long. Les logs de ce service, filtrés par le **trace ID** (id de trace), donnent ensuite le détail.',
          },
          {
            q: 'Monitoring et observability, quelle différence ?',
            a: 'Le monitoring répond à des questions prévues à l’avance (ce dashboard, cette alert). L’**observability** (observabilité) permet de poser des questions nouvelles pendant un incident, grâce à des données riches et reliées entre elles (traces, structured logs, metrics avec labels).',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : la moyenne contre le p99',
      badge: 'PRATIQUE',
      body: ['Tu suis une requête dans les structured logs grâce à son request ID, puis tu envoies une charge où 5 % des requêtes sont lentes et tu compares la moyenne et le p99, dans k6 et dans Prometheus.'],
      practice: {
        goal: 'Tu vas voir une moyenne d’environ 270 ms, qui n’inquiète personne, à côté d’un p99 de 3 s, et un CPU qui reste bas pendant que les clients attendent.',
        needs: ['labo', 'k6', 'monitoring'],
        minutes: 20,
        steps: [
          {
            text: 'Démarre le labo avec Prometheus et Grafana. Prometheus lit la route `/metrics` de chaque instance toutes les 5 s.',
            code: 'cd lab\ndocker compose --profile monitoring up -d --build --wait',
          },
          {
            text: 'Envoie une requête avec ton propre **request ID**, puis retrouve-la dans les structured logs : une ligne JSON avec l’instance, le statut et la durée.',
            code: 'curl -s -i -H "X-Request-Id: essai-123" "localhost:8089/items/42"; echo\ndocker compose logs api | grep essai-123',
          },
          {
            text: 'Lance la charge : 100 req/s pendant 2 min sur `/slow`, dont 95 % répondent en 120 ms et **5 % en 3 s**. Laisse-la tourner dans ce terminal.',
            code: 'docker compose run --rm k6 run /scripts/observability.js',
          },
          {
            text: 'Dans un second terminal, dans le dossier `lab`, après une minute de charge : regarde le CPU des instances, puis demande à Prometheus la latence moyenne et le p99 sur la dernière minute. Tu peux aussi coller ces requêtes PromQL dans son interface, sur `localhost:9090`.',
            code: `docker stats --no-stream --format "{{.Name}} {{.CPUPerc}}" | grep api\ncurl -s "localhost:9090/api/v1/query" --data-urlencode 'query=sum(rate(http_request_duration_seconds_sum{route="/slow"}[1m])) / sum(rate(http_request_duration_seconds_count{route="/slow"}[1m]))'; echo\ncurl -s "localhost:9090/api/v1/query" --data-urlencode 'query=histogram_quantile(0.99, sum by (le) (rate(http_request_duration_seconds_bucket{route="/slow"}[1m])))'; echo`,
          },
          {
            text: 'Quand k6 a fini, lis la ligne `http_req_duration` de son résumé : moyenne (`avg`), médiane (`med`) et percentiles côte à côte.',
          },
        ],
        check: [
          'La ligne de log contient `"request_id":"essai-123"`, le nom de l’instance et `"ms":…`.',
          'Le CPU de chaque instance de l’API reste sous 20 % : une alert sur le CPU ne sonnerait pas.',
          'Prometheus donne une moyenne d’environ `0.27` s et un p99 d’environ `4.5` s : il l’estime à partir des buckets de l’histogramme, et 3 s tombe dans le bucket de 2,5 à 5 s.',
          'k6 affiche `avg` vers 270 à 290 ms, `med` vers 120 ms et `p(99)=3s` : la moyenne cache que 1 requête sur 20 attend 3 s.',
        ],
        more: [
          'Relance avec `-e SLOW_SHARE=0.005` (une requête lente sur 200) : la moyenne bouge-t-elle encore ? Et le p99 ?',
          'Écris l’alert que tu mettrais en place : sur quelle requête PromQL, avec quel seuil, et pendant combien de temps ?',
        ],
      },
    },
  ],
}

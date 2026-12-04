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
  chapter: 'En production',
  chapterIndex: 5,
  title: 'Observabilité : logs, métriques, traces',
  summary: 'Savoir qu’un problème existe, et où il se trouve, avant que les clients ne l’écrivent au support.',
  minutes: 14,
  level: 'Intermédiaire',
  scene: {
    nodes: incidentNodes,
    edges,
    labels: [
      { id: 'l-users', node: 'users', text: 'clients', icon: Laptop, dy: 88 },
      { id: 'l-oncall', node: 'oncall', text: 'astreinte', icon: Laptop, dy: 88 },
    ],
  },
  objectives: [
    { text: 'Pourquoi les moyennes mentent', atStep: 4 },
    { text: 'Les trois signaux : logs, métriques, traces', atStep: 5 },
    { text: 'Alerter sur les symptômes', atStep: 6 },
    { text: 'Maîtriser le coût (échantillonnage, cardinalité)', atStep: 7 },
  ],
  steps: [
    {
      short: 'Lent, où ?',
      title: '« Le site est lent »',
      badge: 'PROBLÈME',
      body: [
        'Un client écrit au support : le paiement est lent. Une requête traverse **quatre services** et un prestataire externe. Lequel est en cause ? Depuis quand ? Pour combien de clients ?',
        'Sans réponse rapide, l’équipe ouvre des terminaux au hasard. L’**observabilité**, c’est pouvoir répondre à ces questions **depuis l’extérieur**, sans ajouter de code pendant l’incident.',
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
        'Un **log** raconte un événement : « paiement refusé pour la commande 812 ». Utile pour le détail, mais une phrase libre se cherche mal parmi des millions.',
        'On écrit des logs **structurés** (JSON, avec des champs), et on y ajoute un **identifiant de requête** transmis d’un service à l’autre : on retrouve alors toutes les lignes d’une même requête.',
      ],
      show: base,
      labels: [{ id: 'l-log', node: 'pay', text: '{"niveau":"warn","request_id":"a91f","psp_ms":3012}', tone: 'code', dx: 250, dy: -50 }],
      packets: [trip(0, true)],
    },
    {
      short: 'Métriques',
      title: 'Les métriques : combien, à quelle vitesse',
      badge: 'CONCEPT',
      body: [
        'Une **métrique** est un nombre mesuré dans le temps : requêtes par seconde, erreurs, latence, mémoire. Peu coûteuse, elle sert aux tableaux de bord et aux alertes.',
        'Pour chaque service, trois métriques suffisent souvent à commencer, la méthode **RED** : **R**ate (débit), **E**rrors (erreurs), **D**uration (latence).',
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
        'Une **trace** suit une requête à travers tous les services. Chaque étape est un **span**, avec son début et sa durée ; un identifiant de trace est transmis dans les en-têtes (`traceparent`, standard **W3C Trace Context**, utilisé par défaut par **OpenTelemetry**).',
        'Affichée en cascade, elle montre d’un coup d’œil où le temps est passé : ici, 3 s sur 3,1 s chez le prestataire.',
      ],
      show: base,
      labels: [
        { id: 'l-s1', node: 'gw', text: 'passerelle ▕██████████▏ 3,1 s', tone: 'code', dx: 0, dy: -110 },
        { id: 'l-s2', node: 'psp', text: 'prestataire ▕█████████▏ 3,0 s', tone: 'danger', dx: 210, dy: 0 },
      ],
      packets: [trip(0, true)],
    },
    {
      short: 'Alertes',
      title: 'Alerter sur ce que vivent les clients',
      badge: 'ASTUCE',
      body: [
        'Pendant cet incident, le CPU reste à 40 % : les serveurs **attendent**, ils ne calculent pas. Une alerte « CPU > 80 % » ne sonne jamais.',
        'On alerte sur les **symptômes** (latence, erreurs, côté client), et on garde les **causes** (CPU, disque, files) pour les tableaux de bord qui aident à diagnostiquer. Chaque alerte doit demander une **action** humaine.',
      ],
      show: all,
      states: { gw: { badge: 'CPU 40 %', status: 'ok' }, orders: { badge: 'CPU 38 %', status: 'ok' }, oncall: { badge: 'p99 > 500 ms', status: 'hot' } },
      packets: [trip(0, true), toOncall('orders', 1.4, 'err')],
    },
    {
      short: 'Coût',
      title: 'L’observabilité a un coût',
      badge: 'À RETENIR',
      body: [
        'Tracer 100 % des requêtes et tout journaliser coûte cher (dans cet exemple, 12 000 € par mois). On **échantillonne** : garder 1 % des traces au hasard, et **toutes** celles qui sont lentes ou en erreur (échantillonnage en fin de trace).',
        'Attention aussi à la **cardinalité** des métriques : une étiquette `user_id` crée une série par utilisateur. Prometheus déconseille ces étiquettes à valeurs illimitées : on garde service, route, code HTTP.',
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
      body: ['Une question d’astreinte.'],
      show: all,
      quiz: {
        question: 'Le tableau de bord affiche une latence **moyenne** stable à 150 ms, mais des clients se plaignent de lenteurs. Que regarder en premier ?',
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
      body: ['L’essentiel sur l’observabilité.'],
      cheatsheet: {
        title: 'Observabilité',
        sections: [
          {
            heading: 'Trois signaux',
            items: [
              '**Logs** : événements détaillés, structurés, avec un id de requête.',
              '**Métriques** : nombres dans le temps, peu coûteux, pour alertes et tableaux de bord.',
              '**Traces** : le trajet d’une requête, span par span (OpenTelemetry).',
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
            heading: 'Alerter',
            items: ['Sur les **symptômes** vus par les clients.', 'Chaque alerte demande une action.', 'Les causes vont dans les tableaux de bord.'],
          },
          {
            heading: 'Coût',
            items: ['Échantillonner les traces (garder les lentes et les erreurs).', 'Limiter la cardinalité des étiquettes.', 'Durées de rétention différentes par signal.'],
          },
        ],
        questions: [
          {
            q: 'Comment trouves-tu le service lent dans une architecture de microservices ?',
            a: 'Je pars de l’alerte sur le p99 côté passerelle, je prends une trace d’une requête lente et je regarde le span le plus long. Les logs de ce service, filtrés par l’id de trace, donnent ensuite le détail.',
          },
          {
            q: 'Monitoring et observabilité, quelle différence ?',
            a: 'Le monitoring répond à des questions prévues à l’avance (ce tableau de bord, cette alerte). L’observabilité permet de poser des questions nouvelles pendant un incident, grâce à des données riches et reliées entre elles (traces, logs structurés, métriques avec étiquettes).',
          },
        ],
      },
    },
  ],
}

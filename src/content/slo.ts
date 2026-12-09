import { Laptop } from 'lucide-react'
import type { Lesson } from '../lesson/types'
import type { PacketSpec } from '../iso/types'
import { sloBudget, sloNodes } from './sims/sloBudget'

const edges = sloBudget.edges({ placed: {}, settings: {} })
const base = ['users', 'api', 'db', 'e-users-api', 'e-api-db', 'l-users']
const withProbe = [...base, 'probe', 'e-probe-api']
const all = [...withProbe, 'oncall', 'e-api-oncall', 'l-oncall']

const call = (delay: number, kind: PacketSpec['kind'] = 'req'): PacketSpec =>
  kind === 'err' ? { path: ['users', 'api', 'users'], kind: 'err', delay, dur: 1.6 } : { path: ['users', 'api', 'db', 'api', 'users'], kind, returnKind: 'res', delay, dur: 2.2 }
const ping = (delay: number, kind: PacketSpec['kind'] = 'hs'): PacketSpec => ({ path: ['probe', 'api', 'probe'], kind, delay, dur: 1.4 })
const page = (delay: number): PacketSpec => ({ path: ['api', 'oncall'], kind: 'err', delay, dur: 1 })

export const slo: Lesson = {
  id: 'slo',
  chapter: 'Production & multi-region',
  chapterIndex: 7,
  title: 'SLI, SLO et error budget',
  summary: 'Décider combien de fiabilité suffit, la mesurer comme les clients la vivent, et s’en servir pour arbitrer.',
  minutes: 14,
  level: 'Avancé',
  scene: {
    nodes: sloNodes,
    edges,
    labels: [
      { id: 'l-users', node: 'users', text: 'clients', icon: Laptop, dy: 88 },
      { id: 'l-oncall', node: 'oncall', text: 'on-call', icon: Laptop, dy: 88 },
    ],
  },
  objectives: [
    { text: 'SLI, SLO, SLA', atStep: 4 },
    { text: 'Ce que coûte chaque « 9 »', atStep: 5 },
    { text: 'L’error budget pour arbitrer', atStep: 6 },
    { text: 'Alerter sur la consommation du budget', atStep: 8 },
  ],
  steps: [
    {
      short: '100 % ?',
      title: '« Il faut que ça marche tout le temps »',
      badge: 'PROBLÈME',
      body: [
        'Viser 100 % d’**availability** (disponibilité) est impossible : le réseau du client, son opérateur, les dépendances tombent parfois. Et chaque « 9 » supplémentaire peut coûter beaucoup plus cher que le précédent (jusqu’à 100 fois, selon le livre SRE de Google).',
        'Viser trop haut, c’est aussi ne plus rien livrer, par peur de casser. Il faut décider **combien de fiabilité suffit**, et le mesurer.',
      ],
      show: base,
      packets: [call(0), call(0.7), call(1.4, 'err'), call(2.1)],
    },
    {
      short: 'SLI',
      title: 'Le SLI : mesurer comme le client',
      badge: 'CONCEPT',
      body: [
        'Un **SLI** (indicateur de niveau de service) est une mesure de ce que vit l’utilisateur, sous forme de ratio : **requêtes réussies / requêtes totales**, ou **requêtes en moins de 300 ms / requêtes totales**.',
        'Un **health check** (vérification de santé) qui appelle `/health` toutes les 30 s dit « le serveur tourne », pas « les clients sont servis » : si le paiement échoue, `/health` répond toujours 200.',
      ],
      show: withProbe,
      states: { probe: { badge: '/health : 200', status: 'ok' }, api: { badge: 'paiement : 500', status: 'warn' } },
      packets: [ping(0), call(0.4, 'err'), ping(1.2), call(1.6)],
    },
    {
      short: 'SLO',
      title: 'Le SLO : l’objectif',
      badge: 'CONCEPT',
      body: [
        'Un **SLO** (objectif de niveau de service) fixe un objectif sur le SLI, sur une période : « **99,9 %** des requêtes réussissent, sur 30 jours glissants ».',
        'Le **SLA** (accord de niveau de service) est la promesse contractuelle faite aux clients, avec des pénalités : 99,5 % par exemple. Le SLO interne est **plus exigeant** que le SLA, pour réagir avant de rompre le contrat.',
      ],
      show: base,
      labels: [{ id: 'l-slo', node: 'api', text: 'SLO 99,9 % · SLA 99,5 %', tone: 'note', dx: 0, dy: -110 }],
      packets: [call(0), call(0.7), call(1.4)],
    },
    {
      short: 'Les neufs',
      title: 'Ce que coûte chaque « 9 »',
      badge: 'À RETENIR',
      body: [
        'Sur 30 jours : **99 %** autorise 7 h 12 d’erreurs, **99,9 %** 43 minutes, **99,99 %** 4 minutes, **99,999 %** 26 secondes.',
        'Et un service ne peut pas faire mieux que ce dont il dépend : une API qui appelle une base à 99,95 % puis un prestataire à 99,9 % est au mieux à 99,95 % × 99,9 % ≈ **99,85 %**. Les availabilities se **multiplient**.',
        'À l’inverse, deux composants **en parallèle**, dont un seul suffit, se couvrent : 1 − (1 − 99,9 %) × (1 − 99,9 %) = **99,9999 %**. C’est tout l’intérêt de la **redundancy** (redondance).',
      ],
      show: base,
      states: { db: { badge: '99,95 %' } },
      metrics: [
        { label: '99,9 %', value: 43, unit: 'min/mois', tone: 'success' },
        { label: '99,99 %', value: 4, unit: 'min/mois', tone: 'warn' },
        { label: '99,999 %', value: 26, unit: 's/mois', tone: 'danger' },
      ],
      packets: [call(0), call(0.8)],
    },
    {
      short: 'Budget',
      title: 'L’error budget',
      badge: 'À RETENIR',
      body: [
        'Un SLO de 99,9 % donne un **error budget** (budget d’erreur) de 0,1 % d’erreurs : 43 minutes par mois. C’est un outil de décision partagé entre produit et exploitation.',
        'Il reste du budget ? On livre, on expérimente. Il est épuisé ? On décrète un **feature freeze** (gel des nouveautés) et on consacre l’effort à la fiabilité jusqu’à ce qu’il se reconstitue. Plus besoin de débattre au ressenti.',
      ],
      show: base,
      states: { api: { badge: 'budget : 62 %', status: 'ok' } },
      packets: [call(0), call(0.6, 'err'), call(1.2), call(1.8)],
    },
    {
      short: 'Alerts',
      title: 'Une alert à chaque erreur ?',
      badge: 'PROBLÈME',
      body: [
        'Une **alert** (alerte) par erreur, c’est 200 alerts par mois : l’**on-call** (astreinte) ne les lit plus et rate la vraie panne. Un seuil fixe (« > 1 % pendant 5 min ») attrape la panne franche, mais pas la **fuite lente** à 0,4 % qui dure deux jours et mange plus d’un quart du budget d’un SLO à 99,9 %.',
      ],
      show: all,
      states: { oncall: { badge: 'encore une alert', status: 'hot' } },
      packets: [call(0, 'err'), page(0.8), call(1.2, 'err'), page(2)],
    },
    {
      short: 'Burn rate',
      title: 'Alerter sur la vitesse de consommation',
      badge: 'ASTUCE',
      body: [
        'Le **burn rate** mesure à quelle vitesse le budget fond : 1 signifie « au rythme qui l’épuise pile en 30 jours ». Le SRE Workbook de Google recommande, pour 99,9 % : réveiller l’on-call à **14,4× sur 1 heure** (2 % du budget brûlés, une panne franche) ou **6× sur 6 heures** (5 %), et ouvrir un ticket à **1× sur 3 jours** (10 %, une fuite lente).',
        'Ainsi, une erreur isolée ne réveille personne, mais une fuite qui menace le mois est vue avant d’avoir vidé le budget.',
      ],
      show: all,
      states: { oncall: { badge: 'burn rate 6× sur 6 h', status: 'warn' } },
      packets: [call(0), call(0.5, 'err'), call(1), page(1.5)],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Une question de fiabilité.'],
      show: all,
      quiz: {
        question: 'Ton service a consommé tout son error budget du mois au 12e jour. Que fait l’équipe ?',
        choices: ['Rien : le SLO n’est qu’un indicateur', 'Elle relève l’objectif pour se motiver', 'Elle gèle les nouveautés risquées et travaille la fiabilité', 'Elle supprime les alerts'],
        answer: 2,
        explanation:
          'C’est le rôle du budget : tant qu’il en reste, on prend des risques pour livrer ; une fois épuisé, c’est le feature freeze : la priorité passe à la fiabilité (correctifs, tests, automatisation) jusqu’à ce qu’il se reconstitue.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : un mois d’on-call',
      badge: 'EXERCICE',
      body: [],
      sandbox: sloBudget,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['L’essentiel sur les SLO.'],
      cheatsheet: {
        title: 'SLI, SLO, error budget',
        sections: [
          {
            heading: 'Définitions',
            items: [
              '**SLI** (indicateur de niveau de service) : ratio mesuré côté utilisateur (réussites / total).',
              '**SLO** (objectif de niveau de service) : objectif sur une période (99,9 % sur 30 jours).',
              '**SLA** (accord de niveau de service) : promesse contractuelle, moins exigeante que le SLO.',
            ],
          },
          {
            heading: 'Les neufs (30 jours)',
            items: ['99 % → 7 h 12', '99,9 % → 43 min', '99,99 % → 4 min 19 s', 'Dépendances en série : les **availabilities** (disponibilités) se multiplient.', 'En parallèle : 1 − (1 − A) × (1 − B).'],
          },
          {
            heading: 'Error budget',
            items: ['**Error budget** (budget d’erreur) = 100 % − SLO.', 'Reste du budget : on livre.', 'Budget épuisé : **feature freeze** (gel des nouveautés), priorité fiabilité.'],
          },
          {
            heading: 'Alerts',
            items: ['**Alerts** (alertes) sur le **burn rate**, pas sur chaque erreur.', 'SRE Workbook : 14,4× sur 1 h, 6× sur 6 h (alert), 1× sur 3 jours (ticket).', 'Chaque alert demande une action.'],
          },
        ],
        questions: [
          {
            q: 'Quel SLO choisirais-tu pour ce service ?',
            a: 'Je pars de ce dont les utilisateurs ont besoin et de ce que permettent les dépendances, je reste au-dessus du SLA, et je mesure d’abord l’existant. Par exemple 99,9 % pour une API de produit ; plus seulement si le coût est justifié.',
          },
          {
            q: 'Pourquoi ne pas viser 100 % ?',
            a: 'C’est impossible (réseau, dépendances, erreurs humaines), chaque « 9 » coûte bien plus cher que le précédent, et les clients ne perçoivent pas la différence au-delà de la fiabilité de leur propre connexion. Un error budget laisse de la place pour livrer.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : mesurer un SLI et son burn rate',
      badge: 'PRATIQUE',
      body: ['Sous une charge constante, tu coupes la base une dizaine de secondes, puis tu calcules avec Prometheus le SLI de la route des produits, le burn rate et la part d’error budget consommée.'],
      practice: {
        goal: 'Tu vas voir `/health` répondre 200 pendant que les clients reçoivent des 500, puis chiffrer ce que dix secondes de panne coûtent à un SLO de 99,9 %.',
        needs: ['labo', 'k6', 'monitoring'],
        minutes: 20,
        steps: [
          {
            text: 'Démarre le labo avec Prometheus.',
            code: 'cd lab\ndocker compose --profile monitoring up -d --build --wait',
          },
          {
            text: 'Lance 50 req/s sur des produits au hasard pendant 2 min, et laisse k6 tourner dans ce terminal.',
            code: 'docker compose run --rm -e TARGET=random-items -e RATE=50 -e DURATION=2m k6 run /scripts/load.js',
          },
          {
            text: 'Dans un second terminal, dans le dossier `lab`, après une trentaine de secondes : arrête la base, compare le **health check** et une vraie requête client, puis rallume la base 10 s plus tard.',
            code: 'docker compose stop db\ncurl -s "localhost:8089/health"; echo\ncurl -s -w " %{http_code}\\n" "localhost:8089/items/1"\nsleep 10\ndocker compose start db --wait',
          },
          {
            text: 'Quand k6 a fini, lis `http_req_failed` dans son résumé. Calcule ensuite tout de suite, avec Prometheus, le **SLI** des 3 dernières minutes : la part de requêtes sur `/items/:id` qui n’ont pas fini en 5xx.',
            code: `curl -s "localhost:9090/api/v1/query" --data-urlencode 'query=sum(rate(http_requests_total{route="/items/:id",status!~"5.."}[3m])) / sum(rate(http_requests_total{route="/items/:id"}[3m]))'; echo`,
          },
          {
            text: 'Calcule le **burn rate** sur la même fenêtre : la part d’erreurs divisée par l’error budget d’un SLO à 99,9 %, soit 0,001.',
            code: `curl -s "localhost:9090/api/v1/query" --data-urlencode 'query=(1 - sum(rate(http_requests_total{route="/items/:id",status!~"5.."}[3m])) / sum(rate(http_requests_total{route="/items/:id"}[3m]))) / 0.001'; echo`,
          },
          {
            text: 'Fais le compte de l’error budget à la main : à 50 req/s, un mois de 30 jours compte 129,6 millions de requêtes, et un SLO de 99,9 % en autorise 0,1 % en erreur. Quelle part du budget du mois ces quelques secondes ont-elles brûlée ?',
          },
        ],
        check: [
          'Base arrêtée : `/health` répond toujours `{"ok":true,…}` alors que `/items/1` renvoie une erreur `500`.',
          'k6 compte environ 9 % de requêtes en échec, soit un peu plus de 500 sur 6 000 : une dizaine de secondes de panne.',
          'Le SLI des 3 dernières minutes tombe entre 0,90 et 0,94 environ, très loin des 0,999 visés ; le burn rate dépasse 50, bien au-dessus du seuil de 14,4.',
          'Environ 550 erreurs sur un budget de 129 600 : un peu plus de 0,4 % du budget du mois.',
        ],
        more: [
          'Sur une fenêtre d’une heure à trafic constant, ces 550 erreurs donneraient quel burn rate ? La règle « 14,4× sur 1 h » réveillerait-elle l’on-call ?',
          'Combien de pannes de ce genre ce service peut-il encaisser dans le mois avant d’épuiser son error budget ?',
        ],
      },
    },
  ],
}

import { Laptop } from 'lucide-react'
import type { Lesson } from '../lesson/types'
import type { PacketSpec } from '../iso/types'
import { payEdges, payNodes, payOnce as payOnceSandbox } from './sims/payOnceSim'

const edges = payEdges(true)
const base = ['users', 'l-users', 'api', 'psp', 'e-users', 'e-psp']
const withKeys = [...base, 'db', 'e-db']

const pay = (delay: number): PacketSpec => ({ path: ['users', 'api', 'psp', 'api', 'users'], kind: 'req', returnKind: 'res', delay, dur: 2 })
const lost = (delay: number): PacketSpec => ({ path: ['api', 'psp', 'api'], kind: 'req', returnKind: 'err', delay, dur: 1.4, stopAt: 0.8 })
const check = (delay: number): PacketSpec => ({ path: ['api', 'db', 'api'], kind: 'hs', delay, dur: 0.8 })

export const payOnce: Lesson = {
  id: 'pay-once',
  chapter: 'Problèmes classiques',
  chapterIndex: 8,
  title: 'Débiter une seule fois',
  summary: 'Réessayer un paiement sans jamais débiter deux fois : idempotency keys (clés d’idempotence), backoff et state machine (machine à états).',
  minutes: 12,
  level: 'Intermédiaire',
  scene: { nodes: payNodes, edges, labels: [{ id: 'l-users', node: 'users', text: 'clients', icon: Laptop, dy: 80 }] },
  objectives: [
    { text: 'Pourquoi un appel peut laisser dans le doute', atStep: 1 },
    { text: 'L’idempotency key', atStep: 3 },
    { text: 'Réessayer sans noyer le PSP', atStep: 4 },
  ],
  steps: [
    {
      short: 'Le doute',
      title: 'Trois façons d’échouer',
      badge: 'PROBLÈME',
      body: [
        'L’API appelle le **payment provider** (prestataire de paiement), ou PSP. Stripe décrit trois façons dont un appel réseau peut échouer : la connexion échoue avant d’arriver ; l’appel casse **pendant** le traitement ; ou le traitement **réussit**, mais la connexion coupe avant la réponse.',
        'Dans les deux derniers cas, l’API ne sait pas si le client a été débité. Abandonner, c’est peut-être annuler un paiement réussi. Réessayer naïvement, c’est peut-être **débiter deux fois**.',
      ],
      show: base,
      states: { api: { badge: 'débité ou pas ?', status: 'warn' } },
      packets: [pay(0), lost(2.2)],
    },
    {
      short: 'Clé',
      title: 'L’idempotency key',
      badge: 'CONCEPT',
      body: [
        'Chaque demande porte une **idempotency key** (clé d’idempotence), dans l’en-tête `Idempotency-Key`. Chez Stripe, le résultat du premier appel est enregistré avec la clé : un **retry** (nouvel essai) avec la même clé renvoie **la réponse enregistrée**, même une erreur `500`, au lieu de refaire le paiement.',
        'Stripe compare aussi les paramètres à ceux du premier appel et renvoie une erreur s’ils diffèrent. Les clés font jusqu’à **255 caractères** ; Stripe suggère des UUID v4 et peut les effacer une fois qu’elles ont **au moins 24 h**.',
      ],
      show: withKeys,
      states: { db: { badge: 'clé → réponse', status: 'ok' } },
      packets: [check(0), pay(0.5), check(2.8)],
    },
    {
      short: 'Quelle clé',
      title: 'Une clé par opération, pas par essai',
      badge: 'À RETENIR',
      body: [
        'La clé doit désigner **l’opération** : la même pour tous les essais du même paiement. Une clé neuve à chaque essai ne protège de rien. En pratique, on la crée avec la commande, on l’enregistre, et on la renvoie à chaque essai, y compris après un double clic.',
        'Stripe déconseille d’y mettre des données sensibles (e-mail, identifiant personnel). Et le résultat n’est enregistré que si le traitement a commencé : un échec de validation peut être retenté avec la même clé.',
      ],
      show: withKeys,
      labels: [{ id: 'l-key', node: 'db', text: 'Idempotency-Key: commande-48213', tone: 'code', dy: 95 }],
      packets: [check(0), pay(0.5), { path: ['users', 'api'], kind: 'req', delay: 1, dur: 0.7 }, check(1.7)],
    },
    {
      short: 'Réessayer',
      title: 'Réessayer, mais pas tous en même temps',
      badge: 'CONCEPT',
      body: [
        'Réessayer tout de suite, c’est retomber dans la même panne, et l’aggraver. Le client de Stripe attend un temps proportionnel à **2ⁿ**, n étant le nombre d’échecs : c’est l’**exponential backoff** (attente exponentielle).',
        'Si des milliers de clients attendent exactement la même durée, ils reviennent tous ensemble (le *thundering herd*). On ajoute donc un peu de **hasard** à chaque attente : le *jitter*.',
      ],
      show: withKeys,
      states: { psp: { badge: '503', status: 'hot' } },
      labels: [{ id: 'l-backoff', node: 'api', text: '1 s · 2 s · 4 s · 8 s (± hasard)', tone: 'code', dy: -100 }],
      packets: [lost(0), { path: ['api', 'psp', 'api'], kind: 'hs', delay: 1, dur: 1.2 }, { path: ['api', 'psp', 'api'], kind: 'hs', delay: 2.6, dur: 1.2 }],
    },
    {
      short: 'Standard',
      title: 'Un en-tête en cours de normalisation',
      badge: 'ASTUCE',
      body: [
        'L’IETF prépare un standard pour cet en-tête : le brouillon *The Idempotency-Key HTTP Header Field*, pas encore une RFC. Il propose `400` si la clé manque, `409` si une requête avec la même clé est encore en cours, `422` si la clé est réutilisée avec un autre contenu.',
        'Il demande aussi de documenter combien de temps les clés sont gardées. Une API qui s’en inspire paraît familière à ses clients.',
      ],
      show: withKeys,
      packets: [check(0), pay(0.5)],
    },
    {
      short: 'États',
      title: 'Un paiement est une state machine',
      badge: 'CONCEPT',
      body: [
        'Chez Stripe, un PaymentIntent est une **state machine** (machine à états) qui passe par des statuts précis : `requires_payment_method`, `requires_confirmation`, `requires_action` (par exemple une validation 3D Secure), `processing`, `requires_capture`, `succeeded`, `canceled`. Un paiement échoué revient à `requires_payment_method` pour être relancé.',
        'On peut aussi faire une **authorization** (autorisation) puis une **capture** plus tard (à l’expédition). En général, une authorization de carte en ligne reste valable **7 jours**, avec des exceptions selon le réseau et le pays ; passé ce délai, les fonds sont libérés et le paiement passe à `canceled`.',
      ],
      show: withKeys,
      labels: [{ id: 'l-states', node: 'psp', text: 'requires_capture → succeeded', tone: 'code', dy: -100 }],
      packets: [pay(0)],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Un appel qui ne répond pas.'],
      show: withKeys,
      quiz: {
        question: 'L’appel au PSP tombe en timeout (délai dépassé). Que fais-tu ?',
        choices: [
          'J’affiche « Paiement refusé » au client',
          'Je réessaie avec une nouvelle idempotency key',
          'Je réessaie avec la même clé, après une attente croissante',
          'Je réessaie immédiatement, dix fois de suite',
        ],
        answer: 2,
        explanation:
          'Le paiement a peut-être réussi. Avec la même clé, le PSP renvoie le résultat du premier appel s’il a été traité, et ne débite pas deux fois. L’attente croissante (avec jitter) évite d’aggraver une panne.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : le bouton « Payer »',
      badge: 'EXERCICE',
      body: [],
      sandbox: payOnceSandbox,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['L’essentiel pour débiter une seule fois.'],
      cheatsheet: {
        title: 'Débiter une seule fois',
        sections: [
          {
            heading: 'Le doute',
            items: ['Un timeout (délai dépassé) ne dit pas si le paiement a eu lieu.', 'Abandonner : paiement réussi perdu.', 'Réessayer sans clé : débit en double.'],
          },
          {
            heading: 'Idempotency',
            items: ['En-tête `Idempotency-Key` sur chaque `POST`.', 'Même clé = réponse enregistrée renvoyée.', 'Une idempotency key (clé d’idempotence) par opération, créée avec la commande.'],
          },
          {
            heading: 'Retry (nouvel essai)',
            items: ['Exponential backoff (attente exponentielle) : attente ∝ 2ⁿ.', 'Jitter contre les retours simultanés.', 'Brouillon IETF : 400, 409, 422.'],
          },
          {
            heading: 'State machine (machine à états)',
            items: ['PaymentIntent : `requires_*`, `processing`, `succeeded`, `canceled`.', 'Authorization (autorisation) puis capture.', 'Authorization carte : 7 jours en général.'],
          },
        ],
        questions: [
          {
            q: 'Comment garantis-tu qu’un client n’est jamais débité deux fois ?',
            a: 'Chaque paiement reçoit une idempotency key liée à la commande, enregistrée avant l’appel et renvoyée à chaque essai. Le payment provider (PSP), ou mon API, mémorise la réponse associée à la clé et la renvoie au lieu de rejouer l’opération. Les retries se font avec un exponential backoff et du jitter.',
          },
          {
            q: 'Que se passe-t-il si deux requêtes arrivent en même temps avec la même clé ?',
            a: 'La seconde ne doit pas lancer un deuxième traitement. Le brouillon IETF propose de répondre 409 tant que la première est en cours ; le client réessaie ensuite et reçoit la réponse enregistrée.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : le timeout qui débite quand même',
      badge: 'PRATIQUE',
      body: ['Tu ralentis la base avec Toxiproxy pour que le client abandonne avant la réponse, puis tu compares un retry sans clé et un retry avec la même idempotency key.'],
      practice: {
        goal: 'Un client qui tombe en timeout croit que le paiement a échoué, alors qu’il a été enregistré. Un retry sans clé crée un deuxième paiement ; avec la même `Idempotency-Key`, l’API renvoie le paiement déjà enregistré (`replayed: true`).',
        needs: ['labo', 'chaos'],
        minutes: 20,
        steps: [
          {
            text: 'Démarre le labo avec Toxiproxy, crée un proxy vers la base, et fais passer l’API par lui.',
            code: 'cd lab\ndocker compose --profile chaos up -d --build --wait\ncurl -s -X POST "localhost:8474/proxies" -d \'{"name":"db","listen":"0.0.0.0:15432","upstream":"db:5432"}\'\nPGHOST=toxiproxy PGPORT=15432 docker compose up -d --wait api\ncurl -s "localhost:8089/payments/count"',
          },
          {
            text: 'Rends la base lente : 1 s de latence sur chaque réponse. Le paiement prend alors au moins 1 s.',
            code: 'curl -s -X POST "localhost:8474/proxies/db/toxics" -d \'{"name":"lent","type":"latency","attributes":{"latency":1000}}\'',
          },
          {
            text: 'Paie en abandonnant au bout de 0,5 s (`-m 0.5`), comme un client pressé. Attends 5 s, puis compte les paiements.',
            code: `curl -sS -m 0.5 -X POST "localhost:8089/payments" -d '{"amount":2500}'; echo\nsleep 5; curl -s "localhost:8089/payments/count"`,
          },
          {
            text: 'Le retry naïf : le client renvoie le même paiement, sans clé.',
            code: `curl -sS -m 0.5 -X POST "localhost:8089/payments" -d '{"amount":2500}'; echo\nsleep 5; curl -s "localhost:8089/payments/count"`,
          },
          {
            text: 'Avec une idempotency key : premier essai abandonné, puis deux retries avec **la même** clé, en laissant cette fois 10 s à la réponse.',
            code: `curl -sS -m 0.5 -X POST "localhost:8089/payments" -H "Idempotency-Key: commande-48213" -d '{"amount":2500}'; echo\ncurl -s -m 10 -X POST "localhost:8089/payments" -H "Idempotency-Key: commande-48213" -d '{"amount":2500}'; echo\ncurl -s -m 10 -X POST "localhost:8089/payments" -H "Idempotency-Key: commande-48213" -d '{"amount":2500}'; echo\ncurl -s "localhost:8089/payments/count"`,
          },
          {
            text: 'Remets le labo en état : retire la latence et rebranche l’API directement sur la base.',
            code: 'curl -s -X DELETE "localhost:8474/proxies/db/toxics/lent"\ndocker compose up -d --wait api',
          },
        ],
        check: [
          'Étape 3 : `curl: (28) Operation timed out` au bout d’environ 500 ms, et pourtant le compte a augmenté de 1 : le paiement a eu lieu.',
          'Étape 4 : encore un timeout, et le compte augmente encore de 1. Le client a payé deux fois.',
          'Étape 5 : un timeout, puis deux fois le même `{"id":"…","amount":2500,"replayed":true}` avec le même `id`. Le compte n’a augmenté que de 1 pour les trois essais.',
        ],
        more: [
          'Relance l’étape 3 avec `curl --retry 3`, qui réessaie après un timeout avec une attente qui double à chaque fois : combien de paiements sont créés sans clé ? Et avec une clé ?',
          'Renvoie la clé `commande-48213` avec `{"amount":9900}` : que répond l’API ? Que propose Stripe dans ce cas ?',
        ],
      },
    },
  ],
}

import { CreditCard, Laptop, Sparkles, Store } from 'lucide-react'
import type { Lesson } from '../lesson/types'
import type { PacketSpec } from '../iso/types'
import { cascade } from './sims/cascade'

const all = ['users', 'front', 'pay', 'reco', 'e-users-front', 'e-front-pay', 'e-front-reco', 'l-users']

const checkout = (delay: number, ok = true): PacketSpec => ({
  path: ['users', 'front', 'pay', 'front', 'users'],
  kind: 'req',
  returnKind: ok ? 'res' : 'err',
  delay,
  dur: 2.2,
})
const stuck = (delay: number): PacketSpec => ({ path: ['users', 'front', 'reco'], kind: 'req', delay, dur: 1.4, stopAt: 0.97 })

export const resilience: Lesson = {
  id: 'resilience',
  chapter: 'Async & fiabilité',
  chapterIndex: 4,
  title: 'Timeouts & circuit breakers',
  summary: 'Empêcher la panne d’un petit service de faire tomber tout le site.',
  minutes: 13,
  level: 'Avancé',
  scene: {
    nodes: [
      { id: 'users', shape: 'laptop', at: [-7, 2] },
      { id: 'front', shape: 'block', at: [-1, 2], icon: Store, title: 'Boutique', height: 1.5 },
      { id: 'pay', shape: 'block', at: [5, -3], icon: CreditCard, title: 'Paiement' },
      { id: 'reco', shape: 'block', at: [5, 7], icon: Sparkles, title: 'Recos' },
    ],
    edges: [
      { id: 'e-users-front', from: 'users', to: 'front', arrow: 'both' },
      { id: 'e-front-pay', from: 'front', to: 'pay', via: [[2, 2], [2, -3]], arrow: 'both' },
      { id: 'e-front-reco', from: 'front', to: 'reco', via: [[2, 2], [2, 7]], arrow: 'both' },
    ],
    labels: [{ id: 'l-users', node: 'users', text: 'clients', icon: Laptop, dy: 92 }],
  },
  objectives: [
    { text: 'Comment une panne lente se propage', atStep: 2 },
    { text: 'Timeouts et retries raisonnables', atStep: 4 },
    { text: 'Le circuit breaker et ses trois états', atStep: 5 },
    { text: 'Graceful degradation et bulkheads', atStep: 7 },
  ],
  steps: [
    {
      short: 'Lent',
      title: 'Un service qui ne répond plus',
      badge: 'PROBLÈME',
      body: [
        'La boutique appelle le service de **recommandations** pour chaque page. Ce soir, il ne plante pas : il **ne répond plus**. Pas d’erreur, juste du silence.',
        'Chaque page attend. Le thread qui la traite reste bloqué, et le compteur de threads occupés grimpe : **80, 120, 160…**',
      ],
      show: all,
      states: { reco: { status: 'down', badge: 'ne répond plus' }, front: { status: 'warn', badge: '160 / 200 threads', load: 0.8 } },
      packets: [stuck(0), stuck(0.4), stuck(0.8), stuck(1.2), checkout(0.6)],
    },
    {
      short: 'Cascade',
      title: 'La cascading failure',
      badge: 'PROBLÈME',
      body: [
        'Deux secondes plus tard, les **200 threads** sont tous bloqués sur les recommandations. La boutique ne peut plus rien traiter… y compris le **paiement**, qui marche pourtant très bien.',
        'Un service secondaire a fait tomber le site entier. C’est une **cascading failure** (panne en cascade) : une défaillance qui s’amplifie d’elle-même, à laquelle le livre SRE de Google consacre tout un chapitre.',
      ],
      show: all,
      states: { reco: { status: 'down' }, front: { status: 'hot', badge: '200 / 200 threads', load: 1.2 } },
      packets: [stuck(0), stuck(0.5), { path: ['users', 'front'], kind: 'err', delay: 0.3, dur: 0.8, stopAt: 0.95 }, { path: ['users', 'front'], kind: 'err', delay: 1.1, dur: 0.8, stopAt: 0.95 }],
      metrics: [{ label: 'Paiement', value: 0, unit: '%', tone: 'danger' }],
    },
    {
      short: 'Timeout',
      title: 'Toujours un timeout',
      badge: 'À RETENIR',
      body: [
        'Beaucoup de clients HTTP attendent **indéfiniment** par défaut (c’est le cas de `requests` en Python). Règle n° 1 : **chaque appel réseau a un timeout** (délai d’attente).',
        'Pas n’importe lequel : les recos répondent en 40 ms d’habitude, donc 500 ms suffit largement. Avec 30 s, 100 pages/s bloqueraient 3 000 threads : autant ne rien mettre.',
        'Au bout du délai, la page s’affiche sans recommandations, et le thread est libéré.',
      ],
      show: all,
      states: { reco: { status: 'down' }, front: { badge: '55 / 200 threads', load: 0.3 } },
      labels: [{ id: 'l-timeout', node: 'front', text: 'timeout = 500 ms', tone: 'code', dy: -125 }],
      packets: [
        { path: ['users', 'front', 'reco'], kind: 'req', delay: 0, dur: 1.2, stopAt: 0.97 },
        { path: ['front', 'users'], kind: 'res', delay: 1.3, dur: 0.7 },
        checkout(0.5),
      ],
    },
    {
      short: 'Retries',
      title: 'Relancer, mais pas n’importe comment',
      badge: 'CONCEPT',
      body: [
        'Un échec ponctuel se règle souvent en **réessayant** : c’est le **retry** (nouvelle tentative). Mais sur un service déjà saturé, chaque retry **ajoute** de la charge : c’est la **retry storm** (tempête de relances).',
        'Si chaque couche fait 3 tentatives, et qu’il y a 3 couches, un appel peut en devenir 27 (243 avec 5 couches). Règles : peu de retries, **exponential backoff** (attente exponentielle) + **jitter** (gigue), un **retry budget** (budget de relances : chez Google, pas plus de 10 % de retries par client), et seulement sur les opérations idempotentes.',
      ],
      show: all,
      states: { reco: { status: 'hot', badge: '× 3 retries' } },
      packets: [0, 0.3, 0.6, 0.9, 1.2, 1.5].map((d) => ({ path: ['front', 'reco'], kind: 'err' as const, delay: d, dur: 0.9 })),
    },
    {
      short: 'Circuit breaker',
      title: 'Le circuit breaker',
      badge: 'CONCEPT',
      body: [
        'Pourquoi attendre 500 ms à chaque page un service qu’on **sait** en panne ? Le **circuit breaker** (disjoncteur) compte les échecs récents.',
        '**Closed** (fermé) : les appels passent normalement. Trop d’échecs → **open** (ouvert) : les appels échouent **immédiatement**, sans toucher le service, qui peut récupérer. Après un délai → **half-open** (semi-ouvert) : on laisse passer quelques appels d’essai ; s’ils réussissent, on referme.',
      ],
      show: all,
      states: { reco: { status: 'down', badge: 'circuit breaker ouvert' }, front: { badge: '10 / 200 threads', load: 0.05 } },
      labels: [{ id: 'l-states', node: 'front', text: 'closed → open → half-open', tone: 'code', dy: -125 }],
      packets: [
        { path: ['users', 'front', 'users'], kind: 'req', delay: 0, dur: 1.2 },
        { path: ['users', 'front', 'users'], kind: 'req', delay: 0.5, dur: 1.2 },
        { path: ['front', 'reco'], kind: 'hs', delay: 1.4, dur: 0.9, stopAt: 0.97 },
        checkout(0.8),
      ],
      metrics: [{ label: 'Latence page', value: 51, unit: 'ms', tone: 'success' }],
    },
    {
      short: 'Fallback',
      title: 'Prévoir un fallback',
      badge: 'ASTUCE',
      body: [
        'Quand les recos échouent, la page peut afficher en **fallback** (réponse de secours) **les best-sellers**, gardés en cache. L’utilisateur ne voit presque rien, et le site continue à vendre.',
        'Chaque dépendance mérite la question : « **si elle tombe, que montre-t-on ?** » Un bloc vide, une valeur en cache, une valeur par défaut… mais jamais une page d’erreur pour un élément secondaire. C’est la **graceful degradation** (dégradation gracieuse).',
      ],
      show: all,
      states: { reco: { status: 'down', badge: 'circuit breaker ouvert' } },
      labels: [{ id: 'l-fallback', node: 'front', text: 'fallback : best-sellers en cache', tone: 'success', dy: -125 }],
      packets: [
        { path: ['users', 'front', 'users'], kind: 'req', returnKind: 'hit', delay: 0, dur: 1.4 },
        { path: ['users', 'front', 'users'], kind: 'req', returnKind: 'hit', delay: 0.7, dur: 1.4 },
        checkout(1.2),
      ],
    },
    {
      short: 'Bulkheads',
      title: 'Des bulkheads étanches',
      badge: 'CONCEPT',
      body: [
        'Dernière protection, empruntée aux navires : les **bulkheads** (cloisons). Au lieu d’un seul réservoir de 200 threads, on en réserve **une part par dépendance** : 40 pour les recos, 60 pour le paiement…',
        'Si les recos bloquent leurs 40 threads, le paiement garde les siens. La voie d’eau reste dans un compartiment.',
      ],
      show: all,
      states: { reco: { status: 'down', badge: '40 / 40' }, pay: { status: 'ok', badge: '12 / 60' } },
      packets: [stuck(0), stuck(0.5), checkout(0.2), checkout(1)],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Un post-mortem à écrire.'],
      show: all,
      quiz: {
        question: 'Le service d’avis clients devient très lent, et **tout le site** tombe, paiement compris. Quelle mesure aurait **le plus** évité la cascade ?',
        choices: [
          'Ajouter des retries automatiques vers le service d’avis',
          'Un timeout court (et un circuit breaker) sur les appels au service d’avis',
          'Plus de serveurs pour la boutique',
          'Un cache devant le paiement',
        ],
        answer: 1,
        explanation:
          'La cascade vient des threads bloqués à attendre un service lent. Un timeout court les libère, un circuit breaker évite même d’attendre. Les retries aggraveraient la charge, et plus de serveurs seraient bloqués de la même façon.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : la panne qui contamine tout',
      badge: 'EXERCICE',
      body: [],
      sandbox: cascade,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['Ce qu’il faut savoir dire sur la résilience.'],
      cheatsheet: {
        title: 'Timeouts & circuit breakers',
        sections: [
          {
            heading: 'Timeouts',
            items: [
              '**Chaque** appel réseau a un **timeout** (délai d’attente) : connexion + lecture.',
              'Le régler d’après la latence mesurée de l’appelé (par exemple son p99,9), pas « au cas où ».',
              'Propager une **deadline** (échéance) : inutile de continuer si l’appelant a abandonné.',
            ],
          },
          {
            heading: 'Retries',
            items: [
              'Peu de **retries** (nouvelles tentatives), **exponential backoff** (attente exponentielle) + **jitter** (gigue).',
              'Un **retry budget** (budget de relances), une seule couche qui réessaie.',
              'Seulement sur les opérations **idempotentes**.',
            ],
          },
          {
            heading: 'Circuit breaker',
            items: [
              '**Circuit breaker** (disjoncteur) : **closed** (fermé) → trop d’échecs → **open** (ouvert, échec immédiat) → délai → **half-open** (semi-ouvert, essais).',
              'Protège l’appelant (threads) et l’appelé (le laisse récupérer).',
            ],
          },
          {
            heading: 'Graceful degradation',
            items: [
              '**Fallback** (réponse de secours) : cache, valeur par défaut, fonctionnalité masquée.',
              '**Bulkheads** (cloisons) : réservoirs de threads / connexions séparés par dépendance.',
              '**Load shedding** : refuser le surplus plutôt que tout ralentir.',
            ],
          },
        ],
        questions: [
          {
            q: 'Comment éviter qu’une panne d’un microservice fasse tomber les autres ?',
            a: 'Timeouts courts sur chaque appel, retries limités avec exponential backoff et jitter, circuit breaker par dépendance, bulkheads pour isoler les ressources, et un fallback défini pour chaque dépendance non critique. On teste le tout en injectant des pannes (chaos engineering).',
          },
          {
            q: 'Pourquoi le jitter dans les retries ?',
            a: 'Sans lui, tous les clients qui ont échoué au même moment réessaient au même moment, recréant le pic qui a causé la panne. Un délai aléatoire étale les retries dans le temps.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : timeout et circuit breaker',
      badge: 'PRATIQUE',
      body: ['Un script k6 joue la boutique : 40 threads, 50 pages par seconde, et un appel au service de recommandations par page. Tu rends ce service muet, puis tu protèges la boutique.'],
      practice: {
        goal: 'Mesurer combien de pages la boutique sert quand les recos ne répondent plus : sans timeout, avec un timeout de 500 ms, puis avec un circuit breaker.',
        needs: ['labo', 'k6'],
        minutes: 20,
        steps: [
          { text: 'Démarre le labo.', code: 'cd lab\ndocker compose up -d --build --wait' },
          {
            text: 'Lis le script `k6/resilience.js` : chaque utilisateur virtuel de k6 est un thread de la boutique, et `MODE` choisit la protection. La route `/slow?ms=…` de l’API joue les recos.',
            code: 'cat k6/resilience.js',
          },
          {
            text: 'Recos en bonne santé : elles répondent en 40 ms. Note `pages_served` et `page_duration`.',
            code: 'docker compose run --rm -e TARGET="/slow?ms=40" -e MODE=none k6 run /scripts/resilience.js',
          },
          {
            text: 'Les recos ne répondent plus qu’après 3 s, et la boutique attend sans limite. Regarde la ligne `dropped_iterations` : ce sont les pages que la boutique n’a pas pu servir, faute de thread libre.',
            code: 'docker compose run --rm -e TARGET="/slow?ms=3000" -e MODE=none k6 run /scripts/resilience.js',
          },
          {
            text: 'Même panne, avec un **timeout** de 500 ms et un **fallback** : la page s’affiche sans recos. k6 affiche un avertissement `request timeout` par appel coupé, c’est normal.',
            code: 'docker compose run --rm -e TARGET="/slow?ms=3000" -e MODE=timeout k6 run /scripts/resilience.js',
          },
          {
            text: 'Même panne, avec en plus un **circuit breaker** : ouvert après 3 échecs de suite, il renvoie le fallback sans appeler les recos pendant 5 s, puis laisse passer un appel d’essai (half-open). Compare `calls_to_reco`.',
            code: 'docker compose run --rm -e TARGET="/slow?ms=3000" -e MODE=breaker k6 run /scripts/resilience.js',
          },
        ],
        check: [
          'Recos en bonne santé : **environ 1 000** pages servies en 20 s, `page_duration` d’environ **45 ms**, aucune `dropped_iterations`.',
          'Recos muettes, sans timeout : **environ 240** pages servies, en 3 s chacune, et **plus de 700** `dropped_iterations` : la cascading failure.',
          'Avec le timeout : de nouveau **plus de 950** pages servies, en **500 ms** chacune, sans `dropped_iterations`.',
          'Avec le circuit breaker : `calls_to_reco` passe d’environ 1 000 à **environ 230**, et la médiane de `page_duration` tombe à **0** (`med=0s`) : la plupart des pages ne tentent même plus l’appel.',
        ],
        more: [
          'Sans timeout, relance avec `-e THREADS=200` : la boutique tient-elle ? Et avec `/slow?ms=6000` ?',
          'Essaie `-e TIMEOUT=2s` en mode `timeout` : que deviennent `page_duration` et `dropped_iterations` ?',
        ],
      },
    },
  ],
}

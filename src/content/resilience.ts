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
  chapter: 'Asynchrone & fiabilité',
  chapterIndex: 4,
  title: 'Timeouts & disjoncteurs',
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
    { text: 'Délais d’attente et relances raisonnables', atStep: 4 },
    { text: 'Le disjoncteur et ses trois états', atStep: 5 },
    { text: 'Mode dégradé et cloisons', atStep: 7 },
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
      title: 'La panne en cascade',
      badge: 'PROBLÈME',
      body: [
        'Deux secondes plus tard, les **200 threads** sont tous bloqués sur les recommandations. La boutique ne peut plus rien traiter… y compris le **paiement**, qui marche pourtant très bien.',
        'Un service secondaire a fait tomber le site entier. C’est une **panne en cascade** : une défaillance qui s’amplifie d’elle-même, à laquelle le livre SRE de Google consacre tout un chapitre.',
      ],
      show: all,
      states: { reco: { status: 'down' }, front: { status: 'hot', badge: '200 / 200 threads', load: 1.2 } },
      packets: [stuck(0), stuck(0.5), { path: ['users', 'front'], kind: 'err', delay: 0.3, dur: 0.8, stopAt: 0.95 }, { path: ['users', 'front'], kind: 'err', delay: 1.1, dur: 0.8, stopAt: 0.95 }],
      metrics: [{ label: 'Paiement', value: 0, unit: '%', tone: 'danger' }],
    },
    {
      short: 'Timeout',
      title: 'Toujours un délai d’attente',
      badge: 'À RETENIR',
      body: [
        'Beaucoup de clients HTTP attendent **indéfiniment** par défaut (c’est le cas de `requests` en Python). Règle n° 1 : **chaque appel réseau a un délai d’attente** (timeout).',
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
      short: 'Relances',
      title: 'Relancer, mais pas n’importe comment',
      badge: 'CONCEPT',
      body: [
        'Un échec ponctuel se règle souvent en **réessayant**. Mais sur un service déjà saturé, chaque relance **ajoute** de la charge : c’est la **tempête de relances**.',
        'Si chaque couche fait 3 tentatives, et qu’il y a 3 couches, un appel peut en devenir 27 (243 avec 5 couches). Règles : peu de relances, **backoff exponentiel + jitter**, un **budget** (chez Google, pas plus de 10 % de relances par client), et seulement sur les opérations idempotentes.',
      ],
      show: all,
      states: { reco: { status: 'hot', badge: '× 3 relances' } },
      packets: [0, 0.3, 0.6, 0.9, 1.2, 1.5].map((d) => ({ path: ['front', 'reco'], kind: 'err' as const, delay: d, dur: 0.9 })),
    },
    {
      short: 'Disjoncteur',
      title: 'Le disjoncteur',
      badge: 'CONCEPT',
      body: [
        'Pourquoi attendre 500 ms à chaque page un service qu’on **sait** en panne ? Le **disjoncteur** compte les échecs récents.',
        '**Fermé** : les appels passent normalement. Trop d’échecs → **ouvert** : les appels échouent **immédiatement**, sans toucher le service, qui peut récupérer. Après un délai → **semi-ouvert** : on laisse passer quelques appels d’essai ; s’ils réussissent, on referme.',
      ],
      show: all,
      states: { reco: { status: 'down', badge: 'disjoncteur ouvert' }, front: { badge: '10 / 200 threads', load: 0.05 } },
      labels: [{ id: 'l-states', node: 'front', text: 'fermé → ouvert → semi-ouvert', tone: 'code', dy: -125 }],
      packets: [
        { path: ['users', 'front', 'users'], kind: 'req', delay: 0, dur: 1.2 },
        { path: ['users', 'front', 'users'], kind: 'req', delay: 0.5, dur: 1.2 },
        { path: ['front', 'reco'], kind: 'hs', delay: 1.4, dur: 0.9, stopAt: 0.97 },
        checkout(0.8),
      ],
      metrics: [{ label: 'Latence page', value: 51, unit: 'ms', tone: 'success' }],
    },
    {
      short: 'Dégradé',
      title: 'Prévoir une réponse de secours',
      badge: 'ASTUCE',
      body: [
        'Quand les recos échouent, la page peut afficher **les best-sellers**, gardés en cache. L’utilisateur ne voit presque rien, et le site continue à vendre.',
        'Chaque dépendance mérite la question : « **si elle tombe, que montre-t-on ?** » Un bloc vide, une valeur en cache, une valeur par défaut… mais jamais une page d’erreur pour un élément secondaire.',
      ],
      show: all,
      states: { reco: { status: 'down', badge: 'disjoncteur ouvert' } },
      labels: [{ id: 'l-fallback', node: 'front', text: 'secours : best-sellers en cache', tone: 'success', dy: -125 }],
      packets: [
        { path: ['users', 'front', 'users'], kind: 'req', returnKind: 'hit', delay: 0, dur: 1.4 },
        { path: ['users', 'front', 'users'], kind: 'req', returnKind: 'hit', delay: 0.7, dur: 1.4 },
        checkout(1.2),
      ],
    },
    {
      short: 'Cloisons',
      title: 'Des cloisons étanches',
      badge: 'CONCEPT',
      body: [
        'Dernière protection, empruntée aux navires : les **cloisons** (bulkheads). Au lieu d’un seul réservoir de 200 threads, on en réserve **une part par dépendance** : 40 pour les recos, 60 pour le paiement…',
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
          'Ajouter des relances automatiques vers le service d’avis',
          'Un délai d’attente court (et un disjoncteur) sur les appels au service d’avis',
          'Plus de serveurs pour la boutique',
          'Un cache devant le paiement',
        ],
        answer: 1,
        explanation:
          'La cascade vient des threads bloqués à attendre un service lent. Un délai court les libère, un disjoncteur évite même d’attendre. Les relances aggraveraient la charge, et plus de serveurs seraient bloqués de la même façon.',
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
        title: 'Timeouts & disjoncteurs',
        sections: [
          {
            heading: 'Délais',
            items: [
              '**Chaque** appel réseau a un timeout (connexion + lecture).',
              'Le régler d’après la latence mesurée de l’appelé (par exemple son p99,9), pas « au cas où ».',
              'Propager une **échéance** : inutile de continuer si l’appelant a abandonné.',
            ],
          },
          {
            heading: 'Relances',
            items: [
              'Peu de relances, **backoff exponentiel + jitter**.',
              'Un **budget** de relances, une seule couche qui réessaie.',
              'Seulement sur les opérations **idempotentes**.',
            ],
          },
          {
            heading: 'Disjoncteur',
            items: [
              '**Fermé** → trop d’échecs → **ouvert** (échec immédiat) → délai → **semi-ouvert** (essais).',
              'Protège l’appelant (threads) et l’appelé (le laisse récupérer).',
            ],
          },
          {
            heading: 'Dégradation',
            items: [
              '**Secours** : cache, valeur par défaut, fonctionnalité masquée.',
              '**Cloisons** : réservoirs de threads / connexions séparés par dépendance.',
              '**Load shedding** : refuser le surplus plutôt que tout ralentir.',
            ],
          },
        ],
        questions: [
          {
            q: 'Comment éviter qu’une panne d’un microservice fasse tomber les autres ?',
            a: 'Timeouts courts sur chaque appel, relances limitées avec backoff et jitter, disjoncteur par dépendance, cloisons pour isoler les ressources, et un comportement de secours défini pour chaque dépendance non critique. On teste le tout en injectant des pannes (chaos engineering).',
          },
          {
            q: 'Pourquoi le jitter dans les relances ?',
            a: 'Sans lui, tous les clients qui ont échoué au même moment réessaient au même moment, recréant le pic qui a causé la panne. Un délai aléatoire étale les relances dans le temps.',
          },
        ],
      },
    },
  ],
}

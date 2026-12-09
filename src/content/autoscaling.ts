import { Activity, Laptop, Server, Split } from 'lucide-react'
import type { Lesson } from '../lesson/types'
import type { NodeState, PacketSpec } from '../iso/types'
import { autoscaleDay } from './sims/autoscale'

const S = ['s1', 's2', 's3', 's4', 's5', 's6']
const Y = [-9, -5.4, -1.8, 1.8, 5.4, 9]

const servers = (n: number) => S.slice(0, n).flatMap((s) => [s, `e-lb-${s}`])
const base = ['users', 'lb', 'e-users-lb', 'l-users']
const withMon = (n: number) => [...base, ...servers(n), 'monitor', 'e-monitor-lb']

function spread(n: number, count: number, gap: number, start = 0): PacketSpec[] {
  return Array.from({ length: count }, (_, i) => ({ path: ['users', 'lb', S[i % n]], kind: 'req' as const, delay: start + i * gap, dur: 1.3 }))
}

const loadAll = (n: number, load: number, extra: Partial<NodeState> = {}) =>
  Object.fromEntries(S.slice(0, n).map((s) => [s, { load, ...extra }]))

export const autoscaling: Lesson = {
  id: 'autoscaling',
  chapter: 'Scaling',
  chapterIndex: 2,
  title: 'L’autoscaling',
  summary: 'Ajouter des serveurs quand le trafic monte, les retirer quand il baisse, et anticiper ce qu’on sait venir.',
  minutes: 12,
  level: 'Intermédiaire',
  scene: {
    nodes: [
      { id: 'users', shape: 'laptop', at: [-6, 0] },
      { id: 'lb', shape: 'block', at: [0, 0], icon: Split, title: 'Load balancer (répartiteur)', size: 1, height: 1 },
      ...S.map((id, i) => ({ id, shape: 'block' as const, at: [7, Y[i]] as [number, number], icon: Server, height: 1.1 })),
      { id: 'monitor', shape: 'block', at: [0, -7], icon: Activity, title: 'Autoscaler', size: 1, height: 0.9 },
    ],
    edges: [
      { id: 'e-users-lb', from: 'users', to: 'lb', arrow: 'end' },
      ...S.map((s, i) => ({ id: `e-lb-${s}`, from: 'lb', to: s, via: [[3.5, 0], [3.5, Y[i]]] as [number, number][] })),
      { id: 'e-monitor-lb', from: 'monitor', to: 'lb', style: 'dashed' as const },
    ],
    labels: [{ id: 'l-users', node: 'users', text: 'clients', icon: Laptop, dy: 92 }],
  },
  objectives: [
    { text: 'Pourquoi dimensionner pour le pic gaspille', atStep: 2 },
    { text: 'Le target tracking (suivi de cible)', atStep: 3 },
    { text: 'Le délai de démarrage et le cooldown', atStep: 5 },
    { text: 'Minimum, maximum et scheduled scaling', atStep: 6 },
  ],
  steps: [
    {
      short: 'Journée',
      title: 'Le trafic respire',
      badge: 'CONCEPT',
      body: [
        'Une boutique en ligne : **80 req/s à 4 h du matin**, **500 req/s** en fin d’après-midi. Le trafic suit la vie des gens, et varie d’un facteur 6 dans la journée.',
        'À 4 h, un seul serveur suffit. À 17 h, il en faut cinq.',
      ],
      show: [...base, ...servers(2)],
      states: loadAll(2, 0.35),
      packets: spread(2, 4, 0.6),
      metrics: [
        { label: '4 h', value: 80, unit: 'req/s' },
        { label: '17 h', value: 500, unit: 'req/s' },
      ],
    },
    {
      short: 'Pic',
      title: 'Tout dimensionner pour le pic',
      badge: 'PROBLÈME',
      body: [
        'Solution naïve : garder **6 serveurs allumés en permanence**, de quoi tenir le pic.',
        'Ça marche, mais la nuit ils tournent à **5 % de charge**. Sur la journée, plus de la moitié de ce qu’on paie ne sert à rien. Et le jour où le pic dépasse les prévisions, on tombe quand même.',
      ],
      show: [...base, ...servers(6)],
      states: loadAll(6, 0.06, { badge: '5 %' }),
      packets: spread(6, 3, 0.9),
      metrics: [
        { label: 'Serveurs', value: 6 },
        { label: 'Charge moyenne', value: 30, unit: '%', tone: 'warn' },
        { label: 'Coût', value: 144, unit: 'h-serveur', tone: 'danger' },
      ],
    },
    {
      short: 'Règle',
      title: 'Le target tracking',
      badge: 'CONCEPT',
      body: [
        'Un **autoscaler** surveille une métrique (CPU, requêtes par serveur) et ajuste le nombre de serveurs pour la garder près d’une **cible**, par exemple **70 % de CPU** : c’est le **target tracking** (suivi de cible).',
        'Le trafic monte, la charge dépasse 70 % : il lance un serveur. Le trafic baisse : il en retire un. On ne paie plus que ce qu’on utilise, avec une marge de 30 % pour les à-coups.',
      ],
      show: withMon(3),
      states: { ...loadAll(3, 0.7), monitor: { badge: 'cible 70 %' } },
      packets: [...spread(3, 6, 0.35), { path: ['monitor', 'lb'], kind: 'hs', delay: 0.5, dur: 1 }],
      metrics: [
        { label: 'Charge', value: 70, unit: '%', tone: 'success' },
        { label: 'Serveurs', value: 3 },
      ],
    },
    {
      short: 'Démarrage',
      title: 'Un serveur ne démarre pas en une seconde',
      badge: 'PROBLÈME',
      body: [
        'À 20 h, une **vente flash** commence : le trafic double en trois minutes. L’autoscaler réagit tout de suite… mais une nouvelle machine met souvent **plusieurs minutes** à démarrer, charger l’application et passer les health checks.',
        'Pendant ce temps, les serveurs existants saturent et des requêtes échouent. L’autoscaling **réagit** ; il ne **prévoit** pas.',
      ],
      show: withMon(5),
      states: {
        ...loadAll(3, 1.2, { status: 'hot' }),
        s4: { badge: 'démarrage…', status: 'warn' },
        s5: { badge: 'démarrage…', status: 'warn' },
        monitor: { badge: '+2', status: 'warn' },
      },
      packets: [
        ...spread(3, 6, 0.3),
        ...Array.from({ length: 3 }, (_, i) => ({ path: ['users', 'lb'], kind: 'err' as const, delay: 0.4 + i * 0.6, dur: 0.6, stopAt: 0.95 })),
      ],
      metrics: [
        { label: 'Trafic', value: 900, unit: 'req/s', tone: 'warn' },
        { label: 'Erreurs', value: 18, unit: '%', tone: 'danger' },
      ],
    },
    {
      short: 'Cooldown',
      title: 'Éviter le yo-yo',
      badge: 'ASTUCE',
      body: [
        'Si l’autoscaler retire un serveur dès que la charge baisse un instant, il le relance une minute plus tard : c’est le **flapping**, et chaque démarrage coûte.',
        'On ajoute donc un **cooldown** : après une réduction, on attend quelques minutes avant la suivante (5 min par défaut pour le cooldown d’AWS Auto Scaling comme pour la fenêtre de stabilisation de Kubernetes). On **monte vite et on descend lentement**.',
      ],
      show: withMon(4),
      states: { ...loadAll(3, 0.55), s4: { badge: 'retrait dans 8 min', status: 'warn', load: 0.2 } },
      packets: spread(4, 6, 0.4),
    },
    {
      short: 'Scheduled',
      title: 'Minimum, maximum et scheduled scaling',
      badge: 'À RETENIR',
      body: [
        'Un **minimum** (souvent 2, dans deux zones différentes) pour survivre à une panne, même la nuit. Un **maximum** pour qu’un bug ou une attaque ne fasse pas exploser la facture.',
        'Et pour ce qu’on **sait venir** (vente flash, match, lancement), on programme la montée **avant**, c’est le **scheduled scaling** (montée programmée) : à 19 h 45, on passe à 6 serveurs. L’autoscaler s’occupe du reste.',
      ],
      show: withMon(6),
      states: { ...loadAll(6, 0.6), monitor: { badge: '19 h 45 → 6', status: 'ok' } },
      packets: spread(6, 12, 0.2),
      metrics: [
        { label: 'Trafic', value: 900, unit: 'req/s' },
        { label: 'Erreurs', value: 0, unit: '%', tone: 'success' },
      ],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Un incident classique.'],
      show: withMon(3),
      quiz: {
        question: 'Chaque matin à 9 h, ton API renvoie des erreurs pendant 4 minutes, puis tout rentre dans l’ordre. L’autoscaling est bien configuré. Que fais-tu ?',
        choices: [
          'Baisser la cible de CPU à 30 % toute la journée',
          'Programmer une montée à 8 h 50 tous les jours ouvrés',
          'Augmenter le cooldown',
          'Passer sur de plus grosses machines',
        ],
        answer: 1,
        explanation:
          'Le pic est **prévisible** et plus rapide que le démarrage des serveurs. Un scheduled scaling juste avant 9 h règle le problème sans payer de marge toute la journée. Baisser la cible marcherait aussi, mais coûterait cher 24 h sur 24.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : une journée de soldes',
      badge: 'EXERCICE',
      body: [],
      sandbox: autoscaleDay,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['Ce qu’il faut savoir dire sur l’autoscaling.'],
      cheatsheet: {
        title: 'L’autoscaling',
        sections: [
          {
            heading: 'Prérequis',
            items: [
              'Serveurs **stateless** (sans état) : sessions et fichiers ailleurs (Redis, **object storage**).',
              'Un **load balancer** et des **health checks** pour ajouter et retirer sans coupure.',
              'Une image prête à démarrer vite (conteneur, AMI préconstruite).',
            ],
          },
          {
            heading: 'Politiques',
            items: [
              '**Target tracking** (suivi de cible) : garder le CPU (ou req/serveur) près d’une cible, par exemple 60–70 %.',
              '**Step scaling** (par paliers) : par exemple +2 au-dessus de 80 %, +4 au-dessus de 95 %.',
              '**Scheduled scaling** (montée programmée) : pour les pics connus. **Predictive scaling** (prédictive) : à partir de l’historique.',
            ],
          },
          {
            heading: 'Réglages',
            items: [
              '**Min** ≥ 2 sur plusieurs zones · **max** pour plafonner le coût.',
              '**Cooldown** : monter vite, descendre lentement.',
              '**Warm pool** : des machines déjà prêtes pour réduire le démarrage.',
            ],
          },
          {
            heading: 'Limites',
            items: [
              'Le démarrage (minutes) est plus lent qu’un pic brutal (secondes).',
              'La base de données ne s’autoscale pas aussi facilement : elle devient le goulot.',
            ],
          },
        ],
        questions: [
          {
            q: 'Sur quelle métrique déclencher l’autoscaling ?',
            a: 'Celle qui sature en premier et suit la charge : CPU pour un service de calcul, requêtes par serveur ou latence pour une API, longueur de queue pour des workers. On évite la mémoire, qui ne redescend pas forcément quand la charge baisse.',
          },
          {
            q: 'Scale up ou scale out ?',
            a: 'Scale up (machine plus grosse) est simple mais plafonne, coûte de plus en plus cher et garde un single point of failure. Scale out (plus de machines) demande des serveurs stateless mais se combine avec l’autoscaling et la tolérance aux pannes.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : jouer l’autoscaler à la main',
      badge: 'PRATIQUE',
      body: ['Tu donnes à chaque instance du labo une capacité connue, tu la fais saturer avec un pic, puis tu fais le travail de l’autoscaler : calculer, lancer des instances, chronométrer leur démarrage.'],
      practice: {
        goal: 'Voir une instance seule saturer (latence de plusieurs secondes, erreurs), puis le même trafic passer sans erreur sur 3 instances, et mesurer le temps qu’il a fallu pour les démarrer.',
        needs: ['labo', 'k6'],
        minutes: 20,
        steps: [
          { text: 'Démarre le labo.', code: 'cd lab\ndocker compose up -d --build --wait' },
          {
            text: 'Fixe la capacité : `/db-slow?ms=100` garde une connexion à la base pendant 100 ms, et `DB_POOL_MAX=2` n’en donne que 2 par instance. Une instance sert donc **au plus 20 req/s**. Garde une seule instance, et fais relire la liste des instances à nginx.',
            code: 'DB_POOL_MAX=2 docker compose up -d --wait --scale api=1 api\ndocker compose exec lb nginx -s reload',
          },
          {
            text: 'Le pic arrive : 30 req/s pendant 20 s. Note `http_reqs`, `p(95)` et `http_req_failed`.',
            code: 'docker compose run --rm -e "TARGET=/db-slow?ms=100" -e RATE=30 -e DURATION=20s k6 run /scripts/load.js',
          },
          {
            text: 'Tu es l’autoscaler, en **target tracking** avec une cible de 70 % : 30 req/s ÷ (20 req/s × 0,7) ≈ 2,1, donc 3 instances. Lance-les en chronométrant jusqu’à ce qu’elles passent leur health check, puis préviens nginx.',
            code: 'time (DB_POOL_MAX=2 docker compose up -d --wait --scale api=3 api)\ndocker compose exec lb nginx -s reload',
          },
          {
            text: 'Relance exactement le même pic.',
            code: 'docker compose run --rm -e "TARGET=/db-slow?ms=100" -e RATE=30 -e DURATION=20s k6 run /scripts/load.js',
          },
          {
            text: 'Remets le labo à ses réglages par défaut.',
            code: 'docker compose up -d --wait api\ndocker compose exec lb nginx -s reload',
          },
        ],
        check: [
          'Avec une instance : `http_reqs` plafonne vers **20/s** au lieu de 30, `p(95)` dépasse **5 s**, quelques % de requêtes échouent (lors du test, 34 sur 520, après 5 s d’attente d’une connexion) et `dropped_iterations` apparaît.',
          'Le démarrage des 2 nouvelles instances prend **quelques secondes** (environ 5 s lors du test) : un conteneur déjà construit. Une machine virtuelle prend souvent plusieurs minutes, et c’est pendant ce temps que les erreurs de l’étape 3 continueraient.',
          'Avec 3 instances : `http_reqs` suit les **30/s**, `p(95)` retombe **vers 110 ms** et `http_req_failed` est à **0 %**.',
        ],
        more: [
          'Refais l’étape 3 avec 2 instances au lieu de 3 : à quelle charge par instance es-tu, et que deviennent `p(95)` et les erreurs ? Qu’est-ce que ça dit de la cible de 70 % ?',
          'Fais l’inverse, comme un autoscaler qui réduit trop tôt : redescends à 1 instance pendant un test de 40 s, et regarde ce que le cooldown aurait évité.',
        ],
      },
    },
  ],
}

import { Laptop } from 'lucide-react'
import type { Lesson } from '../lesson/types'
import type { PacketSpec } from '../iso/types'
import { SHARD_NODES, tail, tailNodes } from './sims/tailSim'

const edges = tail.edges({ placed: {}, settings: {} })
const all = ['users', 'agg', 'l-users', 'l-shards', 'e-users', ...SHARD_NODES, ...SHARD_NODES.map((s) => `e-${s}`)]

const fanOut = (delay: number, slow?: string): PacketSpec[] => [
  { path: ['users', 'agg'], kind: 'req', delay, dur: 0.6 },
  ...SHARD_NODES.map((s, i) =>
    s === slow
      ? ({ path: ['agg', s, 'agg'], kind: 'req', returnKind: 'res', delay: delay + 0.6, dur: 4 } as PacketSpec)
      : ({ path: ['agg', s, 'agg'], kind: 'req', returnKind: 'res', delay: delay + 0.6, dur: 1 + i * 0.05 } as PacketSpec),
  ),
  { path: ['agg', 'users'], kind: 'res', delay: delay + (slow ? 4.6 : 1.8), dur: 0.6 },
]

export const tailLatency: Lesson = {
  id: 'tail-latency',
  chapter: 'Scaling',
  chapterIndex: 2,
  title: 'La tail latency',
  summary: 'Pourquoi une requête sur cent, multipliée par cent serveurs, finit par toucher presque tout le monde.',
  minutes: 12,
  level: 'Avancé',
  scene: { nodes: tailNodes, edges, labels: tail.labels ?? [{ id: 'l-users', node: 'users', text: 'utilisateurs', icon: Laptop, dy: 80 }] },
  objectives: [
    { text: 'Moyenne et percentiles', atStep: 3 },
    { text: 'Le fan-out', atStep: 4 },
    { text: 'Hedged requests et tied requests', atStep: 7 },
  ],
  steps: [
    {
      short: 'La moyenne',
      title: 'La moyenne cache les lents',
      badge: 'PROBLÈME',
      body: [
        'Le tableau de bord affiche une latence **moyenne** de 100 ms. Tout va bien ? Le livre SRE de Google prévient : à 1 000 requêtes par seconde avec 100 ms de moyenne, 1 % des requêtes peuvent facilement prendre **5 secondes**.',
        'Une moyenne mélange tout le monde. Ceux qui attendent, eux, ne sont pas dans la moyenne : ils sont dans la **queue** de la distribution : c’est la **tail latency** (latence de queue).',
      ],
      show: all,
      states: { s2: { status: 'hot', badge: 'pause' } },
      packets: fanOut(0, 's2'),
      metrics: [
        { label: 'Moyenne', value: 100, unit: 'ms', tone: 'success' },
        { label: '1 % des requêtes', value: 5000, unit: 'ms', tone: 'danger' },
      ],
    },
    {
      short: 'Percentiles',
      title: 'Parler en percentiles',
      badge: 'CONCEPT',
      body: [
        'Le **p50** (médiane) est la latence en dessous de laquelle se trouve la moitié des requêtes. Le **p99** : 99 % des requêtes. Le **p99,9** : 999 sur 1 000.',
        'Les percentiles décrivent la forme de la distribution, là où la moyenne l’écrase. C’est pourquoi on écrit les objectifs ainsi : « 99 % des requêtes en moins de 300 ms ».',
      ],
      show: all,
      metrics: [
        { label: 'p50', value: 8, unit: 'ms' },
        { label: 'p99', value: 1000, unit: 'ms', tone: 'danger' },
      ],
      packets: fanOut(0),
    },
    {
      short: 'Fan-out',
      title: 'Le fan-out',
      badge: 'À RETENIR',
      body: [
        'Une recherche interroge **100 serveurs** en parallèle et attend le plus lent : c’est le **fan-out** (effet d’éventail). Dans l’article *The Tail at Scale* (Dean et Barroso, Google), chaque serveur répond en général en 10 ms, mais son p99 est d’**une seconde**.',
        'La probabilité qu’aucun des 100 ne soit lent est 0,99¹⁰⁰ ≈ 37 %. Donc **63 %** des recherches prennent plus d’une seconde : le p99 d’un serveur est devenu la médiane de l’utilisateur.',
      ],
      show: all,
      states: { s3: { status: 'hot', badge: '1 sur 100' }, agg: { status: 'warn', badge: 'attend le plus lent' } },
      packets: fanOut(0, 's3'),
      metrics: [
        { label: 'Un serveur lent', value: 1, unit: '%' },
        { label: 'Une recherche lente', value: 63, unit: '%', tone: 'danger' },
      ],
    },
    {
      short: 'Causes',
      title: 'D’où viennent les pauses',
      badge: 'CONCEPT',
      body: [
        'Rien n’est « cassé » : un **garbage collector** (ramasse-miettes) qui s’arrête, une tâche de fond, une compaction, une file d’attente, un voisin qui occupe le même disque. À grande échelle, ces aléas sont **inévitables**.',
        'L’article de Dean et Barroso en tire la conclusion : plutôt que d’espérer éliminer toute variabilité, il faut construire des systèmes **tolérants à la latence**, comme on construit des systèmes tolérants aux pannes.',
      ],
      show: all,
      states: { s1: { badge: 'garbage collector', status: 'warn' }, s4: { badge: 'compaction', status: 'warn' } },
      packets: fanOut(0, 's1'),
    },
    {
      short: 'Relancer',
      title: 'Relancer celles qui tardent',
      badge: 'ASTUCE',
      body: [
        'Une **hedged request** (requête relancée) : si un serveur n’a pas répondu au bout de son **p95**, on envoie la même requête à une autre copie, et on garde la première réponse. Le surcoût reste d’environ **5 %**.',
        'Dans un essai de Google (1 000 clés lues sur 100 serveurs BigTable), relancer après 10 ms fait passer le p99,9 de **1 800 ms à 74 ms**, pour seulement **2 %** de requêtes en plus.',
      ],
      show: all,
      states: { s2: { status: 'hot', badge: 'pause' }, agg: { badge: 'relance après 10 ms', status: 'ok' } },
      packets: [
        { path: ['users', 'agg'], kind: 'req', delay: 0, dur: 0.6 },
        ...SHARD_NODES.filter((s) => s !== 's2').map((s) => ({ path: ['agg', s, 'agg'], kind: 'req', returnKind: 'res', delay: 0.6, dur: 1 }) as PacketSpec),
        { path: ['agg', 's2'], kind: 'err', delay: 0.6, dur: 2, stopAt: 0.9 },
        { path: ['agg', 's3', 'agg'], kind: 'hs', delay: 1.1, dur: 1 },
        { path: ['agg', 'users'], kind: 'res', delay: 2.2, dur: 0.6 },
      ],
      metrics: [
        { label: 'p99,9 avant', value: 1800, unit: 'ms', tone: 'danger' },
        { label: 'p99,9 après', value: 74, unit: 'ms', tone: 'success' },
      ],
    },
    {
      short: 'Tied',
      title: 'Les tied requests',
      badge: 'CONCEPT',
      body: [
        'Variante : la **tied request** (requête liée). On l’envoie tout de suite à deux serveurs, chacun sachant que l’autre l’a reçue. Le premier qui **commence** à la traiter prévient l’autre, qui l’annule.',
        'La requête n’attend plus dans la file la plus encombrée, et le travail fait en double reste minime. Sur un cluster peu chargé, l’article mesure ainsi un p99,9 qui passe de 98 à 61 ms.',
      ],
      show: all,
      packets: [
        { path: ['agg', 's1'], kind: 'req', delay: 0, dur: 1 },
        { path: ['agg', 's2'], kind: 'req', delay: 0, dur: 1 },
        { path: ['s1', 'agg', 's2'], kind: 'hs', delay: 1, dur: 1.2 },
        { path: ['s1', 'agg'], kind: 'res', delay: 1.4, dur: 1 },
      ],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Une question de percentiles.'],
      show: all,
      quiz: {
        question: 'Chaque serveur dépasse 1 s une fois sur 100. Une page interroge 100 serveurs et attend tout le monde. Quelle part des pages dépasse 1 s ?',
        choices: ['1 %', 'Environ 10 %', 'Environ 63 %', '100 %'],
        answer: 2,
        explanation: 'La page est rapide seulement si les 100 serveurs le sont : 0,99¹⁰⁰ ≈ 37 %. Les 63 % restants attendent au moins un serveur lent.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : la recherche qui interroge 100 serveurs',
      badge: 'EXERCICE',
      body: [],
      sandbox: tail,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['L’essentiel sur la tail latency.'],
      cheatsheet: {
        title: 'La tail latency',
        sections: [
          {
            heading: 'Mesurer',
            items: ['La moyenne cache les lents : c’est la tail latency (latence de queue).', 'p50, p99, p99,9 : la forme de la distribution.', 'Histogrammes plutôt que moyennes.'],
          },
          {
            heading: 'Fan-out',
            items: ['Fan-out (effet d’éventail) vers N serveurs : 1 − (1 − p)ᴺ de lents.', '1 % lent × 100 serveurs → 63 % de requêtes lentes.'],
          },
          {
            heading: 'Remèdes',
            items: [
              '**Hedged request** (requête relancée) après le p95 : ~5 % de charge en plus.',
              '**Tied request** (requête liée) : deux serveurs, annulation dès que l’un commence.',
              'Réponse partielle si la qualité le permet.',
            ],
          },
          {
            heading: 'Causes',
            items: ['Garbage collector (ramasse-miettes), tâches de fond, files d’attente.', 'Ressources partagées entre services.', 'Inévitables : il faut les tolérer.'],
          },
        ],
        questions: [
          {
            q: 'Ton service a un bon p50 mais un p99 terrible. Que regardes-tu ?',
            a: 'D’abord le fan-out : combien de serveurs chaque requête attend, car il multiplie la probabilité d’en croiser un lent. Ensuite les causes de pauses (garbage collector, tâches de fond, files). Puis je limite l’effet : hedged requests après le p95, tied requests, ou réponses partielles quand c’est acceptable.',
          },
          {
            q: 'Pourquoi ne pas envoyer chaque requête en double ?',
            a: 'Ça efface la queue mais double la charge de tous les serveurs, qui deviennent eux-mêmes plus lents. Relancer seulement les requêtes qui dépassent le p95 obtient presque le même gain pour environ 5 % de requêtes en plus.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : mesurer le fan-out, puis le soigner',
      badge: 'PRATIQUE',
      body: ['Tu fais attendre à une page un serveur, puis 100 serveurs lents une fois sur 100, et tu mesures sa tail latency avant et après les hedged requests.'],
      practice: {
        goal: 'Tu vois la médiane d’une page passer d’environ 10 ms à environ 1 s dès qu’elle attend 100 serveurs, alors que chaque serveur reste rapide 99 fois sur 100. Puis tu la vois retomber sous 100 ms avec des hedged requests, pour moins de 10 % d’appels en plus.',
        needs: ['labo', 'k6'],
        minutes: 20,
        steps: [
          { text: 'Démarre le labo.', code: 'cd lab\ndocker compose up -d --build --wait' },
          {
            text: 'Le script `tail-fanout.js` simule 100 pages. Chacune appelle `FANOUT` serveurs en parallèle (la route `/slow` du labo) et attend le plus lent. Un appel sur 100 dure 1 s, comme un serveur figé par son garbage collector ; les autres durent 10 ms. Commence avec un seul serveur par page. Dans le résumé, `page_duration` mesure la page, `http_req_duration` chaque appel.',
            code: 'docker compose run --rm -e FANOUT=1 k6 run /scripts/tail-fanout.js',
          },
          {
            text: 'Même page, mais elle attend maintenant **100 serveurs**. Le test dure une trentaine de secondes.',
            code: 'docker compose run --rm -e FANOUT=100 k6 run /scripts/tail-fanout.js',
          },
          { text: 'Compare la médiane (`med`) de `page_duration` et celle de `http_req_duration` dans ce dernier résumé : chaque appel reste rapide, mais presque chaque page en attend un lent.' },
          {
            text: 'Active les hedged requests : si un appel n’a pas répondu après 50 ms, la page en envoie une copie et garde la première réponse. `server_calls` compte tous les appels, copies comprises.',
            code: 'docker compose run --rm -e FANOUT=100 -e HEDGE=50 k6 run /scripts/tail-fanout.js',
          },
        ],
        check: [
          'Avec `FANOUT=1`, la médiane de `page_duration` est d’environ 10 ms ; au plus une ou deux pages sur 100 tombent sur l’appel lent (le `max` atteint alors 1 s).',
          'Avec `FANOUT=100`, la médiane de `page_duration` monte à environ 1 s, alors que celle de `http_req_duration` reste autour de 20 ms : le p99 d’un serveur est devenu la médiane de la page.',
          'Avec `HEDGE=50`, la médiane de la page retombe sous 100 ms et son p99 entre 100 et 200 ms environ, au lieu de plus d’une seconde. `server_calls` passe de 10 000 à 10 300 à 10 800 environ : moins de 10 % d’appels en plus.',
        ],
        more: [
          'Essaie `HEDGE=20` puis `HEDGE=200` : où se trouve le bon compromis entre la queue de la page et le nombre d’appels en plus ?',
          'Avec `FANOUT=10`, la théorie annonce 1 − 0,99¹⁰ ≈ 10 % de pages lentes. Le retrouves-tu dans le p90 de `page_duration` ?',
        ],
      },
    },
  ],
}

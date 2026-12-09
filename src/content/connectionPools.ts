import { Laptop } from 'lucide-react'
import type { Lesson } from '../lesson/types'
import type { PacketSpec } from '../iso/types'
import { APPS, pool, poolNodes } from './sims/poolSim'

const edges = pool.edges({ placed: {}, settings: { proxy: 'none' } })
const viaBouncer = pool.edges({ placed: {}, settings: { proxy: 'bouncer' } }).map((e) => ({ ...e, id: `b-${e.id}` }))
const allEdges = [...edges, ...viaBouncer.filter((e) => e.id !== 'b-e-users')]

const direct = ['users', 'l-users', 'e-users', ...APPS, 'db', ...APPS.map((a) => `e-${a}`)]
const pooled = ['users', 'l-users', 'e-users', ...APPS, 'db', 'bouncer', 'b-e-bouncer', ...APPS.map((a) => `b-e-${a}`)]

const q = (a: string, delay: number, kind: PacketSpec['kind'] = 'req'): PacketSpec =>
  kind === 'err' ? { path: [a, 'db'], kind: 'err', delay, dur: 1.2, stopAt: 0.9 } : { path: [a, 'db', a], kind, returnKind: 'res', delay, dur: 1.4 }
const hs = (a: string, delay: number): PacketSpec => ({ path: [a, 'db', a], kind: 'hs', delay, dur: 1.2 })
const viaB = (a: string, delay: number): PacketSpec => ({ path: [a, 'bouncer', 'db', 'bouncer', a], kind: 'req', returnKind: 'res', delay, dur: 1.8 })

export const connectionPools: Lesson = {
  id: 'connection-pools',
  chapter: 'Scaling',
  chapterIndex: 2,
  title: 'Les connection pools',
  summary: 'Réutiliser les connexions à la base, en ouvrir juste assez, et les partager entre toutes les instances.',
  minutes: 12,
  level: 'Intermédiaire',
  scene: { nodes: poolNodes, edges: allEdges, labels: [{ id: 'l-users', node: 'users', text: 'clients', icon: Laptop, dy: 80 }] },
  objectives: [
    { text: 'Ce que coûte une connexion', atStep: 2 },
    { text: 'Le pool et sa taille', atStep: 6 },
    { text: 'Partager les connexions avec PgBouncer', atStep: 7 },
  ],
  steps: [
    {
      short: 'Une par requête',
      title: 'Une connexion à chaque requête',
      badge: 'PROBLÈME',
      body: [
        'À chaque requête, l’application ouvre une connexion à la base, envoie sa requête SQL, puis la ferme. Ouvrir, c’est une connexion TCP, souvent un **handshake** (poignée de main) TLS, puis l’authentification.',
        'Côté PostgreSQL, c’est encore plus lourd : chaque connexion est servie par **un processus serveur dédié**, que la base démarre à la connexion et arrête à la déconnexion.',
      ],
      show: direct,
      packets: APPS.flatMap((a, i) => [hs(a, i * 0.3), q(a, i * 0.3 + 1.2)]),
    },
    {
      short: 'Le pool',
      title: 'Garder les connexions ouvertes',
      badge: 'CONCEPT',
      body: [
        'Un **connection pool** (pool de connexions) ouvre quelques connexions au démarrage et les garde. Une requête en **emprunte** une, s’en sert, puis la **rend** au lieu de la fermer.',
        'Plus de handshake à chaque requête. C’est ce que font HikariCP en Java, le pool de SQLAlchemy en Python, ou celui de `node-postgres`.',
      ],
      show: direct,
      states: Object.fromEntries(APPS.map((a) => [a, { badge: 'pool de 20' }])),
      packets: APPS.map((a, i) => q(a, i * 0.3)),
    },
    {
      short: 'La limite',
      title: 'La base a un plafond',
      badge: 'PROBLÈME',
      body: [
        'PostgreSQL accepte un nombre limité de connexions, fixé au démarrage par `max_connections` : **100** en général par défaut.',
        'Or chaque instance a son propre pool. 20 instances × 20 connexions = **400** connexions demandées. Au-delà de 100, la base refuse. Et l’autoscaling, en ajoutant des instances, aggrave le problème au pire moment.',
      ],
      show: direct,
      states: { db: { status: 'hot', badge: '400 demandées / 100' } },
      packets: [q('a1', 0), q('a2', 0.3, 'err'), q('a3', 0.6), q('a4', 0.9, 'err')],
    },
    {
      short: 'Moins = mieux',
      title: 'Plus de connexions n’est pas plus rapide',
      badge: 'À RETENIR',
      body: [
        'Une base n’exécute vraiment en parallèle qu’autant de requêtes qu’elle a de cœurs (et de disques). Au-delà, les connexions se disputent le processeur et les verrous.',
        'Le wiki de HikariCP cite une démonstration Oracle : en passant de **2 048 à 96 connexions**, le temps de réponse tombe d’environ **100 ms à 2 ms**. Point de départ proposé par le projet PostgreSQL : `cœurs × 2 + disques`.',
      ],
      show: direct,
      metrics: [
        { label: '2 048 connexions', value: 100, unit: 'ms', tone: 'danger' },
        { label: '96 connexions', value: 2, unit: 'ms', tone: 'success' },
      ],
      packets: APPS.map((a, i) => q(a, i * 0.3)),
    },
    {
      short: 'Little',
      title: 'Combien de connexions ? La loi de Little',
      badge: 'ASTUCE',
      body: [
        'La **loi de Little** relie le nombre moyen de requêtes en cours (L), le débit (λ) et la durée de chacune (W) : **L = λ × W**.',
        'Une instance qui reçoit 100 requêtes/s de 100 ms a donc **10 requêtes en cours** : si chacune garde sa connexion du début à la fin, il lui en faut au moins 10. Mais si la requête ne passe que 8 ms en base, la base, elle, ne voit que 0,8 transaction en cours par instance.',
      ],
      show: direct,
      labels: [{ id: 'l-little', node: 'a1', text: 'L = 100/s × 0,1 s = 10', tone: 'code', dx: 0, dy: -100 }],
      packets: APPS.map((a, i) => q(a, i * 0.3)),
    },
    {
      short: 'PgBouncer',
      title: 'Un pooler partagé : PgBouncer',
      badge: 'CONCEPT',
      body: [
        '**PgBouncer** se place devant PostgreSQL. Les instances s’y connectent comme à la base, et lui garde un petit nombre de vraies connexions serveur. Trois modes : **session** (une connexion serveur par client, tant qu’il est connecté), **transaction** (le temps d’une transaction), **statement** (le temps d’une requête).',
        'Par défaut, PgBouncer accepte 100 clients (`max_client_conn`, qu’on relève au besoin) et ouvre au plus 20 connexions serveur par couple utilisateur/base (`default_pool_size`). En mode transaction, ces 20 connexions suffisent pour des centaines de clients. Le prix : les fonctions liées à la session ne marchent plus (`SET`, `LISTEN`, **advisory locks** (verrous consultatifs) de session, `PREPARE` en SQL).',
      ],
      show: pooled,
      states: { bouncer: { badge: '20 connexions serveur', status: 'ok' }, db: { badge: '20 / 100', status: 'ok' } },
      packets: APPS.map((a, i) => viaB(a, i * 0.3)),
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Une question de dimensionnement.'],
      show: pooled,
      quiz: {
        question: 'Ta base a 8 cœurs et sature avec 300 connexions actives. Que fais-tu en premier ?',
        choices: [
          'Monter max_connections à 1 000',
          'Réduire le nombre de connexions actives vers la base, avec un pool plus petit ou un pooler',
          'Ouvrir une connexion par requête',
          'Doubler le nombre d’instances de l’application',
        ],
        answer: 1,
        explanation:
          'Avec 8 cœurs, la base n’exécute qu’une poignée de requêtes à la fois ; 300 connexions actives se disputent le processeur. Moins de connexions, mieux réutilisées, donnent un meilleur débit et une latence plus basse.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : trop de connexions',
      badge: 'EXERCICE',
      body: [],
      sandbox: pool,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['L’essentiel sur les connection pools.'],
      cheatsheet: {
        title: 'Les connection pools',
        sections: [
          {
            heading: 'Pourquoi',
            items: ['Ouvrir une connexion : TCP, TLS, authentification.', 'PostgreSQL : un processus par connexion.', 'Le connection pool (pool de connexions) prête et reprend des connexions ouvertes.'],
          },
          {
            heading: 'Combien',
            items: ['`max_connections` : 100 par défaut en général.', 'Point de départ : cœurs × 2 + disques.', 'Loi de Little : L = λ × W.'],
          },
          {
            heading: 'PgBouncer',
            items: ['Modes session, transaction, statement.', 'Transaction : peu de connexions serveur pour beaucoup de clients.', 'Perd `SET`, `LISTEN`, advisory locks (verrous consultatifs) de session.'],
          },
          {
            heading: 'Pièges',
            items: ['Pool × instances > limite de la base.', 'Trop de connexions actives : plus lent.', 'Pool trop petit : les requêtes attendent.'],
          },
        ],
        questions: [
          {
            q: 'Ton autoscaling ajoute des instances et la base commence à refuser des connexions. Pourquoi, et que fais-tu ?',
            a: 'Chaque instance ouvre son propre pool : le total dépasse max_connections. Je mets un pooler comme PgBouncer en mode transaction devant la base, pour que toutes les instances partagent un petit nombre de connexions serveur, et je dimensionne ce nombre d’après les cœurs de la base.',
          },
          {
            q: 'Comment choisis-tu la taille d’un pool ?',
            a: 'Côté application, assez pour les requêtes simultanées d’une instance (loi de Little : débit × durée). Côté base, le moins possible : de l’ordre de deux fois le nombre de cœurs, puis j’ajuste en mesurant la latence et l’attente dans le pool.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : régler la taille du pool',
      badge: 'PRATIQUE',
      body: ['Tu fais varier le pool de connexions de l’API du labo (2, 10, puis 50 par instance) et tu mesures l’attente côté application, puis le refus côté PostgreSQL.'],
      practice: {
        goal: 'Voir un pool trop petit faire attendre les requêtes, un pool adapté les servir d’un coup, et un pool trop grand dépasser `max_connections` : PostgreSQL refuse alors des connexions.',
        needs: ['labo'],
        minutes: 20,
        steps: [
          { text: 'Démarre le labo, puis regarde la limite de la base.', code: 'cd lab\ndocker compose up -d --build --wait\ndocker compose exec db psql -U lab -c "SHOW max_connections"' },
          {
            text: 'Pool de 2 connexions par instance, soit 6 au total. Envoie 30 requêtes simultanées qui gardent chacune une connexion 300 ms, et chronomètre.',
            code: 'DB_POOL_MAX=2 docker compose up -d --wait api\ntime (seq 30 | xargs -P 30 -I{} curl -s -o /dev/null "localhost:8089/db-slow?ms=300")',
          },
          {
            text: 'Pool de 10 par instance (la valeur par défaut), même test. Puis compte les connexions ouvertes côté PostgreSQL.',
            code: `DB_POOL_MAX=10 docker compose up -d --wait api\ntime (seq 30 | xargs -P 30 -I{} curl -s -o /dev/null "localhost:8089/db-slow?ms=300")\ndocker compose exec db psql -U lab -tAc "SELECT count(*) FROM pg_stat_activity WHERE usename = 'lab'"`,
          },
          {
            text: 'Applique la loi de Little : 30 requêtes de 0,3 s avec 6 connexions, puis avec 30. Combien de « vagues » de requêtes faut-il dans chaque cas ?',
          },
          {
            text: 'Pool de 50 par instance : 3 × 50 = 150 connexions possibles, pour une base qui en accepte 100. Envoie 150 requêtes simultanées d’une seconde et compte les codes de réponse, puis refais-le en affichant les messages d’erreur.',
            code: `DB_POOL_MAX=50 docker compose up -d --wait api\nseq 150 | xargs -P 150 -I{} curl -s -o /dev/null -w "%{http_code}\\n" "localhost:8089/db-slow?ms=1000" | sort | uniq -c\nseq 150 | xargs -P 150 -I{} curl -s "localhost:8089/db-slow?ms=1000" | grep -o '"error":"[^"]*"' | sort | uniq -c`,
          },
          { text: 'Remets le pool par défaut.', code: 'docker compose up -d --wait api' },
        ],
        check: [
          '`max_connections` vaut **100**.',
          'Avec 2 connexions par instance, les 30 requêtes prennent **plus de 1,5 s** : elles attendent leur tour dans le pool. Le calcul de Little donne 30 × 0,3 s ÷ 6 = 1,5 s.',
          'Avec 10 par instance, elles prennent **environ 0,5 s** : presque toutes passent en une seule vague. PostgreSQL compte alors **un peu plus de 30** connexions (3 × 10, plus ta session `psql`).',
          'Avec 50 par instance, **environ 50 réponses sur 150 sont des `500`**, avec le message `sorry, too many clients already` : la base a refusé tout ce qui dépassait sa limite.',
        ],
        more: [
          'Pendant le test de l’étape 5, essaie d’ouvrir `docker compose exec db psql -U lab` : que se passe-t-il, et pourquoi est-ce grave en cas d’incident ?',
          'Cherche le plus petit `DB_POOL_MAX` qui garde l’étape 2 sous 0,6 s, et compare-le au calcul de Little.',
        ],
      },
    },
  ],
}

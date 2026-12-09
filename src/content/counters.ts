import { Laptop } from 'lucide-react'
import type { PacketSpec } from '../iso/types'
import type { Lesson } from '../lesson/types'
import { countersNodes, countersSim } from './sims/countersSim'

const edges = countersSim.edges({ placed: {}, settings: {} })
const base = ['users', 'board', 'api', 'db', 'e-users', 'e-board', 'e-db', 'l-users', 'l-board']
const withRedis = [...base, 'redis', 'e-redis', 'e-flush']

const rowUpdate = (delay: number, blocked = true): PacketSpec => ({ path: ['users', 'api', 'db'], kind: blocked ? 'err' : 'req', delay, dur: 1.4 })
const incr = (delay: number): PacketSpec => ({ path: ['users', 'api', 'redis'], kind: 'req', delay, dur: 1.2 })
const flush = (delay: number): PacketSpec => ({ path: ['redis', 'db'], kind: 'hs', delay, dur: 1.2 })
const board = (delay: number, fast = true): PacketSpec =>
  fast ? { path: ['board', 'api', 'redis', 'api', 'board'], kind: 'hit', delay, dur: 1.8 } : { path: ['board', 'api', 'db', 'api', 'board'], kind: 'err', delay, dur: 3.2 }

export const counters: Lesson = {
  id: 'counters',
  chapter: 'Problèmes classiques',
  chapterIndex: 8,
  title: 'Compteurs et leaderboards',
  summary: 'Compter des milliards d’événements, des visiteurs uniques et un top 100, sans écrouler la base.',
  minutes: 14,
  level: 'Avancé',
  scene: {
    nodes: countersNodes,
    edges,
    labels: [
      { id: 'l-users', node: 'users', text: '50 000 vues/s', icon: Laptop, dy: 88 },
      { id: 'l-board', node: 'board', text: 'top 100', icon: Laptop, dy: 88 },
    ],
  },
  objectives: [
    { text: 'La hot row, et les batch writes', atStep: 2 },
    { text: 'HyperLogLog pour les visiteurs uniques', atStep: 4 },
    { text: 'Estimer des fréquences', atStep: 5 },
    { text: 'Leaderboards et tendances', atStep: 7 },
  ],
  steps: [
    {
      short: 'Hot row',
      title: 'Le compteur qui bloque tout',
      badge: 'PROBLÈME',
      body: [
        'Chaque vue fait `UPDATE videos SET vues = vues + 1 WHERE id = 42`. La vidéo du moment reçoit 10 000 vues par seconde : 10 000 mises à jour de **la même ligne** : une **hot row** (ligne chaude), où toutes attendent le même **lock** (verrou).',
        'Ajouter des serveurs n’y change rien : le **bottleneck** (goulot d’étranglement), c’est une seule ligne d’une seule base.',
      ],
      show: base,
      states: { db: { status: 'hot', badge: 'row lock' } },
      packets: [rowUpdate(0), rowUpdate(0.3), rowUpdate(0.6), rowUpdate(0.9)],
    },
    {
      short: 'Batch writes',
      title: 'Additionner en mémoire, écrire en batch',
      badge: 'À RETENIR',
      body: [
        'Chaque vue fait un `INCR` en mémoire (Redis, ou dans le processus), une opération en O(1). Une fois par seconde, on écrit le total en base, en **batch writes** (écritures par lots) : **une écriture par vidéo et par seconde** au lieu de 10 000.',
        'Si le serveur plante, on perd au pire une seconde de vues : acceptable pour un compteur d’affichage, pas pour une facture. Variante en base : le **sharded counter** (compteur réparti) sur N lignes, additionné à la lecture.',
      ],
      show: withRedis,
      states: { db: { badge: '1 écriture/s', status: 'ok' } },
      packets: [incr(0), incr(0.3), incr(0.6), incr(0.9), flush(1.4)],
    },
    {
      short: 'Uniques',
      title: 'Compter les visiteurs uniques',
      badge: 'PROBLÈME',
      body: [
        'Pour savoir combien de **personnes différentes** ont vu une vidéo, il faut se souvenir de chaque visiteur déjà compté. 200 millions de visiteurs par jour, sur des millions de vidéos : des dizaines de Go de mémoire, chaque jour.',
        'Or personne n’a besoin du chiffre exact : « 1,2 M de visiteurs » suffit.',
      ],
      show: withRedis,
      states: { redis: { status: 'hot', badge: '48 Go d’identifiants' } },
      packets: [incr(0), incr(0.4), incr(0.8)],
    },
    {
      short: 'HyperLogLog',
      title: 'HyperLogLog : estimer en 12 Ko au plus',
      badge: 'À RETENIR',
      body: [
        'On passe chaque identifiant dans une **hash function** (fonction de hachage) et on regarde le nombre de zéros au début du résultat. Voir passer un hash qui commence par 20 zéros est rare : il a fallu environ un million de valeurs différentes pour y arriver. HyperLogLog, l’**approximate counter** (compteur approximatif) de référence, affine cette idée sur des milliers de petits registres.',
        'Dans Redis : **une erreur standard de 0,81 % dans 12 Ko au plus**, quel que soit le nombre de visiteurs. Et deux HyperLogLog se **fusionnent** : les visiteurs de la semaine, c’est l’union des sept jours.',
      ],
      show: withRedis,
      labels: [{ id: 'l-pf', node: 'redis', text: 'PFADD visiteurs:42 u812 · PFCOUNT → 1 204 311', tone: 'code', dx: 0, dy: -110 }],
      states: { redis: { badge: '12 Ko par vidéo', status: 'ok' } },
      packets: [incr(0), incr(0.4), incr(0.8)],
    },
    {
      short: 'Fréquences',
      title: 'Estimer des fréquences',
      badge: 'CONCEPT',
      body: [
        'Combien de fois chaque mot-clé a-t-il été recherché aujourd’hui ? Un **Count-Min Sketch** est un petit tableau de compteurs indexés par plusieurs hash functions. Il peut **surestimer** un peu, jamais sous-estimer.',
        'Cousin utile : le **Bloom filter** (filtre de Bloom), qui répond « certainement pas vu » ou « probablement vu » (URL déjà explorée, pseudo déjà pris), dans très peu de mémoire.',
      ],
      show: withRedis,
      packets: [incr(0), incr(0.5)],
    },
    {
      short: 'Leaderboard',
      title: 'Le leaderboard toujours à jour',
      badge: 'À RETENIR',
      body: [
        '`ORDER BY vues DESC LIMIT 100` sur 10 millions de vidéos, à chaque affichage : sans index, la base trie tout (près d’une seconde dans cet exemple) ; avec un index sur `vues`, chaque vue doit aussi le mettre à jour.',
        'Un **sorted set** (ensemble trié) de Redis garde ses éléments rangés par score. Chaque vue fait `ZINCRBY`, en O(log n) ; lire le top 100 avec `ZRANGE top 0 99 REV` coûte O(log n + 100). Idéal pour un **leaderboard** (classement), dans un jeu par exemple.',
      ],
      show: withRedis,
      labels: [{ id: 'l-z', node: 'redis', text: 'ZINCRBY top 1 video:42 · ZRANGE top 0 99 REV', tone: 'code', dx: 0, dy: -110 }],
      packets: [incr(0), board(0.4), incr(0.8), board(1.4)],
      metrics: [
        { label: 'ORDER BY', value: 900, unit: 'ms', tone: 'danger' },
        { label: 'Sorted set', value: 2, unit: 'ms', tone: 'success' },
      ],
    },
    {
      short: 'Tendances',
      title: 'Le top de la dernière heure',
      badge: 'ASTUCE',
      body: [
        'Pour « les tendances de la dernière heure », on tient un leaderboard **par minute** et on fusionne les 60 derniers, en jetant les plus anciens : une **sliding window** (fenêtre glissante). À très grande échelle, le **stream processing** (traitement de flux, Kafka + Flink) agrège par fenêtre ; si le temps réel n’est pas requis, un **batch processing** (traitement par lots) des logs suffit.',
        'Règle générale : des **estimations** pour l’affichage (vues, visiteurs, tendances), des comptes **exacts** et durables pour ce qui se facture ou se paie.',
      ],
      show: withRedis,
      packets: [incr(0), incr(0.3), board(0.8), flush(1.4)],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Une question d’estimation.'],
      show: withRedis,
      quiz: {
        question: 'Tu dois afficher le nombre de **visiteurs uniques par mois** d’un site de 300 M de visiteurs, en mémoire limitée. Quel outil ?',
        choices: ['Un ensemble de tous les identifiants', 'Un HyperLogLog par jour, fusionnés pour le mois', 'Un compteur incrémenté à chaque visite', 'Un Bloom filter'],
        answer: 1,
        explanation:
          'Un compteur simple compterait plusieurs fois le même visiteur ; un ensemble exact prendrait des Go. Un HyperLogLog par jour pèse au plus 12 Ko, et leur fusion donne les visiteurs uniques du mois à ~1 % près.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : vues, visiteurs et leaderboard',
      badge: 'EXERCICE',
      body: [],
      sandbox: countersSim,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['L’essentiel sur le comptage à grande échelle.'],
      cheatsheet: {
        title: 'Compteurs et leaderboards (classements)',
        sections: [
          {
            heading: 'Compter vite',
            items: ['**Hot row** (ligne chaude) = lock (verrou) = bottleneck (goulot).', '`INCR` en mémoire, **batch writes** (écritures par lots).', 'Ou sharded counter (compteur réparti) sur N lignes.'],
          },
          {
            heading: 'Estimer',
            items: ['**HyperLogLog** : uniques, ≤ 12 Ko, ~1 %, fusionnable.', '**Count-Min Sketch** : fréquences, surestime.', '**Bloom filter** (filtre de Bloom) : déjà vu ?'],
          },
          {
            heading: 'Classer',
            items: ['**Sorted set** (ensemble trié) : `ZINCRBY`, `ZRANGE … REV`.', '**Sliding window** (fenêtre glissante) : un leaderboard par minute, fusionnés.'],
          },
          {
            heading: 'Règle',
            items: ['Estimations pour l’affichage.', 'Comptes exacts et durables pour la facturation.'],
          },
        ],
        questions: [
          {
            q: 'Comment compterais-tu les vues d’une plateforme comme YouTube ?',
            a: 'Chaque vue est publiée dans un flux ; des agrégateurs additionnent en mémoire par vidéo et écrivent des totaux en batch. Les visiteurs uniques passent par HyperLogLog, les leaderboards par sorted sets ou agrégation par fenêtre. Les vues facturables aux annonceurs suivent un chemin exact et dédupliqué.',
          },
          {
            q: 'Pourquoi accepter une erreur de 1 % ?',
            a: 'Parce que l’exactitude coûterait des dizaines de Go de mémoire pour un chiffre que personne ne lit à l’unité près. On réserve l’exact à ce qui a des conséquences financières ou légales.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : hot row, INCR et HyperLogLog',
      badge: 'PRATIQUE',
      body: ['Tu fais tomber PostgreSQL sur une hot row avec `pgbench`, tu compares avec `INCR` dans Redis, puis tu comptes un million de visiteurs uniques en 12 Ko.'],
      practice: {
        goal: 'Mettre à jour une seule ligne est 5 à 10 fois plus lent que répartir les mises à jour, alors que Redis encaisse plus de 100 000 `INCR` par seconde sur une seule clé. Un HyperLogLog compte un million de visiteurs à moins d’1 % près dans environ 14 Ko, contre environ 45 à 50 Mo pour la liste exacte.',
        needs: ['labo'],
        minutes: 20,
        steps: [
          {
            text: 'Démarre le labo, puis crée 1 000 vidéos avec leur compteur de vues.',
            code: 'cd lab\ndocker compose up -d --build --wait\ndocker compose exec db psql -U lab -c "CREATE TABLE videos (id int PRIMARY KEY, vues bigint NOT NULL DEFAULT 0); INSERT INTO videos SELECT generate_series(1, 1000)"',
          },
          {
            text: 'La hot row : 20 clients font `vues = vues + 1` sur **la même** vidéo pendant 10 s. `pgbench` est fourni avec PostgreSQL ; regarde `tps` (transactions par seconde) et `latency average`.',
            code: 'docker compose exec db sh -c \'echo "UPDATE videos SET vues = vues + 1 WHERE id = 42;" > /tmp/chaude.sql && pgbench -U lab -n -c 20 -T 10 -f /tmp/chaude.sql lab\'',
          },
          {
            text: 'Même charge, mais chaque mise à jour tombe sur une vidéo au hasard parmi les 1 000 : les locks ne se gênent plus.',
            code: 'docker compose exec db sh -c \'echo "UPDATE videos SET vues = vues + 1 WHERE id = (SELECT 1 + floor(random() * 1000)::int);" > /tmp/reparti.sql && pgbench -U lab -n -c 20 -T 10 -f /tmp/reparti.sql lab\'',
          },
          {
            text: 'En mémoire : `redis-benchmark` envoie 200 000 `INCR` sur une seule clé, avec 20 clients.',
            code: 'docker compose exec cache redis-benchmark -t incr -c 20 -n 200000 -q',
          },
          {
            text: 'Les visiteurs uniques : un script Lua ajoute un million d’identifiants à la fois dans un ensemble exact (`SADD`) et dans un HyperLogLog (`PFADD`). Compare les comptes, puis la mémoire occupée (en octets).',
            code: `docker compose exec cache redis-cli EVAL "for i = 1, 1000000 do redis.call('SADD', 'exact', 'u' .. i); redis.call('PFADD', 'hll', 'u' .. i) end" 0\ndocker compose exec cache redis-cli SCARD exact\ndocker compose exec cache redis-cli PFCOUNT hll\ndocker compose exec cache redis-cli MEMORY USAGE exact\ndocker compose exec cache redis-cli MEMORY USAGE hll`,
          },
          {
            text: 'Fusionne deux jours : le deuxième jour voit les visiteurs 500 001 à 1 500 000, dont la moitié déjà venus la veille. `PFCOUNT` sur deux clés compte l’union.',
            code: `docker compose exec cache redis-cli EVAL "for i = 500001, 1500000 do redis.call('PFADD', 'hll2', 'u' .. i) end" 0\ndocker compose exec cache redis-cli PFCOUNT hll hll2`,
          },
        ],
        check: [
          'Étape 2 : environ 2 500 à 3 500 `tps`, avec une latence moyenne de 6 à 8 ms.',
          'Étape 3 : entre 18 000 et 30 000 `tps` dans nos essais, et environ 1 ms de latence : 5 à 10 fois mieux, avec la même base.',
          'Étape 4 : plus de 100 000 `requests per second`, sur une seule clé.',
          'Étape 5 : `SCARD` répond `(integer) 1000000` et `PFCOUNT` environ 1 005 000 (0,5 % d’écart). L’ensemble exact pèse environ 45 à 50 Mo, le HyperLogLog environ 14 Ko.',
          'Étape 6 : environ 1 499 400, pour 1 500 000 visiteurs uniques en réalité.',
        ],
        more: [
          'Construis un leaderboard : `ZINCRBY top 1 video:42` pour quelques vidéos, puis `ZRANGE top 0 2 REV WITHSCORES` pour le top 3.',
          'Relance l’étape 2 avec 50 clients (`-c 50`) : le débit augmente-t-il ?',
        ],
      },
    },
  ],
}

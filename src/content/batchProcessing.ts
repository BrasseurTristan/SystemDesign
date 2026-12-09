import type { IsoEdge, PacketSpec } from '../iso/types'
import type { Lesson } from '../lesson/types'
import { batchLabels, batchNodes, batchSim, MACHINES } from './sims/batchSim'

const cfg = (source: string, engine: string) => batchSim.edges({ placed: {}, settings: { source, engine } })
const edges = [...new Map<string, IsoEdge>([...cfg('prod', 'single'), ...cfg('lake', 'cluster')].map((e) => [e.id, e])).values()]
const prodOne = ['users', 'prod', 'm1', 'report', 'e-users', 'p-m1', 'r-m1', 'l-users']
const lakeOne = ['users', 'prod', 'lake', 'm1', 'report', 'e-users', 'e-export', 'l-m1', 'r-m1', 'l-users']
const lakeAll = ['users', 'prod', 'lake', 'report', 'e-users', 'e-export', 'l-users', ...MACHINES.flatMap((m) => [m, `l-${m}`, `r-${m}`])]

const user = (delay: number, kind: PacketSpec['kind'] = 'req'): PacketSpec => ({ path: ['users', 'prod', 'users'], kind, delay, dur: 1.4 })
const scan = (from: string, m: string, delay: number): PacketSpec => ({ path: [from, m], kind: 'hs', delay, dur: 1.2 })
const done = (m: string, delay: number): PacketSpec => ({ path: [m, 'report'], kind: 'hit', delay, dur: 1 })

export const batchProcessing: Lesson = {
  id: 'batch-processing',
  chapter: 'Data processing',
  chapterIndex: 10,
  title: 'Le batch processing',
  summary: 'Calculer sur des téraoctets sans ralentir la production : un data lake, des columnar formats, et MapReduce.',
  minutes: 14,
  level: 'Intermédiaire',
  scene: { nodes: batchNodes, edges, labels: batchLabels },
  objectives: [
    { text: 'Séparer analyse et production', atStep: 2 },
    { text: 'Le data lake', atStep: 3 },
    { text: 'MapReduce', atStep: 5 },
    { text: 'Les columnar formats', atStep: 6 },
  ],
  steps: [
    {
      short: 'Le rapport',
      title: 'Un rapport sur tout l’historique',
      badge: 'PROBLÈME',
      body: [
        'La direction veut le chiffre d’affaires par produit et par pays, sur trois ans de commandes : **2 To**. La requête SQL est simple ; la lancer sur la base de production l’est beaucoup moins.',
        'Elle lit toute la table pendant des heures, vide le cache, sature les disques : les clients du matin attendent.',
      ],
      show: prodOne,
      states: { prod: { status: 'hot', badge: 'full scan', load: 1.2 } },
      packets: [scan('prod', 'm1', 0), user(0.3, 'err'), scan('prod', 'm1', 0.8), user(1.2, 'err')],
    },
    {
      short: 'OLTP / OLAP',
      title: 'Deux usages, deux systèmes',
      badge: 'CONCEPT',
      body: [
        'La production sert des **transactions** courtes : lire une commande, en créer une (OLTP). L’analyse lit **des millions de lignes** pour quelques colonnes et agrège (OLAP).',
        'Les deux n’ont ni les mêmes index, ni le même format, ni la même tolérance à la lenteur. On les sépare : la production **exporte** ses données, l’analyse travaille sur la copie.',
      ],
      show: lakeOne,
      states: { prod: { status: 'ok', badge: 'transactions seulement' } },
      packets: [user(0), { path: ['prod', 'lake'], kind: 'hs', delay: 0.4, dur: 1.2 }, scan('lake', 'm1', 1.4)],
    },
    {
      short: 'Data lake',
      title: 'Le data lake',
      badge: 'À RETENIR',
      body: [
        'Chaque nuit, ou en continu par **change data capture** (CDC, capture de changements), les données de production sont copiées dans un **data lake** (lac de données) : des fichiers dans un **object storage** (stockage objet), peu chers, sans limite de taille.',
        'Au-dessus, un **data warehouse** (entrepôt de données : BigQuery, Snowflake, Redshift) ou un moteur (Spark, Trino) les interroge. Le pipeline qui extrait, transforme et charge s’appelle un **ETL** (ou ELT).',
      ],
      show: lakeOne,
      packets: [{ path: ['prod', 'lake'], kind: 'hs', delay: 0, dur: 1.2 }, scan('lake', 'm1', 1), done('m1', 2.2)],
    },
    {
      short: 'Une machine',
      title: 'Une machine ne suffit pas',
      badge: 'PROBLÈME',
      body: [
        'Un disque cloud courant (volume EBS gp3 d’AWS) lit 125 Mio/s de base, 2 000 Mio/s au plus : 2 To, c’est entre un quart d’heure et plus de quatre heures **rien que pour lire**, et bien plus pour décoder et calculer.',
        'Quand les données grandissent, le calcul déborde sur la journée. Il faut faire travailler beaucoup de machines en même temps.',
      ],
      show: lakeOne,
      states: { m1: { status: 'hot', badge: 'des heures de calcul', load: 1 } },
      packets: [scan('lake', 'm1', 0), scan('lake', 'm1', 0.6), scan('lake', 'm1', 1.2)],
    },
    {
      short: 'MapReduce',
      title: 'MapReduce',
      badge: 'À RETENIR',
      body: [
        'Les données sont déjà découpées en **blocs**. **Map** : chaque machine lit ses blocs et produit des paires `(produit, montant)`. **Shuffle** : les paires d’un même produit sont envoyées à la même machine. **Reduce** : chaque machine additionne ses produits.',
        'Le calcul va aux données, pas l’inverse. Spark reprend l’idée en gardant les étapes intermédiaires en mémoire : jusqu’à 20 fois plus vite que Hadoop MapReduce sur des calculs itératifs, selon l’article d’origine.',
      ],
      show: lakeAll,
      labels: [{ id: 'l-mr', node: 'm1', text: 'map → (vélo, 499) · shuffle · reduce → vélo : 1,2 M€', tone: 'code', dx: 0, dy: -105 }],
      packets: [...MACHINES.map((m, i) => scan('lake', m, i * 0.2)), ...MACHINES.map((m, i) => done(m, 1.6 + i * 0.2))],
    },
    {
      short: 'Colonnes',
      title: 'Lire moins d’octets',
      badge: 'CONCEPT',
      body: [
        'En JSON ou CSV, chaque ligne contient toutes les colonnes : pour additionner un montant, on lit et décode **tout**. Un **columnar format** (format en colonnes : Parquet, ORC) range chaque colonne à part, compressée : on ne lit que `produit`, `pays` et `montant`.',
        'Et si les fichiers sont **rangés par date** (`date=2026-12-01/`), un rapport sur un mois ne touche que ce mois. Dans un exemple publié par Databricks, la même requête lit 1,15 To en CSV et 2,5 Go en Parquet.',
      ],
      show: lakeAll,
      states: { lake: { badge: 'Parquet · par date', status: 'ok' } },
      packets: MACHINES.map((m, i) => scan('lake', m, i * 0.2)),
      metrics: [
        { label: 'CSV', value: 1150, unit: 'Go lus', tone: 'danger' },
        { label: 'Parquet', value: 2.5, unit: 'Go lus', tone: 'success', decimals: 1 },
      ],
    },
    {
      short: 'Orchestrer',
      title: 'Orchestrer les calculs',
      badge: 'ASTUCE',
      body: [
        'Un rapport dépend d’un export, qui dépend d’un autre. Un **orchestrateur** (Airflow, Dagster) décrit ces dépendances, lance chaque étape à l’heure, relance les échecs et alerte.',
        'Rends chaque étape **rejouable** : elle écrase la partition du jour au lieu d’ajouter. Relancer hier ne crée pas de doublons.',
      ],
      show: lakeAll,
      packets: [{ path: ['prod', 'lake'], kind: 'hs', delay: 0, dur: 1.2 }, ...MACHINES.map((m, i) => scan('lake', m, 1 + i * 0.2)), ...MACHINES.map((m, i) => done(m, 2.4 + i * 0.2))],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Une question d’optimisation.'],
      show: lakeAll,
      quiz: {
        question: 'Un rapport additionne une colonne sur la dernière semaine. Qu’est-ce qui réduit le plus les octets lus ?',
        choices: ['Ajouter des machines', 'Un columnar format, rangé par date', 'Un index B-tree', 'Compresser en zip'],
        answer: 1,
        explanation:
          'Le columnar format ne lit que la colonne utile, et le rangement par date ne lit que les 7 derniers jours. Ajouter des machines va plus vite, mais lit toujours autant ; un index aide pour quelques lignes, pas pour des millions.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : le rapport de la nuit',
      badge: 'EXERCICE',
      body: [],
      sandbox: batchSim,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['L’essentiel sur le batch processing.'],
      cheatsheet: {
        title: 'Batch processing (traitement par lots)',
        sections: [
          {
            heading: 'Séparer',
            items: ['**OLTP** : transactions. **OLAP** : analyses.', 'Jamais de gros calcul sur la production.', 'Export nocturne ou CDC vers le data lake.'],
          },
          {
            heading: 'Stocker',
            items: ['**Data lake** (lac de données) : fichiers en object storage (stockage objet).', '**Data warehouse** (entrepôt de données) : SQL analytique (BigQuery, Snowflake).', '**Parquet**, columnar format (format en colonnes), rangé par date.'],
          },
          {
            heading: 'Calculer',
            items: ['**MapReduce** : map, shuffle, reduce.', 'Spark : en mémoire, plus rapide quand les étapes s’enchaînent.', 'Le calcul va aux données.'],
          },
          {
            heading: 'Exploiter',
            items: ['Orchestrateur (Airflow, Dagster).', 'Étapes rejouables qui écrasent leur partition.'],
          },
        ],
        questions: [
          {
            q: 'Comment calculer des statistiques sur des téraoctets de logs ?',
            a: 'Les logs (journaux) arrivent dans un data lake, en Parquet rangé par date. Un job Spark, lancé par un orchestrateur, lit seulement les colonnes et les jours utiles, répartit le calcul sur un cluster (map), regroupe par clé (shuffle) et agrège (reduce). Le résultat va dans un data warehouse ou une table servie au dashboard (tableau de bord).',
          },
          {
            q: 'Pourquoi un columnar format est-il plus rapide pour l’analyse ?',
            a: 'Une requête analytique lit peu de colonnes sur beaucoup de lignes. En colonnes, on ne lit que celles-là, et des valeurs semblables côte à côte se compressent très bien. Des statistiques par bloc (min, max) permettent même de sauter des blocs entiers.',
          },
        ],
      },
    },
  ],
}

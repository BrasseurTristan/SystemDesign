import type { PacketSpec } from '../iso/types'
import type { Lesson } from '../lesson/types'
import { flowLabels, flowNodes, flowSim } from './sims/flowSim'

const edges = flowSim.edges({ placed: {}, settings: { state: 'checkpoint' } })
const base = ['phones', 'log', 'proc', 'dash', 'e-phones', 'e-log-proc', 'e-proc-dash', 'l-phones']
const withStore = [...base, 'store', 'e-store']

const click = (delay: number, kind: PacketSpec['kind'] = 'req'): PacketSpec => ({ path: ['phones', 'log', 'proc'], kind, delay, dur: 1.4 })
const show = (delay: number): PacketSpec => ({ path: ['proc', 'dash'], kind: 'res', delay, dur: 0.8 })

export const streamProcessing: Lesson = {
  id: 'stream-processing',
  chapter: 'Data processing',
  chapterIndex: 10,
  title: 'Le stream processing',
  summary: 'Calculer en continu sur des événements qui n’arrêtent jamais d’arriver, parfois en retard, sans rien perdre.',
  minutes: 15,
  level: 'Avancé',
  scene: { nodes: flowNodes, edges, labels: flowLabels },
  objectives: [
    { text: 'Batch ou stream', atStep: 1 },
    { text: 'Les windows', atStep: 3 },
    { text: 'Event time et watermark', atStep: 5 },
    { text: 'Le state et les checkpoints', atStep: 6 },
  ],
  steps: [
    {
      short: 'En continu',
      title: 'Les données n’ont pas de fin',
      badge: 'CONCEPT',
      body: [
        'Le **batch processing** (traitement par lots) attend d’avoir toutes les données d’une période, puis calcule. Mais des clics, des paiements, des capteurs arrivent **sans fin**, et certaines questions n’attendent pas : cette carte est-elle utilisée frauduleusement **maintenant** ?',
        'Le **stream processing** (traitement de flux), avec Flink, Kafka Streams ou Spark Structured Streaming, calcule au fil de l’eau : chaque événement met à jour un résultat en quelques secondes, voire moins.',
      ],
      show: base,
      packets: [click(0), show(1.4), click(0.5), show(1.9), click(1), show(2.4)],
      metrics: [
        { label: 'Batch horaire', value: 3600, unit: 's de retard', tone: 'danger' },
        { label: 'Stream', value: 3, unit: 's de retard', tone: 'success' },
      ],
    },
    {
      short: 'Opérations',
      title: 'Filtrer, enrichir, agréger',
      badge: 'CONCEPT',
      body: [
        'Un job de stream processing enchaîne des opérations : **filtrer** (seulement les clics valides), **enrichir** (ajouter l’annonceur depuis une table), **agréger** (compter par annonce), **joindre** deux **streams** (flux) : clics et affichages.',
        'Les opérations simples, ligne à ligne, sont faciles. Tout se complique dès qu’on compte : il faut dire **sur quelle période**.',
      ],
      show: base,
      labels: [{ id: 'l-ops', node: 'proc', text: 'filtrer → enrichir → compter par annonce', tone: 'note', dx: 0, dy: -105 }],
      packets: [click(0), click(0.3), show(1.6)],
    },
    {
      short: 'Windows',
      title: 'Les windows',
      badge: 'À RETENIR',
      body: [
        'On agrège par **window** (fenêtre). **Tumbling window** (fenêtre fixe) : chaque minute pile (12 h 00 à 12 h 01). **Sliding window** (fenêtre glissante) : les 5 dernières minutes, recalculées toutes les 30 secondes. **Session window** (fenêtre de session) : une rafale d’activité, close après 30 minutes de silence.',
        'Quand une window se ferme, son résultat part vers le tableau de bord, la facturation ou une **alert** (alerte).',
      ],
      show: base,
      states: { proc: { badge: 'windows de 1 min', status: 'ok' } },
      packets: [click(0), click(0.3), click(0.6), show(2)],
    },
    {
      short: 'Retards',
      title: 'Les clics en retard',
      badge: 'PROBLÈME',
      body: [
        'Un téléphone dans un tunnel envoie ses clics de 12 h 00 à 12 h 02. Si on range chaque clic selon son **processing time** (heure d’arrivée), ils tombent dans la mauvaise minute : les chiffres sont faux, et les annonceurs mal facturés.',
        'Pire : si le traitement prend du retard, puis rattrape, tous les clics en attente s’entassent dans la même minute.',
      ],
      show: base,
      states: { phones: { badge: '2 min de retard', status: 'warn' }, proc: { badge: 'minute de 12 h 02 : +4 %', status: 'hot' } },
      packets: [click(0), click(0.4, 'err'), show(1.8)],
    },
    {
      short: 'Watermark',
      title: 'L’event time et le watermark',
      badge: 'À RETENIR',
      body: [
        'On range chaque clic selon l’heure **où il a eu lieu**, inscrite dedans : l’**event time** (heure de l’événement). Mais quand fermer la minute de 12 h 00, si des retardataires peuvent encore arriver ?',
        'Le **watermark** (filigrane) est une affirmation du moteur : « je ne devrais plus rien recevoir d’avant 12 h 00 ». On le fixe par exemple à 2 minutes derrière le clic le plus récent vu. Trop court : on rate des clics. Trop long : les résultats arrivent tard. Les très grands retardataires vont à part, pour une correction.',
      ],
      show: base,
      labels: [{ id: 'l-wm', node: 'proc', text: 'watermark = dernier clic − 2 min', tone: 'code', dx: 0, dy: -105 }],
      states: { phones: { badge: '2 min de retard', status: 'ok' }, proc: { badge: 'rangé à 12 h 00', status: 'ok' } },
      packets: [click(0), click(0.4), show(1.8)],
    },
    {
      short: 'State',
      title: 'Ne pas perdre ses compteurs',
      badge: 'CONCEPT',
      body: [
        'Pour compter, le traitement garde un **state** (état) : les compteurs de chaque window ouverte. Si la machine redémarre et que ce state n’existait qu’en mémoire, il est perdu, alors que l’**offset** (position) dans l’**event log** (journal) a avancé.',
        'Les moteurs de stream processing font des **checkpoints** (points de contrôle) : ils sauvegardent ensemble le state **et** l’offset dans le log. Au redémarrage, ils restaurent les deux et relisent depuis cet offset : chaque clic compte **exactly-once** (exactement une fois) dans le state.',
      ],
      show: withStore,
      states: { proc: { status: 'ok', badge: 'restauré' }, store: { badge: 'toutes les 10 s', status: 'ok' } },
      packets: [click(0), { path: ['proc', 'store'], kind: 'hs', delay: 0.6, dur: 0.8 }, show(1.6)],
    },
    {
      short: 'Lambda / Kappa',
      title: 'Batch et stream ensemble',
      badge: 'ASTUCE',
      body: [
        'L’architecture **Lambda** fait tourner deux chaînes : un stream rapide mais approximatif, et des batchs lents mais exacts qui corrigent chaque nuit. Deux codes à maintenir, qui divergent.',
        'L’architecture **Kappa** (proposée par Jay Kreps en 2014) garde une seule chaîne de stream processing sur un log à longue **retention** (rétention) : pour recalculer, on fait un **replay** (rejeu) du log.',
      ],
      show: withStore,
      packets: [click(0), click(0.3), show(1.6)],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Une question de réglage.'],
      show: withStore,
      quiz: {
        question: 'Tu allonges le watermark de 2 à 30 minutes. Que se passe-t-il ?',
        choices: [
          'Les résultats sont plus rapides',
          'Presque aucun clic ne manque, mais chaque minute n’est publiée qu’une demi-heure plus tard',
          'Les clics en retard sont perdus',
          'Rien ne change',
        ],
        answer: 1,
        explanation:
          'Le watermark règle l’équilibre entre exactitude et fraîcheur. On peut publier un premier résultat tôt, puis des corrections quand les retardataires arrivent.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : les clics publicitaires',
      badge: 'EXERCICE',
      body: [],
      sandbox: flowSim,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['L’essentiel sur le stream processing.'],
      cheatsheet: {
        title: 'Stream processing (traitement de flux)',
        sections: [
          {
            heading: 'Principe',
            items: ['Calcul continu, résultats en secondes.', 'Flink, Kafka Streams, Spark Structured Streaming.', 'Lit un **event log** (journal), écrit vers un autre ou une base.'],
          },
          {
            heading: 'Temps',
            items: ['Windows (fenêtres) : **tumbling** (fixes), **sliding** (glissantes), **session**.', 'Ranger par **event time** (heure de l’événement).', '**Watermark** (filigrane) : quand clore une window.'],
          },
          {
            heading: 'Fiabilité',
            items: ['State (état) + offset sauvegardés ensemble.', '**Exactly-once** (exactement une fois) sur le state grâce aux **checkpoints** (points de contrôle).', 'Sorties idempotentes ou transactionnelles.'],
          },
          {
            heading: 'Architecture',
            items: ['**Lambda** : stream + batch qui corrige.', '**Kappa** : un seul stream, **replay** (rejeu) du log.'],
          },
        ],
        questions: [
          {
            q: 'Conçois le comptage des clics publicitaires en temps réel.',
            a: 'Les clics arrivent dans Kafka, partitionnés par annonce. Un job Flink filtre les clics invalides, enrichit avec l’annonceur et compte par annonce dans des windows d’une minute sur l’event time du clic, avec un watermark de quelques minutes. Le state est sauvegardé par checkpoints. Les résultats vont dans une base pour le tableau de bord, et un batch peut vérifier la facturation.',
          },
          {
            q: 'Que signifie « exactly-once » ?',
            a: 'Chaque événement affecte le résultat une seule fois, même après une panne. Le moteur sauvegarde ensemble le state et l’offset de lecture, et rejoue depuis là ; il faut aussi que les écritures en sortie soient idempotentes ou transactionnelles, sinon un replay les dupliquerait.',
          },
        ],
      },
    },
  ],
}

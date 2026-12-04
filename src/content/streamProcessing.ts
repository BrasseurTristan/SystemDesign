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
  chapter: 'Traitement de données',
  chapterIndex: 10,
  title: 'Le traitement de flux',
  summary: 'Calculer en continu sur des événements qui n’arrêtent jamais d’arriver, parfois en retard, sans rien perdre.',
  minutes: 15,
  level: 'Avancé',
  scene: { nodes: flowNodes, edges, labels: flowLabels },
  objectives: [
    { text: 'Lots ou flux', atStep: 1 },
    { text: 'Les fenêtres', atStep: 3 },
    { text: 'Heure de l’événement et filigrane', atStep: 5 },
    { text: 'L’état et les points de contrôle', atStep: 6 },
  ],
  steps: [
    {
      short: 'En continu',
      title: 'Les données n’ont pas de fin',
      badge: 'CONCEPT',
      body: [
        'Un calcul par lots attend d’avoir toutes les données d’une période, puis calcule. Mais des clics, des paiements, des capteurs arrivent **sans fin**, et certaines questions n’attendent pas : cette carte est-elle utilisée frauduleusement **maintenant** ?',
        'Le **traitement de flux** (Flink, Kafka Streams, Spark Structured Streaming) calcule au fil de l’eau : chaque événement met à jour un résultat en quelques secondes, voire moins.',
      ],
      show: base,
      packets: [click(0), show(1.4), click(0.5), show(1.9), click(1), show(2.4)],
      metrics: [
        { label: 'Lots horaires', value: 3600, unit: 's de retard', tone: 'danger' },
        { label: 'En flux', value: 3, unit: 's de retard', tone: 'success' },
      ],
    },
    {
      short: 'Opérations',
      title: 'Filtrer, enrichir, agréger',
      badge: 'CONCEPT',
      body: [
        'Un traitement de flux enchaîne des opérations : **filtrer** (seulement les clics valides), **enrichir** (ajouter l’annonceur depuis une table), **agréger** (compter par annonce), **joindre** deux flux (clics et affichages).',
        'Les opérations simples, ligne à ligne, sont faciles. Tout se complique dès qu’on compte : il faut dire **sur quelle période**.',
      ],
      show: base,
      labels: [{ id: 'l-ops', node: 'proc', text: 'filtrer → enrichir → compter par annonce', tone: 'note', dx: 0, dy: -105 }],
      packets: [click(0), click(0.3), show(1.6)],
    },
    {
      short: 'Fenêtres',
      title: 'Les fenêtres',
      badge: 'À RETENIR',
      body: [
        'On agrège par **fenêtre**. **Fixe** : chaque minute pile (12 h 00 à 12 h 01). **Glissante** : les 5 dernières minutes, recalculées toutes les 30 secondes. **De session** : une rafale d’activité, close après 30 minutes de silence.',
        'Quand une fenêtre se ferme, son résultat part vers le tableau de bord, la facturation ou une alerte.',
      ],
      show: base,
      states: { proc: { badge: 'fenêtres de 1 min', status: 'ok' } },
      packets: [click(0), click(0.3), click(0.6), show(2)],
    },
    {
      short: 'Retards',
      title: 'Les clics en retard',
      badge: 'PROBLÈME',
      body: [
        'Un téléphone dans un tunnel envoie ses clics de 12 h 00 à 12 h 02. Si on range chaque clic selon son **heure d’arrivée**, ils tombent dans la mauvaise minute : les chiffres sont faux, et les annonceurs mal facturés.',
        'Pire : si le traitement prend du retard, puis rattrape, tous les clics en attente s’entassent dans la même minute.',
      ],
      show: base,
      states: { phones: { badge: '2 min de retard', status: 'warn' }, proc: { badge: 'minute de 12 h 02 : +4 %', status: 'hot' } },
      packets: [click(0), click(0.4, 'err'), show(1.8)],
    },
    {
      short: 'Filigrane',
      title: 'L’heure de l’événement et le filigrane',
      badge: 'À RETENIR',
      body: [
        'On range chaque clic selon l’heure **où il a eu lieu** (event time), inscrite dedans. Mais quand fermer la minute de 12 h 00, si des retardataires peuvent encore arriver ?',
        'Le **filigrane** (watermark) est une affirmation du moteur : « je ne devrais plus rien recevoir d’avant 12 h 00 ». On le fixe par exemple à 2 minutes derrière le clic le plus récent vu. Trop court : on rate des clics. Trop long : les résultats arrivent tard. Les très grands retardataires vont à part, pour une correction.',
      ],
      show: base,
      labels: [{ id: 'l-wm', node: 'proc', text: 'filigrane = dernier clic − 2 min', tone: 'code', dx: 0, dy: -105 }],
      states: { phones: { badge: '2 min de retard', status: 'ok' }, proc: { badge: 'rangé à 12 h 00', status: 'ok' } },
      packets: [click(0), click(0.4), show(1.8)],
    },
    {
      short: 'État',
      title: 'Ne pas perdre ses compteurs',
      badge: 'CONCEPT',
      body: [
        'Pour compter, le traitement garde un **état** : les compteurs de chaque fenêtre ouverte. Si la machine redémarre et que cet état n’existait qu’en mémoire, il est perdu, alors que la position dans le journal a avancé.',
        'Les moteurs de flux font des **points de contrôle** : ils sauvegardent ensemble l’état **et** la position dans le journal. Au redémarrage, ils restaurent les deux et relisent depuis cette position : chaque clic compte exactement une fois dans l’état.',
      ],
      show: withStore,
      states: { proc: { status: 'ok', badge: 'restauré' }, store: { badge: 'toutes les 10 s', status: 'ok' } },
      packets: [click(0), { path: ['proc', 'store'], kind: 'hs', delay: 0.6, dur: 0.8 }, show(1.6)],
    },
    {
      short: 'Lambda / Kappa',
      title: 'Lots et flux ensemble',
      badge: 'ASTUCE',
      body: [
        'L’architecture **Lambda** fait tourner deux chaînes : un flux rapide mais approximatif, et des lots lents mais exacts qui corrigent chaque nuit. Deux codes à maintenir, qui divergent.',
        'L’architecture **Kappa** (proposée par Jay Kreps en 2014) garde une seule chaîne de flux sur un journal à longue rétention : pour recalculer, on **rejoue** le journal.',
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
        question: 'Tu allonges le filigrane de 2 à 30 minutes. Que se passe-t-il ?',
        choices: [
          'Les résultats sont plus rapides',
          'Presque aucun clic ne manque, mais chaque minute n’est publiée qu’une demi-heure plus tard',
          'Les clics en retard sont perdus',
          'Rien ne change',
        ],
        answer: 1,
        explanation:
          'Le filigrane règle l’équilibre entre exactitude et fraîcheur. On peut publier un premier résultat tôt, puis des corrections quand les retardataires arrivent.',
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
      body: ['L’essentiel sur le traitement de flux.'],
      cheatsheet: {
        title: 'Traitement de flux',
        sections: [
          {
            heading: 'Principe',
            items: ['Calcul continu, résultats en secondes.', 'Flink, Kafka Streams, Spark Structured Streaming.', 'Lit un journal, écrit vers un autre ou une base.'],
          },
          {
            heading: 'Temps',
            items: ['Fenêtres **fixes**, **glissantes**, **de session**.', 'Ranger par **heure de l’événement**.', '**Filigrane** : quand clore une fenêtre.'],
          },
          {
            heading: 'Fiabilité',
            items: ['État + position sauvegardés ensemble.', '**Exactement une fois** sur l’état grâce aux points de contrôle.', 'Sorties idempotentes ou transactionnelles.'],
          },
          {
            heading: 'Architecture',
            items: ['**Lambda** : flux + lots qui corrigent.', '**Kappa** : un seul flux, rejeu du journal.'],
          },
        ],
        questions: [
          {
            q: 'Conçois le comptage des clics publicitaires en temps réel.',
            a: 'Les clics arrivent dans Kafka, partitionnés par annonce. Un job Flink filtre les clics invalides, enrichit avec l’annonceur et compte par annonce dans des fenêtres d’une minute sur l’heure du clic, avec un filigrane de quelques minutes. L’état est sauvegardé par points de contrôle. Les résultats vont dans une base pour le tableau de bord, et un calcul par lots peut vérifier la facturation.',
          },
          {
            q: 'Que signifie « exactement une fois » ?',
            a: 'Chaque événement affecte le résultat une seule fois, même après une panne. Le moteur sauvegarde ensemble l’état et la position de lecture, et rejoue depuis là ; il faut aussi que les écritures en sortie soient idempotentes ou transactionnelles, sinon un rejeu les dupliquerait.',
          },
        ],
      },
    },
  ],
}

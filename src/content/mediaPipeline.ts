import { Laptop } from 'lucide-react'
import type { IsoEdge, PacketSpec } from '../iso/types'
import type { Lesson } from '../lesson/types'
import { transcodeNodes, transcodeSim } from './sims/transcodeSim'

const cfg = (mode: string) => transcodeSim.edges({ placed: {}, settings: { mode } })
const edges = [...new Map<string, IsoEdge>([...cfg('sync'), ...cfg('async')].map((e) => [e.id, e])).values()]
const base = ['users', 'api', 'workers', 'storage', 'e-users', 'e-api-storage', 'e-workers-storage', 'l-users']
const sync = [...base, 'e-sync']
const async = [...base, 'queue', 'e-api-queue', 'e-queue-workers']

const upload = (delay: number): PacketSpec => ({ path: ['users', 'api', 'storage'], kind: 'req', delay, dur: 1.4 })
const job = (delay: number): PacketSpec[] => [
  upload(delay),
  { path: ['api', 'users'], kind: 'res', delay: delay + 0.4, dur: 0.6 },
  { path: ['api', 'queue', 'workers'], kind: 'hs', delay: delay + 0.5, dur: 1.4 },
]
const out = (delay: number, n = 1): PacketSpec[] =>
  Array.from({ length: n }, (_, i) => ({ path: ['workers', 'storage'], kind: 'hit' as const, delay: delay + i * 0.2, dur: 1 }))

export const mediaPipeline: Lesson = {
  id: 'media-pipeline',
  chapter: 'Fichiers & médias',
  chapterIndex: 9,
  title: 'Traiter les médias',
  summary: 'Convertir chaque vidéo en plusieurs qualités, sans faire attendre personne, même un soir de lancement.',
  minutes: 13,
  level: 'Intermédiaire',
  scene: {
    nodes: transcodeNodes,
    edges,
    labels: [{ id: 'l-users', node: 'users', text: 'créateurs', icon: Laptop, dy: 88 }],
  },
  objectives: [
    { text: 'Pourquoi traiter en arrière-plan', atStep: 2 },
    { text: 'Un pipeline d’étapes', atStep: 4 },
    { text: 'Découper pour paralléliser', atStep: 5 },
    { text: 'Absorber un pic de travail', atStep: 6 },
  ],
  steps: [
    {
      short: 'Transcoder',
      title: 'Une vidéo, plusieurs fichiers',
      badge: 'CONCEPT',
      body: [
        'Le fichier envoyé par un créateur n’est pas diffusable tel quel : format exotique, 4K de 3 Go, son mal réglé. Il faut faire du **transcoding** (transcodage) en plusieurs qualités (1080p, 720p, 480p, 360p), extraire des **thumbnails** (miniatures), parfois des sous-titres.',
        'C’est un travail lourd en calcul, d’autant plus que la qualité visée est haute et la vidéo longue.',
      ],
      show: sync,
      packets: [upload(0), ...out(1.6, 4)],
    },
    {
      short: 'Attendre',
      title: 'Transcoder pendant la requête',
      badge: 'PROBLÈME',
      body: [
        'Si l’API transcode avant de répondre, le créateur fixe une barre de progression pendant 10 minutes. La connexion expire, il réessaie : le travail est fait deux fois.',
        'Et chaque transcoding occupe un serveur de l’API : quelques envois simultanés suffisent à bloquer tout le monde.',
      ],
      show: sync,
      states: { api: { status: 'hot', badge: 'bloquée 10 min', load: 1.2 } },
      packets: [upload(0), { path: ['api', 'workers', 'api', 'users'], kind: 'err', delay: 0.5, dur: 2.6 }],
      metrics: [{ label: 'Réponse', value: 600, unit: 's', tone: 'danger' }],
    },
    {
      short: 'Queue',
      title: 'Répondre tout de suite, traiter après',
      badge: 'À RETENIR',
      body: [
        'L’API enregistre la vidéo, crée une ligne « en traitement » en base, dépose un message dans une **message queue** (file de messages) et répond aussitôt « reçu ».',
        'Des **workers** de transcoding (machines de transcodage) prennent les messages un par un. Quand la vidéo est prête, son état passe à « publiée » et le créateur reçoit une notification. Si une machine tombe, le message revient dans la queue : le travail doit pouvoir être **refait sans doublon** grâce à l’**idempotency** (idempotence).',
      ],
      show: async,
      states: { api: { status: 'ok', badge: 'répond en 0,4 s' } },
      packets: [...job(0), ...out(1.9, 2)],
      metrics: [{ label: 'Réponse', value: 0.4, unit: 's', decimals: 1, tone: 'success' }],
    },
    {
      short: 'Pipeline',
      title: 'Un pipeline d’étapes',
      badge: 'CONCEPT',
      body: [
        'Le traitement se découpe en étapes : **vérifier** (format, virus), **modérer**, **transcoder** chaque qualité, **générer** les thumbnails, **publier**. Certaines dépendent des autres, d’autres peuvent tourner en parallèle.',
        'On le décrit comme un graphe d’étapes, orchestré par un outil (Step Functions, Temporal, Airflow) qui relance une étape ratée sans tout refaire.',
      ],
      show: async,
      labels: [{ id: 'l-dag', node: 'workers', text: 'vérifier → transcoder ×4 ∥ thumbnails → publier', tone: 'note', dx: 60, dy: -150 }],
      packets: [...job(0), ...out(1.9, 4)],
    },
    {
      short: 'Segments',
      title: 'Découper pour aller plus vite',
      badge: 'À RETENIR',
      body: [
        'Sur une seule machine, le temps de transcoding croît avec la durée du film. On le **découpe en morceaux** (chez Netflix, de 30 s à quelques minutes), transcodés **en parallèle** sur de nombreuses machines, puis recollés.',
        'Le temps de traitement dépend alors surtout du nombre de machines disponibles, beaucoup moins de la durée de la vidéo.',
      ],
      show: async,
      states: { workers: { badge: '120 morceaux d’1 min en parallèle', status: 'ok' } },
      packets: [...job(0), ...out(1.9, 6)],
      metrics: [
        { label: 'Film entier (exemple)', value: 45, unit: 'min', tone: 'danger' },
        { label: 'En morceaux (exemple)', value: 4, unit: 'min', tone: 'success' },
      ],
    },
    {
      short: 'Le pic',
      title: 'Absorber un pic',
      badge: 'ASTUCE',
      body: [
        'Un soir de lancement, 60 vidéos arrivent par minute au lieu de 15. La queue **amortit** le pic : rien n’est perdu, les vidéos attendent.',
        'Pour que l’attente reste courte, on ajuste le nombre de machines à la **longueur de la queue**, pas au CPU. Des **spot instances** (machines préemptibles, jusqu’à 90 % moins chères chez AWS) conviennent : un travail interrompu reprend ailleurs.',
      ],
      show: async,
      states: { queue: { badge: '240 en attente', status: 'warn' }, workers: { badge: '4 → 24 machines', status: 'ok', load: 0.7 } },
      packets: [...job(0), ...job(0.4), ...job(0.8), ...out(2, 3)],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Une question de fiabilité.'],
      show: async,
      quiz: {
        question: 'Un worker de transcoding s’arrête au milieu d’une vidéo. Que se passe-t-il avec une queue bien configurée ?',
        choices: [
          'La vidéo est perdue',
          'Le message n’a pas reçu d’ack : il redevient visible et un autre worker reprend le travail',
          'Le créateur doit renvoyer sa vidéo',
          'La queue s’arrête jusqu’au retour de la machine',
        ],
        answer: 1,
        explanation:
          'Un worker n’envoie l’**ack** (acquittement) du message qu’une fois le travail terminé. Passé un timeout sans ack, la queue le redistribue. Le travail doit donc être idempotent : écrire les fichiers à des clés déterministes, pour qu’une reprise écrase au lieu de dupliquer.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : la soirée de lancement',
      badge: 'EXERCICE',
      body: [],
      sandbox: transcodeSim,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['L’essentiel sur le traitement des médias.'],
      cheatsheet: {
        title: 'Traiter les médias',
        sections: [
          {
            heading: 'Asynchrone',
            items: ['L’API répond « reçu », une **message queue** (file de messages) porte le travail.', 'État en base : reçu → en traitement → publié.', 'Notification à la fin.'],
          },
          {
            heading: 'Pipeline',
            items: ['Vérifier, modérer, transcoder, **thumbnails** (miniatures), publier.', 'Orchestrateur pour relancer une étape.', 'Étapes idempotentes grâce à l’**idempotency** (idempotence).'],
          },
          {
            heading: 'Vitesse',
            items: ['**Segments** transcodés en parallèle (**transcoding**, transcodage).', 'Workers selon la **longueur de la queue**.', '**Spot instances** (machines préemptibles) pour le coût.'],
          },
        ],
        questions: [
          {
            q: 'Conçois le traitement des vidéos envoyées sur YouTube.',
            a: 'Envoi direct à l’**object storage** (stockage objet), puis un message dans une queue. Un orchestrateur enchaîne vérification, modération, découpage en segments, transcoding parallèle de chaque segment dans chaque qualité, assemblage et thumbnails. Les workers suivent la longueur de la queue ; chaque étape est idempotente. À la fin, la vidéo passe à « publiée » et part sur le CDN.',
          },
          {
            q: 'Comment éviter qu’une vidéo soit traitée deux fois ?',
            a: 'On ne peut pas l’éviter totalement : les queues livrent en **at-least-once** (« au moins une fois »). On rend le traitement idempotent : sorties écrites à des clés déterministes, état vérifié en base avant de publier, notification envoyée une seule fois grâce à une **idempotency key** (clé d’idempotence).',
          },
        ],
      },
    },
  ],
}

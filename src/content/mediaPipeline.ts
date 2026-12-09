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
  chapter: 'Data & médias',
  chapterIndex: 6,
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
    {
      short: 'Pratique',
      title: 'Mettre en pratique : transcoder en morceaux, derrière une queue',
      badge: 'PRATIQUE',
      body: ['Tu transcodes une vidéo d’une minute avec ffmpeg, d’abord d’un bloc puis en quatre morceaux parallèles, et tu confies les morceaux à une queue RabbitMQ qui survit à un worker en panne.'],
      practice: {
        goal: 'Tu vas mesurer le gain du découpage en segments transcodés en parallèle, puis voir un message non acquitté revenir dans la queue pour un autre worker.',
        needs: ['labo', 'queue', 'ffmpeg'],
        minutes: 30,
        steps: [
          {
            text: 'Prépare un dossier de travail et une fonction `ffmpeg` qui lance ffmpeg dans Docker avec **un seul CPU** : chaque appel joue le rôle d’un worker de transcoding sur une petite machine. Fabrique ensuite une vidéo source de 60 s en 1080p (mire et bip), avec une image clé par seconde pour pouvoir la découper.',
            code: 'mkdir -p /tmp/transcode && cd /tmp/transcode\nffmpeg() { docker run --rm --cpus 1 -v "$PWD":/w -w /w jrottenberg/ffmpeg -hide_banner -loglevel error "$@"; }\nffmpeg -y -f lavfi -i testsrc2=size=1920x1080:rate=30 -f lavfi -i sine=frequency=440 -t 60 -c:v libx264 -preset ultrafast -g 30 -c:a aac source.mp4',
          },
          {
            text: 'Transcode le film **entier** en 720p sur un seul worker, et note le temps total (`total`).',
            code: 'time (ffmpeg -y -i source.mp4 -vf scale=-2:720 -c:v libx264 -c:a aac entier-720p.mp4)',
          },
          {
            text: 'Découpe la source en 4 morceaux de 15 s, sans les réencoder (`-c copy`), puis transcode-les sur **4 workers en parallèle**.',
            code: 'ffmpeg -y -i source.mp4 -c copy -f segment -segment_time 15 -reset_timestamps 1 morceau%d.mp4\ntime (for i in 0 1 2 3; do ffmpeg -y -i morceau$i.mp4 -vf scale=-2:720 -c:v libx264 -c:a aac morceau$i-720p.mp4 & done; wait)',
          },
          {
            text: 'Recolle les morceaux, puis compare les deux résultats avec `ffprobe` : définition et durée.',
            code: 'printf "file %s\\n" morceau0-720p.mp4 morceau1-720p.mp4 morceau2-720p.mp4 morceau3-720p.mp4 > liste.txt\nffmpeg -y -f concat -i liste.txt -c copy assemble-720p.mp4\nfor f in entier-720p.mp4 assemble-720p.mp4; do docker run --rm -v "$PWD":/w -w /w --entrypoint ffprobe jrottenberg/ffmpeg -v error -select_streams v -show_entries format=duration:stream=width,height -of csv=p=0 $f; done',
          },
          {
            text: 'Passe à la **message queue**. Ouvre un second terminal dans le dossier `lab` du projet et démarre le labo avec RabbitMQ. Laisse-lui une dizaine de secondes, puis dépose un message par morceau à transcoder, comme le ferait l’API.',
            code: 'docker compose --profile queue up -d --build --wait\ndocker compose exec rabbitmq rabbitmqadmin declare queue --name transcode --durable true\nfor i in 0 1 2 3; do docker compose exec rabbitmq rabbitmqadmin publish message --routing-key transcode --payload "{\\"video\\":\\"v42\\",\\"morceau\\":$i}"; done',
          },
          {
            text: 'Un worker prend un message puis **tombe** avant d’envoyer l’ack : `reject_requeue_true` le remet dans la queue. Un deuxième worker le reprend et, cette fois, l’acquitte. Regarde les colonnes `redelivered`, `message_count` et `payload`.',
            code: 'docker compose exec rabbitmq rabbitmqadmin get messages --queue transcode --count 1 --ack-mode reject_requeue_true\ndocker compose exec rabbitmq rabbitmqadmin get messages --queue transcode --count 1 --ack-mode ack_requeue_false',
          },
        ],
        check: [
          'Le film entier prend environ 1 min sur un worker à un CPU ; les 4 morceaux en parallèle finissent 2 à 4 fois plus vite (environ 25 s sur une machine déjà chargée).',
          '`ffprobe` affiche `1280,720` et une durée d’environ 60 s pour les deux fichiers : le découpage ne change pas le résultat.',
          'Les deux `get` rendent le même message (`"morceau":0`) : `redelivered` vaut `false` la première fois, `true` la seconde. `message_count` (les messages restants) vaut 3 les deux fois ; après l’ack, il a quitté la queue pour de bon : un `get` de plus rend le morceau 1.',
        ],
        more: [
          'Refais l’étape 3 avec 8 morceaux de 7,5 s (`-segment_time 7.5`) : le temps baisse-t-il encore ? Combien de CPU Docker a-t-il sur ta machine (`docker info`) ?',
          'Avant de transcoder, comment un worker pourrait-il savoir que `morceau0-720p.mp4` existe déjà, pour qu’une reprise ne refasse pas le travail ?',
        ],
      },
    },
  ],
}

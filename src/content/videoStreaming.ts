import type { IsoEdge, PacketSpec } from '../iso/types'
import type { Lesson } from '../lesson/types'
import { streamLabels, streamNodes, streamSim, VIEWERS } from './sims/streamSim'

const cfg = (delivery: string) => streamSim.edges({ placed: {}, settings: { delivery } })
const edges = [...new Map<string, IsoEdge>([...cfg('origin'), ...cfg('cdn')].map((e) => [e.id, e])).values()]
const viewers = VIEWERS.flatMap((v) => [v, `l-${v}`])
const direct = [...viewers, 'origin', ...VIEWERS.map((v) => `d-${v}`)]
const viaCdn = [...viewers, 'origin', 'cdn', 'e-origin', ...VIEWERS.map((v) => `e-${v}`)]

const fromOrigin = (v: string, delay: number, kind: PacketSpec['kind'] = 'req'): PacketSpec => ({ path: [v, 'origin', v], kind, delay, dur: 1.8 })
const fromCdn = (v: string, delay: number, miss = false): PacketSpec =>
  miss ? { path: [v, 'cdn', 'origin', 'cdn', v], kind: 'req', returnKind: 'res', delay, dur: 2.4 } : { path: [v, 'cdn', v], kind: 'hit', delay, dur: 1.4 }

export const videoStreaming: Lesson = {
  id: 'video-streaming',
  chapter: 'Data & médias',
  chapterIndex: 6,
  title: 'Diffuser de la vidéo',
  summary: 'Faire démarrer une vidéo en une seconde et la jouer sans coupure, de la fibre au train, pour un million de spectateurs.',
  minutes: 14,
  level: 'Avancé',
  scene: { nodes: streamNodes, edges, labels: streamLabels },
  objectives: [
    { text: 'Pourquoi découper en segments', atStep: 2 },
    { text: 'Plusieurs qualités, adaptive bitrate', atStep: 4 },
    { text: 'Diffuser par un CDN', atStep: 5 },
    { text: 'Le cas du live streaming', atStep: 6 },
  ],
  steps: [
    {
      short: 'Un fichier',
      title: 'Un seul gros fichier',
      badge: 'PROBLÈME',
      body: [
        'Servir un épisode comme un fichier MP4 de 4 Go : le lecteur doit en charger le début (et son index) avant de démarrer, et la qualité est la même pour tout le monde.',
        'Sur la fibre, ça passe. Dans le train à 1 Mb/s, bien en dessous du débit de la vidéo, elle s’arrête sans cesse pour charger.',
      ],
      show: direct,
      states: { train: { status: 'hot', badge: 'chargement…' }, fibre: { status: 'ok', badge: '1080p' } },
      packets: [fromOrigin('fibre', 0), fromOrigin('mobile', 0.3), fromOrigin('train', 0.6, 'err')],
    },
    {
      short: 'Segments',
      title: 'Découper en segments',
      badge: 'À RETENIR',
      body: [
        'Les protocoles **HLS** et **DASH** découpent la vidéo en **segments** de quelques secondes (Apple recommande 6 s pour HLS), décrits par un **manifest** (manifeste, la liste de lecture). Le lecteur télécharge le manifest, puis les segments un par un, en gardant quelques secondes d’avance.',
        'Ce sont de simples fichiers servis en HTTP : n’importe quel serveur web ou CDN sait les servir.',
      ],
      show: direct,
      labels: [{ id: 'l-m3u8', node: 'origin', text: 'episode1.m3u8 → seg001.ts, seg002.ts, …', tone: 'code', dx: 0, dy: -110 }],
      packets: [fromOrigin('fibre', 0), fromOrigin('fibre', 0.8), fromOrigin('mobile', 0.4), fromOrigin('mobile', 1.2)],
    },
    {
      short: 'Qualités',
      title: 'Un bitrate ladder',
      badge: 'CONCEPT',
      body: [
        'Chaque segment existe en plusieurs **qualités** : chez Apple, par exemple, 360p vers 0,4 Mb/s, puis 540p, 720p, jusqu’à 1080p vers 6 à 8 Mb/s, parfois 4K. C’est le **bitrate ladder** (échelle de débits), produit par le **transcoding** (transcodage).',
        'Comme les segments de toutes les qualités commencent aux mêmes instants (chacun par une **keyframe**, image clé), on peut passer de l’une à l’autre **entre deux segments**, sans coupure.',
      ],
      show: direct,
      labels: [{ id: 'l-ladder', node: 'origin', text: '360p · 480p · 720p · 1080p', tone: 'note', dx: 0, dy: -110 }],
      packets: [fromOrigin('fibre', 0), fromOrigin('mobile', 0.3), fromOrigin('train', 0.6)],
    },
    {
      short: 'Adaptatif',
      title: 'L’adaptive bitrate',
      badge: 'À RETENIR',
      body: [
        'Avec l’**adaptive bitrate (ABR)** (débit adaptatif), le **lecteur** mesure son débit et le remplissage de son **buffer** (mémoire tampon), et choisit la qualité du **segment suivant** : 1080p sur la fibre, 720p en 4G, 360p dans le train.',
        'Il démarre souvent en basse qualité pour afficher l’image au plus vite, puis monte. C’est le client qui décide : le serveur se contente de servir des fichiers.',
      ],
      show: direct,
      states: { fibre: { badge: '1080p', status: 'ok' }, mobile: { badge: '720p', status: 'ok' }, train: { badge: '360p, sans coupure', status: 'ok' } },
      packets: VIEWERS.map((v, i) => fromOrigin(v, i * 0.3)),
      metrics: [
        { label: 'Démarrage (exercice)', value: 0.9, unit: 's', decimals: 1, tone: 'success' },
        { label: 'Chargements (exercice)', value: 0.3, unit: '%', decimals: 1, tone: 'success' },
      ],
    },
    {
      short: 'CDN',
      title: 'Diffuser par un CDN',
      badge: 'CONCEPT',
      body: [
        'Un million de spectateurs à 5 Mb/s, c’est **5 Tb/s**. Aucune **origin** (serveur d’origine) ne tient ça. Mais un segment publié **ne change jamais** : il se met en cache pour longtemps.',
        'Le **CDN** le garde dans des serveurs proches des spectateurs. Le premier spectateur d’une région le fait venir de l’origin ; les milliers suivants le reçoivent du cache. Les grandes plateformes posent même leurs serveurs chez les opérateurs (Netflix Open Connect).',
      ],
      show: viaCdn,
      states: { cdn: { badge: '99 % servis ici', status: 'ok' }, origin: { badge: '3 Gb/s', status: 'ok' } },
      packets: [fromCdn('fibre', 0, true), fromCdn('mobile', 0.6), fromCdn('train', 0.9), fromCdn('fibre', 1.4)],
      metrics: [
        { label: 'Sans CDN (exercice)', value: 5000, unit: 'Gb/s à l’origin', tone: 'danger' },
        { label: 'Avec CDN (exercice)', value: 3, unit: 'Gb/s à l’origin', tone: 'success' },
      ],
    },
    {
      short: 'Live',
      title: 'Et le live streaming ?',
      badge: 'ASTUCE',
      body: [
        'En **live streaming** (diffusion en direct), les segments sont produits au fil de l’eau et le manifest s’allonge. Chaque segment doit être encodé, publié, puis téléchargé, et le lecteur démarre au moins 3 segments avant la fin de la liste : avec des segments de 6 s, déjà **18 s de retard**, plus l’encodage et la diffusion.',
        'Pour réduire ce retard, on raccourcit les segments ou on les envoie par morceaux (LL-HLS, CMAF) : Apple annonce environ 2 s ou moins pour LL-HLS. En dessous, pour la visioconférence, on passe à **WebRTC**, sans segments ni CDN classique.',
      ],
      show: viaCdn,
      packets: VIEWERS.map((v, i) => fromCdn(v, i * 0.3, i === 0)),
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Une question de conception.'],
      show: viaCdn,
      quiz: {
        question: 'Qui choisit la qualité du prochain segment avec l’adaptive bitrate ?',
        choices: ['L’origin (serveur d’origine)', 'Le CDN', 'Le lecteur, selon son débit et son buffer', 'Le créateur de la vidéo'],
        answer: 2,
        explanation:
          'Le serveur publie toutes les qualités dans le manifest ; c’est le lecteur qui mesure ses conditions et choisit, segment par segment. Ça permet de servir des fichiers statiques, parfaitement cachables.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : la sortie de la série',
      badge: 'EXERCICE',
      body: [],
      sandbox: streamSim,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['L’essentiel sur la diffusion vidéo.'],
      cheatsheet: {
        title: 'Diffuser de la vidéo',
        sections: [
          {
            heading: 'Format',
            items: ['**HLS / DASH** : **manifest** (manifeste) + segments de quelques secondes (6 s chez Apple).', 'Fichiers HTTP statiques.'],
          },
          {
            heading: 'Qualités',
            items: ['**Bitrate ladder** (échelle de débits) : 360p → 1080p (→ 4K).', '**Adaptive bitrate (ABR)** (débit adaptatif) choisi par le lecteur.', 'Démarrage bas, puis montée.'],
          },
          {
            heading: 'Diffusion',
            items: ['**CDN** : segments immuables, cache long.', 'Serveurs chez les opérateurs pour les géants.', 'L’**origin** (serveur d’origine) ne sert que les miss.'],
          },
          {
            heading: 'Live',
            items: ['**Live streaming** (direct) avec segments classiques : ≥ 3 segments de retard (18 s et plus).', 'LL-HLS : ~2 s ou moins (Apple).', 'WebRTC pour le temps réel (visio).'],
          },
        ],
        questions: [
          {
            q: 'Conçois la lecture vidéo d’une plateforme comme Netflix.',
            a: 'Les vidéos sont transcodées en amont en un bitrate ladder, découpées en segments HLS ou DASH et stockées dans un **object storage** (stockage objet). Le lecteur lit le manifest et choisit la qualité de chaque segment selon son débit. Les segments sont servis par un CDN, au plus près des spectateurs ; l’origin ne voit presque que les premiers accès.',
          },
          {
            q: 'Pourquoi le live streaming a-t-il du retard ?',
            a: 'Chaque segment doit être encodé, publié, puis téléchargé, et le lecteur garde quelques segments d’avance. Avec des segments de 6 s, on dépasse déjà 18 s. On réduit avec des segments plus courts ou envoyés par morceaux, ou WebRTC pour l’interactif.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : fabriquer et servir du HLS',
      badge: 'PRATIQUE',
      body: ['Tu fabriques avec ffmpeg une vidéo HLS en deux qualités, tu la sers avec un simple nginx, puis tu télécharges un segment à travers une connexion bridée comme celle du train.'],
      practice: {
        goal: 'Tu vas lire un manifest et ses segments de 6 s, puis mesurer qu’à 1 Mb/s un segment 1080p met bien plus de 6 s à arriver alors qu’un segment 360p arrive à temps : c’est ce calcul que fait le lecteur pour l’adaptive bitrate.',
        needs: ['ffmpeg', 'Docker', 'curl'],
        minutes: 20,
        steps: [
          {
            text: 'Prépare un dossier de travail et une fonction `ffmpeg` qui lance ffmpeg dans Docker.',
            code: 'mkdir -p /tmp/hls && cd /tmp/hls\nffmpeg() { docker run --rm -v "$PWD":/w -w /w jrottenberg/ffmpeg -hide_banner -loglevel error "$@"; }',
          },
          {
            text: 'Fabrique un **bitrate ladder** de deux barreaux à partir d’une mire d’une minute (le bruit ajouté empêche l’encodeur de tricher) : 360p à 400 kb/s et 1080p à 6 Mb/s, en segments HLS de 6 s. `-g 60 -sc_threshold 0` place une keyframe toutes les 2 s, aux mêmes instants dans les deux qualités. Compte environ 1 min.',
            code: 'ffmpeg -y -f lavfi -i testsrc2=size=1920x1080:rate=30 -t 60 -filter_complex "[0:v]noise=alls=30:allf=t,split=2[a][b];[a]scale=-2:360[v0];[b]scale=-2:1080[v1]" -map "[v0]" -map "[v1]" -c:v libx264 -preset veryfast -g 60 -sc_threshold 0 -b:v:0 400k -maxrate:v:0 400k -bufsize:v:0 800k -b:v:1 6M -maxrate:v:1 6M -bufsize:v:1 12M -f hls -hls_time 6 -hls_playlist_type vod -hls_segment_filename "v%v/seg%03d.ts" -master_pl_name master.m3u8 -var_stream_map "v:0 v:1" "v%v/index.m3u8"',
          },
          {
            text: 'Lis les manifests : le master liste les qualités avec leur débit (`BANDWIDTH`) et leur définition ; chaque qualité a sa propre liste de segments. Compare la taille d’un même segment dans les deux qualités.',
            code: 'cat master.m3u8\nhead -12 v0/index.m3u8\nls v0 v1\nls -l v0/seg001.ts v1/seg001.ts',
          },
          {
            text: 'Sers le dossier avec un nginx tout simple, comme une origin : ce ne sont que des fichiers statiques en HTTP.',
            code: 'docker run -d --name hls -p 8090:80 -v "$PWD":/usr/share/nginx/html:ro nginx:alpine\ncurl -s "localhost:8090/master.m3u8"',
          },
          {
            text: 'Joue le lecteur dans le train : télécharge le segment 1 de chaque qualité en bridant curl à 125 Kio/s, soit environ **1 Mb/s**. Un segment dure 6 s de vidéo : s’il met plus de 6 s à arriver, la lecture finira par s’arrêter.',
            code: 'for q in v0 v1; do curl -s --limit-rate 125K -o /dev/null -w "$q : %{size_download} octets en %{time_total} s\\n" "localhost:8090/$q/seg001.ts"; done',
          },
          { text: 'Fais le ménage quand tu as fini.', code: 'docker rm -f hls' },
        ],
        check: [
          '`master.m3u8` annonce deux qualités : `RESOLUTION=640x360` vers `BANDWIDTH=450000` environ, et `RESOLUTION=1920x1080` vers 6 300 000 environ.',
          'Chaque qualité compte 10 segments (`seg000.ts` à `seg009.ts`) de `#EXTINF:6.000000`.',
          'Le segment 360p pèse environ 320 Ko et arrive en moins de 2 s ; le segment 1080p pèse environ 4,5 Mo et met environ 35 s. À 1 Mb/s, le lecteur doit donc choisir 360p.',
        ],
        more: [
          'Ajoute un barreau 720p à 3 Mb/s (`split=3`, `-var_stream_map "v:0 v:1 v:2"`) : quel est le débit le plus bas qui lui permet de suivre ?',
          'Ouvre `http://localhost:8090/master.m3u8` dans Safari, qui lit le HLS nativement, et observe les requêtes dans l’onglet Réseau de ses outils de développement.',
          'Regarde les en-têtes que nginx renvoie pour un segment (`curl -sI`) : lesquels un CDN utiliserait-il pour le garder en cache ?',
        ],
      },
    },
  ],
}

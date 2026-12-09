import { Laptop } from 'lucide-react'
import type { IsoEdge, PacketSpec } from '../iso/types'
import type { Lesson } from '../lesson/types'
import { uploadNodes, uploadSim } from './sims/uploadSim'

const cfg = (path: string) => uploadSim.edges({ placed: {}, settings: { path } })
const edges = [...new Map<string, IsoEdge>([...cfg('proxy'), ...cfg('presigned')].map((e) => [e.id, e])).values()]
const proxy = ['users', 'app', 'storage', 'e-users-app', 'e-app-storage', 'l-users']
const direct = ['users', 'app', 'storage', 'e-users-app', 'e-users-storage', 'l-users']
const withDb = [...direct, 'db', 'e-app-db']

const viaApp = (delay: number): PacketSpec => ({ path: ['users', 'app', 'storage', 'app', 'users'], kind: 'req', returnKind: 'res', delay, dur: 2.6 })
const sign = (delay: number): PacketSpec => ({ path: ['users', 'app', 'users'], kind: 'hs', delay, dur: 1 })
const put = (delay: number, kind: PacketSpec['kind'] = 'req'): PacketSpec => ({ path: ['users', 'storage'], kind, delay, dur: 1.2 })

export const objectStorage: Lesson = {
  id: 'object-storage',
  chapter: 'Data & médias',
  chapterIndex: 6,
  title: 'L’object storage',
  summary: 'Ranger des milliards de photos et de vidéos, les recevoir sans saturer l’app, et ne jamais en perdre.',
  minutes: 13,
  level: 'Intermédiaire',
  scene: {
    nodes: uploadNodes,
    edges,
    labels: [{ id: 'l-users', node: 'users', text: 'téléphones', icon: Laptop, dy: 88 }],
  },
  objectives: [
    { text: 'Ce qu’est un object storage', atStep: 2 },
    { text: 'Envoyer sans passer par l’app', atStep: 4 },
    { text: 'Le multipart upload', atStep: 5 },
    { text: 'Durability et erasure coding', atStep: 6 },
  ],
  steps: [
    {
      short: 'Fichiers',
      title: 'Où mettre les fichiers ?',
      badge: 'PROBLÈME',
      body: [
        'Une application reçoit des photos et des vidéos : des milliards de fichiers, de quelques Ko à plusieurs Go. Les mettre dans la base de données la gonfle et ralentit tout ; les mettre sur le disque d’un serveur les rend introuvables depuis les autres serveurs, et perdus avec lui.',
        'Les fichiers vont dans un système fait pour eux, et la base ne garde que leurs **metadata** (métadonnées) : propriétaire, taille, date, chemin.',
      ],
      show: proxy,
      packets: [viaApp(0), viaApp(1.2)],
    },
    {
      short: 'Objets',
      title: 'L’object storage',
      badge: 'CONCEPT',
      body: [
        'Un **object storage** (stockage objet : Amazon S3, Google Cloud Storage, MinIO…) range des **objets** : un contenu, une clé (`videos/u812/v42.mp4`) et quelques metadata. Pas de vrais dossiers (les « / » font partie de la clé) ni de modification partielle : on écrit un objet entier, on le lit, on le supprime.',
        'En échange : une capacité presque illimitée, un prix bas au Go, et une **durability** (durabilité) de conception de « onze 9 » (99,999999999 %) annoncée par AWS pour S3.',
      ],
      show: proxy,
      labels: [{ id: 'l-key', node: 'storage', text: 'PUT /videos/u812/v42.mp4', tone: 'code', dx: 0, dy: 95 }],
      packets: [viaApp(0)],
    },
    {
      short: 'Goulot',
      title: 'L’app devient un tuyau',
      badge: 'PROBLÈME',
      body: [
        'Si chaque vidéo passe par l’app avant d’aller au stockage, les serveurs passent leur temps à **relayer des octets** : 200 envois de 300 Mo par seconde, c’est près de 500 Gb/s à faire transiter.',
        'Ils saturent en **bandwidth** (bande passante) et en mémoire, alors qu’ils n’ont rien à faire du contenu.',
      ],
      show: proxy,
      states: { app: { status: 'hot', badge: '160 % · relaie chaque octet', load: 1.3 } },
      packets: [viaApp(0), viaApp(0.4), viaApp(0.8), viaApp(1.2)],
    },
    {
      short: 'Presigned URL',
      title: 'La presigned URL',
      badge: 'À RETENIR',
      body: [
        'Le client demande à l’app la permission d’envoyer. L’app vérifie ses droits et lui renvoie une **presigned URL** (URL présignée) : une adresse du stockage, signée avec les identifiants de l’app, valable une durée courte qu’elle choisit (quelques minutes ; S3 accepte jusqu’à 7 jours) et pour **un seul objet** et une seule opération.',
        'Le client envoie le fichier **directement au stockage**. L’app ne voit passer que de petites requêtes. Même principe pour télécharger un fichier privé.',
      ],
      show: direct,
      labels: [{ id: 'l-sig', node: 'storage', text: '…/v42.mp4?X-Amz-Expires=600&X-Amz-Signature=9c1f…', tone: 'code', dx: 0, dy: 95 }],
      states: { app: { status: 'ok', badge: 'signe des URL', load: 0.1 } },
      packets: [sign(0), put(1), sign(1.4), put(2.4)],
    },
    {
      short: 'Multipart',
      title: 'Le multipart upload',
      badge: 'CONCEPT',
      body: [
        'Une vidéo de 500 Mo envoyée d’un bloc depuis un téléphone : la connexion coupe dans un tunnel, et tout est à refaire.',
        'Le **multipart upload** (envoi en plusieurs parties) découpe le fichier en parties envoyées en parallèle (chez S3 : de 5 Mio à 5 Gio, 10 000 parties au plus, conseillé dès 100 Mo). Une partie échoue ? On ne renvoie qu’elle. À la fin, le client demande au stockage d’assembler l’objet.',
      ],
      show: direct,
      packets: [sign(0), put(1), put(1.2), put(1.4, 'err'), put(1.6), put(2.4)],
    },
    {
      short: 'Durability',
      title: 'Ne jamais perdre un fichier',
      badge: 'À RETENIR',
      body: [
        'Sur des centaines de milliers de disques, il en meurt **tous les jours** : Backblaze a compté plus de 4 300 pannes en 2025 sur environ 340 000 disques. Garder **trois copies** sur trois machines (ou trois zones) protège bien, mais triple la facture.',
        'L’**erasure coding** (codage à effacement) découpe chaque objet en morceaux de données et calcule des morceaux de **parity** (parité). Par exemple, sur 12 disques, MinIO fait par défaut 8 morceaux de données et 4 de parité. N’importe quels 8 morceaux suffisent pour tout reconstruire : on survit à 4 pertes pour seulement **+50 %** d’espace.',
      ],
      show: direct,
      states: { storage: { status: 'ok', badge: '8 + 4 morceaux' } },
      packets: [put(0), put(0.6)],
      metrics: [
        { label: 'Trois copies', value: 200, unit: '% de surcoût', tone: 'warn' },
        { label: 'Erasure coding 8 + 4', value: 50, unit: '% de surcoût', tone: 'success' },
      ],
    },
    {
      short: 'Metadata',
      title: 'La base garde l’index',
      badge: 'ASTUCE',
      body: [
        'Une fois l’envoi terminé, le stockage prévient l’app (**event notification**, notification d’événement) ou le client confirme. L’app enregistre alors les **metadata** dans sa base : à qui est la vidéo, sa taille, son état.',
        'On ne liste jamais le stockage pour retrouver des fichiers : c’est lent et coûteux. Et on ne réutilise pas une clé : un nouveau contenu, une nouvelle clé, ce qui rend les objets faciles à mettre en cache.',
      ],
      show: withDb,
      packets: [sign(0), put(1), { path: ['app', 'db'], kind: 'hs', delay: 2.2, dur: 0.8 }],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Une question de sécurité.'],
      show: withDb,
      quiz: {
        question: 'Que doit vérifier l’app **avant** de signer une URL d’envoi ?',
        choices: [
          'Rien : l’URL est signée, donc sûre',
          'Que l’utilisateur a le droit d’envoyer ce fichier, et fixer la clé, la taille maximale et une courte expiration',
          'Le contenu du fichier',
          'Que le stockage est en ligne',
        ],
        answer: 1,
        explanation:
          'La signature prouve que l’app a autorisé l’envoi : c’est donc à elle de décider qui envoie quoi, où, jusqu’à quelle taille et pendant combien de temps. Le contenu, lui, sera vérifié après l’envoi (format, virus, modération).',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : les vidéos des utilisateurs',
      badge: 'EXERCICE',
      body: [],
      sandbox: uploadSim,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['L’essentiel sur le stockage de fichiers.'],
      cheatsheet: {
        title: 'Object storage (stockage objet)',
        sections: [
          {
            heading: 'Principe',
            items: ['Objets immuables : clé + contenu + metadata (métadonnées).', 'Capacité presque illimitée, prix bas au Go.', 'Les metadata vivent dans la base.'],
          },
          {
            heading: 'Envoi',
            items: ['**Presigned URL** (URL présignée) : le client parle au stockage.', '**Multipart upload** (envoi en plusieurs parties) : morceaux en parallèle, reprise partielle.', 'Vérifier le contenu après l’envoi.'],
          },
          {
            heading: 'Durability',
            items: ['Trois copies : simple, ×3 d’espace.', '**Erasure coding** (codage à effacement) : par ex. 8 + 4, +50 %.', 'Répartir sur plusieurs zones.'],
          },
          {
            heading: 'Coût',
            items: ['**Cold storage** (classes froides) pour les vieux fichiers.', '**Lifecycle rules** (règles de cycle de vie) : archivage, suppression.', 'CDN devant pour la lecture.'],
          },
        ],
        questions: [
          {
            q: 'Comment un utilisateur envoie-t-il une vidéo de 1 Go ?',
            a: 'Le client demande une autorisation à l’API, qui vérifie ses droits et renvoie des presigned URLs pour un multipart upload. Le client envoie les morceaux directement à l’object storage, en parallèle, et ne renvoie que ceux qui échouent. À la fin, l’API enregistre les metadata et lance le traitement.',
          },
          {
            q: 'Pourquoi ne pas stocker les images dans la base ?',
            a: 'Elles gonflent la base, ses backups et ses replicas, et chaque lecture d’image consomme des connexions précieuses. Un object storage coûte beaucoup moins cher au Go, se met derrière un CDN, et la base ne garde qu’une référence.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : presigned URL, multipart et erasure coding',
      badge: 'PRATIQUE',
      body: ['Tu lances un object storage compatible S3 sur quatre « disques », tu y envoies une vidéo, tu la partages par presigned URL, puis tu détruis des disques.'],
      practice: {
        goal: 'Tu vas voir un objet privé refusé sans signature puis servi par une presigned URL jusqu’à son expiration, un envoi découpé en parties, et un objet qui survit à la perte de deux disques sur quatre.',
        needs: ['Docker', 'curl'],
        minutes: 25,
        steps: [
          {
            text: 'Démarre **RustFS**, un object storage open source compatible S3, avec quatre dossiers qui jouent le rôle de quatre disques. Hors production, il faut lui dire d’accepter des disques qui partagent le même support physique. Laisse-lui quelques secondes pour démarrer.',
            code: 'docker run -d --name stockage -p 9900:9900 -e RUSTFS_ADDRESS=":9900" -e RUSTFS_VOLUMES="/data/disk{1...4}" -e RUSTFS_UNSAFE_BYPASS_DISK_CHECK=true -e RUSTFS_ACCESS_KEY=labadmin -e RUSTFS_SECRET_KEY=labsecret123 rustfs/rustfs',
          },
          {
            text: 'Crée un dossier de travail et une fonction `aws` qui lance le client officiel d’AWS dans Docker, branché sur ton stockage. Crée ensuite un bucket et une « vidéo » de 100 Mo.',
            code: 'mkdir -p /tmp/s3-lab && cd /tmp/s3-lab\naws() { docker run --rm -v "$PWD":/aws --network container:stockage -e AWS_ACCESS_KEY_ID=labadmin -e AWS_SECRET_ACCESS_KEY=labsecret123 -e AWS_DEFAULT_REGION=us-east-1 amazon/aws-cli --endpoint-url http://localhost:9900 "$@"; }\naws s3 mb s3://videos\nhead -c 100000000 /dev/urandom > video.mp4',
          },
          {
            text: 'Envoie-la, puis lis ses metadata. Au-delà de 8 Mo, le client fait un **multipart upload** en parties de 8 Mio : le nombre après le tiret de l’`ETag` est le nombre de parties.',
            code: 'aws s3 cp video.mp4 s3://videos/u812/v42.mp4\naws s3api head-object --bucket videos --key u812/v42.mp4',
          },
          {
            text: 'Demande l’objet sans signature, comme un inconnu : le bucket est privé. Signe ensuite une **presigned URL** valable 60 s et télécharge avec. Change la clé dans l’URL : la signature ne correspond plus. Attends la fin des 60 s et réessaie.',
            code: 'curl -s -o /dev/null -w "%{http_code}\\n" "localhost:9900/videos/u812/v42.mp4"\nURL=$(aws s3 presign s3://videos/u812/v42.mp4 --expires-in 60)\necho "$URL"\ncurl -s -o copie.mp4 -w "%{http_code} %{size_download}\\n" "$URL"\ncurl -s "${URL/v42/v43}"; echo\nsleep 60; curl -s "$URL"; echo',
          },
          {
            text: 'Regarde comment l’objet est rangé : chaque disque n’en garde qu’un morceau. Détruis ensuite les morceaux de **deux disques** et relis la vidéo : `shasum` compare l’original et la copie relue. Regarde les disques une dernière fois.',
            code: 'docker exec stockage sh -c "du -sh /data/disk*/videos"\ndocker exec stockage rm -rf /data/disk1/videos/u812 /data/disk2/videos/u812\naws s3 cp s3://videos/u812/v42.mp4 relu.mp4\nshasum video.mp4 relu.mp4\ndocker exec stockage sh -c "du -sh /data/disk*/videos"',
          },
          {
            text: 'Cette fois, détruis **trois disques** d’un coup, puis fais le ménage.',
            code: 'docker exec stockage rm -rf /data/disk1/videos/u812 /data/disk2/videos/u812 /data/disk3/videos/u812\naws s3 cp s3://videos/u812/v42.mp4 relu2.mp4\ndocker rm -f stockage',
          },
        ],
        check: [
          'L’`ETag` se termine par `-12` : 100 Mo envoyés en 12 parties.',
          'Sans signature : `403`. Avec la presigned URL : `200 100000000`. Avec la clé changée : `SignatureDoesNotMatch`. Après 60 s : `AccessDenied` et « Request has expired ».',
          'Chacun des quatre disques garde environ 48 Mo pour un objet de 95 Mio : 2 morceaux de données et 2 de parity, soit +100 % d’espace sur 4 disques.',
          'Après la perte de deux disques, la vidéo se relit et les deux `shasum` sont identiques ; le dernier `du` montre de nouveau environ 48 Mo sur les disques effacés : le stockage les a reconstruits à la lecture.',
          'Après la perte de trois disques, la lecture échoue (`404`, la clé n’existe plus).',
        ],
        more: [
          'Cherche le réglage `multipart_chunksize` dans la documentation de l’AWS CLI et renvoie la vidéo en parties de 16 Mio : quel `ETag` attends-tu, et l’obtiens-tu ?',
          'Avec 12 disques au lieu de 4, quelle répartition entre données et parity attendrais-tu, et quel surcoût d’espace ?',
        ],
      },
    },
  ],
}

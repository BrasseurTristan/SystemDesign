import { ListChecks, MailQuestion, MessageSquare, MessagesSquare, User, Users } from 'lucide-react'
import type { Lesson } from '../lesson/types'
import type { PacketSpec } from '../iso/types'
import { chatServerSandbox } from './sims/chatServerSim'

const users = ['service', 'user', 'e-service-user']
const requests = [...users, 'request', 'status', 'e-user-request', 'e-request-status']
const chats = [...requests, 'chat', 'private', 'group', 'e-user-chat', 'e-private', 'e-group']
const all = [...chats, 'message', 'e-chat-message']

const msg = (delay: number, via: string): PacketSpec => ({ path: ['user', via, 'chat', 'message'], kind: 'req', delay, dur: 1.8 })

export const oodOnlineChat: Lesson = {
  id: 'ood-online-chat',
  chapter: 'Object-oriented design',
  chapterIndex: 10,
  title: 'Concevoir un serveur de chat',
  summary: 'Modéliser utilisateurs, demandes d’ami et conversations en classes : qui détient quoi, comment garder l’amitié symétrique, et où s’arrête le modèle objet.',
  minutes: 16,
  level: 'Avancé',
  scene: {
    nodes: [
      { id: 'service', shape: 'block', at: [-12, 0], icon: Users, title: 'UserService', subtitle: 'users_by_id' },
      { id: 'user', shape: 'block', at: [-5, 0], icon: User, title: 'User', subtitle: 'friends_by_id' },
      { id: 'request', shape: 'slab', at: [-5, 7], icon: MailQuestion, title: 'AddRequest', subtitle: 'from → to' },
      { id: 'status', shape: 'slab', at: [-12, 7], icon: ListChecks, title: 'RequestStatus', subtitle: 'enum' },
      { id: 'chat', shape: 'ghost', at: [3, 0], icon: MessagesSquare, title: 'Chat', subtitle: 'abstract' },
      { id: 'private', shape: 'block', at: [10, -5], icon: MessagesSquare, title: 'PrivateChat', subtitle: '2 users', size: 0.9, height: 0.8 },
      { id: 'group', shape: 'block', at: [10, 2], icon: Users, title: 'GroupChat', subtitle: 'add_user', size: 0.9, height: 0.8 },
      { id: 'message', shape: 'slab', at: [3, 7], icon: MessageSquare, title: 'Message', subtitle: 'timestamp' },
    ],
    edges: [
      { id: 'e-service-user', from: 'service', to: 'user', arrow: 'end' },
      { id: 'e-user-request', from: 'user', to: 'request', arrow: 'end' },
      { id: 'e-request-status', from: 'request', to: 'status', arrow: 'none' },
      { id: 'e-user-chat', from: 'user', to: 'chat', arrow: 'end' },
      { id: 'e-chat-message', from: 'chat', to: 'message', arrow: 'end' },
      { id: 'e-private', from: 'private', to: 'chat', style: 'dashed', arrow: 'end' },
      { id: 'e-group', from: 'group', to: 'chat', style: 'dashed', arrow: 'end' },
    ],
    labels: [],
  },
  objectives: [
    { text: 'Délimiter le périmètre d’un chat', atStep: 0 },
    { text: 'Indexer avec des dicts au bon endroit', atStep: 2 },
    { text: 'Garder une relation symétrique cohérente', atStep: 4 },
    { text: 'Savoir où s’arrête le modèle objet', atStep: 8 },
  ],
  steps: [
    {
      short: 'Besoins',
      title: 'Clarifier les besoins',
      badge: 'PROBLÈME',
      body: [
        '« Conçois un chat en ligne » peut vouloir dire WhatsApp entier. Le System Design Primer réduit le périmètre dans ses **constraints and assumptions** (contraintes et hypothèses) : du **texte seulement**, et pas de souci de montée en charge au départ.',
        'Les workflows retenus : ajouter, retirer et modifier un utilisateur ; envoyer une demande d’ami, l’accepter ou la refuser ; retirer un ami ; créer une conversation de groupe, y inviter des amis et y poster ; ouvrir une conversation privée avec un ami et y poster.',
        'Hors périmètre : pièces jointes, accusés de lecture, chiffrement, et la répartition sur plusieurs serveurs. On y revient à la fin.',
      ],
      show: ['service', 'user', 'e-service-user'],
    },
    {
      short: 'Classes',
      title: 'Les classes en un coup d’œil',
      badge: 'CONCEPT',
      body: [
        'Les noms du problème deviennent des classes : `UserService` (le point d’entrée), `User`, `AddRequest` (une demande d’ami) avec son enum (énumération) `RequestStatus`, `Chat` et ses deux sous-classes `PrivateChat` et `GroupChat`, et `Message`.',
        'Trait plein : **composition** (un User possède ses demandes et référence ses conversations ; un Chat contient ses messages). Pointillé : **inheritance** (héritage) depuis la **abstract class** (classe abstraite) `Chat`.',
      ],
      show: all,
    },
    {
      short: 'UserService',
      title: 'UserService et ses index',
      badge: 'CONCEPT',
      body: [
        '`UserService` garde `users_by_id`, un dict de l’identifiant vers le `User`, et expose `add_user`, `remove_user`, `add_friend_request`, `approve_friend_request` et `reject_friend_request`, chacun avec `from_user_id` et `to_user_id`.',
        'Pourquoi un dict ? Le wiki TimeComplexity de python.org donne une lecture **O(1) en moyenne** pour un dict, contre O(n) pour chercher dans une liste. Le Primer applique la même idée partout dans `User` : `friends_by_id`, `group_chats_by_id`, `friend_ids_to_private_chats`, et deux dicts de demandes indexés par l’identifiant de l’ami.',
      ],
      show: users,
      focus: ['service'],
      labels: [{ id: 'l-svc', node: 'service', text: 'users_by_id[user_id] → User', tone: 'code', dy: -95 }],
      packets: [{ path: ['service', 'user'], kind: 'hit', delay: 0, dur: 0.8 }],
      loop: 2.5,
    },
    {
      short: 'User',
      title: 'Ce que détient un User',
      badge: 'CONCEPT',
      body: [
        'Un `User` a un `user_id`, un `name` et un `pass_hash` : on ne stocke jamais le mot de passe lui-même. Le reste, ce sont des index : ses amis, ses conversations privées par ami, ses groupes par identifiant, ses demandes reçues et envoyées par ami.',
        'Ses méthodes suivent les workflows : `message_user(friend_id, message)`, `message_group(group_id, message)`, `send_friend_request`, `receive_friend_request`, `approve_friend_request`, `reject_friend_request`. Chaque index répond à une question qu’une méthode pose : « est-ce mon ami ? », « où est notre conversation ? ».',
      ],
      show: chats,
      focus: ['user'],
      labels: [{ id: 'l-user', node: 'user', text: 'message_user(friend_id, message)', tone: 'code', dy: -95 }],
    },
    {
      short: 'Demandes',
      title: 'Les demandes d’ami',
      badge: 'CONCEPT',
      body: [
        'Une `AddRequest` porte `from_user_id`, `to_user_id`, `request_status` et `timestamp`. `RequestStatus` vaut `UNREAD`, `READ`, `ACCEPTED` ou `REJECTED`. La même demande est rangée **deux fois** : dans `sent_friend_requests_by_friend_id` de l’expéditeur et dans `received_friend_requests_by_friend_id` du destinataire.',
        'L’amitié est **symétrique**. Accepter doit donc toucher les deux User : chacun ajoute l’autre dans `friends_by_id`, et la demande sort des deux dicts. Oublier un côté donne une amitié à sens unique ; oublier de retirer la demande la laisse affichée « en attente ».',
        'Deux cas à prévoir : Alice et Bob s’envoient une demande en même temps (accepter l’une doit résoudre l’autre), et une demande refusée qu’on renvoie (réécrire l’entrée plutôt qu’en empiler une seconde).',
      ],
      show: requests,
      focus: ['user', 'request', 'status'],
      labels: [{ id: 'l-status', node: 'status', text: 'UNREAD → READ → ACCEPTED | REJECTED', tone: 'code', dy: -80 }],
      packets: [{ path: ['service', 'user', 'request', 'user'], kind: 'hs', delay: 0, dur: 2 }],
      loop: 3,
    },
    {
      short: 'Chat',
      title: 'Chat, PrivateChat, GroupChat et Message',
      badge: 'CONCEPT',
      body: [
        '`Chat` est abstraite (`metaclass=ABCMeta`) : un `chat_id`, une liste `users` et une liste `messages`. `PrivateChat` reçoit exactement deux utilisateurs à la construction ; `GroupChat` ajoute `add_user` et `remove_user`. Le comportement commun (poster, lire l’historique) vit dans la classe mère.',
        'Un `Message` a un `message_id`, un texte `message` et un `timestamp`. Les messages s’ajoutent en fin de liste : `append` est O(1) amorti d’après le wiki TimeComplexity, et l’ordre d’insertion donne l’historique.',
        'Une conversation privée doit être **la même** pour les deux amis : elle est référencée dans `friend_ids_to_private_chats` des deux côtés. Sinon, chacun crée la sienne et l’historique se coupe en deux.',
      ],
      show: all,
      focus: ['chat', 'private', 'group', 'message'],
      packets: [msg(0, 'private'), { path: ['user', 'group', 'chat', 'message'], kind: 'req', delay: 1.6, dur: 1.8 }],
      loop: 4,
    },
    {
      short: 'Cas limites',
      title: 'Les cas limites',
      badge: 'ASTUCE',
      body: [
        'Écrire à quelqu’un qui n’est pas (ou plus) ami : `message_user` vérifie `friends_by_id` et refuse. Retirer un ami : les deux côtés, et que devient la conversation privée (archivée, pas effacée). Quitter un groupe : on retire l’utilisateur de `users` et le groupe de son `group_chats_by_id`. Supprimer un compte : nettoyer amis, demandes et groupes chez **les autres** aussi.',
        'Le code du Primer est un squelette : la plupart des méthodes sont des `pass`, et `PrivateChat` appelle `super().__init__()` sans le `chat_id` que `Chat` exige. Le relever en entretien montre qu’on a lu le code et pas seulement le diagramme.',
        'Concurrence : si deux threads acceptent des demandes en même temps, les mises à jour des deux User doivent être atomiques ensemble (un verrou, ou une transaction en base), sinon une amitié peut rester à moitié enregistrée.',
      ],
      show: all,
      states: { user: { badge: 'deux côtés', status: 'warn' } },
    },
    {
      short: 'Au-delà',
      title: 'Quand un serveur ne suffit plus',
      badge: 'À RETENIR',
      body: [
        'Ce modèle vit dans la mémoire d’**un** processus. Dès qu’Alice et Bob sont connectés à deux serveurs différents, il faut router les messages entre serveurs, les persister, gérer la **presence** (présence) et notifier les absents.',
        'C’est l’étude de cas « Concevoir une messagerie » : pub/sub entre serveurs, stockage des messages, notifications. Les classes de cette leçon y deviennent des tables et des services ; les questions de propriété (qui détient l’amitié, où vit la conversation) restent les mêmes.',
      ],
      show: all,
      states: { service: { badge: '1 processus', status: 'warn' } },
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Une amitié et deux dicts.'],
      show: all,
      quiz: {
        question: 'Bob a demandé Alice en ami. Alice accepte. Que doit faire `approve_friend_request` ?',
        choices: [
          'Ajouter Bob dans `friends_by_id` d’Alice, et passer la demande à ACCEPTED',
          'Ajouter chacun dans `friends_by_id` de l’autre, et retirer la demande des dicts des deux User',
          'Créer tout de suite un PrivateChat, l’amitié sera déduite des conversations',
          'Ajouter Alice dans `friends_by_id` de Bob seulement : c’est lui qui a demandé',
        ],
        answer: 1,
        explanation:
          'L’amitié est symétrique et la demande est rangée chez les deux User. Il faut mettre à jour les deux côtés, ensemble, sinon l’un des deux ne peut plus écrire à l’autre ou voit encore une demande en attente.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : amis et conversations',
      badge: 'EXERCICE',
      body: [],
      sandbox: chatServerSandbox,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['L’essentiel pour concevoir un serveur de chat orienté objet.'],
      cheatsheet: {
        title: 'Concevoir un serveur de chat',
        sections: [
          {
            heading: 'Questions à poser',
            items: [
              'Texte seulement, ou aussi des fichiers ?',
              'Conversations privées, de groupe, ou les deux ?',
              'Faut-il être ami pour écrire à quelqu’un ?',
              'Un seul serveur, ou faut-il penser à la montée en charge ?',
            ],
          },
          {
            heading: 'Classes',
            items: [
              '`UserService` : `users_by_id`, point d’entrée.',
              '`User` : dicts `friends_by_id`, `friend_ids_to_private_chats`, `group_chats_by_id`, demandes reçues et envoyées.',
              '`AddRequest` + enum (énumération) `RequestStatus` : UNREAD, READ, ACCEPTED, REJECTED.',
              '`Chat` abstract class (classe abstraite) → `PrivateChat`, `GroupChat` par inheritance (héritage) ; `Message` avec `timestamp`.',
            ],
          },
          {
            heading: 'Points délicats',
            items: [
              'Amitié symétrique : mettre à jour les deux User ensemble.',
              'Une demande traitée sort des deux dicts.',
              'Un seul PrivateChat par paire, référencé des deux côtés.',
              'Dict : lecture O(1) en moyenne ; liste : O(n).',
            ],
          },
          {
            heading: 'Extensions',
            items: ['Accusés de lecture, statut en ligne.', 'Pièces jointes.', 'Plusieurs serveurs : voir « Concevoir une messagerie ».'],
          },
        ],
        questions: [
          {
            q: 'Pourquoi des dicts partout dans `User` ?',
            a: 'Chaque méthode pose une question par identifiant : est-ce mon ami, où est notre conversation, ai-je déjà une demande de lui ? Un dict y répond en O(1) en moyenne, une liste en O(n).',
          },
          {
            q: 'Où ranger une conversation privée ?',
            a: 'Un seul objet `PrivateChat` par paire, référencé dans `friend_ids_to_private_chats` des deux User. Sinon chacun crée la sienne et l’historique se coupe.',
          },
          {
            q: 'Que change le passage à plusieurs serveurs ?',
            a: 'Les objets ne partagent plus la mémoire : il faut une base pour les amitiés et les messages, un pub/sub pour router entre serveurs, de la presence (présence) et des notifications. Le modèle de classes reste le schéma de départ.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : coder le serveur de chat',
      badge: 'PRATIQUE',
      body: ['Tu codes les utilisateurs, les demandes d’ami et les conversations en Python, et des tests vérifient que chaque mise à jour touche les deux côtés. Puis tu oublies exprès un côté de l’amitié.'],
      practice: {
        goal: 'Tu vois les 12 tests passer, puis plusieurs tests échouer quand l’acceptation d’une demande n’ajoute l’ami que d’un côté.',
        needs: ['python3'],
        minutes: 40,
        steps: [
          { text: 'Va dans le dossier des exercices et lance les tests sur le squelette `online_chat.py`. Seul l’enum `RequestStatus` est écrit : les 12 tests sont en erreur.', code: 'cd lab/ood\npython3 -m unittest test_online_chat -v' },
          { text: 'Ouvre `online_chat.py`. Écris les petites classes : `AddRequest`, `Message`, `Chat` (avec `post`), `PrivateChat`, qui transmet `chat_id` contrairement au Primer, et `GroupChat`, dont `add_user` et `remove_user` mettent à jour le groupe **et** l’utilisateur.', code: 'python3 -m unittest test_online_chat -v' },
          { text: 'Écris `User` et ses cinq dicts, puis `UserService` : `add_user` et les demandes d’ami. Une demande est rangée deux fois ; l’accepter ou la refuser la retire des deux côtés. Les tests de `TestDemandes` doivent passer.', code: 'python3 -m unittest test_online_chat -v' },
          { text: 'Écris les conversations : `message_user` crée une seule `PrivateChat` par paire et la range chez les deux amis. `invite_to_group`, `message_group`, `remove_friend` et `remove_user` vérifient ou nettoient les deux côtés. Relance jusqu’à `OK`.', code: 'python3 -m unittest test_online_chat -v' },
          { text: 'Casse exprès : dans `approve_friend_request`, mets en commentaire la ligne qui ajoute l’expéditeur (`from_user_id`) dans `friends_by_id` du destinataire. Relance, puis remets-la.', code: 'python3 -m unittest test_online_chat -v' },
        ],
        check: [
          'Avec le squelette : `FAILED (errors=12)`.',
          'Avec ton serveur : `Ran 12 tests in …` puis `OK`.',
          'Avec l’amitié à sens unique, au moins `test_accepter_symetrique` et `test_demandes_croisees` échouent. Avec la solution de test : `FAILED (failures=3, errors=1)`, et `test_un_seul_private_chat` lève `ValueError` : Bob ne peut pas répondre à Alice.',
        ],
        more: [
          'Ajoute les accusés de lecture : où ranges-tu « Bob a lu jusqu’au message 12 » d’une conversation de groupe ?',
          'Protège `approve_friend_request` avec un lock (verrou) par utilisateur. Si Alice accepte Bob pendant que Bob accepte Alice, dans quel ordre faut-il prendre les deux locks pour éviter un deadlock (interblocage) ?',
        ],
      },
    },
  ],
}

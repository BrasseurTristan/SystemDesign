import { MailQuestion, MessagesSquare, User, Users } from 'lucide-react'
import type { IsoEdge, IsoNode } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'
import { rng } from '../../exercises/sandbox/rng'

// Hypothèses de l'exercice.
const USERS = 60
const REQUESTS_PER_USER = 20 // chacun demande en ami ses 10 voisins suivants, et reçoit 10 demandes
const REJECT_EVERY = 7 // une demande sur 7 est refusée
const MESSAGES = 1_500 // messages privés, chacun suivi d'une réponse
const MAX_CHECK_COST = 2 // opérations élémentaires pour vérifier une amitié
const DT = 0.1
const TICKS = 120

interface UserModel {
  id: number
  friendsList: number[]
  friendsById: Map<number, true>
  chatsByFriend: Map<number, number>
  received: Map<number, 'UNREAD' | 'ACCEPTED' | 'REJECTED'>
  sent: Map<number, 'UNREAD' | 'ACCEPTED' | 'REJECTED'>
}

export interface ChatStats {
  refused: number
  staleRequests: number
  duplicatePairs: number
  avgCheckCost: number
  chats: number
  timeline: { ops: number; refused: number; chats: number; kind: 'request' | 'message' | 'reply'; ok: boolean }[]
}

export function runChatServer(settings: Record<string, string>): ChatStats {
  const friends = settings.friends ?? 'list'
  const approve = settings.approve ?? 'one-side'
  const chatLookup = settings.chat ?? 'new'

  const users: UserModel[] = Array.from({ length: USERS }, (_, id) => ({
    id,
    friendsList: [],
    friendsById: new Map(),
    chatsByFriend: new Map(),
    received: new Map(),
    sent: new Map(),
  }))
  let chatId = 0
  const chatsByPair = new Map<string, Set<number>>()
  const timeline: ChatStats['timeline'] = []
  let ops = 0
  let checks = 0
  let checkCost = 0
  let refused = 0

  const addFriend = (u: UserModel, f: number) => {
    if (friends === 'list') u.friendsList.push(f)
    else u.friendsById.set(f, true)
  }
  // friends_by_id[f] en O(1), ou parcours de la liste.
  const isFriend = (u: UserModel, f: number) => {
    checks++
    if (friends === 'dict') {
      checkCost += 1
      return u.friendsById.has(f)
    }
    const i = u.friendsList.indexOf(f)
    checkCost += i < 0 ? u.friendsList.length : i + 1
    return i >= 0
  }

  // 1. Demandes d'ami : send_friend_request puis approve / reject.
  for (const u of users)
    for (let k = 1; k <= REQUESTS_PER_USER / 2; k++) {
      const to = users[(u.id + k) % USERS]
      u.sent.set(to.id, 'UNREAD')
      to.received.set(u.id, 'UNREAD')
      const accept = (u.id * 31 + k) % REJECT_EVERY !== 0
      const status = accept ? 'ACCEPTED' : 'REJECTED'
      if (accept) {
        addFriend(to, u.id)
        if (approve !== 'one-side') addFriend(u, to.id)
      }
      if (approve === 'keep') {
        to.received.set(u.id, status)
        u.sent.set(to.id, status)
      } else {
        to.received.delete(u.id)
        u.sent.delete(to.id)
      }
      ops += 4
    }
  timeline.push({ ops, refused: 0, chats: 0, kind: 'request', ok: true })

  // 2. Messages privés : message_user(friend_id), puis la réponse.
  const pairKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`)
  const findChat = (from: UserModel, to: UserModel) => {
    if (chatLookup !== 'new') {
      const c = from.chatsByFriend.get(to.id)
      if (c !== undefined) return c
    }
    const c = chatId++
    from.chatsByFriend.set(to.id, c)
    if (chatLookup === 'shared') to.chatsByFriend.set(from.id, c)
    const key = pairKey(from.id, to.id)
    if (!chatsByPair.has(key)) chatsByPair.set(key, new Set())
    chatsByPair.get(key)!.add(c)
    return c
  }
  const send = (from: UserModel, to: UserModel) => {
    const before = checkCost
    const ok = isFriend(from, to.id)
    if (ok) findChat(from, to)
    else refused++
    ops += 1 + (checkCost - before)
    return ok
  }

  const rand = rng(42)
  const perTick = MESSAGES / (TICKS - 1)
  let done = 0
  for (let tick = 1; tick < TICKS; tick++) {
    const target = Math.round(perTick * tick)
    let lastOk = true
    while (done < target) {
      // Deux amis réels : a a demandé b, b a accepté.
      let a: UserModel
      let b: UserModel
      do {
        a = users[Math.floor(rand() * USERS)]
        const k = 1 + Math.floor(rand() * (REQUESTS_PER_USER / 2))
        b = users[(a.id + k) % USERS]
      } while ((a.id * 31 + ((b.id - a.id + USERS) % USERS)) % REJECT_EVERY === 0)
      // L'un écrit, l'autre répond.
      const [from, to] = rand() < 0.5 ? [a, b] : [b, a]
      lastOk = send(from, to) && send(to, from) && lastOk
      done++
    }
    timeline.push({ ops, refused, chats: chatId, kind: tick % 2 ? 'message' : 'reply', ok: lastOk })
  }

  let staleRequests = 0
  for (const u of users) staleRequests += u.received.size + u.sent.size
  let duplicatePairs = 0
  for (const set of chatsByPair.values()) if (set.size > 1) duplicatePairs++

  return { refused, staleRequests, duplicatePairs, avgCheckCost: checks ? checkCost / checks : 0, chats: chatId, timeline }
}

const fr = (v: number, d = 0) => v.toFixed(d).replace('.', ',')

export function simulateChatServer(config: SimConfig): SimResult {
  const s = runChatServer(config.settings)
  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  s.timeline.forEach((p, i) => {
    const t = i * DT
    frames.push({
      t,
      down: [],
      load: { service: 0.3, chat: Math.min(1.5, p.chats / 1500) },
      badges: {
        request: i === 0 ? { text: 'demandes traitées', status: 'ok' } : { text: `${s.staleRequests} en attente`, status: s.staleRequests ? 'warn' : 'ok' },
        chat: { text: `${p.chats} PrivateChat`, status: s.duplicatePairs ? 'hot' : 'ok' },
      },
      metrics: { refused: p.refused, chats: p.chats, ops: p.ops },
    })
    if (i === 0) {
      events.push({ t, path: ['alice', 'service', 'request', 'service', 'bob'], kind: 'hs', dur: 1.6 })
      return
    }
    if (i % 3 === 0) {
      const [from, to] = i % 6 === 0 ? ['alice', 'bob'] : ['bob', 'alice']
      events.push(p.ok ? { t, path: [from, 'chat', to], kind: 'req', dur: 1 } : { t, path: [from, 'chat', to], kind: 'err', dur: 1, stopAt: 0.45 })
    }
  })

  const checks = [
    {
      label: 'Les deux amis peuvent s’écrire',
      ok: s.refused === 0,
      detail: s.refused ? `${s.refused} messages refusés entre deux amis` : 'l’amitié est enregistrée des deux côtés',
    },
    {
      label: 'Aucune demande traitée ne reste en attente',
      ok: s.staleRequests === 0,
      detail: s.staleRequests ? `${s.staleRequests} AddRequest restent dans les dicts après la réponse` : 'les demandes traitées sont retirées',
    },
    {
      label: 'Une seule conversation par paire d’amis',
      ok: s.duplicatePairs === 0,
      detail: s.duplicatePairs ? `${s.duplicatePairs} paires ont plusieurs PrivateChat (${s.chats} au total)` : `${s.chats} PrivateChat, un par paire`,
    },
    {
      label: `Vérifier une amitié : ≤ ${MAX_CHECK_COST} opérations`,
      ok: s.avgCheckCost <= MAX_CHECK_COST,
      detail: `${fr(s.avgCheckCost, 1)} opérations par vérification en moyenne`,
    },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: TICKS * DT, frames, events, checks, pass, insight: insight(config.settings, s, pass) }
}

function insight(settings: Record<string, string>, s: ChatStats, pass: boolean) {
  if (pass)
    return 'Ça tient ! friends_by_id répond en O(1), l’approbation inscrit l’amitié des deux côtés et retire l’AddRequest des deux dicts, et les deux amis pointent vers le même PrivateChat.'
  if (s.refused)
    return 'L’amitié est symétrique, mais seul celui qui accepte a ajouté l’autre à ses amis. Celui qui a envoyé la demande se voit refuser ses messages. approve_friend_request doit mettre à jour les deux User.'
  if (s.staleRequests)
    return 'Les demandes acceptées ou refusées restent dans received_friend_requests_by_friend_id et sent_friend_requests_by_friend_id. L’interface les affiche encore « en attente », et un nouvel envoi tombe sur une vieille demande. Retire-les une fois traitées (ou archive-les ailleurs).'
  if (s.duplicatePairs)
    return (settings.chat ?? 'new') === 'new'
      ? 'Un nouveau PrivateChat par message : l’historique d’une conversation est éclaté en centaines d’objets. Retrouve la conversation par l’identifiant de l’ami.'
      : 'Le PrivateChat n’est enregistré que chez l’expéditeur : quand l’autre répond, il ne le trouve pas et en crée un second. Les deux User doivent référencer le même objet.'
  if (s.avgCheckCost > MAX_CHECK_COST)
    return 'Chercher un ami dans une liste parcourt toute la liste : O(n) à chaque message. Le Primer utilise un dict friends_by_id : O(1) en moyenne.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

export const chatNodes: IsoNode[] = [
  { id: 'alice', shape: 'block', at: [-9, -4], icon: User, title: 'Alice', subtitle: 'User', size: 0.9, height: 0.8 },
  { id: 'bob', shape: 'block', at: [-9, 5], icon: User, title: 'Bob', subtitle: 'User', size: 0.9, height: 0.8 },
  { id: 'service', shape: 'block', at: [-1, 0], icon: Users, title: 'UserService', subtitle: 'users_by_id' },
  { id: 'request', shape: 'slab', at: [-1, 7], icon: MailQuestion, title: 'AddRequest', subtitle: 'request_status' },
  { id: 'chat', shape: 'block', at: [7, 0], icon: MessagesSquare, title: 'PrivateChat', subtitle: 'messages' },
]

const chatEdges = (): IsoEdge[] => [
  { id: 'e-alice-service', from: 'alice', to: 'service', arrow: 'both' },
  { id: 'e-bob-service', from: 'bob', to: 'service', arrow: 'both' },
  { id: 'e-service-request', from: 'service', to: 'request', arrow: 'none' },
  { id: 'e-alice-chat', from: 'alice', to: 'chat', arrow: 'both', via: [[-9, -6], [7, -6]] },
  { id: 'e-bob-chat', from: 'bob', to: 'chat', arrow: 'both', via: [[7, 5]] },
]

export const chatServerSandbox: SandboxScenario = {
  id: 'ood-online-chat',
  title: 'Construis-le : amis et conversations',
  situation: [
    'Dans l’exercice, **60 utilisateurs** envoient chacun **10 demandes d’ami** ; une sur sept est refusée. Ensuite, **1 500 messages privés** partent entre amis, et chacun reçoit une réponse.',
    'Tu écris trois morceaux de User : comment il range ses amis, ce que fait approve_friend_request, et comment message_user retrouve le **private chat** (conversation privée).',
  ],
  goal: `Les deux amis peuvent s’écrire, aucune demande traitée en attente, un PrivateChat par paire, ≤ ${MAX_CHECK_COST} opérations pour vérifier une amitié.`,
  fixedNodes: chatNodes,
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'friends',
      label: 'Les amis d’un User',
      default: 'list',
      options: [
        { value: 'list', label: 'friends : list d’identifiants', hint: 'friend_id in self.friends' },
        { value: 'dict', label: 'friends_by_id : dict', hint: 'Clé : identifiant de l’ami.' },
      ],
    },
    {
      id: 'approve',
      label: 'approve_friend_request',
      default: 'one-side',
      options: [
        { value: 'one-side', label: 'Ajoute l’ami chez celui qui accepte', hint: 'Et retire la demande.' },
        { value: 'keep', label: 'Ajoute l’ami des deux côtés', hint: 'La demande passe à ACCEPTED et reste dans les dicts.' },
        { value: 'both', label: 'Ajoute l’ami des deux côtés et retire la demande des deux dicts' },
      ],
    },
    {
      id: 'chat',
      label: 'message_user trouve la conversation',
      default: 'new',
      options: [
        { value: 'new', label: 'Crée un PrivateChat à chaque message' },
        { value: 'sender', label: 'Cherche dans le dict de l’expéditeur', hint: 'Et l’y enregistre s’il n’existe pas.' },
        { value: 'shared', label: 'Même objet enregistré chez les deux amis', hint: 'friend_ids_to_private_chats des deux côtés.' },
      ],
    },
  ],
  edges: chatEdges,
  metrics: [
    { key: 'refused', label: 'Messages refusés', unit: '', danger: (v) => v > 0 },
    { key: 'chats', label: 'PrivateChat créés', unit: '', danger: (v) => v > 600 },
    { key: 'ops', label: 'Opérations', unit: '' },
  ],
  simulate: simulateChatServer,
  speed: 1,
  timeLabel: (t, d) => `${Math.round((t / d) * MESSAGES)} / ${MESSAGES} messages`,
  hints: [
    'Si Alice accepte la demande de Bob, Bob est-il l’ami d’Alice, Alice l’amie de Bob, ou les deux ?',
    'Quand Bob répond, dans quel dict cherche-t-il la conversation ?',
    'Que coûte x in liste quand la liste a 20 éléments ? Et x in dict ?',
  ],
}

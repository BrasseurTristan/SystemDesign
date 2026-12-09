import { Crown, Headset, ListOrdered, PhoneCall, UserCog } from 'lucide-react'
import type { IsoEdge, IsoNode } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

// Hypothèses de l'exercice : 1 tick = 1 minute de la matinée.
const OPERATORS = 4
const SUPERVISORS = 2
const DIRECTORS = 1
const ARRIVALS_UNTIL = 60
const HORIZON = 120
const DT = 0.1 // secondes de lecture par tick
const MAX_WAIT = 30 // minutes d'attente tolérées pour un appel
const MAX_COST = 3 // opérations élémentaires par appel mis en file (ajout + retrait), en moyenne

const OPERATOR = 0
const SUPERVISOR = 1
const DIRECTOR = 2
const DURATION_BY_RANK = [4, 5, 6]

interface Call {
  id: number
  rank: number
  arrived: number
  /** L'opérateur l'escalade après 2 minutes. */
  escalates: boolean
}

interface Employee {
  rank: number
  call: Call | null
  until: number
}

/** Les appels de la matinée : 1 par minute, un pic à 3 par minute de 20 à 35. */
export function callArrivals(): Call[] {
  const calls: Call[] = []
  let id = 0
  for (let t = 0; t < ARRIVALS_UNTIL; t++) {
    const n = t >= 20 && t < 35 ? 3 : t % 2 === 0 || t < 20 ? 1 : 0
    for (let i = 0; i < n; i++) {
      const rank = id % 15 === 14 ? DIRECTOR : id % 6 === 5 ? SUPERVISOR : OPERATOR
      calls.push({ id, rank, arrived: t, escalates: rank === OPERATOR && id % 10 === 3 })
      id++
    }
  }
  return calls
}

export interface CallCenterStats {
  answered: number
  total: number
  maxWait: number
  avgCost: number
  /** Minutes-appel passées en file alors qu'un employé capable était libre. */
  idleWhileWaiting: number
  /** Appels confiés à un employé de rang trop bas. */
  misrouted: number
  timeline: { queue: number; busy: [number, number, number]; answered: number; cost: number; routed: number[]; queued: number }[]
}

export function runCallCenter(settings: Record<string, string>): CallCenterStats {
  const queueKind = settings.queue ?? 'list'
  const dispatch = settings.dispatch ?? 'own-rank'
  const onFree = settings.onFree ?? 'nothing'

  const staff: Employee[] = [
    ...Array.from({ length: OPERATORS }, () => ({ rank: OPERATOR, call: null, until: 0 })),
    ...Array.from({ length: SUPERVISORS }, () => ({ rank: SUPERVISOR, call: null, until: 0 })),
    ...Array.from({ length: DIRECTORS }, () => ({ rank: DIRECTOR, call: null, until: 0 })),
  ]
  const arrivals = callArrivals()
  const queue: Call[] = []
  let cost = 0
  let queuedCount = 0
  let answered = 0
  let maxWait = 0
  let idleWhileWaiting = 0
  let misrouted = 0
  const timeline: CallCenterStats['timeline'] = []

  // Peut-il prendre cet appel selon la politique choisie ?
  const accepts = (e: Employee, c: Call) => {
    if (dispatch === 'own-rank') return e.rank === c.rank
    if (dispatch === 'cascade') return e.rank >= c.rank
    return true // 'any-free' : le premier libre, quel que soit son rang
  }
  const capable = (e: Employee, c: Call) => e.rank >= c.rank

  const take = (e: Employee, c: Call, t: number) => {
    if (e.rank < c.rank) misrouted++
    e.call = c
    // Un employé de rang trop bas perd 1 minute avant de rendre l'appel.
    e.until = t + (e.rank < c.rank ? 1 : c.escalates && e.rank === OPERATOR ? 2 : DURATION_BY_RANK[c.rank])
  }

  const enqueue = (c: Call) => {
    queue.push(c)
    cost += 1 // append : O(1) pour les trois structures
    queuedCount++
  }

  // Retire l'appel à la position i et compte les opérations élémentaires.
  // Le parcours pour trouver l'appel est le même pour les trois structures : on ne compte que le retrait.
  const removeAt = (i: number) => {
    const n = queue.length
    if (queueKind === 'list') cost += n - 1 - i // list.pop(i) décale tout ce qui suit
    else if (queueKind === 'deque') cost += i === 0 || i === n - 1 ? 1 : Math.min(i, n - 1 - i)
    else cost += n - 1 - i // pile : pop() en fin = 1, au milieu = décalage
    if (queueKind === 'stack' && i === n - 1) cost += 1
    return queue.splice(i, 1)[0]
  }

  // Appel le plus ancien (file) ou le plus récent (pile) que cet employé accepte.
  const pick = (e: Employee) => {
    const n = queue.length
    for (let s = 0; s < n; s++) {
      const i = queueKind === 'stack' ? n - 1 - s : s
      if (accepts(e, queue[i])) return removeAt(i)
    }
    return null
  }

  const dispatchCall = (c: Call, t: number) => {
    const order = dispatch === 'any-free' ? [...staff].sort((a, b) => b.rank - a.rank) : staff
    const e = order.find((x) => x.call === null && accepts(x, c))
    if (e) take(e, c, t)
    else enqueue(c)
    return e ? e.rank : -1
  }

  let next = 0
  for (let t = 0; t < HORIZON; t++) {
    const routed: number[] = []
    // 1. Fins d'appel et escalades.
    for (const e of staff) {
      if (!e.call || e.until > t) continue
      const c = e.call
      e.call = null
      if (e.rank < c.rank) routed.push(dispatchCall(c, t))
      else if (c.escalates && e.rank === OPERATOR) {
        routed.push(dispatchCall({ ...c, rank: SUPERVISOR, escalates: false }, t))
      } else answered++
      // 2. L'employé libéré reprend un appel en attente.
      if (onFree === 'pull' && e.call === null) {
        const q = pick(e)
        if (q) {
          maxWait = Math.max(maxWait, t - q.arrived)
          take(e, q, t)
        }
      }
    }
    // 3. Nouveaux appels.
    while (next < arrivals.length && arrivals[next].arrived === t) routed.push(dispatchCall(arrivals[next++], t))
    // 4. Attente : un appel attend-il alors qu'un employé capable est libre ?
    for (const c of queue) {
      maxWait = Math.max(maxWait, t - c.arrived)
      if (staff.some((e) => e.call === null && capable(e, c))) idleWhileWaiting++
    }
    const busy: [number, number, number] = [0, 0, 0]
    for (const e of staff) if (e.call) busy[e.rank]++
    timeline.push({ queue: queue.length, busy, answered, cost, routed, queued: queuedCount })
  }

  return {
    answered,
    total: arrivals.length,
    maxWait,
    avgCost: queuedCount ? cost / queuedCount : 0,
    idleWhileWaiting,
    misrouted,
    timeline,
  }
}

const fr = (v: number, d = 0) => v.toFixed(d).replace('.', ',')
const TARGET = ['operator', 'supervisor', 'director']

export function simulateCallCenter(config: SimConfig): SimResult {
  const s = runCallCenter(config.settings)
  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  s.timeline.forEach((p, i) => {
    const t = i * DT
    frames.push({
      t,
      down: [],
      load: {
        queue: Math.min(1.5, p.queue / 20),
        operator: p.busy[0] / OPERATORS,
        supervisor: p.busy[1] / SUPERVISORS,
        director: p.busy[2] / DIRECTORS,
      },
      badges: {
        queue: { text: `${p.queue} en attente`, status: p.queue > 20 ? 'hot' : p.queue > 0 ? 'warn' : 'ok' },
        operator: { text: `${p.busy[0]}/${OPERATORS} en ligne`, status: 'ok' },
        supervisor: { text: `${p.busy[1]}/${SUPERVISORS} en ligne`, status: 'ok' },
        director: { text: `${p.busy[2]}/${DIRECTORS} en ligne`, status: 'ok' },
      },
      metrics: {
        queue: p.queue,
        answered: p.answered,
        cost: p.queued ? p.cost / p.queued : 0,
      },
    })
    if (i % 2 === 0)
      for (const r of p.routed.slice(0, 2))
        events.push(
          r < 0
            ? { t, path: ['callers', 'center', 'queue'], kind: 'err', dur: 0.8 }
            : { t, path: ['callers', 'center', TARGET[r]], kind: 'req', dur: 0.8 },
        )
  })

  const checks = [
    {
      label: 'Tous les appels sont pris',
      ok: s.answered === s.total,
      detail: s.answered === s.total ? `${s.total} appels traités` : `${s.total - s.answered} appels restent sans réponse`,
    },
    {
      label: 'Personne n’attend quand un employé capable est libre',
      ok: s.idleWhileWaiting === 0 && s.misrouted === 0,
      detail: s.misrouted
        ? `${s.misrouted} appels confiés à un rang qui ne peut pas les traiter`
        : s.idleWhileWaiting
          ? `${s.idleWhileWaiting} minutes-appel en file alors qu’un employé capable est libre`
          : 'chaque appel va au premier rang capable',
    },
    {
      label: `Attente max ≤ ${MAX_WAIT} min`,
      ok: s.maxWait <= MAX_WAIT,
      detail: `l’appel le plus patient attend ${s.maxWait} min`,
    },
    {
      label: `File : ≤ ${MAX_COST} opérations par appel`,
      ok: s.avgCost <= MAX_COST,
      detail: `${fr(s.avgCost, 1)} opérations élémentaires par appel mis en file`,
    },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: HORIZON * DT, frames, events, checks, pass, insight: insight(config.settings, s, pass) }
}

function insight(settings: Record<string, string>, s: CallCenterStats, pass: boolean) {
  if (pass)
    return 'Ça tient ! dispatch_call essaie le rang de l’appel puis les rangs au-dessus, la file est une deque (append et popleft en O(1)), et chaque employé qui raccroche reprend l’appel le plus ancien qu’il sait traiter.'
  if ((settings.onFree ?? 'nothing') === 'nothing')
    return 'Les appels mis en file n’en sortent jamais : personne ne les reprend quand un employé raccroche. Le Primer laisse cette méthode vide (dispatch_queued_call_to_newly_freed_employee) : c’est à toi de l’écrire.'
  if (s.misrouted)
    return 'Le premier employé libre, quel que soit son rang, reçoit des appels qu’il ne sait pas traiter : il perd une minute puis les rend. Et les directeurs, servis en premier, sont pris par des appels simples. Commence par le rang de l’appel, puis monte.'
  if (s.idleWhileWaiting)
    return 'Chaque rang ne prend que ses propres appels : pendant le pic, les appels d’opérateur attendent alors que des superviseurs sont libres. Le Primer fait monter l’appel au rang suivant quand personne n’est libre.'
  if (s.maxWait > MAX_WAIT)
    return 'Une pile sert le dernier arrivé : pendant le pic, les premiers appels restent au fond et attendent très longtemps. Une file d’attente doit être FIFO.'
  if (s.avgCost > MAX_COST)
    return 'list.pop(0) décale tous les éléments suivants : O(n) à chaque sortie de file. Une deque retire en tête en O(1).'
  return 'Presque ! Regarde la vérification qui échoue.'
}

export const callNodes: IsoNode[] = [
  { id: 'callers', shape: 'laptop', at: [-12, 0] },
  { id: 'center', shape: 'block', at: [-5, 0], icon: PhoneCall, title: 'CallCenter', subtitle: 'dispatch_call' },
  { id: 'queue', shape: 'slab', at: [-5, 7], icon: ListOrdered, title: 'Queue (file d’attente)', subtitle: 'queued_calls' },
  { id: 'operator', shape: 'block', at: [4, -6], icon: Headset, title: 'Operator', subtitle: `× ${OPERATORS}` },
  { id: 'supervisor', shape: 'block', at: [4, 0], icon: UserCog, title: 'Supervisor', subtitle: `× ${SUPERVISORS}` },
  { id: 'director', shape: 'block', at: [4, 6], icon: Crown, title: 'Director', subtitle: `× ${DIRECTORS}` },
]

const callEdges = (): IsoEdge[] => [
  { id: 'e-callers', from: 'callers', to: 'center', arrow: 'end' },
  { id: 'e-queue', from: 'center', to: 'queue', arrow: 'both' },
  { id: 'e-op', from: 'center', to: 'operator', arrow: 'end' },
  { id: 'e-sup', from: 'center', to: 'supervisor', arrow: 'end' },
  { id: 'e-dir', from: 'center', to: 'director', arrow: 'end' },
]

export const callCenterSandbox: SandboxScenario = {
  id: 'ood-call-center',
  title: 'Construis-le : le standard téléphonique',
  situation: [
    'Dans l’exercice, le centre compte **4 operators**, **2 supervisors** et **1 director**. Les appels arrivent à 1 par minute, avec un **pic à 3 par minute** pendant un quart d’heure. Un appel sur six demande un supervisor, un sur quinze un director, et un appel d’operator sur dix est **escaladé** après 2 minutes.',
    'Tu écris trois morceaux de CallCenter : la structure de la **queue** (file d’attente), la règle de dispatch_call, et ce que fait un employé qui raccroche.',
  ],
  goal: `Tous les appels pris, aucun appel en attente quand un employé capable est libre, attente max ≤ ${MAX_WAIT} min, ≤ ${MAX_COST} opérations par appel en file.`,
  fixedNodes: callNodes,
  labels: [{ id: 'l-callers', node: 'callers', text: 'appelants', dy: 80 }],
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'queue',
      label: 'Structure de queued_calls',
      default: 'list',
      options: [
        { value: 'list', label: 'list : append, puis pop(0)', hint: 'Retire le plus ancien.' },
        { value: 'stack', label: 'list : append, puis pop()', hint: 'Retire le dernier ajouté.' },
        { value: 'deque', label: 'collections.deque : append, puis popleft()' },
      ],
    },
    {
      id: 'dispatch',
      label: 'Règle de dispatch_call',
      default: 'own-rank',
      options: [
        { value: 'own-rank', label: 'Seulement le rang de l’appel', hint: 'Sinon, en file.' },
        { value: 'cascade', label: 'Le rang de l’appel, puis les rangs au-dessus' },
        { value: 'any-free', label: 'Le premier employé libre, directors d’abord' },
      ],
    },
    {
      id: 'onFree',
      label: 'Quand un employé raccroche',
      default: 'nothing',
      options: [
        { value: 'nothing', label: 'Rien', hint: 'Il attend le prochain appel entrant.' },
        { value: 'pull', label: 'Il reprend un appel en file', hint: 'Le premier qu’il sait traiter.' },
      ],
    },
  ],
  edges: callEdges,
  metrics: [
    { key: 'queue', label: 'En attente', unit: '', danger: (v) => v > 20 },
    { key: 'answered', label: 'Appels traités', unit: '' },
    { key: 'cost', label: 'Coût de la file', unit: 'op.', danger: (v) => v > MAX_COST },
  ],
  simulate: simulateCallCenter,
  speed: 1,
  timeLabel: (t, d) => `${Math.round(t / DT)} min / ${Math.round(d / DT)} min`,
  hints: ['Que coûte list.pop(0) quand la liste contient 30 éléments ?', 'Un supervisor libre peut-il prendre un appel d’operator ?', 'Qui sort un appel de la file ?'],
}

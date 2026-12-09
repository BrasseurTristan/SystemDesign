import { Database, Laptop, Network } from 'lucide-react'
import type { IsoEdge } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const DURATION = 16
const DT = 0.25
export const MEMBERS = ['n1', 'n2', 'n3', 'n4', 'n5']
const PARTITION = { from: 2, to: 6 } // n1 (le meneur) et n2 isolés des autres
const CRASH_1 = 8 // le meneur du moment tombe
const CRASH_2 = 11 // un deuxième nœud tombe
const ELECTION = 1 // s pour élire un nouveau meneur automatiquement
const MIN_AVAIL = 85

export function simulateElection(config: SimConfig): SimResult {
  const n = Number(config.settings.n ?? '3')
  const quorum = config.settings.quorum ?? 'one'
  const election = config.settings.election ?? 'manual'
  const members = MEMBERS.slice(0, n)
  const need = quorum === 'one' ? 1 : quorum === 'all' ? n : Math.floor(n / 2) + 1

  // Le meneur est n1 au départ. Pendant la partition, n1 (et n2 s'il existe) sont coupés du reste.
  const sideA = members.slice(0, Math.min(2, n - 1))
  const sideB = members.filter((m) => !sideA.includes(m))

  let leader: string | null = 'n1'
  let leaderlessSince = -1
  let okTime = 0
  let splitBrain = false
  const crashed = new Set<string>()
  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const parted = t >= PARTITION.from && t < PARTITION.to
    // pannes
    if (t >= CRASH_1 && crashed.size === 0) {
      crashed.add(leader ?? 'n1')
      leader = null
      leaderlessSince = t
    }
    if (t >= CRASH_2 && crashed.size === 1) {
      const victim = members.find((m) => !crashed.has(m) && m !== leader) ?? members.find((m) => !crashed.has(m))!
      crashed.add(victim)
      if (victim === leader) {
        leader = null
        leaderlessSince = t
      }
    }
    const alive = members.filter((m) => !crashed.has(m))
    const groups = parted ? [sideA.filter((m) => alive.includes(m)), sideB.filter((m) => alive.includes(m))] : [alive]

    // Qui peut écrire ? Un groupe qui a un meneur et assez de membres pour le quorum.
    const leaders: string[] = []
    for (const g of groups) {
      if (g.length < need) continue
      if (leader && g.includes(leader)) leaders.push(leader)
      else if (election === 'auto') {
        // le groupe sans meneur en élit un s'il réunit le quorum… celui de l'ancien meneur continue aussi s'il l'a
        if ((leaderlessSince < 0 || t - leaderlessSince >= ELECTION) && (!parted || t - PARTITION.from >= ELECTION)) leaders.push(g[0])
      }
    }
    if (leaders.length > 1) splitBrain = true
    if (leaders.length === 1) leader = leaders[0]
    if (!parted && leaders.length === 0 && leader && !alive.includes(leader)) leader = null
    const writable = leaders.length > 0
    if (writable) okTime += DT

    const badges: SimFrame['badges'] = {}
    for (const m of members) {
      if (crashed.has(m)) continue
      if (leaders.includes(m)) badges[m] = { text: leaders.length > 1 ? 'leader ?!' : 'leader', status: leaders.length > 1 ? 'hot' : 'ok' }
      else if (parted && sideA.includes(m)) badges[m] = { text: 'isolé', status: 'warn' }
    }
    if (!writable) badges.net = { text: 'écritures refusées', status: 'hot' }
    frames.push({
      t,
      load: {},
      down: [...crashed],
      hidden: MEMBERS.filter((m) => !members.includes(m)),
      badges,
      metrics: { leaders: leaders.length, alive: alive.length, avail: (okTime / (t + DT)) * 100 },
    })
    if (k % 2 === 0) {
      const target = leaders[k % Math.max(1, leaders.length)]
      if (target) {
        events.push({ t, path: ['client', 'net', target], kind: 'req', dur: 1 })
        for (const f of groups.find((g) => g.includes(target)) ?? []) if (f !== target) events.push({ t: t + 0.9, path: [target, 'net', f], kind: 'hs', dur: 1 })
      } else events.push({ t, path: ['client', 'net', 'client'], kind: 'err', dur: 1.2 })
    }
    k++
  }

  const avail = (okTime / DURATION) * 100
  const checks = [
    { label: 'Jamais deux leaders', ok: !splitBrain, detail: splitBrain ? 'les deux côtés de la coupure ont accepté des écritures' : 'un seul leader à la fois' },
    { label: `Écritures acceptées ≥ ${MIN_AVAIL} % du temps`, ok: avail >= MIN_AVAIL, detail: `${Math.round(avail)} % du temps` },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: electionInsight(n, quorum, election, splitBrain, pass) }
}

function electionInsight(n: number, quorum: string, election: string, split: boolean, pass: boolean) {
  if (pass)
    return 'Ça tient ! Avec 5 nœuds et un quorum de 3, le côté minoritaire de la coupure ne peut rien décider : un seul leader. Le groupe élit seul un remplaçant en une seconde, et il reste 3 nœuds après deux pannes : toujours une majorité.'
  if (split || quorum === 'one')
    return 'Avec un quorum d’un seul nœud, chaque côté de la coupure se croit seul et élit son leader : deux versions de la vérité (split brain). Exige une majorité : deux majorités ne peuvent pas exister en même temps.'
  if (quorum === 'all') return 'Exiger tous les nœuds, c’est s’arrêter dès qu’un seul est injoignable. La majorité suffit à garantir qu’il n’y a qu’un leader.'
  if (election === 'manual') return 'Quand le leader tombe, il faut attendre qu’un humain en désigne un autre : aucune écriture tant qu’il n’a pas réagi. Les nœuds doivent élire eux-mêmes un remplaçant.'
  if (n < 5)
    return `Avec ${n} nœuds, la majorité est ${Math.floor(n / 2) + 1} : après deux pannes, il n’en reste pas assez. Pour survivre à f pannes, il faut 2f + 1 nœuds.`
  return 'Presque ! Regarde la vérification qui échoue.'
}

const AT: Record<string, [number, number]> = { n1: [1, -5], n2: [7, -1], n3: [5, 7], n4: [-3, 7], n5: [-5, -1] }
const edges = (): IsoEdge[] => [
  { id: 'e-client', from: 'client', to: 'net', arrow: 'both' },
  ...MEMBERS.map((m) => ({ id: `e-${m}`, from: 'net', to: m, arrow: 'both' as const })),
]

export const electionNodes = [
  { id: 'client', shape: 'laptop' as const, at: [-11, 1.5] as [number, number] },
  { id: 'net', shape: 'block' as const, at: [1, 1.5] as [number, number], icon: Network, title: 'Network (réseau)', size: 0.7, height: 0.5 },
  ...MEMBERS.map((m, i) => ({ id: m, shape: 'cylinder' as const, at: AT[m], icon: Database, title: `Nœud ${i + 1}` })),
]

export const election: SandboxScenario = {
  id: 'election',
  title: 'Construis-le : un leader, pas deux',
  situation: [
    'Un petit groupe de nœuds garde la configuration et les verrous du système. Un seul, le **leader** (meneur), accepte les écritures et les recopie aux autres.',
    'À t = 2 s, une **network partition** (coupure réseau) isole le leader pendant 4 s. À t = 8 s, le leader **tombe**. À t = 11 s, un **deuxième nœud** tombe.',
    'Choisis la taille du groupe, le quorum et la façon d’élire un leader.',
  ],
  goal: 'Jamais deux leaders, écritures acceptées ≥ 85 % du temps.',
  fixedNodes: electionNodes,
  labels: [{ id: 'l-client', node: 'client', text: 'services', icon: Laptop, dy: 88 }],
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'n',
      label: 'Nombre de nœuds',
      default: '3',
      options: [
        { value: '2', label: '2' },
        { value: '3', label: '3' },
        { value: '5', label: '5' },
      ],
    },
    {
      id: 'quorum',
      label: 'Quorum pour élire et écrire',
      default: 'one',
      options: [
        { value: 'one', label: '1 nœud' },
        { value: 'majority', label: 'La majorité' },
        { value: 'all', label: 'Tous les nœuds' },
      ],
    },
    {
      id: 'election',
      label: 'Remplacer un leader',
      default: 'manual',
      options: [
        { value: 'manual', label: 'Un humain en désigne un' },
        { value: 'auto', label: 'Leader election automatique', hint: 'Timeout puis vote.' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'leaders', label: 'Leaders', unit: '', danger: (v) => v !== 1 },
    { key: 'alive', label: 'Nœuds en vie', unit: '' },
    { key: 'avail', label: 'Écritures OK', unit: '%', danger: (v) => v < MIN_AVAIL },
  ],
  simulate: simulateElection,
  speed: 1,
  hints: ['Deux groupes séparés peuvent-ils avoir chacun la majorité ?', 'Combien de nœuds faut-il pour garder une majorité après deux pannes ?'],
}

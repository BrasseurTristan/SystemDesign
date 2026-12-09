import { Copy, Crown, Laptop } from 'lucide-react'
import type { IsoEdge } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const READS = 300 // lectures / s
const WRITES = 30 // écritures / s
const OWN = 0.1 // part des lectures faites juste après sa propre écriture
const CAP = 170 // opérations / s par base
const LAG = 0.5 // retard de réplication asynchrone (s)
const WRITE_LOCAL = 5 // ms
const SYNC_WAIT = 40 // ms : attendre l'accusé de la réplique la plus lente
const DURATION = 16

export const REPLICAS = ['r1', 'r2', 'r3']
const Y: Record<string, number> = { r1: 0, r2: 4, r3: 8 }

export function simulateReplication(config: SimConfig): SimResult {
  const replicas = REPLICAS.filter((r) => config.placed[r] === 'replica')
  const n = replicas.length
  const routing = n ? (config.settings.routing ?? 'replicas') : 'leader'
  const sync = config.settings.mode === 'sync' && n > 0

  const own = READS * OWN
  const other = READS - own
  let toLeader = 0
  let toReplicas = 0
  if (routing === 'leader') toLeader = READS
  else if (routing === 'sticky') {
    toLeader = own
    toReplicas = other
  } else toReplicas = READS

  const leaderLoad = (WRITES + toLeader) / CAP
  // chaque réplique applique aussi toutes les écritures
  const replicaLoad = n ? (toReplicas / n + WRITES) / CAP : 0
  const maxLoad = Math.max(leaderLoad, replicaLoad)
  // Une relecture de sa propre écriture envoyée à une réplique en retard voit l'ancienne valeur.
  const staleOwn = routing === 'replicas' && !sync && n > 0 ? 0.8 : 0
  const stalePct = staleOwn * 100
  const writeP95 = WRITE_LOCAL + (sync ? SYNC_WAIT : 0)

  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  for (let t = 0; t <= DURATION + 1e-9; t += 0.25) {
    const load: Record<string, number> = { leader: leaderLoad }
    const badges: SimFrame['badges'] = {}
    for (const r of replicas) {
      load[r] = replicaLoad
      badges[r] = sync ? { text: 'synchrone', status: 'ok' } : { text: `lag ${LAG.toString().replace('.', ',')} s`, status: 'warn' }
    }
    frames.push({ t, load, down: [], badges, metrics: { leader: leaderLoad * 100, replica: replicaLoad * 100, stale: stalePct, write: writeP95 } })

    // une écriture par image, répliquée vers chaque réplique
    if (k % 2 === 0) {
      events.push({ t, path: ['app', 'leader'], kind: 'req', dur: 0.7 })
      for (const r of replicas) events.push({ t: t + 0.7 + (sync ? 0 : LAG), path: ['leader', r], kind: 'hs', dur: 0.8 })
    }
    // lectures : une sur quatre est une relecture de sa propre écriture
    const ownRead = k % 4 === 1
    const target =
      routing === 'leader' || (ownRead && routing === 'sticky') || !n ? 'leader' : replicas[k % n]
    const stale = ownRead && target !== 'leader' && staleOwn > 0
    events.push({ t: t + 0.1, path: ['app', target, 'app'], kind: stale ? 'err' : 'req', dur: 1.1 })
    k++
  }

  const checks = [
    { label: 'Aucune base > 80 %', ok: maxLoad <= 0.8, detail: `leader ${Math.round(leaderLoad * 100)} %${n ? ` · replicas ${Math.round(replicaLoad * 100)} %` : ''}` },
    { label: 'Relire sa propre écriture', ok: stalePct <= 1, detail: `${Math.round(stalePct)} % des relectures voient l’ancienne valeur` },
    { label: 'Écriture p95 ≤ 30 ms', ok: writeP95 <= 30, detail: `${writeP95} ms` },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: replicationInsight({ n, routing, sync, leaderLoad, replicaLoad, stalePct, pass }) }
}

function replicationInsight(o: { n: number; routing: string; sync: boolean; leaderLoad: number; replicaLoad: number; stalePct: number; pass: boolean }) {
  if (o.pass)
    return 'Ça tient ! Les lectures ordinaires partent vers les replicas, et celui qui vient d’écrire relit sur le leader pendant quelques secondes : il voit toujours sa modification.'
  if (o.leaderLoad > 0.8)
    return o.n
      ? 'Toutes les lectures passent encore par le leader : les replicas ne servent à rien. Envoie-leur les lectures.'
      : 'Une seule base encaisse 300 lectures et 30 écritures par seconde : elle sature. Ajoute des replicas en lecture.'
  if (o.replicaLoad > 0.8)
    return 'Chaque replica doit aussi rejouer toutes les écritures : avec trop peu de replicas, elles saturent. Ajoutes-en une.'
  if (o.sync)
    return 'En synchrone, chaque écriture attend l’accusé de la replica la plus lente : la latence d’écriture explose. On garde l’asynchrone, et on corrige le read-your-writes autrement.'
  if (o.stalePct > 1)
    return 'L’utilisateur modifie son profil, recharge… et voit l’ancienne version : sa lecture est partie vers une replica qui a 0,5 s de retard. Envoie ses lectures au leader juste après une écriture.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

const edges = (config: SimConfig): IsoEdge[] => {
  const out: IsoEdge[] = [{ id: 'e-app-leader', from: 'app', to: 'leader', via: [[3, 4], [3, -4]] }]
  for (const r of REPLICAS) {
    if (config.placed[r] !== 'replica') continue
    out.push({ id: `e-app-${r}`, from: 'app', to: r, via: [[3, 4], [3, Y[r]]] })
    out.push({ id: `e-rep-${r}`, from: 'leader', to: r, via: [[15, -4], [15, Y[r]]], style: 'dashed' })
  }
  return out
}

export const replicaLag: SandboxScenario = {
  id: 'replica-lag',
  title: 'Construis-le : le profil qui ne se met pas à jour',
  situation: [
    'Ton application fait **300 lectures/s** et **30 écritures/s**. Une base encaisse **170 opérations/s**, et chaque **replica** (réplique) doit aussi rejouer toutes les écritures.',
    'La réplication est asynchrone : les replicas ont **0,5 s de retard**, c’est le **replication lag** (retard de réplication). Or 10 % des lectures sont des utilisateurs qui relisent ce qu’ils viennent d’écrire.',
    'Place des replicas, puis choisis où partent les lectures et le mode de réplication.',
  ],
  goal: 'Aucune base > 80 %, on relit toujours sa propre écriture, écriture p95 ≤ 30 ms.',
  fixedNodes: [
    { id: 'app', shape: 'laptop', at: [0, 4], title: 'App' },
    { id: 'leader', shape: 'cylinder', at: [6, -4], icon: Crown, title: 'Leader (meneur)', subtitle: 'écritures' },
  ],
  labels: [{ id: 'l-app', node: 'app', text: '300 lectures/s · 30 écritures/s', icon: Laptop, dy: 85 }],
  slots: REPLICAS.map((id) => ({ id, at: [12, Y[id]] as [number, number], accepts: ['replica'] })),
  pieces: [{ id: 'replica', name: 'Replica', icon: Copy, color: 'sky', shape: 'cylinder', count: 3, title: 'Replica (réplique)', subtitle: 'lecture' }],
  settings: [
    {
      id: 'routing',
      label: 'Où partent les lectures',
      default: 'replicas',
      options: [
        { value: 'replicas', label: 'Toujours aux replicas' },
        { value: 'sticky', label: 'Au leader juste après une écriture', hint: 'Les autres lectures vont aux replicas.' },
        { value: 'leader', label: 'Toujours au leader' },
      ],
    },
    {
      id: 'mode',
      label: 'Réplication',
      default: 'async',
      options: [
        { value: 'async', label: 'Asynchrone', hint: 'Le leader répond sans attendre.' },
        { value: 'sync', label: 'Synchrone', hint: 'Le leader attend toutes les replicas.' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'leader', label: 'Leader', unit: '%', danger: (v) => v > 80 },
    { key: 'replica', label: 'Replica', unit: '%', danger: (v) => v > 80 },
    { key: 'stale', label: 'Relectures périmées', unit: '%', danger: (v) => v > 1 },
    { key: 'write', label: 'Écriture p95', unit: 'ms', danger: (v) => v > 30 },
  ],
  simulate: simulateReplication,
  speed: 1,
  hints: [
    'Deux replicas suffisent-elles quand chacune rejoue aussi les 30 écritures/s ?',
    'Seul celui qui vient d’écrire a besoin de la valeur fraîche.',
  ],
}

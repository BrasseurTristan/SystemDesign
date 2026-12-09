import { Cpu, ScrollText, ShoppingCart } from 'lucide-react'
import type { IsoEdge } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const DURATION = 16
const DT = 0.25
const CRASH_AT = 9 // un consommateur redémarre
const IN_RATE = 10 // milliers d'événements par seconde
const PER_CONSUMER = 2.5 // milliers par seconde et par partition lue
export const CONSUMERS = ['c1', 'c2', 'c3']
const CY: Record<string, number> = { c1: -5, c2: 2, c3: 9 }

export function simulateLog(config: SimConfig): SimResult {
  const partitions = config.settings.partitions ?? '1'
  const key = config.settings.key ?? 'random'
  const commit = config.settings.commit ?? 'before'
  const many = partitions === '12'
  const capacity = many ? 24 : PER_CONSUMER // une partition n'est lue que par un consommateur à la fois
  const disorder = many && key === 'random'
  const loses = commit === 'before'

  let lag = 0
  let misordered = 0
  let lost = 0
  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const crashed = t >= CRASH_AT && t < CRASH_AT + 1
    lag = Math.max(0, lag + (IN_RATE - (crashed ? capacity * (many ? 2 / 3 : 0) : capacity)) * DT)
    if (disorder) misordered += 37 * DT
    if (loses && t >= CRASH_AT && lost === 0) lost = 1800
    const badges: SimFrame['badges'] = {}
    badges.log = { text: many ? '12 partitions' : '1 partition', status: 'ok' }
    if (many) for (const c of CONSUMERS) badges[c] = { text: 'lit 4 partitions', status: 'ok' }
    else badges.c1 = { text: `${Math.round(lag)} k en retard`, status: lag > 10 ? 'hot' : 'warn' }
    const victim = many ? 'c2' : 'c1'
    if (t >= CRASH_AT && t < CRASH_AT + 2.5)
      badges[victim] = loses ? { text: 'redémarre : 1 800 événements sautés', status: 'hot' } : { text: 'redémarre : reprend au dernier offset', status: 'ok' }
    if (disorder && k % 8 < 4) badges.c3 = { text: '« payée » avant « créée »', status: 'hot' }
    frames.push({
      t,
      load: many ? { c1: 0.42, c2: 0.42, c3: 0.42 } : { c1: 1.2 },
      down: crashed ? [victim] : [],
      hidden: many ? [] : ['c2', 'c3'],
      badges,
      metrics: { lag: Math.round(lag), order: Math.round(misordered), lost },
    })
    if (k % 2 === 0) {
      events.push({ t, path: ['shop', 'log'], kind: 'req', dur: 0.8 })
      const targets = many ? CONSUMERS : ['c1']
      const c = targets[(k / 2) % targets.length]
      if (!(crashed && (c === victim))) events.push({ t: t + 0.8, path: ['log', c], kind: disorder && c === 'c3' && k % 8 < 4 ? 'err' : 'hs', dur: 1.2 })
    }
    k++
  }

  const checks = [
    { label: 'Consumer lag ≤ 5 000 événements', ok: lag <= 5, detail: many ? 'trois consumers se partagent 12 partitions' : `une partition, un seul lecteur : ${Math.round(lag)} k événements en retard` },
    { label: 'Les événements d’une commande restent dans l’ordre', ok: !disorder, detail: disorder ? `${Math.round(misordered)} commandes traitées dans le désordre` : many ? 'toute une commande va dans la même partition' : 'une seule partition : ordre total' },
    { label: 'Aucun événement perdu au redémarrage', ok: !loses, detail: loses ? 'offset enregistré avant le traitement : 1 800 événements sautés' : 'offset enregistré après : rien de perdu, quelques-uns rejoués' },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: logInsight(partitions, key, commit, pass) }
}

function logInsight(partitions: string, key: string, commit: string, pass: boolean) {
  if (pass)
    return 'Ça tient ! Les 12 partitions se répartissent entre les consumers, la partition key garde chaque commande dans le même ordre, et l’offset n’est enregistré qu’après traitement : un redémarrage rejoue quelques événements, n’en perd aucun.'
  if (partitions === '1')
    return 'Dans un consumer group, une partition n’est lue que par un seul membre : il traite 2 500 événements par seconde quand il en arrive 10 000. Ajouter des consumers ne sert à rien sans plus de partitions.'
  if (key === 'random')
    return 'Sans clé, les événements d’une même commande se dispersent entre partitions, lues en parallèle : « payée » peut passer avant « créée ». L’ordre n’est garanti que dans une partition : partitionne par identifiant de commande.'
  if (commit === 'before')
    return 'Le consumer enregistre son offset avant d’avoir traité les événements : quand il redémarre, il reprend après des événements jamais traités. Enregistre l’offset après, et rends le traitement idempotent.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

const edges = (): IsoEdge[] => [
  { id: 'e-shop', from: 'shop', to: 'log', arrow: 'end' },
  ...CONSUMERS.map((c) => ({ id: `e-${c}`, from: 'log', to: c, via: [[1, 2], [1, CY[c]]] as [number, number][], arrow: 'end' as const })),
]

export const logNodes = [
  { id: 'shop', shape: 'block' as const, at: [-10, 2] as [number, number], icon: ShoppingCart, title: 'Commandes' },
  { id: 'log', shape: 'slab' as const, at: [-4, 2] as [number, number], icon: ScrollText, title: 'Event log (journal)' },
  ...CONSUMERS.map((c, i) => ({ id: c, shape: 'block' as const, at: [6, CY[c]] as [number, number], icon: Cpu, title: `Consumer ${i + 1} (consommateur)` })),
]

export const logSim: SandboxScenario = {
  id: 'log',
  title: 'Construis-le : l’event log des commandes',
  situation: [
    'Chaque commande produit des événements (`créée`, `payée`, `expédiée`) : **10 000 par seconde** au pic. Un **consumer** (consommateur) en traite 2 500 par seconde et par partition.',
    'Les événements d’une même commande doivent être traités **dans l’ordre**. À t = 9 s, un consumer **redémarre**.',
    'Choisis le nombre de partitions, la **partition key** (clé de partition) et le moment où le consumer enregistre son **offset** (position).',
  ],
  goal: 'Consumer lag ≤ 5 000, ordre respecté par commande, aucun événement perdu.',
  fixedNodes: logNodes,
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'partitions',
      label: 'Partitions',
      default: '1',
      options: [
        { value: '1', label: '1 partition' },
        { value: '12', label: '12 partitions', hint: 'Réparties entre 3 consumers.' },
      ],
    },
    {
      id: 'key',
      label: 'Partition key',
      default: 'random',
      options: [
        { value: 'random', label: 'Aucune (au hasard)' },
        { value: 'order', label: 'Identifiant de commande' },
      ],
    },
    {
      id: 'commit',
      label: 'Enregistrer l’offset',
      default: 'before',
      options: [
        { value: 'before', label: 'À la lecture' },
        { value: 'after', label: 'Après le traitement', hint: 'At-least-once (au moins une fois) : le traitement doit être idempotent.' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'lag', label: 'Consumer lag', unit: 'k', danger: (v) => v > 5 },
    { key: 'order', label: 'Désordre', unit: '', danger: (v) => v > 0 },
    { key: 'lost', label: 'Perdus', unit: '', danger: (v) => v > 0 },
  ],
  simulate: simulateLog,
  speed: 1,
  hints: ['Combien de consumers d’un même consumer group peuvent lire une partition à la fois ?', 'Où l’ordre des événements est-il garanti ?'],
}

import { Cpu, LayoutDashboard, Laptop, Save, ScrollText } from 'lucide-react'
import type { IsoEdge } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const DURATION = 16
const DT = 0.25
const RESTART_AT = 10
const MAX_FRESH = 10
const MAX_ERR = 0.5

export function simulateFlow(config: SimConfig): SimResult {
  const mode = config.settings.mode ?? 'batch'
  const time = config.settings.time ?? 'processing'
  const state = config.settings.state ?? 'memory'
  const stream = mode === 'stream'
  const eventTime = time === 'event'
  const fresh = stream ? 3 : 3600
  const err = eventTime ? 0.1 : 4.2
  const loses = stream && state === 'memory'

  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const restarting = t >= RESTART_AT && t < RESTART_AT + 1
    const lost = loses && t >= RESTART_AT ? 48000 : 0
    const badges: SimFrame['badges'] = {}
    badges.proc = stream ? { text: eventTime ? 'windows sur l’event time' : 'windows sur le processing time', status: eventTime ? 'ok' : 'warn' } : { text: 'batch toutes les heures', status: 'warn' }
    if (t >= RESTART_AT && t < RESTART_AT + 2.5) badges.proc = loses ? { text: 'redémarre : compteurs à zéro', status: 'hot' } : { text: 'redémarre depuis le checkpoint', status: 'ok' }
    badges.dash = stream ? { text: `à jour · ${fresh} s`, status: 'ok' } : { text: 'données d’il y a 1 h', status: 'hot' }
    if (k % 16 >= 4 && k % 16 < 8) badges.phones = { text: 'clics du tunnel : 2 min de retard', status: eventTime ? 'ok' : 'warn' }
    frames.push({
      t,
      load: { proc: stream ? 0.5 : (k % 16 < 4 ? 1 : 0.05) },
      down: restarting ? ['proc'] : [],
      hidden: state === 'checkpoint' ? [] : ['store'],
      badges,
      metrics: { fresh, err, lost },
    })
    if (k % 2 === 0) events.push({ t, path: ['phones', 'log'], kind: k % 16 >= 4 && k % 16 < 8 ? 'err' : 'req', dur: 0.8 })
    if (stream && k % 2 === 0 && !restarting) events.push({ t: t + 0.8, path: ['log', 'proc'], kind: 'hs', dur: 0.8 })
    if (!stream && k % 16 === 0) [0, 0.15, 0.3, 0.45].forEach((d) => events.push({ t: t + d, path: ['log', 'proc'], kind: 'hs', dur: 0.8 }))
    if (stream && k % 4 === 0) events.push({ t: t + 1.6, path: ['proc', 'dash'], kind: 'res', dur: 0.8 })
    if (!stream && k % 16 === 2) events.push({ t: t + 1, path: ['proc', 'dash'], kind: 'res', dur: 0.8 })
    if (state === 'checkpoint' && k % 8 === 0) events.push({ t: t + 0.4, path: ['proc', 'store'], kind: 'hs', dur: 0.8 })
    k++
  }

  const checks = [
    { label: `Tableau de bord à jour en ≤ ${MAX_FRESH} s`, ok: fresh <= MAX_FRESH, detail: stream ? 'chaque clic est compté à son arrivée' : 'batch horaire : jusqu’à 1 h de retard' },
    { label: `Comptes justes à ${MAX_ERR} % près`, ok: err <= MAX_ERR, detail: eventTime ? 'les clics en retard rejoignent leur vraie minute' : '4,2 % des clics comptés dans la mauvaise minute' },
    { label: 'Aucun clic perdu au redémarrage', ok: !loses, detail: loses ? '48 000 clics perdus avec les compteurs en mémoire' : stream ? 'state restauré depuis le dernier checkpoint' : 'le batch horaire relit le log' },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: flowInsight(mode, time, state, pass) }
}

function flowInsight(mode: string, time: string, state: string, pass: boolean) {
  if (pass)
    return 'Ça tient ! Chaque clic est compté en continu, dans la minute où il a eu lieu ; un watermark attend les retardataires avant de clore une window. Et les compteurs sont sauvegardés régulièrement avec l’offset dans le log : un redémarrage reprend exactement où il en était.'
  if (mode === 'batch')
    return 'Un batch toutes les heures donne des chiffres justes… avec une heure de retard. Pour un tableau de bord en direct et la détection de fraude, il faut du stream processing : traiter les clics à leur arrivée.'
  if (time === 'processing')
    return 'Les clics faits dans un tunnel arrivent deux minutes plus tard et sont comptés dans la minute de leur arrivée : les annonceurs sont mal facturés. Range chaque clic selon l’heure où il a eu lieu (event time), et attends les retardataires avec un watermark.'
  if (state === 'memory')
    return 'Les compteurs vivent en mémoire : au redémarrage, ils repartent de zéro alors que le log a avancé. Sauvegarde régulièrement le state avec l’offset dans le log (checkpoints).'
  return 'Presque ! Regarde la vérification qui échoue.'
}

const edges = (config: SimConfig): IsoEdge[] => [
  { id: 'e-phones', from: 'phones', to: 'log', arrow: 'end' },
  { id: 'e-log-proc', from: 'log', to: 'proc', arrow: 'end' },
  { id: 'e-proc-dash', from: 'proc', to: 'dash', arrow: 'end' },
  ...(config.settings.state === 'checkpoint' ? [{ id: 'e-store', from: 'proc', to: 'store', arrow: 'both' as const, style: 'dashed' as const }] : []),
]

export const flowNodes = [
  { id: 'phones', shape: 'laptop' as const, at: [-11, 2] as [number, number] },
  { id: 'log', shape: 'slab' as const, at: [-4, 2] as [number, number], icon: ScrollText, title: 'Event log (journal)' },
  { id: 'proc', shape: 'block' as const, at: [3, 2] as [number, number], icon: Cpu, title: 'Stream processor (traitement)' },
  { id: 'store', shape: 'cylinder' as const, at: [3, -5] as [number, number], icon: Save, title: 'Checkpoints (points de contrôle)', size: 0.8, height: 0.9 },
  { id: 'dash', shape: 'slab' as const, at: [10, 2] as [number, number], icon: LayoutDashboard, title: 'Tableau de bord' },
]

export const flowLabels = [{ id: 'l-phones', node: 'phones', text: 'clics sur les pubs', icon: Laptop, dy: 88 }]

export const flowSim: SandboxScenario = {
  id: 'flow',
  title: 'Construis-le : les clics publicitaires',
  situation: [
    'Une régie compte les **clics sur ses publicités**, minute par minute : les annonceurs paient au clic et suivent un tableau de bord en direct.',
    'Les téléphones dans un tunnel envoient leurs clics **jusqu’à 2 minutes en retard**. À t = 10 s, la machine de traitement **redémarre**.',
    'Choisis le mode de calcul, l’heure qui range les clics, et où garder les compteurs.',
  ],
  goal: 'Tableau de bord à ≤ 10 s, comptes justes à 0,5 % près, aucun clic perdu.',
  fixedNodes: flowNodes,
  labels: flowLabels,
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'mode',
      label: 'Calcul',
      default: 'batch',
      options: [
        { value: 'batch', label: 'Batch processing (traitement par lots), toutes les heures' },
        { value: 'stream', label: 'Stream processing (traitement de flux), à chaque clic' },
      ],
    },
    {
      id: 'time',
      label: 'Ranger un clic selon',
      default: 'processing',
      options: [
        { value: 'processing', label: 'Processing time (heure d’arrivée)' },
        { value: 'event', label: 'Event time (heure du clic), avec watermark (filigrane)', hint: 'On attend les retardataires avant de clore une minute.' },
      ],
    },
    {
      id: 'state',
      label: 'Compteurs',
      default: 'memory',
      options: [
        { value: 'memory', label: 'En mémoire' },
        { value: 'checkpoint', label: 'Checkpoints (points de contrôle) réguliers', hint: 'Le state (état) et l’offset dans l’event log, sauvegardés ensemble.' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'fresh', label: 'Fraîcheur', unit: 's', danger: (v) => v > MAX_FRESH },
    { key: 'err', label: 'Écart des comptes', unit: '%', danger: (v) => v > MAX_ERR },
    { key: 'lost', label: 'Clics perdus', unit: '', danger: (v) => v > 0 },
  ],
  simulate: simulateFlow,
  speed: 1,
  hints: ['Un clic fait à 12 h 00 qui arrive à 12 h 02 : dans quelle minute le compter ?', 'Après un redémarrage, d’où repartent les compteurs ?'],
}

import { CreditCard, Laptop, Sparkles, Store } from 'lucide-react'
import type { IsoEdge, IsoNode } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const DURATION = 24
const DT = 0.25
const RATE = 100 // pages / s
const THREADS = 200
const BASE = 0.05 // s de travail propre par page
const OUT_START = 6
const OUT_END = 18
const DETECT = 0.5 // s d'échecs avant d'ouvrir le disjoncteur
const TIMEOUT: Record<string, number> = { none: 60, '30s': 30, '500ms': 0.5 }

export function simulateCascade(config: SimConfig): SimResult {
  const timeoutKey = config.settings.timeout ?? 'none'
  const d = TIMEOUT[timeoutKey] ?? 60
  const breaker = config.settings.breaker === 'on'
  const fallback = config.settings.fallback === 'popular'

  let total = 0
  let payFailed = 0
  let recoShown = 0
  const latencies: { ms: number; w: number }[] = []
  let openSince = -1
  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0

  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const outage = t >= OUT_START && t < OUT_END
    // Le disjoncteur s'ouvre après DETECT s de délais dépassés (il faut d'abord que le délai expire).
    const firstFailure = OUT_START + d
    const open = breaker && outage && t >= firstFailure + DETECT - 1e-9
    if (open && openSince < 0) openSince = t
    // Threads occupés (loi de Little) : chaque appel lent garde un thread pendant d.
    const slowFor = outage && !open ? Math.min(d, t - OUT_START + DT) : 0
    const busy = RATE * (BASE + slowFor)
    const exhausted = busy >= THREADS
    const n = RATE * DT
    total += n
    if (exhausted) {
      payFailed += n
      latencies.push({ ms: 30000, w: n })
    } else if (outage && !open) {
      latencies.push({ ms: BASE * 1000 + d * 1000, w: n })
      if (fallback && d < 5) recoShown += n
    } else {
      latencies.push({ ms: BASE * 1000 + (open ? 1 : 0), w: n })
      if (!outage || fallback) recoShown += n
    }

    const badges: SimFrame['badges'] = { front: { text: `${Math.min(THREADS, Math.round(busy))} / ${THREADS} threads`, status: exhausted ? 'hot' : busy > 120 ? 'warn' : 'ok' } }
    if (open) badges.reco = { text: 'circuit breaker ouvert', status: 'warn' }
    else if (outage) badges.reco = { text: 'ne répond plus', status: 'hot' }
    frames.push({
      t,
      load: { front: Math.min(1.5, busy / THREADS) },
      down: outage ? ['reco'] : [],
      badges,
      metrics: {
        threads: Math.min(THREADS, busy),
        pay: exhausted ? 0 : 100,
        reco: outage ? (open || !fallback || d >= 5 ? (fallback ? 100 : 0) : 100) : 100,
      },
    })

    if (k % 2 === 0) {
      if (exhausted) events.push({ t, path: ['users', 'front'], kind: 'err', dur: 0.7, stopAt: 0.95 })
      else if (k % 4 === 0) events.push({ t, path: ['users', 'front', 'pay', 'front', 'users'], kind: 'req', dur: 2 })
      else if (open) events.push({ t, path: ['users', 'front', 'users'], kind: fallback ? 'hit' : 'req', dur: 1.1 })
      else if (outage) events.push({ t, path: ['users', 'front', 'reco'], kind: 'err', dur: 1.2, stopAt: 0.97 })
      else events.push({ t, path: ['users', 'front', 'reco', 'front', 'users'], kind: 'req', dur: 2 })
    }
    k++
  }

  latencies.sort((a, b) => a.ms - b.ms)
  let acc = 0
  let p95 = 0
  for (const l of latencies) {
    acc += l.w
    if (acc >= total * 0.95) {
      p95 = l.ms
      break
    }
  }
  const payPct = ((total - payFailed) / total) * 100
  const recoPct = (recoShown / total) * 100
  const checks = [
    { label: 'Paiement disponible ≥ 99 %', ok: payPct >= 99, detail: `${Math.round(payPct)} % des pages servies` },
    { label: 'Latence p95 ≤ 300 ms', ok: p95 <= 300, detail: p95 >= 30000 ? 'p95 : plus de 30 s' : `p95 = ${Math.round(p95)} ms` },
    { label: 'Recommandations affichées ≥ 95 %', ok: recoPct >= 95, detail: `${Math.round(recoPct)} % des pages en ont` },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: cascadeInsight({ timeoutKey, breaker, fallback, payPct, p95, pass }) }
}

function cascadeInsight(o: { timeoutKey: string; breaker: boolean; fallback: boolean; payPct: number; p95: number; pass: boolean }) {
  if (o.pass)
    return 'Ça tient ! Le timeout court libère vite les threads, le circuit breaker s’ouvre après quelques échecs et arrête d’appeler un service mort, et la liste des best-sellers remplace les recommandations.'
  if (o.payPct < 99)
    return o.timeoutKey === 'none'
      ? 'Sans timeout, chaque page attend les recommandations pour toujours. En 2 secondes, les 200 threads sont bloqués et même le paiement, qui n’a rien à voir, tombe. Une cascading failure.'
      : 'Un timeout de 30 s ne sert à rien ici : 100 pages/s × 30 s = 3 000 threads nécessaires. Le timeout doit se régler d’après la latence normale du service (un percentile élevé), pas « au cas où ».'
  if (o.p95 > 300)
    return 'Le timeout court sauve le site, mais chaque page attend encore 500 ms un service qu’on sait mort. Un circuit breaker arrête d’appeler après quelques échecs et répond tout de suite.'
  if (!o.fallback)
    return 'Le site est rapide et le paiement marche, mais la moitié des pages n’ont plus de recommandations. Prévois un fallback (réponse de secours) : la liste des best-sellers, en cache.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

const nodes: IsoNode[] = [
  { id: 'users', shape: 'laptop', at: [-6, 2] },
  { id: 'front', shape: 'block', at: [0, 2], icon: Store, title: 'Boutique', height: 1.5 },
  { id: 'pay', shape: 'block', at: [6, -2.5], icon: CreditCard, title: 'Paiement' },
  { id: 'reco', shape: 'block', at: [6, 6.5], icon: Sparkles, title: 'Recos' },
]

const edges = (): IsoEdge[] => [
  { id: 'e-users-front', from: 'users', to: 'front', arrow: 'both' },
  { id: 'e-front-pay', from: 'front', to: 'pay', via: [[3, 2], [3, -2.5]], arrow: 'both' },
  { id: 'e-front-reco', from: 'front', to: 'reco', via: [[3, 2], [3, 6.5]], arrow: 'both' },
]

export const cascade: SandboxScenario = {
  id: 'cascade',
  title: 'Construis-le : la panne qui contamine tout',
  situation: [
    'La boutique sert **100 pages/s** avec **200 threads**. Chaque page appelle le service de **recommandations** ; le tunnel d’achat appelle le **paiement**.',
    'À t = 6 s, le service de recommandations **ne répond plus** (il ne renvoie pas d’erreur : il ne répond simplement pas) pendant 12 secondes.',
    'Règle le **timeout** (délai d’attente), le **circuit breaker** (disjoncteur) et le **fallback** (réponse de secours).',
  ],
  goal: 'Paiement ≥ 99 %, latence p95 ≤ 300 ms, recommandations affichées ≥ 95 %.',
  fixedNodes: nodes,
  labels: [{ id: 'l-users', node: 'users', text: '100 pages/s', icon: Laptop, dy: 88 }],
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'timeout',
      label: 'Timeout vers les recos',
      default: 'none',
      options: [
        { value: 'none', label: 'Aucun', hint: 'Le réglage par défaut de beaucoup de clients HTTP.' },
        { value: '30s', label: '30 s' },
        { value: '500ms', label: '500 ms', hint: 'Les recos répondent en 40 ms d’habitude.' },
      ],
    },
    {
      id: 'breaker',
      label: 'Circuit breaker',
      default: 'off',
      options: [
        { value: 'off', label: 'Non' },
        { value: 'on', label: 'Oui', hint: 'S’ouvre après une demi-seconde d’échecs.' },
      ],
    },
    {
      id: 'fallback',
      label: 'Si les recos échouent',
      default: 'none',
      options: [
        { value: 'none', label: 'Bloc vide' },
        { value: 'popular', label: 'Best-sellers en cache' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'threads', label: 'Threads occupés', unit: '', danger: (v) => v >= 200 },
    { key: 'pay', label: 'Paiement', unit: '%', danger: (v) => v < 99 },
    { key: 'reco', label: 'Recos affichées', unit: '%', danger: (v) => v < 95 },
  ],
  simulate: simulateCascade,
  speed: 1,
  hints: ['Combien de threads faut-il si chaque page attend 30 s ? (100 pages/s × 30 s)', 'Un service qu’on sait mort, faut-il encore l’attendre 500 ms à chaque page ?'],
}

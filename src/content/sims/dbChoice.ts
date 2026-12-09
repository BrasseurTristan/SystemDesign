import { Activity, CreditCard, KeyRound, Server, ShoppingBag } from 'lucide-react'
import type { IsoEdge, IsoNode } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const DURATION = 12
const DT = 0.25

const LABEL: Record<string, string> = { sql: 'SQL', kv: 'key-value', doc: 'document store', wide: 'wide-column' }

/** Pour chaque besoin : ce que chaque famille de base donne. */
const NEEDS = [
  {
    id: 'payments',
    title: 'Paiements',
    check: 'Paiements cohérents',
    best: 'sql',
    why: {
      sql: 'transactions ACID entre comptes',
      kv: 'pas de transaction entre deux clés : un virement peut être à moitié fait',
      doc: 'transactions limitées, contraintes d’intégrité à recoder',
      wide: 'pas de transaction multi-lignes : risque de solde faux',
    } as Record<string, string>,
  },
  {
    id: 'sessions',
    title: 'Sessions',
    check: 'Sessions ≤ 2 ms à 50 000 lectures/s',
    best: 'kv',
    why: {
      sql: 'chaque lecture passe par le moteur SQL : ~8 ms à cette charge dans cet exercice',
      kv: 'lecture par clé en mémoire : < 1 ms',
      doc: '~4 ms dans cet exercice : on paie un moteur de requêtes dont on ne se sert pas',
      wide: '~5 ms dans cet exercice, optimisé pour l’écriture plutôt que la lecture à chaud',
    } as Record<string, string>,
  },
  {
    id: 'catalog',
    title: 'Catalogue',
    check: 'Fiches produit flexibles',
    best: 'doc',
    why: {
      sql: '200 colonnes presque vides, une migration à chaque nouvel attribut',
      kv: 'impossible de filtrer par attribut (« les robes rouges en 38 »)',
      doc: 'chaque fiche a ses propres champs, et on peut les indexer',
      wide: 'requêtes par attribut difficiles sans les prévoir dans la clé',
    } as Record<string, string>,
  },
  {
    id: 'events',
    title: 'Mesures',
    check: '200 000 écritures/s de capteurs',
    best: 'wide',
    why: {
      sql: 'dans cet exercice, une seule machine et ses index B-tree ne suivent pas 200 000 insertions/s',
      kv: 'écrit vite, mais impossible de lire « les mesures du capteur X entre 8 h et 9 h »',
      doc: 'tient l’écriture difficilement, et stocke chaque mesure avec tous ses noms de champs',
      wide: 'écritures séquentielles (LSM), partition par capteur, tri par date',
    } as Record<string, string>,
  },
]

export function simulateDbChoice(config: SimConfig): SimResult {
  const choice = (id: string) => config.settings[id] ?? 'sql'
  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const load: Record<string, number> = {}
    const badges: SimFrame['badges'] = {}
    for (const n of NEEDS) {
      const ok = choice(n.id) === n.best
      load[n.id] = ok ? 0.45 : 1.1
      badges[n.id] = { text: LABEL[choice(n.id)], status: ok ? 'ok' : 'hot' }
    }
    frames.push({ t, load, down: [], badges, metrics: { ok: NEEDS.filter((n) => choice(n.id) === n.best).length } })
    const n = NEEDS[k % NEEDS.length]
    events.push({ t, path: ['app', n.id, 'app'], kind: choice(n.id) === n.best ? 'req' : 'err', dur: 1.4 })
    k++
  }
  const checks = NEEDS.map((n) => ({ label: n.check, ok: choice(n.id) === n.best, detail: `${LABEL[choice(n.id)]} : ${n.why[choice(n.id)]}` }))
  const pass = checks.every((c) => c.ok)
  const wrong = NEEDS.filter((n) => choice(n.id) !== n.best)
  const insight = pass
    ? 'Ça tient ! Chaque donnée est rangée dans la base qui correspond à sa forme et à son usage : c’est la polyglot persistence (persistance polyglotte). Le prix : quatre systèmes à exploiter, donc on ne le fait que quand le besoin est réel.'
    : `À revoir : ${wrong.map((n) => n.title.toLowerCase()).join(', ')}. Demande-toi pour chacun : faut-il des transactions ? lit-on par clé ou par critère ? la forme des données change-t-elle ? combien d’écritures par seconde ?`
  return { duration: DURATION, frames, events, checks, pass, insight }
}

const nodes: IsoNode[] = [
  { id: 'app', shape: 'block', at: [-3, 1.5], icon: Server, title: 'App' },
  { id: 'payments', shape: 'cylinder', at: [5, -6], icon: CreditCard, title: 'Paiements' },
  { id: 'sessions', shape: 'cylinder', at: [5, -1], icon: KeyRound, title: 'Sessions' },
  { id: 'catalog', shape: 'cylinder', at: [5, 4], icon: ShoppingBag, title: 'Catalogue' },
  { id: 'events', shape: 'cylinder', at: [5, 9], icon: Activity, title: 'Mesures' },
]

const Y: Record<string, number> = { payments: -6, sessions: -1, catalog: 4, events: 9 }
const edges = (): IsoEdge[] => NEEDS.map((n) => ({ id: `e-${n.id}`, from: 'app', to: n.id, via: [[1, 1.5], [1, Y[n.id]]] as [number, number][], arrow: 'both' as const }))

const OPTIONS = [
  { value: 'sql', label: 'SQL (PostgreSQL)' },
  { value: 'kv', label: 'Key-value (clé-valeur, Redis)' },
  { value: 'doc', label: 'Document store (base documents, MongoDB)' },
  { value: 'wide', label: 'Wide-column (colonnes larges, Cassandra)' },
]

export const dbChoice: SandboxScenario = {
  id: 'db-choice',
  title: 'Construis-le : une base pour chaque besoin',
  situation: [
    'Ta plateforme de location de vélos a quatre besoins de stockage très différents.',
    '**Paiements** : débiter un compte et créditer l’autre, jamais l’un sans l’autre. **Sessions** : 50 000 lectures/s par identifiant. **Catalogue** : vélos, casques, sièges enfant… chacun avec ses propres attributs. **Mesures** : 200 000 positions GPS par seconde, lues par vélo et par période.',
    'Choisis une famille de base pour chacun.',
  ],
  goal: 'Les quatre besoins satisfaits.',
  fixedNodes: nodes,
  labels: [],
  slots: [],
  pieces: [],
  settings: NEEDS.map((n) => ({ id: n.id, label: n.title, default: 'sql', options: OPTIONS })),
  edges,
  metrics: [{ key: 'ok', label: 'Besoins satisfaits', unit: '/ 4', danger: (v) => v < 4 }],
  simulate: simulateDbChoice,
  speed: 1,
  hints: ['Qui a besoin de transactions entre plusieurs lignes ?', 'Qui ne lit jamais que par clé ?'],
}

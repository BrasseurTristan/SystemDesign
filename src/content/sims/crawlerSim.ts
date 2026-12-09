import { Bot, Globe, Hash, ListOrdered, MessagesSquare } from 'lucide-react'
import type { IsoEdge, IsoNode } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

// Hypothèses de l'exercice (aucune ne décrit un crawler réel).
const DURATION = 16
const DT = 0.25
const WORKERS = 8
const FETCH_S = 0.5 // un téléchargement dure 0,5 s : 2 pages/s par worker
const CAPACITY = WORKERS / FETCH_S // 16 pages/s au total
const FORUM_SHARE = 0.4 // 40 % des liens découverts pointent vers le forum
const MAX_RATE = 1 // politesse qu'on s'impose : au plus 1 requête/s par site
const MIN_NEW = 10 // pages nouvelles/s attendues
const DUP_BASE = 0.1 // copies d'une même page sous une autre URL (?sessionid=, ?tri=)
const DUP_GROWTH = 0.4 // sans signature, chaque copie ajoute ses liens : la part grandit
const REVISIT_BASE = 0.2 // sans dédoublonnage d'URL, les cycles ramènent les mêmes pages
const REVISIT_GROWTH = 0.5
const TRAP_BASE = 0.1 // le calendrier infini /agenda/, interdit par robots.txt
const TRAP_GROWTH = 0.5

const fr = (v: number, d = 0) => v.toFixed(d).replace('.', ',')

export function simulateCrawler(config: SimConfig): SimResult {
  const frontier = config.settings.frontier ?? 'global'
  const dedupe = config.settings.dedupe ?? 'none'
  const polite = config.settings.polite ?? 'ignore'
  const perHost = frontier === 'per-host'
  const delay = polite === 'robots-delay'
  const robots = polite !== 'ignore'

  // Débit total et requêtes/s sur le forum.
  // File globale sans délai : les liens du forum arrivent en rafale, 40 % des requêtes y vont.
  // File globale avec délai : la tête de file attend le forum, tous les workers avec elle.
  // Une file par site sans délai : un seul worker par site, mais il enchaîne les requêtes.
  const rate = !perHost && delay ? MAX_RATE / FORUM_SHARE : CAPACITY
  const forumRate = perHost ? (delay ? MAX_RATE : 1 / FETCH_S) : delay ? MAX_RATE : CAPACITY * FORUM_SHARE

  let newSum = 0
  let banned = 0
  let dupIndexed = 0
  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const p = t / DURATION
    const trap = robots ? 0 : TRAP_BASE + TRAP_GROWTH * p
    const revisit = dedupe === 'none' ? REVISIT_BASE + REVISIT_GROWTH * p : 0
    const dup = dedupe === 'url-content' ? DUP_BASE : DUP_BASE + DUP_GROWTH * p
    const fetched = rate * DT
    const useful = rate * (1 - trap) * (1 - revisit) * (1 - dup)
    newSum += useful * DT
    banned += fetched * trap + (robots ? 0 : fetched * 0.02) // /recherche, /panier… aussi interdits
    if (dedupe !== 'url-content') dupIndexed += fetched * (1 - trap) * (1 - revisit) * dup

    const hammered = forumRate > MAX_RATE
    const badges: SimFrame['badges'] = {
      frontier: { text: perHost ? 'une file par site' : 'file globale', status: !perHost && delay ? 'warn' : 'ok' },
      forum: hammered
        ? { text: `${fr(forumRate, 1)} req/s · 429`, status: 'hot' }
        : !robots && trap > 0.2
          ? { text: '/agenda/ sans fin', status: 'warn' }
          : { text: `${fr(forumRate, 1)} req/s`, status: 'ok' },
      workers: { text: `${fr(rate, 1)} pages/s`, status: rate < CAPACITY ? 'warn' : 'ok' },
    }
    if (dedupe !== 'none') badges.seen = { text: dedupe === 'url' ? 'URL' : 'URL + signature', status: 'ok' }
    frames.push({
      t,
      load: { forum: Math.min(1.5, forumRate / (MAX_RATE * 2)), workers: rate / CAPACITY, others: 0.4 },
      down: [],
      hidden: dedupe === 'none' ? ['seen'] : [],
      badges,
      metrics: {
        fresh: useful,
        forum: forumRate,
        banned: Math.round(banned),
        dups: Math.round(dupIndexed),
      },
    })

    // Animation : un départ toutes les 0,25 s, plus rare quand les workers attendent.
    const every = rate < CAPACITY ? 4 : 1
    if (k % every === 0) {
      const toForum = perHost ? k % 5 === 0 : k % 5 < 2
      const site = toForum ? 'forum' : 'others'
      const inTrap = toForum && !robots && k % 10 < 6 * (0.2 + p)
      events.push({ t, path: ['frontier', 'workers', site, 'workers'], kind: inTrap || (toForum && hammered) ? 'err' : 'req', dur: 1.6 })
      if (dedupe !== 'none' && k % 2 === 0) events.push({ t: t + 0.9, path: ['workers', 'seen', 'workers'], kind: 'hs', dur: 0.8 })
    }
    k++
  }

  const avgNew = newSum / DURATION
  const checks = [
    {
      label: `Aucun site martelé (≤ ${MAX_RATE} req/s par site)`,
      ok: forumRate <= MAX_RATE,
      detail: forumRate > MAX_RATE ? `le forum reçoit ${fr(forumRate, 1)} req/s et répond 429` : 'au plus une requête par seconde sur le forum',
    },
    {
      label: 'robots.txt respecté',
      ok: banned === 0,
      detail: banned ? `${Math.round(banned)} pages interdites téléchargées, dont le calendrier /agenda/` : 'aucune page interdite',
    },
    {
      label: `≥ ${MIN_NEW} pages nouvelles/s`,
      ok: avgNew >= MIN_NEW,
      detail: `${fr(avgNew, 1)} pages nouvelles/s en moyenne`,
    },
    {
      label: 'Aucun doublon dans l’index',
      ok: dupIndexed === 0,
      detail: dupIndexed ? `${Math.round(dupIndexed)} copies de pages déjà indexées` : 'les copies sont repérées par leur signature',
    },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: crawlerInsight({ perHost, delay, robots, dedupe, avgNew, pass }) }
}

function crawlerInsight(o: { perHost: boolean; delay: boolean; robots: boolean; dedupe: string; avgNew: number; pass: boolean }) {
  if (o.pass)
    return 'Ça tient ! Chaque site a sa propre file et un délai entre deux requêtes : le forum n’est jamais martelé, et les workers passent à un autre site au lieu d’attendre. robots.txt écarte le calendrier infini, et la signature du contenu empêche les copies de remplir l’index.'
  if (!o.robots)
    return 'Sans robots.txt, le crawler entre dans /agenda/ : chaque mois a un lien vers le mois suivant, sans fin. Les workers s’y enlisent et téléchargent des pages que le site avait demandé de ne pas visiter.'
  if (!o.perHost && o.delay)
    return 'Le délai protège le forum, mais avec une seule file, la tête de file attend son tour pour le forum et bloque tous les workers derrière elle. Une file par site laisse les workers servir d’autres sites pendant l’attente.'
  if (!o.perHost)
    return 'Une file globale envoie les liens comme ils arrivent : une page du forum contient surtout des liens vers le forum, d’où une rafale de requêtes sur le même site. Il répond 429 (trop de requêtes).'
  if (!o.delay)
    return 'Une file par site limite le forum à un worker, mais ce worker enchaîne les requêtes sans pause : 2 req/s. Il faut un délai entre deux requêtes au même site.'
  if (o.dedupe === 'none')
    return 'Sans dédoublonnage, les cycles du graphe ramènent sans cesse les mêmes URL : les workers retéléchargent ce qu’ils ont déjà vu, et les pages nouvelles se font rares.'
  if (o.dedupe === 'url')
    return 'Les URL sont uniques, mais la même page existe sous plusieurs URL (?sessionid=, ?tri=). Sans signature du contenu, chaque copie est indexée et ses liens suivis, et la part de copies grandit.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

export const crawlerNodes: IsoNode[] = [
  { id: 'frontier', shape: 'block', at: [-8, 0], icon: ListOrdered, title: 'URL frontier (file des URL)' },
  { id: 'workers', shape: 'block', at: [-2, 0], icon: Bot, title: 'Workers', subtitle: '8 × 2 pages/s' },
  { id: 'forum', shape: 'block', at: [5, -4], icon: MessagesSquare, title: 'forum.exemple', subtitle: 'robots.txt' },
  { id: 'others', shape: 'block', at: [5, 4], icon: Globe, title: 'Autres sites', subtitle: '200 sites' },
  { id: 'seen', shape: 'cylinder', at: [-2, 7], icon: Hash, title: 'Seen (déjà vus)', size: 1, height: 1 },
]

const edges = (config: SimConfig): IsoEdge[] => [
  { id: 'e-fw', from: 'frontier', to: 'workers', arrow: 'end' },
  { id: 'e-forum', from: 'workers', to: 'forum', via: [[1, 0], [1, -4]], arrow: 'both' },
  { id: 'e-others', from: 'workers', to: 'others', via: [[1, 0], [1, 4]], arrow: 'both' },
  ...((config.settings.dedupe ?? 'none') !== 'none' ? [{ id: 'e-seen', from: 'workers', to: 'seen', arrow: 'both' as const }] : []),
]

export const crawlerSim: SandboxScenario = {
  id: 'web-crawler',
  title: 'Construis-le : un web crawler',
  situation: [
    'Ton **web crawler** (robot d’exploration) a **8 workers** ; chacun télécharge **2 pages/s**. Dans l’exercice, **40 %** des liens découverts mènent à **forum.exemple**, le reste à 200 petits sites.',
    'Tu t’imposes **1 requête/s au plus** par site. Le robots.txt du forum interdit `/agenda/`, un calendrier dont chaque mois renvoie au mois suivant, sans fin. Et la même page existe sous plusieurs URL (`?sessionid=`, `?tri=`).',
    'Choisis la forme de l’**URL frontier** (file des URL à visiter), le dédoublonnage et les règles de **politeness** (politesse).',
  ],
  goal: `Aucun site martelé, robots.txt respecté, ≥ ${MIN_NEW} pages nouvelles/s, aucun doublon dans l’index.`,
  fixedNodes: crawlerNodes,
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'frontier',
      label: 'URL frontier',
      default: 'global',
      options: [
        { value: 'global', label: 'Une file globale', hint: 'Les URL partent dans l’ordre où on les découvre.' },
        { value: 'per-host', label: 'Une file par site', hint: 'Chaque worker prend le site dont le tour est venu.' },
      ],
    },
    {
      id: 'dedupe',
      label: 'Dédoublonnage',
      default: 'none',
      options: [
        { value: 'none', label: 'Aucun' },
        { value: 'url', label: 'URL déjà vues', hint: 'Après normalisation de l’URL.' },
        { value: 'url-content', label: 'URL déjà vues + signature du contenu', hint: 'Un hash de la page téléchargée.' },
      ],
    },
    {
      id: 'polite',
      label: 'Politeness',
      default: 'ignore',
      options: [
        { value: 'ignore', label: 'Tout télécharger, au plus vite' },
        { value: 'robots', label: 'Respecter robots.txt' },
        { value: 'robots-delay', label: 'robots.txt + 1 s entre deux requêtes au même site' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'fresh', label: 'Pages nouvelles', unit: '/s', danger: (v) => v < MIN_NEW },
    { key: 'forum', label: 'Requêtes forum', unit: '/s', danger: (v) => v > MAX_RATE },
    { key: 'banned', label: 'Pages interdites', unit: '', danger: (v) => v > 0 },
    { key: 'dups', label: 'Doublons indexés', unit: '', danger: (v) => v > 0 },
  ],
  simulate: simulateCrawler,
  speed: 1,
  hints: [
    'Une page du forum contient surtout des liens… vers le forum. Que fait une file globale de ces liens ?',
    'Si la tête de file doit attendre le forum, que font les autres workers ?',
    'Deux URL différentes peuvent-elles donner la même page ?',
  ],
}

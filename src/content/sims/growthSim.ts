import { Database, Globe, Laptop, Server, Split, Zap } from 'lucide-react'
import type { IsoEdge, IsoNode } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

// Hypothèses de l'exercice.
const DURATION = 16
const DT = 0.25
const PEAK_REQ = 10_000 // requêtes/s au pic ; chacune lit sa session
const PEAK_READS = 20_000 // lectures de contenu/s au pic
const DB_CAP = 4_000 // lectures/s qu'une base (ou une read replica) encaisse
const BIG_CAP = 8_000 // la même base, en 2× plus grosse
const REPLICAS = 2
const HIT = 0.9 // le contenu populaire concentre 90 % des lectures
const WEB_CAP = 6_000 // requêtes/s par serveur web
const W3_FROM = 3.5 // l'autoscaling ajoute un 3e serveur web pendant le pic…
const W3_TO = 13.5 // …et le retire après

/** Part du trafic de pointe à l'instant t (montée, plateau, descente). */
export function growthTraffic(t: number): number {
  if (t < 3) return 0.35 + (0.65 * t) / 3
  if (t < 11) return 1
  if (t < 13) return 1 - (0.65 * (t - 11)) / 2
  return 0.35
}

export function simulateGrowth(config: SimConfig): SimResult {
  const sessions = config.settings.sessions ?? 'local'
  const reads = config.settings.reads ?? 'bigger'
  const cache = reads === 'cache'
  const replicas = reads === 'replicas'
  const cdn = reads === 'cdn'
  const store = sessions === 'store'
  const cap = reads === 'bigger' ? BIG_CAP : DB_CAP

  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let maxDb = 0
  let maxLost = 0
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const f = growthTraffic(t)
    const req = PEAK_REQ * f
    const contentReads = PEAK_READS * f
    const w3 = t >= W3_FROM && t < W3_TO
    const webs = w3 ? 3 : 2

    // Lectures de contenu qui arrivent à la base primaire, et aux replicas.
    const toDb = cache ? contentReads * (1 - HIT) : contentReads
    const perNode = replicas ? toDb / (REPLICAS + 1) : toDb
    const sessionReads = sessions === 'db' ? req : 0
    const dbLoad = (perNode + sessionReads) / cap
    const replicaLoad = replicas ? perNode / DB_CAP : 0
    maxDb = Math.max(maxDb, dbLoad, replicaLoad)

    // Sessions en mémoire locale : la requête suivante tombe sur un autre serveur une fois sur deux (ou trois).
    const lost = sessions === 'local' ? ((webs - 1) / webs) * 100 : 0
    maxLost = Math.max(maxLost, lost)

    const hidden: string[] = []
    if (!w3) hidden.push('w3')
    if (!cache && !store) hidden.push('cache')
    if (!replicas) hidden.push('r1', 'r2')
    if (!cdn) hidden.push('cdn')

    const webLoad = req / (webs * WEB_CAP)
    const load: Record<string, number> = { lb: 0.3, w1: webLoad, w2: webLoad, db: Math.min(1.6, dbLoad) }
    if (w3) load.w3 = webLoad
    if (replicas) {
      load.r1 = Math.min(1.6, replicaLoad)
      load.r2 = Math.min(1.6, replicaLoad)
    }

    const badges: SimFrame['badges'] = {}
    if (cache || store) badges.cache = { text: cache && store ? 'contenu + sessions' : cache ? '90 % hit' : 'sessions', status: 'ok' }
    if (reads === 'bigger') badges.db = { text: '2× plus grosse', status: dbLoad > 1 ? 'hot' : 'ok' }
    if (cdn) badges.cdn = { text: 'fichiers statiques', status: 'ok' }
    if (w3 && t < W3_FROM + 1) badges.w3 = { text: 'ajouté', status: 'ok' }
    if (sessions === 'local' && t >= W3_TO - 1 && t < W3_TO) badges.w3 = { text: 'retiré : sessions perdues', status: 'hot' }

    frames.push({
      t,
      load,
      down: [],
      hidden,
      badges,
      metrics: { db: dbLoad * 100, dbReads: perNode + sessionReads, lost },
    })

    if (k % 2 === 0) {
      const web = ['w1', 'w2', 'w3'][(k / 2) % webs]
      const front = ['users', 'lb', web]
      const hot = dbLoad > 1
      if (sessions === 'local' && (k / 2) % webs !== 0) {
        events.push({ t, path: [...front, 'lb', 'users'], kind: 'err', dur: 1.6 })
      } else {
        if (store) events.push({ t, path: [web, 'cache', web], kind: 'hs', dur: 0.6 })
        if (sessions === 'db') events.push({ t, path: [web, 'db', web], kind: hot ? 'err' : 'hs', dur: 0.8 })
        const hit = cache && k % 10 !== 0
        const target = hit ? 'cache' : replicas && k % 6 !== 0 ? (k % 4 === 0 ? 'r1' : 'r2') : 'db'
        const targetHot = target === 'db' ? hot : target === 'cache' ? false : replicaLoad > 1
        events.push({
          t: t + 0.2,
          path: [...front, target, web, 'lb', 'users'],
          kind: hit ? 'hit' : targetHot ? 'err' : 'req',
          dur: 2.2,
        })
      }
    }
    if (cdn && k % 3 === 1) events.push({ t, path: ['users', 'cdn', 'users'], kind: 'hit', dur: 1 })
    k++
  }

  const checks = [
    {
      label: 'La base tient le pic (≤ 100 %)',
      ok: maxDb <= 1,
      detail: maxDb <= 1 ? `pic à ${Math.round(maxDb * 100)} %` : `pic à ${Math.round(maxDb * 100)} % : les pages expirent`,
    },
    {
      label: 'Aucune session perdue',
      ok: maxLost === 0,
      detail: maxLost ? `jusqu’à ${Math.round(maxLost)} % des requêtes arrivent sur un serveur qui ne connaît pas la session` : 'chaque serveur web retrouve la session au même endroit',
    },
  ]
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: growthInsight(sessions, reads, pass) }
}

function growthInsight(sessions: string, reads: string, pass: boolean) {
  if (pass)
    return 'Ça tient ! Le cache sert 90 % des lectures en mémoire : la base primaire ne voit plus que 2 000 lectures/s au pic. Et comme les sessions vivent dans un cache partagé, les serveurs web sont stateless : le load balancer peut envoyer chaque requête n’importe où, et l’autoscaling peut ajouter ou retirer un serveur sans déconnecter personne.'
  if (sessions === 'local')
    return 'Les sessions vivent dans la mémoire de chaque serveur web. Le load balancer envoie la requête suivante sur un autre serveur, qui ne connaît pas l’utilisateur : il est déconnecté. Et quand l’autoscaling retire un serveur après le pic, ses sessions disparaissent avec lui. Sors l’état des serveurs : ils doivent être stateless.'
  if (sessions === 'db')
    return 'Ranger les sessions dans une base centrale est une option valable en général. Mais ici, chaque requête lit sa session : 10 000 lectures/s de plus sur la base primaire, qui est justement le goulot. Un cache partagé en mémoire (Redis, Memcached) les sert sans la toucher.'
  if (reads === 'cdn')
    return 'Un CDN sert les fichiers statiques (images, CSS, JS) près des utilisateurs. Mais les lectures qui saturent la base sont du contenu dynamique, lu en SQL : elles passent toujours par les serveurs web et la base. Le CDN ne leur enlève rien.'
  if (reads === 'bigger')
    return 'Une base 2× plus grosse lit 8 000 lectures/s : pour 20 000 au pic, il en faudrait une 5× plus grosse, qui coûterait très cher, et resterait un single point of failure (point de panne unique). Le contenu populaire est toujours le même : garde-le en mémoire.'
  if (reads === 'replicas')
    return 'Deux read replicas plus la base primaire : 3 × 4 000 = 12 000 lectures/s, pour 20 000 au pic. Il faudrait cinq bases en tout, et chaque replica rejoue toutes les écritures de la primaire. Ici, 90 % des lectures portent sur le même contenu populaire : un cache les sert en mémoire.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

export const growthNodes: IsoNode[] = [
  { id: 'users', shape: 'laptop', at: [-12, 0] },
  { id: 'cdn', shape: 'block', at: [-12, -6], icon: Globe, title: 'CDN', size: 1, height: 0.9 },
  { id: 'lb', shape: 'block', at: [-6, 0], icon: Split, title: 'Load balancer (répartiteur)', size: 1, height: 1 },
  { id: 'w1', shape: 'block', at: [0, -3.5], icon: Server, title: 'Web 1' },
  { id: 'w2', shape: 'block', at: [0, 0], icon: Server, title: 'Web 2' },
  { id: 'w3', shape: 'block', at: [0, 3.5], icon: Server, title: 'Web 3', subtitle: 'autoscaling' },
  { id: 'cache', shape: 'block', at: [7, -7], icon: Zap, title: 'Cache', subtitle: 'Redis', size: 1, height: 1 },
  { id: 'db', shape: 'cylinder', at: [7, 0], icon: Database, title: 'Primary DB (base primaire)', subtitle: 'MySQL' },
  { id: 'r1', shape: 'cylinder', at: [7, 6], icon: Database, title: 'Read replica 1', size: 1 },
  { id: 'r2', shape: 'cylinder', at: [12, 6], icon: Database, title: 'Read replica 2', size: 1 },
]

const edges = (config: SimConfig): IsoEdge[] => {
  const sessions = config.settings.sessions ?? 'local'
  const reads = config.settings.reads ?? 'bigger'
  const out: IsoEdge[] = [
    { id: 'e-users-lb', from: 'users', to: 'lb', arrow: 'both' },
    { id: 'e-lb-w1', from: 'lb', to: 'w1', via: [[-3, 0], [-3, -3.5]], arrow: 'both' },
    { id: 'e-lb-w2', from: 'lb', to: 'w2', arrow: 'both' },
    { id: 'e-lb-w3', from: 'lb', to: 'w3', via: [[-3, 0], [-3, 3.5]], arrow: 'both' },
    { id: 'e-w1-db', from: 'w1', to: 'db', via: [[3.5, -3.5], [3.5, 0]], arrow: 'both' },
    { id: 'e-w2-db', from: 'w2', to: 'db', arrow: 'both' },
    { id: 'e-w3-db', from: 'w3', to: 'db', via: [[3.5, 3.5], [3.5, 0]], arrow: 'both' },
  ]
  // Chaque serveur web rejoint le cache et les replicas par le même couloir (x = 3,5), comme la base.
  const Y: Record<string, number> = { w1: -3.5, w2: 0, w3: 3.5 }
  const webs = ['w1', 'w2', 'w3']
  if (reads === 'cache' || sessions === 'store')
    out.push(...webs.map((w) => ({ id: `e-${w}-cache`, from: w, to: 'cache', via: [[3.5, Y[w]], [3.5, -7]] as [number, number][], arrow: 'both' as const })))
  if (reads === 'replicas')
    out.push(
      { id: 'e-db-r1', from: 'db', to: 'r1', style: 'dashed' },
      { id: 'e-db-r2', from: 'db', to: 'r2', via: [[12, 0]], style: 'dashed' },
      ...webs.map((w) => ({ id: `e-${w}-r1`, from: w, to: 'r1', via: [[3.5, Y[w]], [3.5, 6]] as [number, number][], arrow: 'both' as const })),
      ...webs.map((w) => ({ id: `e-${w}-r2`, from: w, to: 'r2', via: [[3.5, Y[w]], [3.5, 9], [12, 9]] as [number, number][], arrow: 'both' as const })),
    )
  if (reads === 'cdn') out.push({ id: 'e-users-cdn', from: 'users', to: 'cdn', arrow: 'both' })
  return out
}

export const growth: SandboxScenario = {
  id: 'scale-to-million',
  title: 'Construis-le : passer le pic',
  situation: [
    'Ton application a déjà un **load balancer** (répartiteur de charge), deux serveurs web et une base MySQL. Un groupe d’**autoscaling** (mise à l’échelle automatique) ajoute un troisième serveur web pendant le pic, et le retire ensuite.',
    'Dans l’exercice, on suppose qu’au pic arrivent **10 000 requêtes/s**, qui lisent **20 000 fois/s** du contenu en base. La base lit **4 000 lectures/s**. Le contenu est très inégal : **90 %** des lectures portent sur le même contenu populaire. Et chaque requête lit la **session** de l’utilisateur.',
    'Choisis où ranger les sessions et quoi ajouter face aux lectures qui saturent la base.',
  ],
  goal: 'La base tient le pic, et personne n’est déconnecté.',
  fixedNodes: growthNodes,
  labels: [{ id: 'l-users', node: 'users', text: '10 000 req/s au pic', icon: Laptop, dy: 80 }],
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'sessions',
      label: 'Où ranger les sessions des utilisateurs',
      default: 'local',
      options: [
        { value: 'local', label: 'Dans la mémoire de chaque serveur web' },
        { value: 'db', label: 'Dans la base MySQL' },
        { value: 'store', label: 'Dans un cache partagé (Redis)', hint: 'Les serveurs web deviennent stateless (sans état).' },
      ],
    },
    {
      id: 'reads',
      label: 'Face aux lectures qui saturent la base',
      default: 'bigger',
      options: [
        { value: 'bigger', label: 'Une base 2× plus grosse', hint: 'Scale up (montée en charge verticale).' },
        { value: 'replicas', label: 'Deux read replicas', hint: 'Read replicas (réplicas en lecture) : des copies de la base, en lecture seule.' },
        { value: 'cdn', label: 'Un CDN', hint: 'Des serveurs proches des utilisateurs.' },
        { value: 'cache', label: 'Un cache en mémoire devant la base', hint: 'Pour le contenu lu le plus souvent.' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'db', label: 'Charge base', unit: '%', danger: (v) => v > 100 },
    { key: 'dbReads', label: 'Lectures base', unit: '/s' },
    { key: 'lost', label: 'Sessions perdues', unit: '%', danger: (v) => v > 0 },
  ],
  simulate: simulateGrowth,
  speed: 1,
  hints: [
    'Le load balancer envoie chaque requête à n’importe quel serveur web. Où celui-ci peut-il retrouver la session ?',
    'Les lectures qui saturent la base sont-elles des fichiers statiques ou du contenu lu en SQL ? Et ce contenu est-il varié ?',
  ],
}

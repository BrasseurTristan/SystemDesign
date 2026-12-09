// API du labo Blueprint : une petite API HTTP avec PostgreSQL et Redis,
// réglable par variables d'environnement pour reproduire les notions du cours.
import http from 'node:http'
import os from 'node:os'
import { randomUUID } from 'node:crypto'
import pg from 'pg'
import { createClient } from 'redis'

const env = (k, d) => process.env[k] ?? d
const CONFIG = {
  cacheMode: env('CACHE_MODE', 'none'), // none | aside
  cacheTtl: Number(env('CACHE_TTL', '30')), // secondes
  rateLimit: Number(env('RATE_LIMIT', '0')), // jetons par seconde et par client ; 0 = désactivé
  rateBurst: Number(env('RATE_BURST', '10')), // taille du seau
  poolMax: Number(env('DB_POOL_MAX', '10')), // connexions PostgreSQL par instance
}
const INSTANCE = os.hostname()

const db = new pg.Pool({
  host: env('PGHOST', 'db'),
  user: env('PGUSER', 'lab'),
  password: env('PGPASSWORD', 'lab'),
  database: env('PGDATABASE', 'lab'),
  max: CONFIG.poolMax,
  connectionTimeoutMillis: 5000,
})
// Une connexion inactive qui casse (base arrêtée) ne doit pas faire tomber l'API.
db.on('error', (e) => log({ level: 'error', msg: 'postgres', error: e.message }))
const redis = createClient({ url: env('REDIS_URL', 'redis://cache:6379') })
redis.on('error', (e) => log({ level: 'error', msg: 'redis', error: e.message }))
await redis.connect()

/* ---------- Métriques (format texte Prometheus) ---------- */
const counts = new Map() // `${route} ${status}` -> nombre
const BUCKETS = [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5]
const hist = new Map() // route -> { buckets, sum, count }
function observe(route, status, seconds) {
  const k = `${route} ${status}`
  counts.set(k, (counts.get(k) ?? 0) + 1)
  const h = hist.get(route) ?? { buckets: BUCKETS.map(() => 0), sum: 0, count: 0 }
  BUCKETS.forEach((b, i) => { if (seconds <= b) h.buckets[i]++ })
  h.sum += seconds
  h.count++
  hist.set(route, h)
}
function metricsText() {
  const lines = ['# TYPE http_requests_total counter']
  for (const [k, v] of counts) {
    const [route, status] = k.split(' ')
    lines.push(`http_requests_total{route="${route}",status="${status}"} ${v}`)
  }
  lines.push('# TYPE http_request_duration_seconds histogram')
  for (const [route, h] of hist) {
    BUCKETS.forEach((b, i) => lines.push(`http_request_duration_seconds_bucket{route="${route}",le="${b}"} ${h.buckets[i]}`))
    lines.push(`http_request_duration_seconds_bucket{route="${route}",le="+Inf"} ${h.count}`)
    lines.push(`http_request_duration_seconds_sum{route="${route}"} ${h.sum}`)
    lines.push(`http_request_duration_seconds_count{route="${route}"} ${h.count}`)
  }
  lines.push('# TYPE db_pool_waiting gauge', `db_pool_waiting ${db.waitingCount}`)
  lines.push('# TYPE db_pool_total gauge', `db_pool_total ${db.totalCount}`)
  return lines.join('\n') + '\n'
}

/* ---------- Outils ---------- */
function log(o) {
  console.log(JSON.stringify({ time: new Date().toISOString(), instance: INSTANCE, ...o }))
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
async function readBody(req) {
  let raw = ''
  for await (const chunk of req) raw += chunk
  if (!raw) return {}
  try { return JSON.parse(raw) } catch { return {} }
}

// Token bucket dans Redis : un script Lua, exécuté de façon atomique.
const TOKEN_BUCKET = `
local tokens = tonumber(redis.call('HGET', KEYS[1], 'tokens') or ARGV[2])
local last = tonumber(redis.call('HGET', KEYS[1], 'last') or ARGV[3])
local now = tonumber(ARGV[3])
tokens = math.min(tonumber(ARGV[2]), tokens + (now - last) / 1000 * tonumber(ARGV[1]))
local allowed = 0
if tokens >= 1 then tokens = tokens - 1; allowed = 1 end
redis.call('HSET', KEYS[1], 'tokens', tokens, 'last', now)
redis.call('PEXPIRE', KEYS[1], 60000)
return allowed`
async function allowRequest(client) {
  if (!CONFIG.rateLimit) return true
  const ok = await redis.eval(TOKEN_BUCKET, {
    keys: [`rl:${client}`],
    arguments: [String(CONFIG.rateLimit), String(CONFIG.rateBurst), String(Date.now())],
  })
  return ok === 1
}

/* ---------- Routes ---------- */
const routes = [
  ['GET', /^\/health$/, async () => [200, { ok: true, instance: INSTANCE }]],
  ['GET', /^\/whoami$/, async () => [200, { instance: INSTANCE }]],
  ['GET', /^\/config$/, async () => [200, { instance: INSTANCE, ...CONFIG }]],

  // Lecture d'un produit, avec cache-aside si CACHE_MODE=aside.
  ['GET', /^\/items\/(\d+)$/, async (req, res, [id]) => {
    if (CONFIG.cacheMode === 'aside') {
      const hit = await redis.get(`item:${id}`)
      if (hit) { res.setHeader('X-Cache', 'HIT'); return [200, JSON.parse(hit)] }
      res.setHeader('X-Cache', 'MISS')
    }
    const { rows } = await db.query('SELECT id, name, price FROM items WHERE id = $1', [id])
    if (!rows[0]) return [404, { error: 'introuvable' }]
    if (CONFIG.cacheMode === 'aside') await redis.set(`item:${id}`, JSON.stringify(rows[0]), { EX: CONFIG.cacheTtl })
    return [200, rows[0]]
  }],

  // Écriture : met à jour la base puis invalide le cache.
  ['PUT', /^\/items\/(\d+)$/, async (req, res, [id]) => {
    const { price } = await readBody(req)
    if (!Number.isInteger(price)) return [400, { error: 'price doit être un entier (en centimes)' }]
    const { rows } = await db.query('UPDATE items SET price = $2 WHERE id = $1 RETURNING id, name, price', [id, price])
    if (!rows[0]) return [404, { error: 'introuvable' }]
    if (CONFIG.cacheMode === 'aside') await redis.del(`item:${id}`)
    return [200, rows[0]]
  }],

  // Latence artificielle côté application, ex. /slow?ms=300.
  ['GET', /^\/slow$/, async (req, res, _m, url) => {
    const ms = Math.min(Number(url.searchParams.get('ms') ?? 200), 30000)
    await sleep(ms)
    return [200, { slept: ms }]
  }],

  // Requête lente côté base : occupe une connexion du pool, ex. /db-slow?ms=500.
  ['GET', /^\/db-slow$/, async (req, res, _m, url) => {
    const ms = Math.min(Number(url.searchParams.get('ms') ?? 500), 30000)
    await db.query('SELECT pg_sleep($1)', [ms / 1000])
    return [200, { slept: ms, poolWaiting: db.waitingCount }]
  }],

  // Paiement : avec l'en-tête Idempotency-Key, un deuxième envoi renvoie le même paiement.
  ['POST', /^\/payments$/, async (req) => {
    const { amount = 1000 } = await readBody(req)
    const key = req.headers['idempotency-key'] ?? null
    if (key) {
      const ins = await db.query(
        'INSERT INTO payments (idempotency_key, amount) VALUES ($1, $2) ON CONFLICT (idempotency_key) DO NOTHING RETURNING id, amount',
        [key, amount],
      )
      if (ins.rows[0]) return [201, { ...ins.rows[0], replayed: false }]
      const { rows } = await db.query('SELECT id, amount FROM payments WHERE idempotency_key = $1', [key])
      return [200, { ...rows[0], replayed: true }]
    }
    const { rows } = await db.query('INSERT INTO payments (amount) VALUES ($1) RETURNING id, amount', [amount])
    return [201, rows[0]]
  }],
  ['GET', /^\/payments\/count$/, async () => {
    const { rows } = await db.query('SELECT count(*)::int AS payments FROM payments')
    return [200, rows[0]]
  }],

  // Réserver une place. mode=naive : lire puis écrire (race condition).
  // mode=conditional : un seul UPDATE … WHERE status = 'free'.
  ['POST', /^\/seats\/(\d+)\/hold$/, async (req, res, [id], url) => {
    const user = (await readBody(req)).user ?? randomUUID().slice(0, 8)
    const mode = url.searchParams.get('mode') ?? 'naive'
    let ok
    if (mode === 'conditional') {
      const r = await db.query("UPDATE seats SET status = 'held', held_by = $2 WHERE id = $1 AND status = 'free'", [id, user])
      ok = r.rowCount === 1
    } else {
      const { rows } = await db.query('SELECT status FROM seats WHERE id = $1', [id])
      ok = rows[0]?.status === 'free'
      if (ok) {
        await sleep(20) // le temps de vérifier autre chose : la fenêtre de la race condition
        await db.query("UPDATE seats SET status = 'held', held_by = $2 WHERE id = $1", [id, user])
      }
    }
    if (!ok) return [409, { error: 'place déjà prise' }]
    await db.query('INSERT INTO seat_holds (seat_id, user_id) VALUES ($1, $2)', [id, user])
    return [200, { seat: Number(id), user }]
  }],
  ['GET', /^\/seats\/stats$/, async () => {
    const { rows } = await db.query(
      'SELECT count(*)::int AS holds, count(DISTINCT seat_id)::int AS seats, (count(*) - count(DISTINCT seat_id))::int AS oversold FROM seat_holds',
    )
    return [200, rows[0]]
  }],
  ['POST', /^\/seats\/reset$/, async () => {
    await db.query("UPDATE seats SET status = 'free', held_by = NULL")
    await db.query('TRUNCATE seat_holds')
    return [200, { reset: true }]
  }],
]

const server = http.createServer(async (req, res) => {
  const start = process.hrtime.bigint()
  const url = new URL(req.url, 'http://lab')
  const requestId = req.headers['x-request-id'] ?? randomUUID()
  res.setHeader('X-Instance', INSTANCE)
  res.setHeader('X-Request-Id', requestId)
  let route = 'unknown'
  let status = 500
  let body
  try {
    if (url.pathname === '/metrics') {
      res.writeHead(200, { 'Content-Type': 'text/plain; version=0.0.4' })
      return res.end(metricsText())
    }
    const client = req.headers['x-client-id'] ?? req.headers['x-forwarded-for'] ?? req.socket.remoteAddress
    const found = routes.find(([m, re]) => m === req.method && re.test(url.pathname))
    if (!found) [status, body] = [404, { error: 'route inconnue' }]
    else {
      route = found[1].source.replace(/[\\^$]/g, '').replace('(d+)', ':id')
      if (!url.pathname.startsWith('/health') && !(await allowRequest(client))) {
        res.setHeader('Retry-After', '1')
        ;[status, body] = [429, { error: 'trop de requêtes' }]
      } else [status, body] = await found[2](req, res, url.pathname.match(found[1]).slice(1), url)
    }
  } catch (e) {
    ;[status, body] = [500, { error: e.message }]
  }
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' })
  res.end(JSON.stringify(body))
  const seconds = Number(process.hrtime.bigint() - start) / 1e9
  observe(route, status, seconds)
  log({ level: status >= 500 ? 'error' : 'info', request_id: requestId, method: req.method, path: url.pathname, status, ms: Math.round(seconds * 1000) })
})

server.listen(3000, () => log({ level: 'info', msg: 'API prête', config: CONFIG }))
// Arrêt propre : finir les requêtes en cours avant de quitter (docker stop envoie SIGTERM).
process.on('SIGTERM', () => {
  log({ level: 'info', msg: 'arrêt demandé, fin des requêtes en cours' })
  server.close(async () => { await db.end(); await redis.quit(); process.exit(0) })
})

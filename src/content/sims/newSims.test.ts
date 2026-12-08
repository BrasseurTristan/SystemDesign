import { describe, expect, it } from 'vitest'
import { simulateCdn } from './cdnWorld'
import { simulateAutoscale } from './autoscale'

const edges = (...ids: string[]) => Object.fromEntries(ids.map((id) => [`edge-${id}`, 'edge']))

describe('cdnWorld', () => {
  it('passe avec edges eu, as, oc et pages 1 min', () => {
    const r = simulateCdn({ placed: edges('eu', 'as', 'oc'), settings: { policy: 'pages' } })
    expect(r.checks).toEqual(r.checks.map((c) => ({ ...c, ok: true })))
  })
  it('échoue sans edge', () => {
    expect(simulateCdn({ placed: {}, settings: { policy: 'pages' } }).pass).toBe(false)
  })
  it('échoue en cachant tout 1 jour', () => {
    expect(simulateCdn({ placed: edges('eu', 'as', 'oc'), settings: { policy: 'all' } }).pass).toBe(false)
  })
  it('échoue avec seulement les statiques', () => {
    expect(simulateCdn({ placed: edges('eu', 'as', 'oc'), settings: { policy: 'static' } }).pass).toBe(false)
  })
  it('échoue sans edge en Océanie', () => {
    const r = simulateCdn({ placed: edges('eu', 'na', 'as'), settings: { policy: 'pages' } })
    expect(r.pass).toBe(false)
    expect(r.checks[0].ok).toBe(false)
  })
})

const as = (target: string, min: string, preheat: string) => simulateAutoscale({ placed: {}, settings: { target, min, preheat } })

describe('autoscale', () => {
  it('passe avec 70 %, min 2, montée programmée', () => {
    const r = as('70', '2', 'yes')
    expect(r.pass, JSON.stringify(r.checks)).toBe(true)
  })
  it('passe seulement avec cette combinaison', () => {
    for (const t of ['50', '70', '90']) for (const m of ['1', '2', '5']) for (const p of ['no', 'yes'])
      expect(as(t, m, p).pass, `${t} ${m} ${p}`).toBe(t === '70' && m === '2' && p === 'yes')
  })
  it('échoue sans montée programmée', () => {
    expect(as('70', '1', 'no').pass).toBe(false)
    expect(as('50', '1', 'no').pass).toBe(false)
  })
  it('échoue avec un minimum de 5', () => {
    expect(as('70', '5', 'yes').pass).toBe(false)
  })
  it('échoue avec une cible à 50 % (trop cher)', () => {
    expect(as('50', '1', 'yes').pass).toBe(false)
  })
})

import { simulateReplication } from './replicaLag'
import { simulateSharding } from './shardKey'

const reps = (n: number) => Object.fromEntries(['r1', 'r2', 'r3'].slice(0, n).map((r) => [r, 'replica']))

describe('replication', () => {
  it('passe avec 3 répliques, meneur après écriture, asynchrone', () => {
    expect(simulateReplication({ placed: reps(3), settings: { routing: 'sticky', mode: 'async' } }).pass).toBe(true)
  })
  it('échoue avec 2 répliques', () => {
    expect(simulateReplication({ placed: reps(2), settings: { routing: 'sticky', mode: 'async' } }).pass).toBe(false)
  })
  it('échoue en lisant toujours aux répliques', () => {
    expect(simulateReplication({ placed: reps(3), settings: { routing: 'replicas', mode: 'async' } }).pass).toBe(false)
  })
  it('échoue en synchrone', () => {
    expect(simulateReplication({ placed: reps(3), settings: { routing: 'replicas', mode: 'sync' } }).pass).toBe(false)
  })
  it('échoue en lisant au meneur ou sans réplique', () => {
    expect(simulateReplication({ placed: reps(3), settings: { routing: 'leader', mode: 'async' } }).pass).toBe(false)
    expect(simulateReplication({ placed: {}, settings: { routing: 'sticky', mode: 'async' } }).pass).toBe(false)
  })
})

const shards = (n: number) => Object.fromEntries(['s1', 's2', 's3', 's4'].slice(0, n).map((s) => [s, 'shard']))

describe('sharding', () => {
  it('passe avec 4 shards et hash(user_id)', () => {
    expect(simulateSharding({ placed: shards(4), settings: { key: 'user' } }).pass).toBe(true)
  })
  it('échoue avec 3 shards', () => {
    expect(simulateSharding({ placed: shards(3), settings: { key: 'user' } }).pass).toBe(false)
  })
  it('échoue avec les autres clés', () => {
    for (const key of ['date', 'country', 'msg']) expect(simulateSharding({ placed: shards(4), settings: { key } }).pass).toBe(false)
  })
})

import { simulateQueue } from './queueRush'
import { simulateRateLimit } from './rateLimit'
import { simulateCascade } from './cascade'

const workers = (n: number) => Object.fromEntries(['w1', 'w2', 'w3'].slice(0, n).map((w) => [w, 'worker']))

describe('files de messages', () => {
  it('passe avec file, 3 workers, acquittement après envoi', () => {
    expect(simulateQueue({ placed: { queue: 'queue', ...workers(3) }, settings: { ack: 'after' } }).pass).toBe(true)
  })
  it('échoue sans file, avec 2 workers ou en acquittant tout de suite', () => {
    expect(simulateQueue({ placed: workers(3), settings: { ack: 'after' } }).pass).toBe(false)
    expect(simulateQueue({ placed: { queue: 'queue', ...workers(2) }, settings: { ack: 'after' } }).pass).toBe(false)
    expect(simulateQueue({ placed: { queue: 'queue', ...workers(3) }, settings: { ack: 'auto' } }).pass).toBe(false)
  })
})

describe('limitation de débit', () => {
  it('passe seulement avec un seau à jetons par client', () => {
    expect(simulateRateLimit({ placed: { gate: 'limiter' }, settings: { algo: 'bucket' } }).pass).toBe(true)
    for (const algo of ['global', 'window']) expect(simulateRateLimit({ placed: { gate: 'limiter' }, settings: { algo } }).pass).toBe(false)
    expect(simulateRateLimit({ placed: {}, settings: { algo: 'bucket' } }).pass).toBe(false)
  })
})

describe('timeouts et disjoncteurs', () => {
  it('passe seulement avec 500 ms, disjoncteur et secours', () => {
    for (const timeout of ['none', '30s', '500ms'])
      for (const breaker of ['off', 'on'])
        for (const fallback of ['none', 'popular']) {
          const ok = timeout === '500ms' && breaker === 'on' && fallback === 'popular'
          expect(simulateCascade({ placed: {}, settings: { timeout, breaker, fallback } }).pass, `${timeout} ${breaker} ${fallback}`).toBe(ok)
        }
  })
})

import { simulateShortener } from './shortener'
import { simulateFeed } from './feedFanout'
import { simulateChat } from './chatRouting'

describe('raccourcisseur', () => {
  it('passe seulement avec cache, plages et 302', () => {
    for (const cache of [false, true])
      for (const gen of ['hash', 'counter', 'ranges'])
        for (const redirect of ['301', '302']) {
          const ok = cache && gen === 'ranges' && redirect === '302'
          const r = simulateShortener({ placed: cache ? { cache: 'cache' } : {}, settings: { gen, redirect } })
          expect(r.pass, `${cache} ${gen} ${redirect}`).toBe(ok)
        }
  })
})

describe('fil d’actualité', () => {
  it('passe seulement avec les fils en cache et la stratégie hybride', () => {
    for (const cache of [false, true])
      for (const strategy of ['read', 'write', 'hybrid']) {
        const r = simulateFeed({ placed: cache ? { timelines: 'timelines' } : {}, settings: { strategy } })
        expect(r.pass, `${cache} ${strategy}`).toBe(cache && strategy === 'hybrid')
      }
  })
})

const gateways = (n: number) => Object.fromEntries(['g1', 'g2', 'g3', 'g4'].slice(0, n).map((g) => [g, 'gateway']))

describe('messagerie', () => {
  it('passe seulement avec 4 serveurs, WebSocket et registre', () => {
    for (const n of [1, 2, 3, 4])
      for (const transport of ['polling', 'ws'])
        for (const routing of ['local', 'broadcast', 'registry']) {
          const r = simulateChat({ placed: gateways(n), settings: { transport, routing } })
          expect(r.pass, `${n} ${transport} ${routing}`).toBe(n === 4 && transport === 'ws' && routing === 'registry')
        }
  })
})

import { simulateDbChoice } from './dbChoice'
import { simulateIndex } from './indexTuning'
import { simulatePartition } from './partition'

describe('choix de base', () => {
  it('passe seulement avec la bonne famille pour chaque besoin', () => {
    const good = { payments: 'sql', sessions: 'kv', catalog: 'doc', events: 'wide' }
    expect(simulateDbChoice({ placed: {}, settings: good }).pass).toBe(true)
    for (const [id, v] of Object.entries(good))
      for (const other of ['sql', 'kv', 'doc', 'wide'].filter((o) => o !== v))
        expect(simulateDbChoice({ placed: {}, settings: { ...good, [id]: other } }).pass, `${id}=${other}`).toBe(false)
  })
})

describe('index', () => {
  it('passe seulement avec (customer_id, created_at) sans index superflus', () => {
    for (const idx of ['none', 'customer', 'customer_date', 'date_customer'])
      for (const extra of ['none', 'all'])
        expect(simulateIndex({ placed: {}, settings: { idx, extra } }).pass, `${idx} ${extra}`).toBe(idx === 'customer_date' && extra === 'none')
  })
})

describe('coupure réseau', () => {
  it('passe seulement avec panier AP fusionné par union et stock CP', () => {
    for (const cart of ['cp', 'ap'])
      for (const merge of ['lww', 'union'])
        for (const stock of ['cp', 'ap'])
          expect(simulatePartition({ placed: {}, settings: { cart, merge, stock } }).pass, `${cart} ${merge} ${stock}`).toBe(
            cart === 'ap' && merge === 'union' && stock === 'cp',
          )
  })
})

import { simulateIncident } from './incident'
import { simulateDeploy } from './deploy'
import { simulateSlo } from './sloBudget'

describe('incident', () => {
  it('passe seulement avec p99, alerte sur le symptôme et traces échantillonnées', () => {
    for (const metric of ['avg', 'p99'])
      for (const alert of ['cpu', 'symptom'])
        for (const trace of ['off', 'full', 'tail'])
          expect(simulateIncident({ placed: {}, settings: { metric, alert, trace } }).pass, `${metric} ${alert} ${trace}`).toBe(
            metric === 'p99' && alert === 'symptom' && trace === 'tail',
          )
  })
})

describe('déploiement', () => {
  it('passe seulement avec canari, retour automatique et migration en deux temps', () => {
    for (const strategy of ['bigbang', 'bluegreen', 'canary'])
      for (const rollback of ['manual', 'auto'])
        for (const migration of ['breaking', 'expand'])
          expect(simulateDeploy({ placed: {}, settings: { strategy, rollback, migration } }).pass, `${strategy} ${rollback} ${migration}`).toBe(
            strategy === 'canary' && rollback === 'auto' && migration === 'expand',
          )
  })
})

describe('SLO', () => {
  it('passe seulement avec 99,9 %, vraies requêtes et burn rate', () => {
    for (const slo of ['99', '99.9', '99.99', '99.999'])
      for (const sli of ['ping', 'requests'])
        for (const alert of ['each', 'static', 'burn'])
          expect(simulateSlo({ placed: {}, settings: { slo, sli, alert } }).pass, `${slo} ${sli} ${alert}`).toBe(
            slo === '99.9' && sli === 'requests' && alert === 'burn',
          )
  })
  it('le budget de 99,9 % suffit pour le mois', () => {
    const r = simulateSlo({ placed: {}, settings: { slo: '99.9', sli: 'requests', alert: 'burn' } })
    expect(r.frames.at(-1)!.metrics.budget).toBeGreaterThan(0)
  })
})

import { simulateHashRing } from './hashRing'
import { simulateElection } from './election'
import { simulateSaga } from './saga'

describe('hachage cohérent', () => {
  it('passe seulement avec l’anneau et 200 nœuds virtuels', () => {
    for (const method of ['modulo', 'ring'])
      for (const vnodes of ['1', '200'])
        expect(simulateHashRing({ placed: {}, settings: { method, vnodes } }).pass, `${method} ${vnodes}`).toBe(method === 'ring' && vnodes === '200')
  })
})

describe('élection', () => {
  it('passe seulement avec 5 nœuds, majorité et élection automatique', () => {
    for (const n of ['2', '3', '5'])
      for (const quorum of ['one', 'majority', 'all'])
        for (const election of ['manual', 'auto'])
          expect(simulateElection({ placed: {}, settings: { n, quorum, election } }).pass, `${n} ${quorum} ${election}`).toBe(
            n === '5' && quorum === 'majority' && election === 'auto',
          )
  })
  it('un quorum d’un nœud produit deux meneurs pendant la coupure', () => {
    const r = simulateElection({ placed: {}, settings: { n: '5', quorum: 'one', election: 'auto' } })
    expect(r.frames.some((f) => f.metrics.leaders > 1)).toBe(true)
  })
})

describe('saga', () => {
  it('passe seulement avec saga, compensations et idempotence', () => {
    for (const approach of ['2pc', 'saga'])
      for (const comp of ['none', 'refund'])
        for (const idem of ['none', 'key'])
          expect(simulateSaga({ placed: {}, settings: { approach, comp, idem } }).pass, `${approach} ${comp} ${idem}`).toBe(
            approach === 'saga' && comp === 'refund' && idem === 'key',
          )
  })
})

import { simulateSplit } from './splitMonolith'
import { simulateGateway } from './gateway'
import { simulateCqrs } from './cqrsSim'

describe('découpage', () => {
  it('passe seulement avec des services par domaine, une base chacun et des événements', () => {
    for (const archi of ['monolith', 'modular', 'fine', 'domain'])
      for (const db of ['shared', 'own'])
        for (const comm of ['sync', 'async'])
          expect(simulateSplit({ placed: {}, settings: { archi, db, comm } }).pass, `${archi} ${db} ${comm}`).toBe(
            archi === 'domain' && db === 'own' && comm === 'async',
          )
  })
})

describe('passerelle', () => {
  it('passe seulement avec BFF, jetons à la passerelle et annuaire', () => {
    for (const entry of ['direct', 'gateway', 'bff'])
      for (const auth of ['each', 'gateway'])
        for (const discovery of ['static', 'registry'])
          expect(simulateGateway({ placed: {}, settings: { entry, auth, discovery } }).pass, `${entry} ${auth} ${discovery}`).toBe(
            entry === 'bff' && auth === 'gateway' && discovery === 'registry',
          )
  })
})

describe('CQRS', () => {
  it('passe seulement avec CQRS, événements et projections asynchrones', () => {
    for (const model of ['crud', 'cqrs'])
      for (const storage of ['state', 'events'])
        for (const update of ['sync', 'async'])
          expect(simulateCqrs({ placed: {}, settings: { model, storage, update } }).pass, `${model} ${storage} ${update}`).toBe(
            model === 'cqrs' && storage === 'events' && update === 'async',
          )
  })
})

import { simulateSearch } from './searchSim'
import { simulateGeo } from './geoSim'
import { simulateCounters } from './countersSim'

describe('recherche', () => {
  it('passe seulement avec un moteur dédié, mots normalisés et CDC', () => {
    for (const method of ['like', 'dbfts', 'engine'])
      for (const analyzer of ['exact', 'normalized'])
        for (const sync of ['dual', 'cdc'])
          expect(simulateSearch({ placed: {}, settings: { method, analyzer, sync } }).pass, `${method} ${analyzer} ${sync}`).toBe(
            method === 'engine' && analyzer === 'normalized' && sync === 'cdc',
          )
  })
})

describe('proximité', () => {
  it('passe seulement avec geohash 6 et les cellules voisines', () => {
    for (const index of ['bbox', 'geohash'])
      for (const precision of ['4', '6', '8'])
        for (const border of ['own', 'neighbors'])
          expect(simulateGeo({ placed: {}, settings: { index, precision, border } }).pass, `${index} ${precision} ${border}`).toBe(
            index === 'geohash' && precision === '6' && border === 'neighbors',
          )
  })
})

describe('compteurs', () => {
  it('passe seulement avec lots, HyperLogLog et ensemble trié', () => {
    for (const views of ['row', 'batch'])
      for (const unique of ['set', 'hll'])
        for (const top of ['sql', 'zset'])
          expect(simulateCounters({ placed: {}, settings: { views, unique, top } }).pass, `${views} ${unique} ${top}`).toBe(
            views === 'batch' && unique === 'hll' && top === 'zset',
          )
  })
})

import { simulateTokens } from './tokensSim'
import { simulateOauth } from './oauthSim'
import { simulateSecrets } from './secretsSim'

describe('jetons', () => {
  it('passe seulement avec JWT court et cookie HttpOnly', () => {
    for (const kind of ['session', 'jwt'])
      for (const life of ['long', 'short'])
        for (const client of ['storage', 'cookie'])
          expect(simulateTokens({ placed: {}, settings: { kind, life, client } }).pass, `${kind} ${life} ${client}`).toBe(
            kind === 'jwt' && life === 'short' && client === 'cookie',
          )
  })
})

describe('OAuth', () => {
  it('passe seulement avec code + PKCE et photos.read', () => {
    for (const flow of ['password', 'implicit', 'code', 'pkce'])
      for (const scope of ['full', 'read'])
        expect(simulateOauth({ placed: {}, settings: { flow, scope } }).pass, `${flow} ${scope}`).toBe(flow === 'pkce' && scope === 'read')
  })
})

describe('secrets', () => {
  it('passe seulement avec Argon2, coffre et chiffrement par enveloppe', () => {
    for (const pw of ['plain', 'sha', 'argon'])
      for (const secrets of ['repo', 'vault'])
        for (const atRest of ['none', 'same', 'kms'])
          expect(simulateSecrets({ placed: {}, settings: { pw, secrets, atRest } }).pass, `${pw} ${secrets} ${atRest}`).toBe(
            pw === 'argon' && secrets === 'vault' && atRest === 'kms',
          )
  })
})

import { simulateUpload } from './uploadSim'
import { simulateTranscode } from './transcodeSim'
import { simulateStream } from './streamSim'

describe('stockage objet', () => {
  it('passe seulement avec URL présignée, envoi en morceaux et codage à effacement', () => {
    for (const path of ['proxy', 'presigned'])
      for (const upload of ['single', 'multipart'])
        for (const durability of ['single', 'replica3', 'erasure'])
          expect(simulateUpload({ placed: {}, settings: { path, upload, durability } }).pass, `${path} ${upload} ${durability}`).toBe(
            path === 'presigned' && upload === 'multipart' && durability === 'erasure',
          )
  })
})

describe('transcodage', () => {
  it('passe seulement en arrière-plan, par segments, avec des machines à la demande', () => {
    for (const mode of ['sync', 'async'])
      for (const split of ['whole', 'segments'])
        for (const scale of ['fixed', 'auto'])
          expect(simulateTranscode({ placed: {}, settings: { mode, split, scale } }).pass, `${mode} ${split} ${scale}`).toBe(
            mode === 'async' && split === 'segments' && scale === 'auto',
          )
  })
})

describe('diffusion vidéo', () => {
  it('passe seulement avec HLS, qualités adaptatives et CDN', () => {
    for (const format of ['mp4', 'hls'])
      for (const ladder of ['single', 'abr'])
        for (const delivery of ['origin', 'cdn'])
          expect(simulateStream({ placed: {}, settings: { format, ladder, delivery } }).pass, `${format} ${ladder} ${delivery}`).toBe(
            format === 'hls' && ladder === 'abr' && delivery === 'cdn',
          )
  })
})

import { simulateLog } from './logSim'
import { simulateBatch } from './batchSim'
import { simulateFlow } from './flowSim'

describe('journal', () => {
  it('passe seulement avec 12 partitions, clé de commande et position après traitement', () => {
    for (const partitions of ['1', '12'])
      for (const key of ['random', 'order'])
        for (const commit of ['before', 'after'])
          expect(simulateLog({ placed: {}, settings: { partitions, key, commit } }).pass, `${partitions} ${key} ${commit}`).toBe(
            partitions === '12' && key === 'order' && commit === 'after',
          )
  })
})

describe('batch', () => {
  it('passe seulement avec le lac, un cluster et Parquet', () => {
    for (const source of ['prod', 'lake'])
      for (const engine of ['single', 'cluster'])
        for (const format of ['json', 'parquet'])
          expect(simulateBatch({ placed: {}, settings: { source, engine, format } }).pass, `${source} ${engine} ${format}`).toBe(
            source === 'lake' && engine === 'cluster' && format === 'parquet',
          )
  })
})

describe('flux', () => {
  it('passe seulement en flux, sur l’heure du clic, avec points de contrôle', () => {
    for (const mode of ['batch', 'stream'])
      for (const time of ['processing', 'event'])
        for (const state of ['memory', 'checkpoint'])
          expect(simulateFlow({ placed: {}, settings: { mode, time, state } }).pass, `${mode} ${time} ${state}`).toBe(
            mode === 'stream' && time === 'event' && state === 'checkpoint',
          )
  })
})

import { simulateGeoRoute } from './geoRoute'
import { simulateMultiRegion } from './multiRegion'
import { simulateDisasterRecovery } from './disasterRecovery'

describe('routage géographique', () => {
  it('passe seulement avec la latence, des contrôles de santé et un TTL de 60 s', () => {
    for (const routing of ['single', 'latency'])
      for (const health of ['none', 'checks'])
        for (const ttl of ['3600', '60'])
          expect(simulateGeoRoute({ placed: {}, settings: { routing, health, ttl } }).pass, `${routing} ${health} ${ttl}`).toBe(
            routing === 'latency' && health === 'checks' && ttl === '60',
          )
  })
})

describe('données multi-région', () => {
  it('passe seulement avec la région d’attache, en asynchrone, notes partagées écrites chez elles', () => {
    for (const writes of ['primary', 'everywhere', 'home'])
      for (const replication of ['sync', 'async'])
        for (const shared of ['local', 'home'])
          expect(simulateMultiRegion({ placed: {}, settings: { writes, replication, shared } }).pass, `${writes} ${replication} ${shared}`).toBe(
            writes === 'home' && replication === 'async' && shared === 'home',
          )
  })
})

describe('reprise après sinistre', () => {
  it('passe seulement avec un standby tiède, une réplication continue et des exercices', () => {
    for (const strategy of ['backup', 'pilot', 'warm', 'active'])
      for (const data of ['daily', 'continuous'])
        for (const drills of ['never', 'quarterly'])
          expect(simulateDisasterRecovery({ placed: {}, settings: { strategy, data, drills } }).pass, `${strategy} ${data} ${drills}`).toBe(
            strategy === 'warm' && data === 'continuous' && drills === 'quarterly',
          )
  })
})

import { simulatePool } from './poolSim'
import { simulateTail } from './tailSim'
import { simulateHttp } from './httpSim'

describe('pool de connexions', () => {
  it('passe seulement avec un pool de 20 et PgBouncer', () => {
    for (const connect of ['per-request', 'pool'])
      for (const size of ['4', '20'])
        for (const proxy of ['none', 'bouncer'])
          expect(simulatePool({ placed: {}, settings: { connect, size, proxy } }).pass, `${connect} ${size} ${proxy}`).toBe(
            connect === 'pool' && size === '20' && proxy === 'bouncer',
          )
  })
})

describe('latence de queue', () => {
  it('passe seulement en attendant tout le monde et en relançant après le p95', () => {
    for (const wait of ['all', 'partial'])
      for (const hedge of ['none', 'always', 'p95'])
        expect(simulateTail({ placed: {}, settings: { wait, hedge } }).pass, `${wait} ${hedge}`).toBe(wait === 'all' && hedge === 'p95')
  })
})

describe('HTTP/2 et HTTP/3', () => {
  it('passe seulement en HTTP/3, sur un domaine, avec Brotli', () => {
    for (const protocol of ['h1', 'h2', 'h3'])
      for (const domains of ['one', 'shard'])
        for (const compression of ['none', 'brotli'])
          expect(simulateHttp({ placed: {}, settings: { protocol, domains, compression } }).pass, `${protocol} ${domains} ${compression}`).toBe(
            protocol === 'h3' && domains === 'one' && compression === 'brotli',
          )
  })
})

import { simulateLedger } from './ledgerSim'
import { simulatePayOnce } from './payOnceSim'
import { simulateWebhook } from './webhookSim'

describe('grand livre', () => {
  it('passe seulement en centimes, avec des écritures équilibrées', () => {
    for (const amount of ['float', 'cents'])
      for (const model of ['balance', 'entries'])
        for (const check of ['none', 'balanced'])
          expect(simulateLedger({ placed: {}, settings: { amount, model, check } }).pass, `${amount} ${model} ${check}`).toBe(
            amount === 'cents' && model === 'entries' && check === 'balanced',
          )
  })
})

describe('débiter une seule fois', () => {
  it('passe seulement avec backoff et la commande comme clé', () => {
    for (const retry of ['none', 'immediate', 'backoff'])
      for (const key of ['none', 'per-attempt', 'per-order'])
        expect(simulatePayOnce({ placed: {}, settings: { retry, key } }).pass, `${retry} ${key}`).toBe(retry === 'backoff' && key === 'per-order')
  })
})

describe('webhooks et réconciliation', () => {
  it('passe seulement avec signature, file, dédoublonnage et réconciliation', () => {
    for (const verify of ['none', 'signature'])
      for (const handling of ['sync', 'queue'])
        for (const dedupe of ['none', 'event-id'])
          for (const recon of ['none', 'daily'])
            expect(simulateWebhook({ placed: {}, settings: { verify, handling, dedupe, recon } }).pass, `${verify} ${handling} ${dedupe} ${recon}`).toBe(
              verify === 'signature' && handling === 'queue' && dedupe === 'event-id' && recon === 'daily',
            )
  })
})

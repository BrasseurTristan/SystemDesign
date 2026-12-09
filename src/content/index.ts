import type { Lesson, LessonStub, Level } from '../lesson/types'
import { requestLifecycle } from './requestLifecycle'
import { estimations } from './estimations'
import { api } from './api'
import { loadBalancing } from './loadBalancing'
import { cdn } from './cdn'
import { autoscaling } from './autoscaling'
import { caching } from './caching'
import { replication } from './replication'
import { sharding } from './sharding'
import { sqlNosql } from './sqlNosql'
import { indexes } from './indexes'
import { consistency } from './consistency'
import { queues } from './queues'
import { rateLimiting } from './rateLimiting'
import { resilience } from './resilience'
import { consistentHashing } from './consistentHashing'
import { consensus } from './consensus'
import { sagas } from './sagas'
import { microservices } from './microservices'
import { apiGateway } from './apiGateway'
import { cqrs } from './cqrs'
import { fullTextSearch } from './fullTextSearch'
import { proximity } from './proximity'
import { counters } from './counters'
import { authTokens } from './authTokens'
import { oauth } from './oauth'
import { secrets } from './secrets'
import { objectStorage } from './objectStorage'
import { mediaPipeline } from './mediaPipeline'
import { videoStreaming } from './videoStreaming'
import { eventLog } from './eventLog'
import { batchProcessing } from './batchProcessing'
import { streamProcessing } from './streamProcessing'
import { observability } from './observability'
import { deployments } from './deployments'
import { slo } from './slo'
import { geoRouting } from './geoRouting'
import { multiRegionData } from './multiRegionData'
import { disasterRecoveryLesson } from './disasterRecoveryLesson'
import { connectionPools } from './connectionPools'
import { tailLatency } from './tailLatency'
import { httpVersions } from './httpVersions'
import { ledgerLesson } from './ledgerLesson'
import { payOnce } from './payOnce'
import { webhooksLesson } from './webhooksLesson'
import { urlShortener } from './urlShortener'
import { newsFeed } from './newsFeed'
import { chat } from './chat'
import { oodHashMap } from './oodHashMap'
import { oodDeckOfCards } from './oodDeckOfCards'
import { oodLruCache } from './oodLruCache'
import { oodParkingLot } from './oodParkingLot'
import { oodCallCenter } from './oodCallCenter'
import { oodOnlineChat } from './oodOnlineChat'
import { pastebin } from './pastebin'
import { scaleToMillion } from './scaleToMillion'
import { webCrawler } from './webCrawler'
import { notifications } from './notifications'
import { ticketing } from './ticketing'
import { rideHailing } from './rideHailing'

const parts: { title: string; tagline: string; items: (Lesson | LessonStub)[] }[] = [
  {
    title: 'Fondamentaux',
    tagline: 'Ce qui se passe vraiment entre un clic et une page, et comment chiffrer un système.',
    items: [requestLifecycle, estimations, api, httpVersions],
  },
  {
    title: 'Scaling',
    tagline: 'Quand un serveur ne suffit plus : répartir, rapprocher, mettre en cache, réutiliser.',
    items: [loadBalancing, autoscaling, cdn, caching, connectionPools, tailLatency],
  },
  {
    title: 'Databases',
    tagline: 'Choisir sa base, l’indexer, la répliquer, la découper, et s’accorder quand le réseau coupe.',
    items: [sqlNosql, indexes, replication, sharding, consistentHashing, consistency, consensus],
  },
  {
    title: 'Async & fiabilité',
    tagline: 'Découpler les services, encaisser les pannes, garder des transactions justes.',
    items: [queues, eventLog, rateLimiting, resilience, sagas],
  },
  {
    title: 'Architecture & sécurité',
    tagline: 'Découper un système, l’exposer, savoir qui appelle et protéger les secrets.',
    items: [microservices, apiGateway, cqrs, authTokens, oauth, secrets],
  },
  {
    title: 'Data & médias',
    tagline: 'Stocker des fichiers, les transformer, les diffuser, et calculer sur des téraoctets.',
    items: [objectStorage, mediaPipeline, videoStreaming, batchProcessing, streamProcessing],
  },
  {
    title: 'Production & multi-region',
    tagline: 'Voir ce qui se passe, livrer sans casser, servir chaque continent et survivre à la perte d’une région.',
    items: [observability, deployments, slo, geoRouting, multiRegionData, disasterRecoveryLesson],
  },
  {
    title: 'Problèmes classiques',
    tagline: 'Chercher du texte, trouver ce qui est proche, compter à grande échelle, manipuler de l’argent.',
    items: [fullTextSearch, proximity, counters, ledgerLesson, payOnce, webhooksLesson],
  },
  {
    title: 'Object-oriented design',
    tagline: 'Modéliser un problème en classes, comme en entretien : responsabilités, héritage, complexité.',
    items: [oodHashMap, oodDeckOfCards, oodLruCache, oodParkingLot, oodCallCenter, oodOnlineChat],
  },
  {
    title: 'Études de cas',
    tagline: 'Assembler les briques comme en entretien, du plus simple au plus difficile.',
    items: [pastebin, scaleToMillion, urlShortener, webCrawler, notifications, newsFeed, chat, ticketing, rideHailing],
  },
]

/** Dans chaque partie, du plus facile au plus difficile ; à niveau égal, l’ordre ci-dessus est gardé. */
const RANK: Record<Level, number> = { Débutant: 0, Intermédiaire: 1, Avancé: 2 }
const rank = (item: Lesson | LessonStub) => ('level' in item ? RANK[item.level] : 3)

export const chapters = parts.map((p) => ({ ...p, items: [...p.items].sort((a, b) => rank(a) - rank(b)) }))

/** Toutes les leçons, dans l’ordre de l’accueil. */
export const lessons: Lesson[] = chapters.flatMap((c) => c.items.filter((i): i is Lesson => !('soon' in i)))

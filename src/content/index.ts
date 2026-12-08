import type { Lesson, LessonStub } from '../lesson/types'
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

export const lessons: Lesson[] = [requestLifecycle, estimations, api, loadBalancing, cdn, autoscaling, caching, replication, sharding, sqlNosql, indexes, consistency, queues, rateLimiting, resilience, consistentHashing, consensus, sagas, microservices, apiGateway, cqrs, fullTextSearch, proximity, counters, authTokens, oauth, secrets, objectStorage, mediaPipeline, videoStreaming, eventLog, batchProcessing, streamProcessing, observability, deployments, slo, geoRouting, multiRegionData, disasterRecoveryLesson, connectionPools, tailLatency, httpVersions, ledgerLesson, payOnce, webhooksLesson, urlShortener, newsFeed, chat]

export const chapters: { title: string; tagline: string; items: (Lesson | LessonStub)[] }[] = [
  {
    title: 'Fondamentaux',
    tagline: 'Ce qui se passe vraiment entre un clic et une page.',
    items: [requestLifecycle, estimations, api],
  },
  {
    title: 'Passer à l’échelle',
    tagline: 'Quand un serveur ne suffit plus.',
    items: [loadBalancing, cdn, autoscaling],
  },
  {
    title: 'Données',
    tagline: 'Lire vite, écrire juste, ne rien perdre.',
    items: [caching, replication, sharding],
  },
  {
    title: 'Stockage & cohérence',
    tagline: 'Choisir sa base, l’indexer, et décider quoi faire quand le réseau coupe.',
    items: [sqlNosql, indexes, consistency],
  },
  {
    title: 'Asynchrone & fiabilité',
    tagline: 'Découpler les services et encaisser les pannes.',
    items: [queues, rateLimiting, resilience],
  },
  {
    title: 'Systèmes distribués',
    tagline: 'Répartir les données, s’accorder entre machines, garder des transactions justes.',
    items: [consistentHashing, consensus, sagas],
  },
  {
    title: 'Architecture',
    tagline: 'Découper un système, l’exposer, séparer lecture et écriture.',
    items: [microservices, apiGateway, cqrs],
  },
  {
    title: 'Données spécialisées',
    tagline: 'Chercher du texte, trouver ce qui est proche, compter à très grande échelle.',
    items: [fullTextSearch, proximity, counters],
  },
  {
    title: 'Sécurité',
    tagline: 'Savoir qui appelle, déléguer un accès, protéger les secrets.',
    items: [authTokens, oauth, secrets],
  },
  {
    title: 'Fichiers & médias',
    tagline: 'Stocker des fichiers, les transformer, les diffuser au monde entier.',
    items: [objectStorage, mediaPipeline, videoStreaming],
  },
  {
    title: 'Traitement de données',
    tagline: 'Faire circuler les événements, calculer sur des téraoctets, réagir en quelques secondes.',
    items: [eventLog, batchProcessing, streamProcessing],
  },
  {
    title: 'En production',
    tagline: 'Voir ce qui se passe, livrer sans casser, tenir ses promesses.',
    items: [observability, deployments, slo],
  },
  {
    title: 'Multi-région',
    tagline: 'Servir chaque continent de près, répartir les données, survivre à la perte d’une région.',
    items: [geoRouting, multiRegionData, disasterRecoveryLesson],
  },
  {
    title: 'Performance',
    tagline: 'Réutiliser les connexions, dompter les requêtes lentes, charger une page plus vite.',
    items: [connectionPools, tailLatency, httpVersions],
  },
  {
    title: 'Paiements',
    tagline: 'Compter l’argent juste, débiter une seule fois, ne perdre aucun paiement.',
    items: [ledgerLesson, payOnce, webhooksLesson],
  },
  {
    title: 'Études de cas',
    tagline: 'Assembler les briques, comme en entretien.',
    items: [urlShortener, newsFeed, chat],
  },
]

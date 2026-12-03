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

export const lessons: Lesson[] = [requestLifecycle, estimations, api, loadBalancing, cdn, autoscaling, caching, replication, sharding]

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
    title: 'Asynchrone & fiabilité',
    tagline: 'Découpler les services et encaisser les pannes.',
    items: [
      { id: 'queues', chapter: 'Asynchrone & fiabilité', title: 'Files de messages', summary: 'Absorber les pics et découpler producteurs et consommateurs.', soon: true },
      { id: 'rate-limiting', chapter: 'Asynchrone & fiabilité', title: 'Limitation de débit', summary: 'Seau à jetons, fenêtres glissantes et 429.', soon: true },
      { id: 'resilience', chapter: 'Asynchrone & fiabilité', title: 'Timeouts & disjoncteurs', summary: 'Empêcher une panne de se propager.', soon: true },
    ],
  },
]

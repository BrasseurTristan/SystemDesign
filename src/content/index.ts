import type { Lesson, LessonStub } from '../lesson/types'
import { requestLifecycle } from './requestLifecycle'
import { loadBalancing } from './loadBalancing'
import { caching } from './caching'

export const lessons: Lesson[] = [requestLifecycle, loadBalancing, caching]

export const chapters: { title: string; tagline: string; items: (Lesson | LessonStub)[] }[] = [
  {
    title: 'Fondamentaux',
    tagline: 'Ce qui se passe vraiment entre un clic et une page.',
    items: [
      requestLifecycle,
      { id: 'estimations', chapter: 'Fondamentaux', title: 'Estimations au dos de l’enveloppe', summary: 'Transformer des utilisateurs en requêtes, stockage et bande passante.', soon: true },
      { id: 'api', chapter: 'Fondamentaux', title: 'Concevoir une API', summary: 'Pagination, versions et relances sans risque.', soon: true },
    ],
  },
  {
    title: 'Passer à l’échelle',
    tagline: 'Quand un serveur ne suffit plus.',
    items: [
      loadBalancing,
      { id: 'cdn', chapter: 'Passer à l’échelle', title: 'CDN', summary: 'Servir les utilisateurs depuis une machine proche d’eux.', soon: true },
      { id: 'autoscaling', chapter: 'Passer à l’échelle', title: 'Autoscaling', summary: 'Ajouter et retirer des serveurs au rythme du trafic.', soon: true },
    ],
  },
  {
    title: 'Données',
    tagline: 'Lire vite, écrire juste, ne rien perdre.',
    items: [
      caching,
      { id: 'replication', chapter: 'Données', title: 'Réplication', summary: 'Copier les données pour lire plus, et vivre avec le retard.', soon: true },
      { id: 'sharding', chapter: 'Données', title: 'Sharding', summary: 'Découper une base en plusieurs, par clé.', soon: true },
    ],
  },
]

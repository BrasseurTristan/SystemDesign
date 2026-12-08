import { Bug } from 'lucide-react'
import type { Lesson } from '../lesson/types'
import type { PacketSpec } from '../iso/types'
import { webhook, webhookEdges, webhookNodes } from './sims/webhookSim'

const queuedEdges = webhookEdges({ placed: {}, settings: { handling: 'queue', recon: 'daily' } })
const directEdge = webhookEdges({ placed: {}, settings: { handling: 'sync' } }).filter((e) => e.id === 'e-direct')
const edges = [...queuedEdges, ...directEdge]

const sync = ['psp', 'hook', 'orders', 'e-psp', 'e-direct']
const queued = ['psp', 'hook', 'queue', 'worker', 'orders', 'e-psp', 'e-queue', 'e-worker', 'e-orders']
const attack = ['attacker', 'l-attacker', 'e-attacker']
const recon = ['recon', 'e-recon-psp', 'e-recon-orders']

const event = (delay: number): PacketSpec => ({ path: ['psp', 'hook', 'orders'], kind: 'req', delay, dur: 1.4 })
const eventQ = (delay: number): PacketSpec => ({ path: ['psp', 'hook', 'queue', 'worker', 'orders'], kind: 'req', delay, dur: 2 })
const ack = (delay: number): PacketSpec => ({ path: ['hook', 'psp'], kind: 'res', delay, dur: 0.6 })

export const webhooksLesson: Lesson = {
  id: 'webhooks-reconciliation',
  chapter: 'Paiements',
  chapterIndex: 15,
  title: 'Webhooks et réconciliation',
  summary: 'Recevoir les événements du prestataire sans se faire tromper ni rien perdre, puis vérifier chaque jour que les comptes collent.',
  minutes: 12,
  level: 'Avancé',
  scene: { nodes: webhookNodes, edges, labels: [{ id: 'l-attacker', node: 'attacker', text: 'attaquant', icon: Bug, dy: 80 }] },
  objectives: [
    { text: 'Vérifier la signature', atStep: 2 },
    { text: 'Répondre vite, traiter une seule fois', atStep: 4 },
    { text: 'Rattraper ce que les webhooks ratent', atStep: 6 },
  ],
  steps: [
    {
      short: 'Le retour',
      title: 'Le prestataire te rappelle',
      badge: 'CONCEPT',
      body: [
        'Un paiement ne se termine pas toujours pendant la requête : un virement prend des jours, une validation 3D Secure attend le client. Le prestataire **t’appelle** quand l’état change : c’est un **webhook**, une requête HTTP vers une URL que tu lui as donnée.',
        'Chez toi, ce webhook confirme la commande, prépare la facture, déclenche l’expédition.',
      ],
      show: sync,
      packets: [event(0), ack(1), event(2), ack(3)],
    },
    {
      short: 'Signature',
      title: 'N’importe qui peut appeler ton URL',
      badge: 'PROBLÈME',
      body: [
        'Ton URL de webhook est publique. Sans contrôle, un faux « paiement réussi » suffit pour recevoir une commande gratuite.',
        'Stripe signe chaque envoi dans l’en-tête `Stripe-Signature` : un **HMAC SHA-256** calculé avec un secret partagé, sur le contenu et un horodatage. Ses bibliothèques refusent par défaut un envoi vieux de plus de **5 minutes**, contre le rejeu. On compare les signatures en temps constant.',
      ],
      show: [...sync, ...attack],
      states: { hook: { badge: 'signature invalide : 400', status: 'ok' } },
      packets: [event(0), { path: ['attacker', 'hook'], kind: 'err', delay: 1, dur: 1.2, stopAt: 0.9 }, event(2.4)],
    },
    {
      short: 'Vite',
      title: 'Répondre d’abord, traiter ensuite',
      badge: 'À RETENIR',
      body: [
        'Stripe demande de renvoyer **rapidement un statut 2xx**, avant toute logique longue qui pourrait dépasser le délai ; Adyen aussi demande d’accuser réception avant d’appliquer la logique métier.',
        'On vérifie la signature, on range l’événement dans une **file**, on répond `200`. Un worker fait ensuite le travail lent (facture, e-mail, expédition), à son rythme.',
      ],
      show: queued,
      states: { hook: { badge: '200 en 30 ms', status: 'ok' } },
      packets: [eventQ(0), ack(0.6), eventQ(1.6), ack(2.2)],
    },
    {
      short: 'Doublons',
      title: 'Au moins une fois, dans le désordre',
      badge: 'PROBLÈME',
      body: [
        'Un même événement peut arriver **plus d’une fois**. Stripe conseille de noter l’identifiant de chaque événement traité et d’ignorer ceux déjà vus.',
        'Et l’ordre n’est **pas garanti** : un « remboursé » peut arriver avant le « payé ». Le worker vérifie l’état actuel (au besoin en le relisant chez le prestataire) au lieu de supposer que les événements arrivent dans l’ordre.',
      ],
      show: queued,
      states: { worker: { badge: 'evt_3Q… déjà traité', status: 'ok' } },
      packets: [eventQ(0), eventQ(0.5), ack(0.6), ack(1.1)],
    },
    {
      short: 'Abandon',
      title: 'Le prestataire finit par abandonner',
      badge: 'PROBLÈME',
      body: [
        'Si ton serveur ne répond pas `2xx`, le prestataire réessaie. Stripe le fait pendant **jusqu’à 3 jours**, avec un backoff exponentiel ; Adyen jusqu’à **30 jours**.',
        'Une panne plus longue, un bug qui renvoie `500` sur un seul type d’événement, une URL mal configurée : passé ce délai, l’événement est **perdu** pour les webhooks. La commande est payée, mais personne ne le sait.',
      ],
      show: queued,
      states: { hook: { badge: '500 depuis 4 jours', status: 'hot' } },
      packets: [{ path: ['psp', 'hook'], kind: 'err', delay: 0, dur: 0.8, stopAt: 0.95 }, { path: ['psp', 'hook'], kind: 'err', delay: 1.2, dur: 0.8, stopAt: 0.95 }],
    },
    {
      short: 'Réconciliation',
      title: 'La réconciliation',
      badge: 'CONCEPT',
      body: [
        'On ne fait donc pas confiance aux seuls webhooks. Chaque jour, on **compare** ses propres comptes aux rapports du prestataire et aux relevés de la banque, ligne à ligne, sur un identifiant commun.',
        'Stripe fournit un rapport qui fait correspondre chaque virement reçu en banque aux paiements qu’il regroupe. Uber décrit le même travail à grande échelle : recouper les transactions entre les prestataires et les relevés bancaires, pour que **chaque transaction soit comptée**.',
      ],
      show: [...queued, ...recon],
      states: { recon: { badge: '60 paiements sans commande', status: 'warn' } },
      packets: [{ path: ['recon', 'psp', 'recon', 'orders'], kind: 'hs', delay: 0, dur: 2 }, eventQ(2.2)],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Un webhook lent.'],
      show: [...queued, ...recon],
      quiz: {
        question: 'Ton webhook met 20 s à répondre, et le prestataire le renvoie plusieurs fois. Que fais-tu ?',
        choices: [
          'Je demande au prestataire d’attendre plus longtemps',
          'Je vérifie la signature, je range l’événement dans une file, je réponds 200, et je dédoublonne sur l’id de l’événement',
          'Je désactive les nouveaux essais du prestataire',
          'Je traite l’événement deux fois plus vite',
        ],
        answer: 1,
        explanation:
          'Le prestataire attend un 2xx rapide. Ranger l’événement puis répondre règle le délai ; dédoublonner sur l’identifiant protège des envois répétés, qui arrivent de toute façon (au moins une fois).',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : confirmer les commandes',
      badge: 'EXERCICE',
      body: [],
      sandbox: webhook,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['L’essentiel sur les webhooks et la réconciliation.'],
      cheatsheet: {
        title: 'Webhooks et réconciliation',
        sections: [
          {
            heading: 'Recevoir',
            items: ['Vérifier la signature (HMAC SHA-256, horodatage).', 'Tolérance de 5 min contre le rejeu.', 'Répondre 2xx vite, traiter dans une file.'],
          },
          {
            heading: 'Garanties',
            items: ['Au moins une fois : dédoublonner sur l’id.', 'Ordre non garanti : relire l’état.', 'Nouveaux essais : 3 jours (Stripe), 30 jours (Adyen).'],
          },
          {
            heading: 'Réconcilier',
            items: ['Chaque jour : ses comptes contre le prestataire et la banque.', 'Rapprocher sur un identifiant commun.', 'Chaque écart s’explique ou se corrige.'],
          },
          {
            heading: 'Pièges',
            items: ['Faire confiance au contenu sans signature.', 'Tout traiter avant de répondre.', 'Croire qu’aucun webhook ne se perd.'],
          },
        ],
        questions: [
          {
            q: 'Comment sécurises-tu un endpoint de webhook ?',
            a: 'Je vérifie la signature HMAC avec le secret partagé et l’horodatage, en rejetant les envois trop vieux contre le rejeu, et je compare en temps constant. Je ne fais confiance qu’aux événements signés, et au besoin je relis l’objet chez le prestataire.',
          },
          {
            q: 'Les webhooks suffisent-ils pour savoir qui a payé ?',
            a: 'Non. Ils arrivent au moins une fois, dans le désordre, et le prestataire abandonne après quelques jours d’échecs. Je les complète par une réconciliation quotidienne : je compare mon grand livre aux rapports du prestataire et aux relevés bancaires, et chaque écart est expliqué ou corrigé.',
          },
        ],
      },
    },
  ],
}

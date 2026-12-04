import { Laptop } from 'lucide-react'
import type { PacketSpec } from '../iso/types'
import type { Lesson } from '../lesson/types'
import { secretsNodes, secretsSim } from './sims/secretsSim'

const edges = secretsSim.edges({ placed: {}, settings: {} })
const base = ['users', 'app', 'db', 'e-users', 'e-db', 'l-users']
const withBackup = [...base, 'backup', 'e-backup']
const withVault = [...withBackup, 'vault', 'e-vault']
const leak = [...withVault, 'repo', 'e-repo', 'attacker', 'e-leak-backup', 'e-leak-repo', 'l-attacker']

const req = (delay: number): PacketSpec => ({ path: ['users', 'app', 'db', 'app', 'users'], kind: 'req', returnKind: 'res', delay, dur: 2.2 })
const fetchSecret = (delay: number): PacketSpec => ({ path: ['app', 'vault', 'app'], kind: 'hs', delay, dur: 1.2 })

export const secrets: Lesson = {
  id: 'secrets',
  chapter: 'Sécurité',
  chapterIndex: 8,
  title: 'Secrets et chiffrement',
  summary: 'Partir du principe qu’une fuite arrivera, et faire en sorte qu’elle ne livre rien d’exploitable.',
  minutes: 14,
  level: 'Avancé',
  scene: {
    nodes: secretsNodes,
    edges,
    labels: [
      { id: 'l-users', node: 'users', text: 'clients', icon: Laptop, dy: 88 },
      { id: 'l-attacker', node: 'attacker', text: 'attaquant', icon: Laptop, dy: 88 },
    ],
  },
  objectives: [
    { text: 'Hacher les mots de passe', atStep: 2 },
    { text: 'Chiffrer en transit', atStep: 3 },
    { text: 'Chiffrer au repos, par enveloppe', atStep: 5 },
    { text: 'Gérer les secrets et les droits', atStep: 7 },
  ],
  steps: [
    {
      short: 'La fuite',
      title: 'La fuite arrivera',
      badge: 'PROBLÈME',
      body: [
        'Une sauvegarde laissée sur un stockage public, un dépôt de code publié par erreur, un ordinateur volé, une injection SQL : les fuites sont fréquentes.',
        'La bonne question n’est pas seulement « comment l’empêcher ? » mais « **qu’est-ce que l’attaquant pourra en faire ?** ». C’est la défense en profondeur.',
      ],
      show: leak,
      states: { backup: { badge: 'copiée', status: 'hot' }, repo: { badge: 'publié', status: 'hot' } },
      packets: [{ path: ['backup', 'attacker'], kind: 'err', delay: 0, dur: 1.2 }, { path: ['repo', 'attacker'], kind: 'err', delay: 0.5, dur: 1.2 }],
    },
    {
      short: 'Mots de passe',
      title: 'Ne jamais stocker un mot de passe',
      badge: 'À RETENIR',
      body: [
        'On stocke un **hachage**, jamais le mot de passe. Mais pas n’importe lequel : SHA-256 est conçu pour être **rapide** : une seule carte graphique récente en teste plus de 20 milliards par seconde.',
        'On utilise une fonction **volontairement lente** et gourmande en mémoire : **Argon2**, bcrypt ou scrypt, avec un **sel** aléatoire par utilisateur (deux mots de passe identiques donnent deux hachages différents).',
      ],
      show: base,
      labels: [{ id: 'l-hash', node: 'db', text: '$argon2id$v=19$m=65536,t=3,p=4$sel$hachage', tone: 'code', dx: 230, dy: 0 }],
      packets: [req(0), req(1)],
      metrics: [{ label: 'SHA-256 sur une RTX 4090', value: 22, unit: 'milliards d’essais/s', tone: 'danger' }],
    },
    {
      short: 'En transit',
      title: 'Chiffrer en transit',
      badge: 'CONCEPT',
      body: [
        '**TLS** (HTTPS) chiffre tout ce qui circule entre le client et le serveur. C’est le minimum, partout, y compris pour les pages « sans importance ».',
        'À l’intérieur du réseau aussi : un attaquant déjà entré ne doit pas lire le trafic entre services. Le **TLS mutuel** (mTLS), souvent fourni par un service mesh, chiffre et authentifie chaque service.',
      ],
      show: base,
      packets: [req(0), req(0.8), req(1.6)],
    },
    {
      short: 'Au repos',
      title: 'Chiffrer au repos',
      badge: 'CONCEPT',
      body: [
        'Les disques et les sauvegardes sont chiffrés : une copie volée doit être illisible. Toute la difficulté est ailleurs : **où est la clé ?**',
        'Une clé stockée dans la base, ou dans le même stockage que la sauvegarde, c’est fermer à clé et laisser la clé sur la porte.',
      ],
      show: withBackup,
      states: { backup: { badge: 'clé à côté des données', status: 'hot' } },
      packets: [req(0), { path: ['db', 'backup'], kind: 'hs', delay: 0.6, dur: 1 }],
    },
    {
      short: 'Enveloppe',
      title: 'Le chiffrement par enveloppe',
      badge: 'À RETENIR',
      body: [
        'Chaque donnée (ou fichier, ou sauvegarde) est chiffrée par une **clé de données**. Cette clé est elle-même chiffrée par une **clé maître** qui **ne quitte jamais** le **KMS** (AWS KMS, Cloud KMS, Vault, ou un module matériel HSM).',
        'On stocke la clé de données chiffrée à côté des données. Pour lire, on demande au KMS de la déchiffrer : chaque demande est **autorisée et journalisée**. Changer de clé maître ne demande pas de tout rechiffrer.',
      ],
      show: withVault,
      states: { backup: { badge: 'chiffrée, clé ailleurs', status: 'ok' }, vault: { badge: 'clé maître', status: 'ok' } },
      packets: [fetchSecret(0), req(1.2), { path: ['db', 'backup'], kind: 'hs', delay: 1.8, dur: 1 }],
    },
    {
      short: 'Secrets',
      title: 'Pas de secret dans le code',
      badge: 'PROBLÈME',
      body: [
        'Une clé d’API écrite dans le code finit dans le dépôt, dans chaque copie, chaque branche, l’historique : impossible à retirer vraiment. Des robots parcourent les dépôts publics : une clé AWS publiée sur GitHub peut être exploitée en moins de cinq minutes.',
        'Les secrets vivent dans un **coffre** (Vault, AWS Secrets Manager…), lus au démarrage par l’application avec sa propre identité. On les fait **tourner** régulièrement, et un outil détecte et bloque les commits qui en contiennent.',
      ],
      show: leak,
      states: { repo: { badge: 'aucun secret', status: 'ok' }, vault: { badge: 'rotation tous les 30 j', status: 'ok' } },
      packets: [fetchSecret(0), req(1.2), { path: ['repo', 'attacker'], kind: 'hit', delay: 0.6, dur: 1.2 }],
    },
    {
      short: 'Moindre privilège',
      title: 'Le moindre privilège',
      badge: 'ASTUCE',
      body: [
        'Chaque service n’a que les droits dont il a besoin : le service de recherche lit le catalogue, il n’écrit pas dans les paiements. Une faille dans un service reste alors **contenue**.',
        'Ajoute une **journalisation** des accès sensibles (qui a déchiffré quoi, quand), des identités de courte durée plutôt que des clés permanentes, et des sauvegardes testées et isolées.',
      ],
      show: withVault,
      packets: [fetchSecret(0), req(0.8)],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Une question de stockage.'],
      show: leak,
      quiz: {
        question: 'Pourquoi un **sel** différent par utilisateur ?',
        choices: [
          'Pour accélérer la connexion',
          'Pour que deux mots de passe identiques n’aient pas le même hachage, et empêcher les tables précalculées',
          'Pour pouvoir retrouver le mot de passe en cas d’oubli',
          'Pour chiffrer la base',
        ],
        answer: 1,
        explanation:
          'Sans sel, tous les utilisateurs de « motdepasse123 » ont le même hachage, et une table précalculée les révèle tous d’un coup. Avec un sel unique, l’attaquant doit attaquer chaque compte séparément, avec une fonction lente.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : le jour de la fuite',
      badge: 'EXERCICE',
      body: [],
      sandbox: secretsSim,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['L’essentiel sur la protection des données.'],
      cheatsheet: {
        title: 'Secrets et chiffrement',
        sections: [
          {
            heading: 'Mots de passe',
            items: ['**Argon2id** d’abord, sinon scrypt ; bcrypt pour l’existant : lents et salés.', 'Jamais SHA-256 seul, jamais en clair.'],
          },
          {
            heading: 'Chiffrement',
            items: ['**TLS** partout, **mTLS** entre services.', 'Au repos : disques et sauvegardes.', '**Enveloppe** : clé de données + clé maître dans le KMS.'],
          },
          {
            heading: 'Secrets',
            items: ['Dans un coffre, jamais dans le code.', 'Rotation régulière.', 'Détection des secrets avant commit.'],
          },
          {
            heading: 'Défense en profondeur',
            items: ['Moindre privilège par service.', 'Journal des accès sensibles.', 'Identités de courte durée.'],
          },
        ],
        questions: [
          {
            q: 'Comment stockes-tu les mots de passe ?',
            a: 'Hachés avec Argon2id (ou bcrypt), un sel aléatoire par utilisateur et des paramètres de coût au moins égaux aux minimums d’OWASP (19 Mio de mémoire, 2 itérations), sous la seconde par calcul. Je ne stocke jamais le mot de passe, et je relève le coût avec le temps.',
          },
          {
            q: 'Qu’est-ce que le chiffrement par enveloppe ?',
            a: 'Les données sont chiffrées avec une clé de données, elle-même chiffrée par une clé maître qui reste dans un KMS. On stocke la clé chiffrée avec les données ; la déchiffrer passe par le KMS, qui contrôle et journalise chaque accès.',
          },
        ],
      },
    },
  ],
}

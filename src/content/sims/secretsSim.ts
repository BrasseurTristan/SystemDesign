import { Archive, Database, GitBranch, Laptop, Lock, Server } from 'lucide-react'
import type { IsoEdge } from '../../iso/types'
import type { SandboxScenario, SimConfig, SimEvent, SimFrame, SimResult } from '../../exercises/sandbox/types'

const DURATION = 14
const DT = 0.25
const LEAK_AT = 5 // une sauvegarde et le dépôt de code fuitent
// Hypothèse de l’exercice (pas une mesure réelle) : part des mots de passe retrouvés en 24 h
const CRACKED: Record<string, number> = { plain: 100, sha: 62, argon: 0 }

export function simulateSecrets(config: SimConfig): SimResult {
  const pw = config.settings.pw ?? 'plain'
  const secrets = config.settings.secrets ?? 'repo'
  const atRest = config.settings.atRest ?? 'none'

  const cracked = CRACKED[pw] ?? 100
  const keysLeaked = secrets === 'repo'
  const backupReadable = atRest !== 'kms'

  const frames: SimFrame[] = []
  const events: SimEvent[] = []
  let k = 0
  for (let t = 0; t < DURATION - 1e-9; t += DT) {
    const leaked = t >= LEAK_AT
    const progress = leaked ? Math.min(1, (t - LEAK_AT) / 5) : 0
    const badges: SimFrame['badges'] = {}
    if (leaked) {
      badges.backup = backupReadable ? { text: atRest === 'same' ? 'clé dans la même sauvegarde' : 'lisible', status: 'hot' } : { text: 'chiffré, clé ailleurs', status: 'ok' }
      badges.repo = keysLeaked ? { text: 'clé de paiement visible', status: 'hot' } : { text: 'aucun secret', status: 'ok' }
      if (backupReadable) badges.attacker = { text: `${Math.round(cracked * progress)} % mots de passe`, status: cracked ? 'hot' : 'ok' }
    }
    if (secrets === 'vault') badges.vault = { text: 'rotation tous les 30 j', status: 'ok' }
    frames.push({
      t,
      load: { app: 0.4, db: 0.35 },
      down: [],
      hidden: [...(leaked ? [] : ['attacker']), ...(secrets === 'vault' || atRest === 'kms' ? [] : ['vault'])],
      badges,
      metrics: { cracked: backupReadable ? Math.round(cracked * progress) : 0, keys: leaked && keysLeaked ? 1 : 0 },
    })
    if (k % 4 === 0) {
      events.push({ t, path: ['users', 'app', 'db', 'app', 'users'], kind: 'req', dur: 2.2 })
      if (secrets === 'vault' || atRest === 'kms') events.push({ t: t + 0.3, path: ['app', 'vault', 'app'], kind: 'hs', dur: 1.2 })
      if (k % 8 === 0) events.push({ t: t + 0.6, path: ['db', 'backup'], kind: 'hs', dur: 1 })
    }
    if (leaked && k % 4 === 2) {
      events.push({ t, path: ['backup', 'attacker'], kind: backupReadable ? 'err' : 'hit', dur: 1.2 })
      events.push({ t: t + 0.4, path: ['repo', 'attacker'], kind: keysLeaked ? 'err' : 'hit', dur: 1.2 })
    }
    k++
  }

  const checks = [
    {
      label: 'Mots de passe trop coûteux à retrouver',
      ok: !backupReadable || cracked === 0,
      detail: !backupReadable ? 'sauvegarde illisible' : pw === 'plain' ? 'stockés en clair' : pw === 'sha' ? 'dans ce scénario, 62 % retrouvés en 24 h sur une carte graphique' : 'Argon2 salé : chaque essai coûte cher, le cassage en masse devient impraticable',
    },
    { label: 'Aucun secret dans le dépôt de code', ok: !keysLeaked, detail: keysLeaked ? 'la clé de l’API de paiement est dans le code' : 'les secrets viennent du coffre au démarrage' },
    { label: 'Sauvegarde illisible sans la clé', ok: !backupReadable, detail: atRest === 'none' ? 'non chiffrée' : atRest === 'same' ? 'la clé est stockée à côté des données' : 'chiffrement par enveloppe, clé maître dans le KMS' },
  ]
  // Le hachage compte même si la sauvegarde est chiffrée : la base elle-même peut fuiter.
  if (!backupReadable && pw !== 'argon') checks[0] = { ...checks[0], ok: false, detail: pw === 'plain' ? 'en clair dans la base : une injection SQL suffit' : 'SHA-256 est trop rapide : une fuite de la base suffit' }
  const pass = checks.every((c) => c.ok)
  return { duration: DURATION, frames, events, checks, pass, insight: secretsInsight(pw, secrets, atRest, pass) }
}

function secretsInsight(pw: string, secrets: string, atRest: string, pass: boolean) {
  if (pass)
    return 'Ça tient ! La sauvegarde volée est chiffrée avec une clé que seul le KMS détient. Même si la base fuitait autrement, les mots de passe sont hachés avec Argon2 et un sel : chaque essai coûte cher, les casser en masse devient impraticable. Et le dépôt de code ne contient aucun secret.'
  if (pw === 'plain') return 'Des mots de passe en clair : la moindre fuite les livre tous, et beaucoup servent ailleurs. On ne stocke jamais un mot de passe, seulement un hachage lent et salé.'
  if (pw === 'sha')
    return 'SHA-256 est conçu pour être rapide : une seule carte graphique récente en teste plus de 20 milliards par seconde. Il faut une fonction volontairement lente et salée (Argon2, bcrypt, scrypt).'
  if (secrets === 'repo')
    return 'La clé de l’API de paiement est écrite dans le code : toute personne qui a accès au dépôt, ou à une copie qui fuit, peut l’utiliser. Les secrets vivent dans un coffre, injectés au démarrage.'
  if (atRest === 'none') return 'La sauvegarde n’est pas chiffrée : la voler, c’est voler toute la base.'
  if (atRest === 'same')
    return 'Chiffrer avec une clé stockée à côté des données, c’est fermer à clé et laisser la clé sur la porte. La clé maître doit vivre ailleurs, dans un KMS qui n’en sort jamais.'
  return 'Presque ! Regarde la vérification qui échoue.'
}

const edges = (): IsoEdge[] => [
  { id: 'e-users', from: 'users', to: 'app', arrow: 'both' },
  { id: 'e-db', from: 'app', to: 'db', arrow: 'both' },
  { id: 'e-backup', from: 'db', to: 'backup', arrow: 'end' },
  { id: 'e-vault', from: 'app', to: 'vault', arrow: 'both', style: 'dashed' },
  { id: 'e-repo', from: 'repo', to: 'app', arrow: 'end', style: 'dashed' },
  { id: 'e-leak-backup', from: 'backup', to: 'attacker', style: 'dashed' },
  { id: 'e-leak-repo', from: 'repo', to: 'attacker', style: 'dashed' },
]

export const secretsNodes = [
  { id: 'users', shape: 'laptop' as const, at: [-10, 2] as [number, number] },
  { id: 'app', shape: 'block' as const, at: [-4, 2] as [number, number], icon: Server, title: 'App' },
  { id: 'db', shape: 'cylinder' as const, at: [3, 2] as [number, number], icon: Database, title: 'Base' },
  { id: 'backup', shape: 'cylinder' as const, at: [9, 2] as [number, number], icon: Archive, title: 'Sauvegarde', size: 0.8, height: 0.9 },
  { id: 'vault', shape: 'block' as const, at: [-4, -5] as [number, number], icon: Lock, title: 'Coffre · KMS' },
  { id: 'repo', shape: 'slab' as const, at: [-4, 9] as [number, number], icon: GitBranch, title: 'Dépôt de code' },
  { id: 'attacker', shape: 'laptop' as const, at: [9, 9] as [number, number] },
]

export const secretsSim: SandboxScenario = {
  id: 'secrets',
  title: 'Construis-le : le jour de la fuite',
  situation: [
    'À t = 5 s, deux mauvaises nouvelles : une **sauvegarde de la base** a été copiée depuis un stockage mal configuré, et le **dépôt de code** a été publié par erreur.',
    'La base contient les comptes de 2 millions de clients, avec leurs mots de passe. L’app utilise une clé secrète pour l’API de paiement.',
    'Choisis comment stocker les mots de passe, les secrets, et les données au repos.',
  ],
  goal: 'Rien d’exploitable : ni mots de passe, ni secrets, ni données lisibles.',
  fixedNodes: secretsNodes,
  labels: [
    { id: 'l-users', node: 'users', text: 'clients', icon: Laptop, dy: 88 },
    { id: 'l-attacker', node: 'attacker', text: 'attaquant', icon: Laptop, dy: 88 },
  ],
  slots: [],
  pieces: [],
  settings: [
    {
      id: 'pw',
      label: 'Mots de passe',
      default: 'plain',
      options: [
        { value: 'plain', label: 'En clair' },
        { value: 'sha', label: 'SHA-256' },
        { value: 'argon', label: 'Argon2 avec sel', hint: 'Hachage lent, conçu pour les mots de passe.' },
      ],
    },
    {
      id: 'secrets',
      label: 'Clé de l’API de paiement',
      default: 'repo',
      options: [
        { value: 'repo', label: 'Dans le code' },
        { value: 'vault', label: 'Dans un coffre à secrets', hint: 'Lue au démarrage, avec rotation.' },
      ],
    },
    {
      id: 'atRest',
      label: 'Données au repos',
      default: 'none',
      options: [
        { value: 'none', label: 'Non chiffrées' },
        { value: 'same', label: 'Chiffrées, clé dans la base' },
        { value: 'kms', label: 'Chiffrement par enveloppe (KMS)', hint: 'La clé maître ne quitte jamais le KMS.' },
      ],
    },
  ],
  edges,
  metrics: [
    { key: 'cracked', label: 'Mots de passe retrouvés', unit: '%', danger: (v) => v > 0 },
    { key: 'keys', label: 'Secrets exposés', unit: '', danger: (v) => v > 0 },
  ],
  simulate: simulateSecrets,
  speed: 1,
  hints: ['Pourquoi une fonction de hachage rapide est-elle une mauvaise idée pour des mots de passe ?', 'Où est la clé qui ouvre la sauvegarde ?'],
}

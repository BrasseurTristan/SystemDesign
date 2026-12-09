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
  chapter: 'Architecture & sécurité',
  chapterIndex: 5,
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
    { text: 'Le hash des mots de passe', atStep: 2 },
    { text: 'L’encryption in transit', atStep: 3 },
    { text: 'L’encryption at rest, et l’envelope encryption', atStep: 5 },
    { text: 'Secrets manager et least privilege', atStep: 7 },
  ],
  steps: [
    {
      short: 'La fuite',
      title: 'La fuite arrivera',
      badge: 'PROBLÈME',
      body: [
        'Un **backup** (sauvegarde) laissé sur un stockage public, un **repo** (dépôt de code) publié par erreur, un ordinateur volé, une injection SQL : les fuites sont fréquentes.',
        'La bonne question n’est pas seulement « comment l’empêcher ? » mais « **qu’est-ce que l’attaquant pourra en faire ?** ». C’est la **defense in depth** (défense en profondeur).',
      ],
      show: leak,
      states: { backup: { badge: 'copié', status: 'hot' }, repo: { badge: 'publié', status: 'hot' } },
      packets: [{ path: ['backup', 'attacker'], kind: 'err', delay: 0, dur: 1.2 }, { path: ['repo', 'attacker'], kind: 'err', delay: 0.5, dur: 1.2 }],
    },
    {
      short: 'Mots de passe',
      title: 'Ne jamais stocker un mot de passe',
      badge: 'À RETENIR',
      body: [
        'On stocke un **hash** (hachage), jamais le mot de passe. Mais pas n’importe lequel : SHA-256 est conçu pour être **rapide** : une seule carte graphique récente en teste plus de 20 milliards par seconde.',
        'On utilise une fonction **volontairement lente** et gourmande en mémoire : **Argon2**, bcrypt ou scrypt, avec un **salt** (sel) aléatoire par utilisateur (deux mots de passe identiques donnent deux hashes différents).',
      ],
      show: base,
      labels: [{ id: 'l-hash', node: 'db', text: '$argon2id$v=19$m=65536,t=3,p=4$salt$hash', tone: 'code', dx: 230, dy: 0 }],
      packets: [req(0), req(1)],
      metrics: [{ label: 'SHA-256 sur une RTX 4090', value: 22, unit: 'milliards d’essais/s', tone: 'danger' }],
    },
    {
      short: 'En transit',
      title: 'L’encryption in transit',
      badge: 'CONCEPT',
      body: [
        'L’**encryption in transit** (chiffrement en transit), c’est **TLS** (HTTPS) : il chiffre tout ce qui circule entre le client et le serveur. C’est le minimum, partout, y compris pour les pages « sans importance ».',
        'À l’intérieur du réseau aussi : un attaquant déjà entré ne doit pas lire le trafic entre services. Le **mutual TLS** (mTLS, TLS mutuel), souvent fourni par un service mesh, chiffre et authentifie chaque service.',
      ],
      show: base,
      packets: [req(0), req(0.8), req(1.6)],
    },
    {
      short: 'Au repos',
      title: 'L’encryption at rest',
      badge: 'CONCEPT',
      body: [
        'Avec l’**encryption at rest** (chiffrement au repos), les disques et les backups sont chiffrés : une copie volée doit être illisible. Toute la difficulté est ailleurs : **où est la clé ?**',
        'Une clé stockée dans la base, ou dans le même stockage que le backup, c’est fermer à clé et laisser la clé sur la porte.',
      ],
      show: withBackup,
      states: { backup: { badge: 'key à côté des données', status: 'hot' } },
      packets: [req(0), { path: ['db', 'backup'], kind: 'hs', delay: 0.6, dur: 1 }],
    },
    {
      short: 'Enveloppe',
      title: 'L’envelope encryption',
      badge: 'À RETENIR',
      body: [
        'C’est l’**envelope encryption** (chiffrement par enveloppe). Chaque donnée (ou fichier, ou backup) est chiffrée par une **data key** (clé de données). Cette clé est elle-même chiffrée par une **master key** (clé maître) qui **ne quitte jamais** le **KMS** (AWS KMS, Cloud KMS, Vault, ou un **hardware security module** (HSM, module matériel)).',
        'On stocke la data key chiffrée à côté des données. Pour lire, on demande au KMS de la déchiffrer : chaque demande est **autorisée et journalisée**. La **key rotation** (rotation des clés) de la master key ne demande pas de tout rechiffrer.',
      ],
      show: withVault,
      states: { backup: { badge: 'chiffré, key ailleurs', status: 'ok' }, vault: { badge: 'master key', status: 'ok' } },
      packets: [fetchSecret(0), req(1.2), { path: ['db', 'backup'], kind: 'hs', delay: 1.8, dur: 1 }],
    },
    {
      short: 'Secrets',
      title: 'Pas de secret dans le code',
      badge: 'PROBLÈME',
      body: [
        'Une clé d’API écrite dans le code finit dans le repo, dans chaque copie, chaque branche, l’historique : impossible à retirer vraiment. Des robots parcourent les repos publics : une clé AWS publiée sur GitHub peut être exploitée en moins de cinq minutes.',
        'Les secrets vivent dans un **secrets manager** (gestionnaire de secrets, ou coffre : Vault, AWS Secrets Manager…), lus au démarrage par l’application avec sa propre identité. On leur applique une **rotation** régulière, et un outil détecte et bloque les commits qui en contiennent.',
      ],
      show: leak,
      states: { repo: { badge: 'aucun secret', status: 'ok' }, vault: { badge: 'rotation tous les 30 j', status: 'ok' } },
      packets: [fetchSecret(0), req(1.2), { path: ['repo', 'attacker'], kind: 'hit', delay: 0.6, dur: 1.2 }],
    },
    {
      short: 'Least privilege',
      title: 'Le least privilege',
      badge: 'ASTUCE',
      body: [
        'Avec le **least privilege** (moindre privilège), chaque service n’a que les droits dont il a besoin : le service de recherche lit le catalogue, il n’écrit pas dans les paiements. Une faille dans un service reste alors **contenue**.',
        'Ajoute un **audit log** (journal d’audit) des accès sensibles (qui a déchiffré quoi, quand), des identités de courte durée plutôt que des clés permanentes, et des backups testés et isolés.',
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
        question: 'Pourquoi un **salt** (sel) différent par utilisateur ?',
        choices: [
          'Pour accélérer la connexion',
          'Pour que deux mots de passe identiques n’aient pas le même hash, et empêcher les rainbow tables (tables précalculées)',
          'Pour pouvoir retrouver le mot de passe en cas d’oubli',
          'Pour chiffrer la base',
        ],
        answer: 1,
        explanation:
          'Sans salt, tous les utilisateurs de « motdepasse123 » ont le même hash, et une rainbow table les révèle tous d’un coup. Avec un salt unique, l’attaquant doit attaquer chaque compte séparément, avec une fonction lente.',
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
            items: ['**Hash** (hachage) **Argon2id** d’abord, sinon scrypt ; bcrypt pour l’existant : lents, avec un **salt** (sel).', 'Jamais SHA-256 seul, jamais en clair.'],
          },
          {
            heading: 'Chiffrement',
            items: ['**Encryption in transit** (chiffrement en transit) : **TLS** partout, **mTLS** entre services.', '**Encryption at rest** (chiffrement au repos) : disques et backups (sauvegardes).', '**Envelope encryption** (chiffrement par enveloppe) : data key (clé de données) + master key (clé maître) dans le KMS.'],
          },
          {
            heading: 'Secrets',
            items: ['Dans un **secrets manager** (gestionnaire de secrets), jamais dans le code.', 'Rotation régulière.', 'Détection des secrets avant commit.'],
          },
          {
            heading: 'Defense in depth',
            items: ['**Least privilege** (moindre privilège) par service.', '**Audit log** (journal d’audit) des accès sensibles.', 'Identités de courte durée.'],
          },
        ],
        questions: [
          {
            q: 'Comment stockes-tu les mots de passe ?',
            a: 'Un hash Argon2id (ou bcrypt), un salt aléatoire par utilisateur et des paramètres de coût au moins égaux aux minimums d’OWASP (19 Mio de mémoire, 2 itérations), sous la seconde par calcul. Je ne stocke jamais le mot de passe, et je relève le coût avec le temps.',
          },
          {
            q: 'Qu’est-ce que l’envelope encryption ?',
            a: 'Les données sont chiffrées avec une data key (clé de données), elle-même chiffrée par une master key (clé maître) qui reste dans un KMS. On stocke la data key chiffrée avec les données ; la déchiffrer passe par le KMS, qui contrôle et journalise chaque accès.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : hash lent et envelope encryption',
      badge: 'PRATIQUE',
      body: ['Tu compares la vitesse de SHA-256 et de bcrypt dans PostgreSQL, puis tu chiffres un fichier par enveloppe avec openssl.'],
      practice: {
        goal: 'Tu vas mesurer qu’un hash bcrypt coûte des centaines de milliers de fois plus cher qu’un SHA-256, voir le salt changer le hash, et constater qu’un fichier chiffré reste illisible sans passer par la master key.',
        needs: ['labo', 'openssl'],
        minutes: 20,
        steps: [
          {
            text: 'Démarre le labo et active l’extension `pgcrypto` de PostgreSQL : elle fournit `digest` (SHA-256) et `crypt` (bcrypt).',
            code: 'cd lab\ndocker compose up -d --build --wait\ndocker compose exec db psql -U lab -c "CREATE EXTENSION IF NOT EXISTS pgcrypto;"',
          },
          {
            text: 'Mesure le coût d’un hash : **100 000** SHA-256, puis seulement **10** bcrypt de coût 12. Note les deux lignes `Time`.',
            code: `docker compose exec db psql -U lab -c "\\timing on" -c "SELECT count(digest('motdepasse' || i, 'sha256')) FROM generate_series(1, 100000) i;" -c "SELECT count(crypt('motdepasse' || i, gen_salt('bf', 12))) FROM generate_series(1, 10) i;"`,
          },
          {
            text: 'Hache deux fois le même mot de passe. SHA-256 sans salt donne deux fois le même résultat ; bcrypt tire un salt neuf à chaque appel (`gen_salt`) et le range dans le hash, après `$2a$12$`.',
            code: `docker compose exec db psql -U lab -c "SELECT encode(digest('motdepasse123', 'sha256'), 'hex') AS sha256, crypt('motdepasse123', gen_salt('bf', 12)) AS bcrypt FROM generate_series(1, 2);"`,
          },
          {
            text: 'Stocke un compte, puis vérifie une connexion : `crypt(mot_de_passe, hash)` relit le salt et le coût dans le hash stocké, et doit redonner exactement ce hash.',
            code: `docker compose exec db psql -U lab -c "CREATE TABLE users (email text PRIMARY KEY, pw_hash text);" -c "INSERT INTO users VALUES ('alice@example.com', crypt('motdepasse123', gen_salt('bf', 12)));" -c "SELECT pw_hash = crypt('motdepasse123', pw_hash) AS bon, pw_hash = crypt('motdepasse124', pw_hash) AS faux FROM users;"`,
          },
          {
            text: 'Passe à l’envelope encryption, dans un dossier de travail. `master.key` joue le rôle de la master key du KMS. Tu chiffres le fichier avec une data key, tu chiffres la data key avec la master key, puis tu effaces les versions en clair.',
            code: 'mkdir -p /tmp/enveloppe && cd /tmp/enveloppe\nopenssl rand -hex 32 > master.key\nopenssl rand -hex 32 > data.key\nprintf "id,email\\n1,alice@example.com\\n" > clients.csv\nopenssl enc -aes-256-cbc -pbkdf2 -in clients.csv -out clients.csv.enc -pass file:data.key\nopenssl enc -aes-256-cbc -pbkdf2 -in data.key -out data.key.enc -pass file:master.key\nrm data.key clients.csv\nls\nhead -c 32 clients.csv.enc | xxd',
          },
          {
            text: 'Relis le fichier comme le ferait l’application : d’abord « demander au KMS » de déchiffrer la data key, puis déchiffrer les données avec elle. Essaie enfin la master key directement sur le fichier.',
            code: 'openssl enc -d -aes-256-cbc -pbkdf2 -in data.key.enc -pass file:master.key -out data.key\nopenssl enc -d -aes-256-cbc -pbkdf2 -in clients.csv.enc -pass file:data.key\nopenssl enc -d -aes-256-cbc -pbkdf2 -in clients.csv.enc -pass file:master.key',
          },
        ],
        check: [
          '100 000 SHA-256 prennent moins de 0,2 s (de 70 à 130 ms selon la machine), alors que 10 bcrypt de coût 12 prennent de 2 à 3 s : chaque hash bcrypt coûte plus de 100 000 fois plus cher.',
          'Les deux SHA-256 sont identiques (`75216c44…`), les deux bcrypt sont différents alors que le mot de passe est le même.',
          'La vérification renvoie `bon = t` et `faux = f`.',
          'Il ne reste que `clients.csv.enc`, `data.key.enc` et `master.key` ; le fichier chiffré commence par `Salted__` puis des octets illisibles. Avec la data key déchiffrée, tu retrouves `alice@example.com` ; avec la master key seule, openssl répond `bad decrypt` et n’affiche que des octets illisibles.',
        ],
        more: [
          'Fais une key rotation de la master key : crée `master2.key` et rechiffre seulement `data.key.enc`. Combien d’octets as-tu rechiffrés, comparé au fichier de données ?',
          'Relance la mesure avec `gen_salt(\'bf\', 10)` puis `14` : de combien le temps change-t-il à chaque cran de coût ?',
          'Supprime la table quand tu as fini : `docker compose exec db psql -U lab -c "DROP TABLE users;"`.',
        ],
      },
    },
  ],
}

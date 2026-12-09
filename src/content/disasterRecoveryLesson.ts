import type { Lesson } from '../lesson/types'
import type { PacketSpec } from '../iso/types'
import { disasterRecovery, drNodes } from './sims/disasterRecovery'
import { Laptop } from 'lucide-react'

const edges = disasterRecovery.edges({ placed: {}, settings: { strategy: 'warm', data: 'continuous' } })
const base = ['users', 'dns', 'app-a', 'db-a', 'l-users', 'e-users-dns', 'e-dns-a', 'e-a']
const backup = [...base, 'bk', 'e-bk-a']
const restore = [...backup, 'app-b', 'db-b', 'e-bk-b', 'e-b', 'e-dns-b']
const pilot = [...base, 'db-b', 'e-rep']
const warm = [...pilot, 'app-b', 'e-b', 'e-dns-b']

const viaA = (delay: number): PacketSpec => ({ path: ['users', 'dns', 'app-a', 'db-a', 'app-a', 'dns', 'users'], kind: 'req', returnKind: 'res', delay, dur: 2.6 })
const viaB = (delay: number): PacketSpec => ({ path: ['users', 'dns', 'app-b', 'db-b', 'app-b', 'dns', 'users'], kind: 'req', returnKind: 'res', delay, dur: 2.6 })
const lostA = { 'app-a': { status: 'down' as const, badge: 'région perdue' }, 'db-a': { status: 'down' as const } }

export const disasterRecoveryLesson: Lesson = {
  id: 'disaster-recovery',
  chapter: 'Production & multi-region',
  chapterIndex: 7,
  title: 'Disaster recovery',
  summary: 'Décider combien de temps et de données on accepte de perdre, et payer juste ce qu’il faut.',
  minutes: 14,
  level: 'Intermédiaire',
  scene: { nodes: drNodes, edges, labels: [{ id: 'l-users', node: 'users', text: 'clients', icon: Laptop, dy: 80 }] },
  objectives: [
    { text: 'RPO et RTO', atStep: 3 },
    { text: 'Quatre stratégies, du moins cher au plus rapide', atStep: 7 },
    { text: 'Tester le disaster recovery', atStep: 8 },
  ],
  steps: [
    {
      short: 'Le sinistre',
      title: 'Toute la région disparaît',
      badge: 'PROBLÈME',
      body: [
        'Plusieurs serveurs, plusieurs **availability zones** (zones de disponibilité) : la boutique résiste à la panne d’une machine ou d’un **datacenter** (centre de données). Mais si **toute la région** devient inaccessible, tout part avec elle : serveurs, base… et parfois les **backups** (sauvegardes) qu’on y avait rangés.',
        'Un plan de **disaster recovery** (reprise après sinistre) répond à deux questions : combien de temps peut-on rester coupé, et combien de données peut-on perdre ?',
      ],
      show: base,
      states: lostA,
      packets: [{ path: ['users', 'dns', 'app-a'], kind: 'err', delay: 0, dur: 1.6, stopAt: 0.85 }, { path: ['users', 'dns', 'app-a'], kind: 'err', delay: 1, dur: 1.6, stopAt: 0.85 }],
    },
    {
      short: 'RPO / RTO',
      title: 'Deux chiffres à fixer d’abord',
      badge: 'À RETENIR',
      body: [
        'Le **RTO** (Recovery Time Objective, objectif de temps de reprise) est le délai maximal acceptable entre l’interruption du service et son rétablissement. Le **RPO** (Recovery Point Objective, objectif de point de reprise) est l’ancienneté maximale acceptable du dernier point de récupération : en clair, combien de minutes d’écritures on accepte de perdre.',
        'Ces chiffres sont une décision métier, pas technique : une heure de coupure n’a pas le même prix pour une boutique en ligne que pour un blog. Plus ils sont petits, plus la reprise coûte cher.',
      ],
      show: base,
      states: lostA,
      metrics: [
        { label: 'RTO visé', value: 15, unit: 'min' },
        { label: 'RPO visé', value: 1, unit: 'min' },
      ],
    },
    {
      short: 'Backups',
      title: 'Backup and restore',
      badge: 'CONCEPT',
      body: [
        'La stratégie la moins chère, **backup and restore** (sauvegarde et restauration) : des backups copiés dans une autre région, et rien d’autre. Le jour J, on reconstruit l’infrastructure et on restaure la base. AWS situe son RPO en **heures** et son RTO à **24 h ou moins**.',
        'Règle des **3-2-1** : trois copies des données, sur deux types de supports, dont une hors site. Un backup rangé dans la région qui vient de disparaître ne sert à rien.',
      ],
      show: restore,
      states: { ...lostA, 'app-b': { badge: 'reconstruction…', status: 'warn' }, 'db-b': { badge: 'restauration…', status: 'warn' } },
      packets: [{ path: ['bk', 'db-b'], kind: 'hs', delay: 0, dur: 1.6 }, { path: ['bk', 'db-b'], kind: 'hs', delay: 1, dur: 1.6 }],
      metrics: [
        { label: 'RPO', value: 18, unit: 'h', tone: 'danger' },
        { label: 'RTO', value: 6, unit: 'h', tone: 'danger' },
      ],
    },
    {
      short: 'Pilot light',
      title: 'Le pilot light',
      badge: 'CONCEPT',
      body: [
        'Le **pilot light** (veilleuse), comme la petite flamme d’une chaudière : dans la région de secours, la **base tourne déjà** et reçoit les données en continu, mais les serveurs d’application sont **éteints**.',
        'Le jour J, on les démarre et on les dimensionne. RPO de l’ordre de **quelques minutes**, RTO de l’ordre de **dizaines de minutes**, pour un coût faible en temps normal.',
      ],
      show: [...pilot, 'app-b', 'e-b', 'e-dns-b'],
      states: { ...lostA, 'app-b': { badge: 'démarrage…', status: 'warn' } },
      packets: [{ path: ['db-a', 'db-b'], kind: 'hs', delay: 0, dur: 1.4 }],
    },
    {
      short: 'Standby',
      title: 'Le warm standby',
      badge: 'CONCEPT',
      body: [
        'Avec un **warm standby** (standby tiède), une **copie réduite mais complète** de la production tourne en permanence dans la région de secours : base répliquée, quelques serveurs d’application. On peut même la tester avec un peu de trafic.',
        '« Tiède » parce qu’elle tourne déjà mais en petit ; un **hot standby** (standby chaud) serait une copie complète, prête à tout prendre. Le jour J, on l’agrandit et on fait le **failover** (basculement) du DNS. RPO de l’ordre de **quelques secondes**, RTO de l’ordre de **quelques minutes**.',
      ],
      show: warm,
      states: { ...lostA, 'app-b': { badge: 'agrandi, a pris le relais', status: 'ok' } },
      packets: [viaB(0), viaB(1.2)],
      metrics: [
        { label: 'RPO', value: 1, unit: 's', tone: 'success' },
        { label: 'RTO', value: 8, unit: 'min', tone: 'success' },
      ],
    },
    {
      short: 'Active-active',
      title: 'Active-active sur plusieurs sites',
      badge: 'CONCEPT',
      body: [
        'En **active-active** (actif-actif), les deux régions servent les clients **en permanence**. Si l’une tombe, l’autre absorbe tout le trafic : RPO **proche de zéro**, RTO **potentiellement nul**.',
        'C’est aussi la plus chère, et la plus complexe : il faut une deuxième production complète, et des données écrites dans deux régions (la leçon précédente). On la réserve aux systèmes où chaque minute coûte très cher.',
      ],
      show: warm,
      packets: [viaA(0), viaB(0.6), viaA(1.2), viaB(1.8)],
      metrics: [{ label: 'Coût', value: 200, unit: '%', tone: 'warn' }],
    },
    {
      short: 'Tester',
      title: 'Une reprise non testée ne marche pas',
      badge: 'ASTUCE',
      body: [
        'Le livre SRE de Google résume : personne ne veut vraiment des backups, ce qu’on veut ce sont des **restaurations**. Une procédure écrite mais jamais jouée échoue le jour J : script obsolète, droit manquant, étape oubliée.',
        'Il recommande de tester la récupération **en continu**, dans le fonctionnement normal. En pratique : restaurer régulièrement un backup, et basculer pour de vrai lors de **DR drills** (exercices de reprise) planifiés.',
      ],
      show: warm,
      states: { 'app-b': { badge: 'failover drill', status: 'ok' } },
      packets: [viaB(0), { path: ['db-a', 'db-b'], kind: 'hs', delay: 0.6, dur: 1.4 }],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Une question de reprise.'],
      show: warm,
      quiz: {
        question: 'Un service doit repartir en moins de 15 minutes et ne perdre que quelques secondes de données, sans payer deux productions complètes. Quelle stratégie ?',
        choices: ['Backup and restore', 'Pilot light', 'Warm standby', 'Active-active'],
        answer: 2,
        explanation:
          'Les backups et le pilot light demandent trop de temps pour repartir. L’active-active conviendrait, mais coûte deux productions. Le warm standby garde une petite copie qui tourne et des données répliquées en continu : quelques secondes perdues, quelques minutes de failover.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : la région qui disparaît',
      badge: 'EXERCICE',
      body: [],
      sandbox: disasterRecovery,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['L’essentiel sur le disaster recovery.'],
      cheatsheet: {
        title: 'Disaster recovery',
        sections: [
          {
            heading: 'Objectifs',
            items: ['**RTO** (objectif de temps de reprise) : combien de temps coupé, au plus.', '**RPO** (objectif de point de reprise) : combien de données perdues, au plus.', 'Décision métier : plus petit = plus cher.'],
          },
          {
            heading: 'Stratégies (AWS)',
            items: [
              '**Backup and restore** (sauvegarde et restauration) : RPO en heures, RTO ≤ 24 h.',
              '**Pilot light** (veilleuse) : RPO en minutes, RTO en dizaines de minutes.',
              '**Warm standby** (standby tiède) : RPO en secondes, RTO en minutes.',
              '**Active-active** (actif-actif) : RPO ≈ 0, RTO potentiellement nul.',
            ],
          },
          {
            heading: 'Backups',
            items: ['**Backups** (sauvegardes) en **3-2-1** : 3 copies, 2 supports, 1 hors site.', 'Jamais seulement dans la région protégée.'],
          },
          {
            heading: 'Tester',
            items: ['On veut des restaurations, pas des backups.', 'Restaurer et faire un **failover** (basculement) régulièrement, pour de vrai.'],
          },
        ],
        questions: [
          {
            q: 'Comment choisis-tu une stratégie de disaster recovery ?',
            a: 'Je pars du RTO et du RPO que le métier accepte, puis je prends la stratégie la moins chère qui les tient : backups si quelques heures suffisent, pilot light ou warm standby pour des minutes, active-active seulement si chaque minute coûte très cher. Puis je la teste régulièrement.',
          },
          {
            q: 'Tes backups tournent chaque nuit. Es-tu protégé ?',
            a: 'Pas forcément : il faut qu’au moins une copie soit hors de la région, que le RPO d’une journée soit acceptable, et surtout qu’on ait déjà restauré ces backups avec succès. Un backup jamais restauré n’est qu’un espoir.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : backup, sinistre, restauration',
      badge: 'PRATIQUE',
      body: ['Tu fais un backup de la base, tu détruis tout le labo, puis tu restaures : tu mesures toi-même le RPO et le RTO de la stratégie backup and restore.'],
      practice: {
        goal: 'Les paiements écrits après le backup disparaissent avec le sinistre : c’est ton RPO. Le temps de tout reconstruire puis de restaurer, c’est ton RTO.',
        needs: ['labo'],
        minutes: 20,
        steps: [
          {
            text: 'Démarre le labo.',
            code: 'cd lab\ndocker compose up -d --build --wait',
          },
          {
            text: 'Crée 5 paiements, puis fais un backup avec `pg_dump`. Le fichier `sauvegarde.dump` est écrit sur ta machine, hors de Docker : c’est la copie « hors site » de la règle 3-2-1.',
            code: `for i in 1 2 3 4 5; do curl -s -X POST "localhost:8089/payments" -d '{"amount":2500}'; echo; done\ndocker compose exec -T db pg_dump -U lab -Fc lab > sauvegarde.dump`,
          },
          {
            text: 'La vie continue : 7 nouveaux paiements arrivent après le backup.',
            code: `for i in 1 2 3 4 5 6 7; do curl -s -X POST "localhost:8089/payments" -d '{"amount":2500}'; echo; done\ncurl -s "localhost:8089/payments/count"`,
          },
          {
            text: 'Le sinistre : toute la « région » disparaît, conteneurs et données compris (`-v` efface les volumes).',
            code: 'docker compose down -v',
          },
          {
            text: 'Reconstruis l’infrastructure, puis restaure le backup. `time` mesure chaque étape : leur somme est ton RTO.',
            code: 'time docker compose up -d --wait\ncurl -s "localhost:8089/payments/count"\ntime docker compose exec -T db pg_restore -U lab -d lab --clean < sauvegarde.dump\ncurl -s "localhost:8089/payments/count"',
          },
          {
            text: 'Fais le ménage : le backup n’a plus d’utilité.',
            code: 'rm sauvegarde.dump',
          },
        ],
        check: [
          'Étape 3 : `{"payments":12}` avant le sinistre.',
          'Étape 5 : `{"payments":0}` juste après la reconstruction (la base repart de ses données de départ), puis `{"payments":5}` après `pg_restore`. Les 7 paiements écrits après le backup sont perdus : ton RPO, c’est tout ce qui s’est passé depuis le dernier backup.',
          'Étape 5 : sur notre machine, environ 10 s pour reconstruire et moins d’une seconde pour restaurer cette petite base. La restauration s’allonge avec la taille de la base.',
        ],
        more: [
          'Fais un deuxième backup juste avant le sinistre : combien de paiements perds-tu alors ? À quelle fréquence faudrait-il sauvegarder pour un RPO d’une minute ?',
          'Fais un DR drill en miniature : restaure le backup dans une autre base (`docker compose exec db createdb -U lab verif`, puis `pg_restore -d verif`) et compte ses paiements, sans toucher à la base `lab`.',
        ],
      },
    },
  ],
}

import { Laptop } from 'lucide-react'
import type { PacketSpec } from '../iso/types'
import type { Lesson } from '../lesson/types'
import { geoNodes, geoSim } from './sims/geoSim'

const edges = geoSim.edges({ placed: {}, settings: { index: 'geohash' } })
const base = ['phone', 'api', 'db', 'e-phone', 'e-db', 'l-phone']
const withGeo = [...base, 'geo', 'e-geo', 'e-geo-db']

const scan = (delay: number, slow = true): PacketSpec => ({ path: ['phone', 'api', 'db', 'api', 'phone'], kind: slow ? 'err' : 'req', returnKind: slow ? 'err' : 'res', delay, dur: slow ? 3.4 : 2.2 })
const viaGeo = (delay: number, kind: PacketSpec['kind'] = 'req'): PacketSpec[] => [
  { path: ['phone', 'api', 'geo'], kind: 'req', delay, dur: 1.1 },
  { path: ['geo', 'db', 'api', 'phone'], kind: kind === 'req' ? 'res' : kind, delay: delay + 1.1, dur: 1.5 },
]

export const proximity: Lesson = {
  id: 'proximity',
  chapter: 'Problèmes classiques',
  chapterIndex: 8,
  title: 'La proximity search',
  summary: 'Trouver ce qui est autour de soi parmi des millions de points, sans calculer toutes les distances.',
  minutes: 13,
  level: 'Intermédiaire',
  scene: { nodes: geoNodes, edges, labels: [{ id: 'l-phone', node: 'phone', text: 'autour de moi · 1 km', icon: Laptop, dy: 88 }] },
  objectives: [
    { text: 'Pourquoi deux index ne suffisent pas', atStep: 2 },
    { text: 'Le geohash et la taille des cellules', atStep: 4 },
    { text: 'Les frontières de cellules', atStep: 5 },
    { text: 'Quadtree, et les objets qui bougent', atStep: 7 },
  ],
  steps: [
    {
      short: 'Autour de moi',
      title: '« Les restaurants à moins d’1 km »',
      badge: 'PROBLÈME',
      body: [
        'Calculer la distance entre l’utilisateur et chacun des **5 millions** de restaurants, puis trier : des secondes par requête, et l’application en reçoit 10 000 par seconde.',
        'C’est la **proximity search** (recherche de proximité) : il faut un index qui réponde à la question « qu’y a-t-il **dans cette zone** ? » sans tout parcourir.',
      ],
      show: base,
      states: { db: { status: 'hot', badge: '5 M distances' } },
      packets: [scan(0), scan(1.2)],
    },
    {
      short: 'Deux index',
      title: 'Un index par coordonnée ne suffit pas',
      badge: 'PROBLÈME',
      body: [
        'Avec un index sur la latitude et un autre sur la longitude, la base n’en utilise qu’un : elle trouve tous les restaurants entre deux latitudes… une bande de 2 km de haut qui **traverse tout le pays**, puis filtre la longitude.',
        'Les index classiques ordonnent selon **une seule dimension**. Il faut ranger le plan pour que des points proches soient rangés à côté.',
      ],
      show: base,
      states: { db: { status: 'hot', badge: '180 000 lus' } },
      packets: [scan(0)],
      metrics: [{ label: 'Recherche', value: 420, unit: 'ms', tone: 'danger' }],
    },
    {
      short: 'Geohash',
      title: 'Le geohash',
      badge: 'CONCEPT',
      body: [
        'On coupe le monde en 32 cases, chaque case en 32, et ainsi de suite. Chaque niveau ajoute un caractère : `u` (une grande partie de l’Europe), `u09` (Paris et ses environs), `u09tvw` (un quartier de Paris).',
        'Deux points dont le geohash commence pareil sont dans la même case : « autour de moi » devient une recherche par **préfixe**, que n’importe quel index B-tree sait faire.',
      ],
      show: withGeo,
      labels: [{ id: 'l-gh', node: 'geo', text: 'u → u09 → u09t → u09tvw', tone: 'code', dx: 0, dy: -110 }],
      packets: viaGeo(0),
    },
    {
      short: 'Taille',
      title: 'Choisir la taille des cellules',
      badge: 'À RETENIR',
      body: [
        'Chaque caractère divise la cellule : 4 caractères ≈ **39 km**, 5 ≈ 5 km, 6 ≈ **1,2 km**, 7 ≈ 150 m, 8 ≈ **38 m** (largeurs à l’équateur : les cellules rétrécissent en allant vers les pôles).',
        'Trop grande, la cellule contient des milliers de restaurants à filtrer. Trop petite, il en faut des milliers pour couvrir le rayon. On choisit une cellule **de la taille du rayon cherché**.',
      ],
      show: withGeo,
      packets: viaGeo(0),
      metrics: [
        { label: '39 km', value: 160, unit: 'ms', tone: 'danger' },
        { label: '1,2 km', value: 6, unit: 'ms', tone: 'success' },
        { label: '38 m', value: 95, unit: 'ms', tone: 'danger' },
      ],
    },
    {
      short: 'Frontières',
      title: 'Le piège des frontières',
      badge: 'PROBLÈME',
      body: [
        'L’utilisateur est au bord de sa cellule : le restaurant à 200 m de lui est juste de l’autre côté, dans une cellule au préfixe totalement différent.',
        'On interroge donc la cellule **et ses 8 voisines** (faciles à calculer), puis on calcule la **distance exacte** (formule de haversine) pour la petite centaine de candidats, et on trie.',
      ],
      show: withGeo,
      states: { geo: { badge: '9 cellules', status: 'ok' } },
      packets: [...viaGeo(0), ...viaGeo(1.4)],
    },
    {
      short: 'Quadtree',
      title: 'S’adapter à la densité : le quadtree',
      badge: 'CONCEPT',
      body: [
        'Le centre d’une grande ville concentre énormément de restaurants, la campagne très peu. Un **quadtree** coupe une case en quatre seulement quand elle contient trop de points : petites cases en ville, grandes cases ailleurs. On le garde souvent en mémoire.',
        'Autres outils : **PostGIS** (index R-tree / GiST), et les grilles hiérarchiques **S2** (Google) et **H3** (Uber, des hexagones de taille à peu près égale).',
      ],
      show: withGeo,
      states: { geo: { badge: 'quadtree', status: 'ok' } },
      packets: viaGeo(0),
    },
    {
      short: 'Ça bouge',
      title: 'Quand les points bougent',
      badge: 'ASTUCE',
      body: [
        'Les chauffeurs d’une appli de VTC envoient leur position, par exemple toutes les **4 secondes** : 100 000 chauffeurs, 25 000 écritures par seconde. Inutile de les rendre durables : une position a 4 secondes de vie.',
        'On les garde **en mémoire** (Redis `GEOADD` / `GEOSEARCH`, un **sorted set** (ensemble trié) indexé par geohash), on retire les positions trop anciennes (le **TTL** de Redis, sa durée d’expiration, s’applique à une clé entière, pas à un membre), et on ne stocke en base que les trajets.',
      ],
      show: withGeo,
      labels: [{ id: 'l-geoadd', node: 'geo', text: 'GEOSEARCH chauffeurs FROMLONLAT 2.35 48.85 BYRADIUS 1 km', tone: 'code', dx: 0, dy: -110 }],
      packets: [{ path: ['phone', 'api', 'geo'], kind: 'hs', delay: 0, dur: 1 }, { path: ['phone', 'api', 'geo'], kind: 'hs', delay: 0.5, dur: 1 }, ...viaGeo(1.2)],
    },
    {
      short: 'Quiz',
      title: 'À toi de jouer',
      badge: 'QUIZ',
      body: ['Une question de géométrie.'],
      show: withGeo,
      quiz: {
        question: 'Avec des cellules geohash d’1,2 km, pourquoi interroger aussi les 8 cellules voisines ?',
        choices: [
          'Pour avoir plus de résultats publicitaires',
          'Parce qu’un restaurant proche peut se trouver juste de l’autre côté d’une frontière de cellule',
          'Parce que le geohash est imprécis à 50 %',
          'Ce n’est pas nécessaire',
        ],
        answer: 1,
        explanation:
          'Deux points voisins de part et d’autre d’une frontière ont des geohash différents. La cellule et ses 8 voisines couvrent tout le rayon ; on filtre ensuite par distance exacte.',
      },
    },
    {
      short: 'Construis-le',
      title: 'Construis-le : les restaurants autour de moi',
      badge: 'EXERCICE',
      body: [],
      sandbox: geoSim,
    },
    {
      short: 'Fiche',
      title: 'Fiche entretien',
      badge: 'À RETENIR',
      body: ['L’essentiel sur la proximité.'],
      cheatsheet: {
        title: 'Proximity search (recherche de proximité)',
        sections: [
          {
            heading: 'Le problème',
            items: ['Pas de calcul de distance sur tout.', 'Deux index 1D : une bande entière lue.'],
          },
          {
            heading: 'Geohash',
            items: ['Cellules imbriquées, préfixe = zone.', 'Cellule ≈ rayon cherché (6 car. ≈ 1,2 km).', 'Cellule + **8 voisines**, puis distance exacte.'],
          },
          {
            heading: 'Autres index',
            items: ['**Quadtree** : s’adapte à la densité.', '**R-tree** (PostGIS).', '**S2**, **H3** (hexagones).'],
          },
          {
            heading: 'Objets mobiles',
            items: ['Positions en mémoire (Redis GEO), purge des positions périmées.', 'Seuls les trajets en base.'],
          },
        ],
        questions: [
          {
            q: 'Comment trouverais-tu les chauffeurs disponibles à moins de 2 km ?',
            a: 'Les positions sont en mémoire, indexées par geohash (Redis GEO), mises à jour toutes les quelques secondes, les positions périmées étant purgées. Je cherche dans la cellule de l’utilisateur et ses voisines, je calcule les distances exactes, je trie et je filtre les disponibles. Pour plus de volume, je fais du sharding par région.',
          },
          {
            q: 'Geohash ou quadtree ?',
            a: 'Le geohash est simple, se range dans n’importe quel index et se répartit bien par préfixe, mais ses cellules sont de taille fixe. Le quadtree s’adapte à la densité, idéal en mémoire quand les points sont très inégalement répartis.',
          },
        ],
      },
    },
    {
      short: 'Pratique',
      title: 'Mettre en pratique : deux index contre Redis GEO',
      badge: 'PRATIQUE',
      body: ['Tu ranges un million de restaurants répartis sur la France dans PostgreSQL puis dans Redis, et tu compares trois façons de trouver ceux à moins d’1 km du centre de Paris.'],
      practice: {
        goal: 'Calculer toutes les distances parcourt le million de lignes ; deux index lisent chacun une bande entière pour une poignée de résultats ; Redis GEO répond en moins d’une milliseconde. Tu verras aussi que deux lieux proches partagent le début de leur geohash.',
        needs: ['labo'],
        minutes: 25,
        steps: [
          {
            text: 'Démarre le labo.',
            code: 'cd lab\ndocker compose up -d --build --wait',
          },
          {
            text: 'Crée un million de restaurants placés au hasard en France, avec un index sur la latitude et un autre sur la longitude.',
            code: 'docker compose exec db psql -U lab -c "CREATE TABLE restos AS SELECT i AS id, 42 + random() * 9 AS lat, -4.5 + random() * 12.5 AS lon FROM generate_series(1, 1000000) AS i; CREATE INDEX ON restos (lat); CREATE INDEX ON restos (lon); ANALYZE restos"',
          },
          {
            text: 'Première idée : calculer la distance de chaque restaurant et garder les 5 plus proches. La distance est approchée par Pythagore, la longitude multipliée par 0,66 (le cosinus de la latitude de Paris).',
            code: 'docker compose exec db psql -U lab -c "EXPLAIN ANALYZE SELECT id FROM restos ORDER BY (lat - 48.8566)^2 + ((lon - 2.3522) * 0.66)^2 LIMIT 5"',
          },
          {
            text: 'Deuxième idée : un carré d’environ 2 km de côté, avec les deux index. Regarde combien de lignes lit chaque `Bitmap Index Scan`, et combien il en reste à la fin.',
            code: 'docker compose exec db psql -U lab -c "EXPLAIN ANALYZE SELECT count(*) FROM restos WHERE lat BETWEEN 48.8476 AND 48.8656 AND lon BETWEEN 2.3385 AND 2.3659"',
          },
          {
            text: 'Copie les mêmes restaurants dans un sorted set Redis indexé par geohash (`GEOADD`). `redis-cli --pipe` envoie le million de commandes d’un coup.',
            code: `docker compose exec -T db psql -U lab -Atc "SELECT 'GEOADD restos ' || lon || ' ' || lat || ' r' || id FROM restos" | docker compose exec -T cache redis-cli --pipe`,
          },
          {
            text: 'Cherche dans un rayon d’1 km avec `GEOSEARCH`, triés par distance, puis lis le temps moyen d’un appel côté Redis (`usec_per_call`, en microsecondes).',
            code: 'docker compose exec cache redis-cli GEOSEARCH restos FROMLONLAT 2.3522 48.8566 BYRADIUS 1 km WITHDIST ASC\ndocker compose exec cache redis-cli INFO commandstats | grep geosearch',
          },
          {
            text: 'Regarde enfin les geohash de trois lieux : Notre-Dame, le Louvre et le Vieux-Port de Marseille.',
            code: 'docker compose exec cache redis-cli GEOADD lieux 2.3499 48.8530 notre-dame 2.3376 48.8606 louvre 5.3698 43.2965 vieux-port\ndocker compose exec cache redis-cli GEOHASH lieux notre-dame louvre vieux-port',
          },
        ],
        check: [
          'Étape 3 : `Parallel Seq Scan` sur environ 333 000 lignes par processus (`loops=3`), et environ 100 à 400 ms d’exécution selon la machine.',
          'Étape 4 : `BitmapAnd` de deux `Bitmap Index Scan` qui lisent chacun environ 2 000 lignes, pour moins de 10 restaurants à la fin (`rows=` du `Bitmap Heap Scan`).',
          'Étape 5 : `errors: 0, replies: 1000000`.',
          'Étape 6 : quelques restaurants, chacun avec sa distance en km (toutes sous 1), et un `usec_per_call` sous la milliseconde (entre 70 et 450 µs dans nos essais).',
          'Étape 7 : `u09tvmrjke0` et `u09tvny1w50` pour Notre-Dame et le Louvre, qui partagent `u09tv` ; `spey61yhmk0` pour Marseille.',
        ],
        more: [
          'Cherche dans un rayon de 20 km : comment évoluent le nombre de résultats et `usec_per_call` ?',
          'Place un point juste de part et d’autre d’une frontière de cellule (par exemple à la même latitude, à 10 m d’écart) et compare leurs geohash.',
        ],
      },
    },
  ],
}

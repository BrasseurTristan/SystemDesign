import type { ReactNode } from 'react'
import { CodeBlock } from '../exercises/PracticeSheet'
import { Rich } from '../lesson/Rich'

/** Page « Guide du labo » : installer, lancer et tester le labo Docker du dossier lab/. */
export function LabGuide() {
  return (
    <div className="mx-auto max-w-3xl px-5 pb-24 pt-10 md:px-8">
      <div className="eyebrow mb-3">Mettre en pratique</div>
      <h1 className="text-3xl font-semibold tracking-tight md:text-4xl">Le guide du labo</h1>
      <p className="mt-4 text-muted">
        Chaque leçon se termine par un exercice à faire sur ta machine. Ils s’appuient presque tous sur le même labo : une petite API
        derrière un load balancer, avec PostgreSQL et Redis, plus des outils qu’on lance à la demande. Tout tourne dans Docker, sans
        compte cloud ni frais.
      </p>

      <Section n={1} title="Ce qu’il te faut">
        <List
          items={[
            '**Docker** avec **Docker Compose v2** : Docker Desktop sur macOS ou Windows, Docker Engine sur Linux. La commande est `docker compose` (avec une espace).',
            '**git**, pour récupérer le projet.',
            'Environ **4 Go de RAM** libres pour Docker quand tous les outils tournent ; le labo de base en demande bien moins.',
            'Un terminal. Sous macOS, zsh interprète `?` : mets toujours les URL entre guillemets, comme dans les exercices.',
          ]}
        />
      </Section>

      <Section n={2} title="Installer et lancer le labo">
        <Step text="Récupère le projet et place-toi dans le dossier du labo." code={'git clone https://github.com/BrasseurTristan/SystemDesign.git\ncd SystemDesign/lab'} />
        <Step
          text="Construis l’API et démarre tout. `--wait` rend la main quand chaque service est prêt (la première fois, Docker télécharge les images : compte quelques minutes)."
          code="docker compose up -d --build --wait"
        />
        <Step text="Regarde ce qui tourne : une base, un cache, trois instances de l’API et le load balancer." code="docker compose ps" />
      </Section>

      <Section n={3} title="Tester que tout marche">
        <Step text="L’API répond à travers le load balancer, sur le port 8089." code={'curl "localhost:8089/health"'} />
        <Step
          text="Le load balancer répartit les requêtes : lance trois fois cette commande, l’identifiant `instance` change à chaque fois (round-robin)."
          code={'curl "localhost:8089/whoami"'}
        />
        <Step text="La base contient 10 000 produits de départ." code={'curl "localhost:8089/items/42"'} />
        <Step
          text="Le test automatique : k6 fait 20 vérifications. Le résumé doit afficher `checks_succeeded...: 100.00%`."
          code="docker compose run --rm k6 run /scripts/smoke.js"
        />
        <p className="mt-3 text-sm text-muted">Si ces quatre commandes passent, le labo est prêt pour tous les exercices.</p>
      </Section>

      <Section n={4} title="Ce que contient le labo">
        <Table
          head={['Service', 'Rôle', 'Accès depuis ta machine']}
          rows={[
            ['`lb`', 'Load balancer nginx devant l’API', '`localhost:8089`'],
            ['`api`', 'L’API Node.js, 3 instances', 'via le load balancer'],
            ['`db`', 'PostgreSQL 17 (utilisateur, mot de passe et base : `lab`)', '`localhost:5433`'],
            ['`cache`', 'Redis 7.4', '`localhost:6380`'],
          ]}
        />
      </Section>

      <Section n={5} title="Les routes de l’API">
        <Table
          head={['Route', 'Ce qu’elle fait']}
          rows={[
            ['`GET /health`, `GET /whoami`', 'Santé de l’instance, et son identifiant.'],
            ['`GET /config`', 'Les réglages actifs de l’instance.'],
            ['`GET /items/:id`', 'Lit un produit ; en-tête `X-Cache: HIT` ou `MISS` quand le cache est actif.'],
            ['`PUT /items/:id`', 'Change le prix (`{"price": 1999}`, en centimes) et invalide le cache.'],
            ['`GET /slow?ms=300`', 'Répond après une attente côté application.'],
            ['`GET /db-slow?ms=500`', 'Garde une connexion PostgreSQL occupée (`pg_sleep`).'],
            ['`POST /payments`', 'Crée un paiement ; avec l’en-tête `Idempotency-Key`, un renvoi rend le même paiement.'],
            ['`POST /seats/:id/hold?mode=naive|conditional`', 'Réserve une place : lire puis écrire, ou `UPDATE … WHERE status = \'free\'`.'],
            ['`GET /seats/stats`, `POST /seats/reset`', 'Compte les places vendues en double ; remet toutes les places à zéro.'],
            ['`GET /metrics`', 'Compteurs et histogrammes au format Prometheus.'],
          ]}
        />
        <p className="prose-lesson mt-3 text-sm text-muted">
          <Rich text="Chaque réponse porte les en-têtes `X-Instance` et `X-Request-Id`. Les logs sont en JSON : `docker compose logs -f api`." />
        </p>
      </Section>

      <Section n={6} title="Régler l’API">
        <p className="mb-3 text-sm text-muted">
          <Rich text="Les réglages passent par des variables d’environnement. Pour en changer, relance seulement l’API avec la nouvelle valeur ; les autres reviennent à leur valeur par défaut." />
        </p>
        <Table
          head={['Variable', 'Défaut', 'Effet']}
          rows={[
            ['`CACHE_MODE`', '`none`', '`aside` : cache-aside dans Redis sur `GET /items/:id`.'],
            ['`CACHE_TTL`', '`30`', 'Durée de vie d’une entrée du cache, en secondes.'],
            ['`RATE_LIMIT`', '`0`', 'Jetons par seconde et par client (token bucket dans Redis) ; `0` désactive.'],
            ['`RATE_BURST`', '`10`', 'Taille du seau : la rafale tolérée.'],
            ['`DB_POOL_MAX`', '`10`', 'Connexions PostgreSQL par instance.'],
            ['`PGHOST`, `PGPORT`', '`db`, `5432`', 'Où joindre la base (`toxiproxy` et `15432` pour simuler des pannes).'],
            ['`LAB_PORT`', '`8089`', 'Port du load balancer sur ta machine.'],
          ]}
        />
        <Step text="Exemple : activer le cache avec un TTL de 10 s." code="CACHE_MODE=aside CACHE_TTL=10 docker compose up -d --wait api" />
        <Step text="Revenir aux réglages par défaut." code="docker compose up -d --wait api" />
        <Step
          text="Changer le nombre d’instances. nginx ne résout le nom `api` qu’à son démarrage : recharge-le pour qu’il voie les nouvelles instances."
          code={'docker compose up -d --wait --scale api=4\ndocker compose exec lb nginx -s reload'}
        />
        <p className="mt-3 text-sm text-muted">
          Le rate limiting identifie le client par l’en-tête <code>X-Client-Id</code> s’il est présent, sinon par son adresse IP.
        </p>
      </Section>

      <Section n={7} title="Les outils à la demande">
        <p className="mb-3 text-sm text-muted">Ils ne démarrent que si on demande leur profil, pour garder le labo léger.</p>
        <Table
          head={['Profil', 'Outil', 'Démarrer', 'Accès']}
          rows={[
            ['`tools`', 'k6 (tests de charge)', 'lancé par `docker compose run --rm k6 …`', '—'],
            ['`monitoring`', 'Prometheus, Grafana', '`docker compose --profile monitoring up -d`', '`localhost:9090`, `localhost:3001`'],
            ['`chaos`', 'Toxiproxy (latence, coupures)', '`docker compose --profile chaos up -d`', 'API sur `localhost:8474`'],
            ['`queue`', 'RabbitMQ', '`docker compose --profile queue up -d`', 'interface sur `localhost:15672` (guest / guest)'],
            ['`stream`', 'Redpanda (compatible Kafka)', '`docker compose --profile stream up -d`', '`rpk` dans le conteneur'],
            ['`replica`', 'Une réplique Redis asynchrone', '`docker compose --profile replica up -d`', '`localhost:6381`'],
          ]}
        />
      </Section>

      <Section n={8} title="Les scripts de charge k6">
        <Step
          text="`load.js` envoie un débit constant. Réglages : `TARGET` (chemin, ou `random-items` pour un produit au hasard), `RATE` (requêtes par seconde), `DURATION`, `CLIENT` (valeur de `X-Client-Id`)."
          code="docker compose run --rm -e TARGET=random-items -e RATE=200 -e DURATION=20s k6 run /scripts/load.js"
        />
        <Step text="`race.js` envoie 50 acheteurs en même temps sur la même place (`MODE=naive` ou `conditional`)." code="docker compose run --rm -e MODE=naive k6 run /scripts/race.js" />
        <Table
          head={['Script', 'Leçon', 'Ce qu’il simule']}
          rows={[
            ['`tail-fanout.js`', 'Tail latency', 'Une page qui appelle `FANOUT` serveurs et attend le plus lent ; `HEDGE=50` pour les hedged requests.'],
            ['`resilience.js`', 'Timeouts & circuit breakers', 'Une boutique qui appelle un service lent : `MODE=none`, `timeout` ou `breaker`.'],
            ['`observability.js`', 'Observability', 'Une part de requêtes lentes (`SLOW_SHARE`) que la moyenne cache.'],
          ]}
        />
        <p className="mt-3 text-sm text-muted">
          Dans le résumé de k6, regarde surtout <code>http_req_duration</code> (avg, p(95), p(99)) et <code>http_req_failed</code>.
        </p>
      </Section>

      <Section n={9} title="Arrêter et repartir de zéro">
        <Step text="Tout arrêter. La base est recréée avec ses données de départ au prochain démarrage." code="docker compose --profile '*' down" />
        <Step text="Tout effacer, volumes compris." code="docker compose --profile '*' down -v" />
      </Section>

      <Section n={10} title="Si ça ne marche pas">
        <List
          items={[
            '**« port is already allocated »** : un autre programme utilise le port. Choisis-en un autre, par exemple `LAB_PORT=9000 docker compose up -d --wait`, et remplace 8089 par 9000 dans les commandes.',
            '**zsh: no matches found** : l’URL contient `?` sans guillemets. Écris `curl "localhost:8089/slow?ms=300"`.',
            '**Une instance reste unhealthy** : regarde ses logs avec `docker compose logs api`, puis relance `docker compose up -d --build --wait`.',
            '**Tout est lent** : augmente la mémoire allouée à Docker Desktop, ou arrête les profils inutiles.',
          ]}
        />
      </Section>
    </div>
  )
}

function Section({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section className="mt-10">
      <h2 className="mb-4 flex items-baseline gap-3 border-b border-line pb-2 text-xl font-semibold">
        <span className="font-mono text-xs text-muted">{String(n).padStart(2, '0')}</span>
        {title}
      </h2>
      {children}
    </section>
  )
}

function Step({ text, code }: { text: string; code?: string }) {
  return (
    <div className="mb-4">
      <p className="prose-lesson text-sm leading-relaxed">
        <Rich text={text} />
      </p>
      {code && <CodeBlock code={code} />}
    </div>
  )
}

function List({ items }: { items: string[] }) {
  return (
    <ul className="space-y-2 text-sm leading-relaxed">
      {items.map((it, i) => (
        <li key={i} className="flex gap-2">
          <span className="mt-[0.55rem] h-1 w-1 shrink-0 rounded-full bg-muted" />
          <span className="prose-lesson">
            <Rich text={it} />
          </span>
        </li>
      ))}
    </ul>
  )
}

function Table({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <div className="mb-4 overflow-x-auto rounded-lg border border-line">
      <table className="w-full text-left text-sm">
        <thead className="bg-subtle">
          <tr>
            {head.map((h) => (
              <th key={h} className="px-3 py-2 font-mono text-[0.7rem] font-medium uppercase tracking-wider text-muted">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-line align-top">
              {r.map((c, k) => (
                <td key={k} className="prose-lesson px-3 py-2 leading-relaxed">
                  <Rich text={c} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

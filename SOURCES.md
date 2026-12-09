# Sources

Les faits et les chiffres du cours ont été vérifiés contre ces documents : spécifications (RFC), documentations officielles, articles d’ingénierie et papiers de référence.

Deux sortes de chiffres restent sans source, et le texte les présente comme tels :

- **les données des scénarios** des bacs à sable (« la boutique reçoit 9 req/s ») : ce sont des hypothèses d’exercice ;
- **les ordres de grandeur** et les exemples, signalés par « par exemple », « de l’ordre de » ou « dans cet exemple ».

Quelques liens sont des notes de lecture ou des miroirs, faute d’accès à l’original ; ils sont signalés comme tels.

## Recoupement avec le System Design Primer

Le cours a aussi été relu contre le [System Design Primer](https://github.com/donnemartin/system-design-primer) de Donne Martin. Aucune contradiction de fond n’en est ressortie ; la relecture a ajouté des compromis que le primer cite.

- **Disponibilité** (sections *Availability in numbers*, *Fail-over*) : la règle en parallèle, 1 − (1 − A) × (1 − B), et la distinction entre standby *hot* et *cold*, d’où le « standby tiède » pour le *warm standby* d’AWS.
- **Files** (*Asynchronism*, *Back pressure*) : borner la file et répondre `503` au-delà ; une file est inutile pour un calcul rapide ou du temps réel.
- **Cache** (*Caching*) : inconvénients du write-through (données jamais relues) et du write-back (complexité), risque du rafraîchissement anticipé.
- **CDN** (*Content delivery network*) : coût du CDN, transferts répétés du pull, stockage du push.
- **Bases** (*RDBMS*, *NoSQL*) : fédération avant le sharding, retard qui grandit avec les répliques, BASE, lectures par plage de certains clé-valeur, coût de la dénormalisation, cohérence faible.
- **Raccourcisseur d’URL** (étude de cas *Pastebin*) : MD5 + base62 tronqué à 7 caractères avec vérification en base, SQL + répliques en lecture, statistiques par lots sur les journaux.
- **Recherche** (étude de cas *Twitter*) : une requête interroge tous les fragments, puis fusionne (scatter-gather).
- **Latences** (*Latency numbers every programmer should know*) : aller-retour dans un datacenter, ~0,5 ms.

Le primer ne couvre pas la sécurité (jetons, OAuth, secrets), les médias, le traitement de flux, les SLO, le multi-région ni HTTP/2 et HTTP/3 : ces leçons reposent sur les sources listées plus bas.

## Fondamentaux

### Le trajet d’une requête
- <https://www.rfc-editor.org/rfc/rfc1034.html>
- <https://www.rfc-editor.org/rfc/rfc9293.html>
- <https://blog.cloudflare.com/introducing-tls-1-3/>
- <https://www.rfc-editor.org/rfc/rfc5681>
- <https://wondernetwork.com/pings/Sydney/Washington>
- <https://almanac.httparchive.org/en/2024/page-weight>
- <https://gist.github.com/jboner/2841832>

### Estimations au dos de l’enveloppe
- <https://gist.github.com/jboner/2841832>
- <https://bytebytego.com/courses/system-design-interview/back-of-the-envelope-estimation>
- <https://wondernetwork.com/pings/Paris/New%20York>
- <https://wondernetwork.com/pings/Paris/Frankfurt>

### Concevoir une API
- <https://www.rfc-editor.org/rfc/rfc9110.html>
- <https://www.rfc-editor.org/rfc/rfc6585.html>
- <https://docs.stripe.com/api/idempotent_requests>
- <https://www.postgresql.org/docs/current/queries-limit.html>

## Passer à l’échelle

### Répartition de charge
- <https://docs.nginx.com/nginx/admin-guide/load-balancer/http-load-balancer/>
- <https://docs.aws.amazon.com/elasticloadbalancing/latest/application/target-group-health-checks.html>
- <https://docs.aws.amazon.com/elasticloadbalancing/latest/userguide/how-elastic-load-balancing-works>
- <https://en.wikipedia.org/wiki/M/M/1_queue>

### Le CDN
- <https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Cache-Control>
- <https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/origin-shield.html>
- <https://blog.cloudflare.com/instant-purge/>
- <https://almanac.httparchive.org/en/2024/page-weight>
- <https://wondernetwork.com/pings/Tokyo/Washington>

### L’autoscaling
- <https://docs.aws.amazon.com/autoscaling/ec2/userguide/ec2-auto-scaling-scaling-cooldowns.html>
- <https://docs.aws.amazon.com/en_us/autoscaling/ec2/userguide/as-scaling-target-tracking.html>
- <https://kubernetes.io/docs/concepts/workloads/autoscaling/horizontal-pod-autoscale/>
- <https://docs.aws.amazon.com/autoscaling/ec2/userguide/health-check-grace-period.html>

## Données

### Le cache
- <https://docs.aws.amazon.com/AmazonElastiCache/latest/dg/Strategies.html>
- <https://redis.io/docs/latest/develop/reference/eviction/>
- <https://www.usenix.org/conference/nsdi13/scaling-memcache-facebook>
- <https://mail.vldb.org/pvldb/volumes/8/paper/Optimal%20Probabilistic%20Cache%20Stampede%20Prevention>

### La réplication
- <https://www.postgresql.org/docs/current/warm-standby.html>
- <https://dev.mysql.com/doc/refman/8.0/en/replication-semisync.html>
- <https://www.allthingsdistributed.com/2007/10/amazons_dynamo.html>
- <https://brooker.co.za/blog/2022/07/12/dynamodb.html>
- <https://ngozinwogwugwu.github.io/programming/ddia-replication> (notes de lecture)

### Le sharding
- <https://github.com/twitter-archive/snowflake/tree/snowflake-2010>
- <https://fadyat.github.io/book-notes/books/designing-data-intensive-apps/partitioning/partitioning.html> (notes de lecture)
- <https://www.allthingsdistributed.com/2007/10/amazons_dynamo.html>
- <https://www.postgresql.org/docs/current/limits.html>

## Stockage & cohérence

### SQL ou NoSQL ?
- <https://www.postgresql.org/docs/current/limits.html>
- <https://www.mongodb.com/docs/manual/core/transactions/>
- <https://www.mongodb.com/docs/manual/reference/operator/aggregation/lookup/>
- <https://purerom.blogspot.com/2011/11/benchmarking-cassandra-scalability-on.html> (miroir du blog Netflix)
- <https://martinfowler.com/bliki/PolyglotPersistence.html>
- <https://redis.io/docs/latest/operate/oss_and_stack/management/optimization/latency/>

### Les index
- <https://www.postgresql.org/docs/current/indexes-multicolumn.html>
- <https://www.postgresql.org/docs/current/indexes-index-only-scans.html>
- <https://www.postgresql.org/docs/current/indexes-partial.html>
- <https://www.postgresql.org/docs/current/indexes-types.html>
- <https://cassandra.apache.org/doc/latest/cassandra/architecture/storage-engine.html>

### Cohérence & théorème CAP
- <https://www.infoq.com/articles/cap-twelve-years-later-how-the-rules-have-changed/>
- <https://cs.umd.edu/~abadi/papers/abadi-pacelc.pdf>
- <https://cacmb4.acm.org/magazines/2014/9/177925-the-network-is-reliable>
- <https://cassandra.apache.org/doc/latest/cassandra/architecture/dynamo.html>
- <https://martin.kleppmann.com/2015/05/11/please-stop-calling-databases-cp-or-ap.html>
- <https://learn.microsoft.com/en-us/azure/networking/azure-network-latency>

## Asynchrone & fiabilité

### Les files de messages
- <https://kafka.apache.org/intro>
- <https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/standard-queues.html>
- <https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/FIFO-queues-understanding-logic.html>
- <https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-dead-letter-queues.html>
- <https://microservices.io/patterns/data/transactional-outbox.html>
- <https://kafka.apache.org/24/generated/kafka_config.html>

### La limitation de débit
- <https://www.rfc-editor.org/rfc/rfc6585#section-4>
- <https://docs.aws.amazon.com/apigateway/latest/developerguide/api-gateway-request-throttling.html>
- <https://stripe.com/blog/rate-limiters>
- <https://blog.cloudflare.com/counting-things-a-lot-of-different-things/>
- <https://redis.io/docs/latest/commands/incr/>
- <https://datatracker.ietf.org/doc/draft-ietf-httpapi-ratelimit-headers/>

### Timeouts & disjoncteurs
- <https://sre.google/sre-book/addressing-cascading-failures/>
- <https://sre.google/sre-book/handling-overload/>
- <https://builder.aws.com/content/3EumjoZascWd1oZiEgL8ORlv3qE/timeouts-retries-and-backoff-with-jitter>
- <https://martinfowler.com/bliki/CircuitBreaker.html>
- <https://docs.python-requests.org/en/latest/user/advanced/#timeouts>

## Systèmes distribués

### Le hachage cohérent
- <https://cs.brown.edu/courses/csci2950-u/f09/papers/chash97stoc.pdf>
- <https://redis.io/docs/latest/operate/oss_and_stack/reference/cluster-spec/>
- <https://www.envoyproxy.io/docs/envoy/latest/intro/arch_overview/upstream/load_balancing/load_balancers>
- <https://cassandra.apache.org/doc/4.0/cassandra/configuration/cass_yaml_file.html>
- <https://metabrew.com/article/libketama-consistent-hashing-algo-memcached-clients>

### Consensus et élection de meneur
- <https://raft.github.io/>
- <https://etcd.io/docs/v3.5/faq/>
- <https://martin.kleppmann.com/2016/02/08/how-to-do-distributed-locking.html>
- <https://kubernetes.io/docs/concepts/architecture/>
- <https://developer.hashicorp.com/consul/docs/concept/consensus>
- <https://kafka.apache.org/blog/2025/03/18/apache-kafka-4.0.0-release-announcement/>

### Transactions distribuées et sagas
- <https://microservices.io/patterns/data/saga.html>
- <https://www.cs.princeton.edu/research/techreps/598>
- <https://www.postgresql.org/docs/current/sql-prepare-transaction.html>
- <https://docs.stripe.com/api/idempotent_requests>
- <https://docs.aws.amazon.com/prescriptive-guidance/latest/patterns/implement-the-serverless-saga-pattern-by-using-aws-step-functions>

## Architecture

### Monolithe ou microservices
- <https://martinfowler.com/articles/microservices.html>
- <https://martinfowler.com/bliki/MonolithFirst.html>
- <https://shopify.engineering/deconstructing-monolith-designing-software-maximizes-developer-productivity>

### Passerelle d’API et découverte de services
- <https://samnewman.io/patterns/architectural/bff/>
- <https://kubernetes.io/docs/concepts/services-networking/dns-pod-service/>
- <https://istio.io/latest/docs/overview/what-is-istio/>
- <https://hpbn.co/mobile-networks/>
- <https://graphql.org/>

### CQRS et event sourcing
- <https://martinfowler.com/bliki/CQRS.html>
- <https://martinfowler.com/eaaDev/EventSourcing.html>
- <https://verraes.net/2019/05/eventsourcing-patterns-throw-away-the-key/>

## Données spécialisées

### La recherche plein texte
- <https://www.postgresql.org/docs/current/indexes-types.html>
- <https://www.postgresql.org/docs/current/pgtrgm.html>
- <https://www.elastic.co/docs/reference/elasticsearch/index-settings/similarity>
- <https://www.elastic.co/docs/reference/text-analysis/analysis-edgengram-tokenizer>
- <https://www.elastic.co/docs/manage-data/data-store/near-real-time-search>
- <https://debezium.io/documentation/reference/stable/connectors/postgresql.html>
- <https://snowballstem.org/algorithms/french/stemmer.html>

### La recherche de proximité
- <https://www.elastic.co/docs/reference/aggregations/search-aggregations-bucket-geohashgrid-aggregation>
- <https://redis.io/docs/latest/commands/geoadd/>
- <https://redis.io/docs/latest/develop/data-types/geospatial/>
- <https://postgis.net/workshops/postgis-intro/indexing.html>
- <https://h3geo.org/docs/core-library/restable/>
- <https://developer.uber.com/docs/guest-rides/references/api/webhooks/driver-location>

### Compteurs et classements
- <https://redis.io/docs/latest/develop/data-types/probabilistic/hyperloglogs/>
- <https://redis.io/docs/latest/commands/zincrby/>
- <https://redis.io/docs/latest/commands/zrange/>
- <https://en.wikipedia.org/wiki/Count%E2%80%93min_sketch>
- <https://firebase.google.com/docs/firestore/solutions/counters>

## Sécurité

### Sessions et jetons
- <https://www.rfc-editor.org/rfc/rfc9700.html>
- <https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Set-Cookie>

### OAuth 2.0 et connexion unique
- <https://www.rfc-editor.org/rfc/rfc6749.html>
- <https://www.rfc-editor.org/rfc/rfc7636.html>
- <https://www.rfc-editor.org/rfc/rfc9700.html>

### Secrets et chiffrement
- <https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html>
- <https://www.rfc-editor.org/rfc/rfc9106.html>
- <https://hashcat.net/forum/post-63595.html>
- <https://docs.aws.amazon.com/kms/latest/developerguide/kms-cryptography.html>
- <https://docs.aws.amazon.com/kms/latest/developerguide/rotate-keys.html>
- <https://unit42.paloaltonetworks.com/malicious-operations-of-exposed-iam-keys-cryptojacking>

## Fichiers & médias

### Le stockage objet
- <https://aws.amazon.com/s3/storage-classes/>
- <https://docs.aws.amazon.com/AmazonS3/latest/userguide/qfacts.html>
- <https://docs.aws.amazon.com/AmazonS3/latest/userguide/mpuoverview.html>
- <https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html>
- <https://github.com/minio/minio/blob/master/docs/erasure/storage-class/README.md>
- <https://www.backblaze.com/blog/backblaze-drive-stats-for-2025/>

### Traiter les médias
- <https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-visibility-timeout.html>
- <https://www.infoq.com/presentations/video-encoding-netflix>
- <https://aws.amazon.com/ec2/spot/>

### Diffuser de la vidéo
- <https://developer.apple.com/documentation/http-live-streaming/hls-authoring-specification-for-apple-devices>
- <https://www.rfc-editor.org/rfc/rfc8216.html>
- <https://developer.apple.com/videos/play/wwdc2020/10228/>
- <https://openconnect.netflix.com/en/>

## Traitement de données

### Le journal d’événements
- <https://kafka.apache.org/32/configuration/broker-configs/>
- <https://kafka.apache.org/39/javadoc/org/apache/kafka/clients/consumer/KafkaConsumer.html>
- <https://kafka.apache.org/39/configuration/producer-configs/>
- <https://cwiki.apache.org/confluence/spaces/KAFKA/pages/255070434/KIP-932+Queues+for+Kafka>
- <https://docs.aws.amazon.com/streams/latest/dev/kinesis-extended-retention.html>
- <https://www.rabbitmq.com/docs/streams>

### Le traitement par lots
- <https://research.google/pubs/mapreduce-simplified-data-processing-on-large-clusters/>
- <https://www.usenix.org/conference/nsdi12/technical-sessions/presentation/zaharia>
- <https://www.databricks.com/glossary/what-is-parquet>
- <https://parquet.apache.org/docs/file-format/>
- <https://docs.aws.amazon.com/ebs/latest/userguide/general-purpose.html>

### Le traitement de flux
- <https://nightlies.apache.org/flink/flink-docs-stable/docs/concepts/time/>
- <https://nightlies.apache.org/flink/flink-docs-stable/docs/dev/datastream/operators/windows/>
- <https://nightlies.apache.org/flink/flink-docs-stable/docs/concepts/stateful-stream-processing/>
- <https://flink.apache.org/2018/02/28/an-overview-of-end-to-end-exactly-once-processing-in-apache-flink-with-apache-kafka-too/>
- <https://www.oreilly.com/radar/questioning-the-lambda-architecture/>
- <https://spark.apache.org/docs/latest/streaming-programming-guide.html>

## En production

### Observabilité : logs, métriques, traces
- <https://sre.google/sre-book/monitoring-distributed-systems/>
- <https://opentelemetry.io/docs/concepts/sampling/>
- <https://opentelemetry.io/docs/concepts/context-propagation/>
- <https://prometheus.io/docs/practices/naming/>
- <https://grafana.com/files/grafanacon_eu_2018/Tom_Wilkie_GrafanaCon_EU_2018.pdf>
- <https://www.brendangregg.com/usemethod.html>

### Déployer sans casser
- <https://kubernetes.io/docs/concepts/workloads/controllers/deployment/>
- <https://martinfowler.com/bliki/BlueGreenDeployment.html>
- <https://martinfowler.com/bliki/CanaryRelease.html>
- <https://martinfowler.com/articles/feature-toggles.html>
- <https://martinfowler.com/bliki/ParallelChange.html>

### SLI, SLO et budget d’erreur
- <https://sre.google/workbook/alerting-on-slos/>
- <https://sre.google/sre-book/service-level-objectives/>
- <https://sre.google/sre-book/embracing-risk/>
- <https://sre.google/workbook/error-budget-policy/>

## Multi-région

### Servir le monde entier
- <https://www.commscope.com/globalassets/digizuite/2799-latency-in-optical-fiber-systems-wp-111432-en.pdf> (≈ 5 µs/km dans la fibre)
- <https://wondernetwork.com/pings/Paris/New%20York> (aller-retour mesuré, relevé de décembre 2026)
- <https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/routing-policy.html>
- <https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/routing-policy-latency.html>
- <https://www.rfc-editor.org/rfc/rfc4786>
- <https://docs.cloud.google.com/load-balancing/docs/https>
- <https://developers.cloudflare.com/fundamentals/concepts/cloudflare-ip-addresses/>
- <https://docs.aws.amazon.com/Route53/latest/APIReference/API_HealthCheckConfig.html>
- <https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/dns-failover-determining-health-of-endpoints.html>
- <https://docs.aws.amazon.com/Route53/latest/DeveloperGuide/resource-record-sets-values-failover.html> (TTL ≤ 60 s avec un contrôle de santé)

### Des données sur plusieurs régions
- <https://docs.aws.amazon.com/AmazonRDS/latest/AuroraUserGuide/aurora-global-database.html>
- <https://www.postgresql.org/docs/current/warm-standby.html#SYNCHRONOUS-REPLICATION>
- <https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/V2globaltables_HowItWorks.html>
- <https://aws.amazon.com/about-aws/whats-new/2025/06/amazon-dynamo-db-global-tables-multi-region-strong-consistency-generally-available>

### Reprise après sinistre
- <https://docs.aws.amazon.com/whitepapers/latest/disaster-recovery-workloads-on-aws/business-continuity-plan-bcp.html> (définitions du RTO et du RPO)
- <https://docs.aws.amazon.com/whitepapers/latest/disaster-recovery-workloads-on-aws/disaster-recovery-options-in-the-cloud.html>
- <https://docs.aws.amazon.com/wellarchitected/latest/reliability-pillar/rel_planning_for_recovery_disaster_recovery.html> (RPO et RTO de chaque stratégie)
- <https://www.cisa.gov/sites/default/files/publications/data_backup_options.pdf> (règle 3-2-1)
- <https://sre.google/sre-book/data-integrity/>

## Performance

### Les pools de connexions
- <https://www.postgresql.org/docs/current/connect-estab.html> (un processus serveur par connexion)
- <https://www.postgresql.org/docs/current/runtime-config-connection.html> (`max_connections`)
- <https://github.com/brettwooldridge/HikariCP/wiki/About-Pool-Sizing>
- <https://wiki.postgresql.org/wiki/Number_Of_Database_Connections>
- <https://doi.org/10.1287/opre.9.3.383> (loi de Little)
- <https://www.pgbouncer.org/features.html>
- <https://www.pgbouncer.org/config.html> (`max_client_conn`, `default_pool_size`)

### La latence de queue
- <https://www.barroso.org/publications/TheTailAtScale.pdf> (Dean et Barroso, *The Tail at Scale*, CACM 2013)
- <https://sre.google/sre-book/monitoring-distributed-systems/>
- <https://sre.google/sre-book/service-level-objectives/>

### HTTP/2 et HTTP/3
- <https://developer.mozilla.org/en-US/docs/Web/HTTP/Guides/Connection_management_in_HTTP_1.x>
- <https://chromium.googlesource.com/chromium/src/+/main/net/socket/client_socket_pool_manager.cc> (6 connexions par hôte)
- <https://www.rfc-editor.org/rfc/rfc9112>
- <https://www.rfc-editor.org/rfc/rfc9113>
- <https://www.rfc-editor.org/rfc/rfc7541>
- <https://www.rfc-editor.org/rfc/rfc9114>
- <https://www.rfc-editor.org/rfc/rfc9000>
- <https://www.rfc-editor.org/rfc/rfc9001>
- <https://www.rfc-editor.org/rfc/rfc7932>
- <https://opensource.googleblog.com/2015/09/introducing-brotli-new-compression.html>

## Paiements

### Le grand livre
- <https://docs.python.org/3/tutorial/floatingpoint.html> (0,1 n’est pas représentable exactement, module `decimal`)
- <https://docs.stripe.com/currencies> (montants dans la plus petite unité, devises sans décimales)
- <https://www.six-group.com/en/products-services/financial-information/market-reference-data/data-standards.html> (SIX, agence de maintenance d’ISO 4217) et sa liste officielle : <https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml> (décimales par devise)
- <https://developer.squareup.com/blog/books-an-immutable-double-entry-accounting-database-service/> (transactions équilibrées à zéro, seulement des `INSERT`, corrections par nouvelle écriture)
- <https://www.moderntreasury.com/journal/accounting-for-developers-part-i> (débits = crédits, soldes calculés à partir des transactions)

### Débiter une seule fois
- <https://stripe.com/blog/idempotency> (trois façons d’échouer, backoff en 2ⁿ, jitter)
- <https://docs.stripe.com/api/idempotent_requests> (`Idempotency-Key`, 255 caractères, UUID v4, clés effacées après au moins 24 h)
- <https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/> (brouillon IETF : 400, 409, 422)
- <https://docs.stripe.com/payments/paymentintents/lifecycle> (statuts d’un PaymentIntent)
- <https://docs.stripe.com/payments/place-a-hold-on-a-payment-method> (autorisation de 7 jours en général, exceptions)

### Webhooks et réconciliation
- <https://docs.stripe.com/webhooks> (3 jours de nouveaux essais, doublons, ordre non garanti, 2xx rapide, `Stripe-Signature`, tolérance de 5 min)
- <https://docs.adyen.com/development-resources/webhooks/troubleshoot> (nouveaux essais pendant 30 jours)
- <https://docs.adyen.com/development-resources/webhooks/handle-webhook-events> (accuser réception avant la logique métier)
- <https://docs.stripe.com/reports/payout-reconciliation> (rapprocher les virements des paiements)
- <https://www.uber.com/blog/ubers-advanced-settlement-accounting-system/> (réconciliation entre prestataires et relevés bancaires)

## Object-oriented design

### Concevoir une hash map
- Hypothèses du Primer (clés entières, chaînage, load factor ignoré, entrées valides, tout en mémoire) ; classes `Item(key, value)` et `HashTable(size)`, `table = [[] for _ in range(size)]`, `_hash_function` = `key % size`, `set` remplace ou ajoute, `get` et `remove` lèvent `KeyError('Key not found')` : <https://github.com/donnemartin/system-design-primer/tree/master/solutions/object_oriented_design/hash_table>
- Temps de `dict` : get, set et delete en O(1) en cas moyen, en supposant une hash function qui rend les collisions rares ; O(n) au pire si toutes les clés ont le même hash ; set amorti, O(n) ponctuel lors d’un redimensionnement : <https://docs.python.org/3/builtins/time-complexity.html>
- CPython redimensionne le dict quand il est rempli aux deux tiers (USABLE_FRACTION), le fait doubler quand il grandit sans suppressions (GROWTH_RATE) ; open addressing préféré au chaînage à cause du coût mémoire des liens : <https://github.com/python/cpython/blob/main/Objects/dictobject.c>

### Concevoir un jeu de cartes

- Besoins : paquet générique étendu au blackjack, 52 cartes et 4 couleurs, entrées supposées valides (« Constraints and assumptions »). https://github.com/donnemartin/system-design-primer/tree/master/solutions/object_oriented_design/deck_of_cards
- Suit en Enum (HEART, DIAMOND, CLUBS, SPADE), Card abstraite (ABCMeta, value abstraite, is_available), BlackJackCard (is_ace, is_face_card 11 à 13 → 10, ValueError hors 1 à 13), Hand, BlackJackHand (score : meilleur ≤ 21 sinon plus petit au-dessus ; possible_scores à écrire), Deck (deal_index, deal_card, remaining_cards, shuffle à écrire). https://github.com/donnemartin/system-design-primer/tree/master/solutions/object_oriented_design/deck_of_cards
- Blackjack : l’as vaut 1 ou 11, les figures 10, dépasser 21 fait perdre. https://bicyclecards.com/how-to-play/blackjack/
- Liste Python : lecture d’un élément O(1), pop(k) O(n - k), pop(0) déplace tout le reste. https://docs.python.org/3/builtins/time-complexity.html
- random.shuffle mélange la séquence en place. https://docs.python.org/3/library/random.html
- Enum : ensemble de noms liés à des valeurs. https://docs.python.org/3/library/enum.html
- ABCMeta et @abstractmethod empêchent d’instancier une classe tant que les méthodes abstraites ne sont pas redéfinies. https://docs.python.org/3/library/abc.html

### Concevoir un LRU cache
- Hypothèses du Primer (cache des résultats de requêtes web, entrées valides, tout en mémoire) ; classes `Node`, `LinkedList` (`head`, `tail`, `move_to_front`, `append_to_front`, `remove_from_tail`, laissées vides) et `Cache` (`MAX_SIZE`, `size`, `lookup` dict query → node) ; `get` renvoie `None` ou remet le nœud en tête ; `set` met à jour et remet en tête, ou évince la queue (`lookup.pop(tail.query)` puis `remove_from_tail`) quand le cache est plein ; `Node(results)` ne stocke pas la requête lue à l’éviction : <https://github.com/donnemartin/system-design-primer/tree/master/solutions/object_oriented_design/lru_cache>
- Dict : get, set, delete en O(1) en moyenne ; liste : `x in l` en O(n), `pop(0)` et `insert(0, x)` en O(n) : <https://docs.python.org/3/builtins/time-complexity.html>
- `OrderedDict` gère mieux les réordonnancements fréquents que `dict`, adapté aux caches LRU ; `move_to_end(key)` ; `popitem(last=False)` retire en ordre FIFO ; recettes de caches LRU (dont une avec durée de vie) qui appellent `move_to_end` à l’accès et `popitem(last=False)` pour évincer : <https://docs.python.org/3/library/collections.html#collections.OrderedDict>

### Concevoir un parking

- Besoins : moto, voiture, bus ; place moto → moto ; compacte et large → moto, voiture ; bus sur 5 places larges consécutives ; plusieurs niveaux. https://github.com/donnemartin/system-design-primer/tree/master/solutions/object_oriented_design/parking_lot
- VehicleSize (MOTORCYCLE, COMPACT, LARGE), Vehicle abstraite (license_plate, spot_size, spots_taken, take_spot, clear_spots, can_fit_in_spot abstraite), Motorcycle (True partout), Car (COMPACT ou LARGE), Bus (LARGE, spot_size=5). https://github.com/donnemartin/system-design-primer/tree/master/solutions/object_oriented_design/parking_lot
- ParkingLot.park_vehicle essaie chaque niveau ; Level (SPOTS_PER_ROW = 10, available_spots, spot_freed, _find_available_spot et _park_starting_at_spot à écrire) ; ParkingSpot (level, row, spot_number, can_fit_vehicle, remove_vehicle). https://github.com/donnemartin/system-design-primer/tree/master/solutions/object_oriented_design/parking_lot
- Enum et classes abstraites Python. https://docs.python.org/3/library/enum.html , https://docs.python.org/3/library/abc.html

### Concevoir un centre d’appels

- Hypothèses (operator, supervisor, director ; les operators reçoivent l’appel en premier ; escalade au rang suivant ; les directors traitent tout ; sinon mise en file ; pas d’appels VIP ; entrées valides), classes `Employee` (ABCMeta, `escalate_call` abstraite), `Operator`, `Supervisor`, `Director`, enums `Rank` et `CallState`, `Call`, `CallCenter.dispatch_call`, `queued_calls = deque()`, méthodes `notify_*` et `dispatch_queued_call_to_newly_freed_employee` laissées vides, incohérences du squelette (`super(Operator, self)`, `call.level` contre `call.rank`, `call_center` non transmis) : https://github.com/donnemartin/system-design-primer/tree/master/solutions/object_oriented_design/call_center
- Une classe dont une méthode `@abstractmethod` n’est pas redéfinie ne peut pas être instanciée : https://docs.python.org/3/library/abc.html
- `deque` : ajout et retrait aux deux bouts en O(1) environ ; `list.pop(0)` et `list.insert(0, v)` coûtent des déplacements O(n) : https://docs.python.org/3/library/collections.html#collections.deque
- Complexités : deque `append` / `popleft` O(1), list `pop` intermédiaire O(n) : https://wiki.python.org/moin/TimeComplexity
- Enums Python : https://docs.python.org/3/library/enum.html

### Concevoir un serveur de chat

- Hypothèses (texte seulement ; ajouter, retirer, modifier un utilisateur ; demandes d’ami acceptées ou refusées ; groupes ; conversations privées ; pas de montée en charge au départ), classes `UserService` (`users_by_id`), `User` (`pass_hash`, `friends_by_id`, `friend_ids_to_private_chats`, `group_chats_by_id`, dicts de demandes reçues et envoyées), `Chat` abstraite, `PrivateChat`, `GroupChat`, `Message`, `AddRequest`, `RequestStatus` (UNREAD, READ, ACCEPTED, REJECTED), méthodes `pass` et `PrivateChat` appelant `super().__init__()` sans `chat_id` : https://github.com/donnemartin/system-design-primer/tree/master/solutions/object_oriented_design/online_chat
- dict : lecture O(1) en moyenne ; list : `in` O(n), `append` O(1) amorti : https://wiki.python.org/moin/TimeComplexity
- Classes abstraites (`ABCMeta`) : https://docs.python.org/3/library/abc.html

## Études de cas

### Concevoir un raccourcisseur d’URL
- <https://www.rfc-editor.org/rfc/rfc9110.txt>
- <https://www.rfc-editor.org/rfc/rfc9111.txt>
- <https://www.rfc-editor.org/rfc/rfc3986.txt>
- <https://blog.x.com/engineering/en_us/a/2010/announcing-snowflake>

### Concevoir un fil d’actualité
- <https://highscalability.com/the-architecture-twitter-uses-to-deal-with-150m-active-users/>
- <https://www.infoq.com/presentations/Twitter-Timeline-Scalability> (résultats de recherche)
- <https://highscalability.com/how-twitter-uses-redis-to-scale-105tb-ram-39mm-qps-10000-ins/> (résultats de recherche)

### Concevoir une messagerie
- <https://www.rfc-editor.org/rfc/rfc6455.txt>
- <https://www.rfc-editor.org/rfc/rfc6202.html>
- <https://blog.whatsapp.com/1-million-is-so-2011>
- <https://discord.com/blog/how-discord-stores-billions-of-messages>
- <https://engineering.fb.com/2010/11/15/core-data/the-underlying-technology-of-messages/>

### Concevoir un Pastebin
- Pastebin = même problème que Bit.ly, mais on stocke le contenu ; cas d’usage (lien aléatoire, expiration facultative et absente par défaut, utilisateur anonyme, statistiques mensuelles, suppression des pastes expirées, haute disponibilité) et hors périmètre (comptes, modification, visibilité, lien personnalisé) : <https://github.com/donnemartin/system-design-primer/blob/master/solutions/system_design/pastebin/README.md>
- Hypothèses du Primer : 10 M écritures et 100 M lectures par mois (10:1), trafic inégal, 1 Ko par paste, ~1,27 Ko avec métadonnées, 12,7 Go/mois, ~450 Go et 360 M de liens en 3 ans, 4 écritures/s et 40 lectures/s en moyenne, 2,5 M s par mois : <https://github.com/donnemartin/system-design-primer/blob/master/solutions/system_design/pastebin/README.md>
- API REST `POST /api/v1/paste` (`paste_contents`, `expiration_length_in_minutes` → `shortlink`) et `GET /api/v1/paste?shortlink=…` ; RPC en interne : <https://github.com/donnemartin/system-design-primer/blob/master/solutions/system_design/pastebin/README.md>
- Lien = MD5(IP + horodatage) encodé en base62, 7 premiers caractères (62⁷ valeurs), vérification des doublons en base ; base64 gênant à cause de `+` et `/` : <https://github.com/donnemartin/system-design-primer/blob/master/solutions/system_design/pastebin/README.md>
- Table `pastes` (`shortlink` clé primaire qui garantit l’unicité, `expiration_length_in_minutes`, `created_at` indexé, `paste_path`) ; texte dans un object store comme S3 ; S3 absorbe 12,7 Go/mois : <https://github.com/donnemartin/system-design-primer/blob/master/solutions/system_design/pastebin/README.md>
- Lecture : base puis object store, erreur si absent ; cache mémoire pour le contenu populaire, le trafic inégal et les pics ; read replicas pour les misses ; 4 écritures/s tenables sur une base maître-esclave : <https://github.com/donnemartin/system-design-primer/blob/master/solutions/system_design/pastebin/README.md>
- Expiration : parcourir la base et effacer ou marquer les pastes expirées ; statistiques par MapReduce sur les logs du serveur web, data warehouse (Redshift, BigQuery) : <https://github.com/donnemartin/system-design-primer/blob/master/solutions/system_design/pastebin/README.md>
- Éviter de stocker de gros BLOB en base, stocker l’endroit où les trouver : <https://github.com/donnemartin/system-design-primer#sql-tuning>
- Un cache devant la base absorbe les charges inégales et les pics ; pull CDN adapté aux sites très fréquentés, TTL qui fixe la durée de mise en cache : <https://github.com/donnemartin/system-design-primer#cache> et <https://github.com/donnemartin/system-design-primer#pull-cdns>
- Les lifecycle rules S3 font expirer les objets ; la suppression est asynchrone, avec un délai possible : <https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lifecycle-mgmt.html> et <https://docs.aws.amazon.com/AmazonS3/latest/userguide/lifecycle-expire-general-considerations.html>
- `Cache-Control: max-age=N` : la réponse reste fraîche N secondes : <https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Cache-Control>

### Concevoir une application qui passe au million d’utilisateurs
- Méthode itérative : load test, profiling, traiter le goulot, recommencer — <https://github.com/donnemartin/system-design-primer/blob/master/solutions/system_design/scaling_aws/README.md>
- Hypothèses de l’exercice : 10 M d’utilisateurs, 1 milliard d’écritures et 100 milliards de lectures par mois, ~400 écritures/s, ~40 000 lectures/s, ratio 100:1, trafic non uniforme — <https://github.com/donnemartin/system-design-primer/blob/master/solutions/system_design/scaling_aws/README.md>
- Une seule machine au début ; scale up cher et sans failover — <https://github.com/donnemartin/system-design-primer/blob/master/solutions/system_design/scaling_aws/README.md>
- Base sur sa propre machine (RDS), fichiers statiques dans un object store (S3), sous-réseau privé — <https://github.com/donnemartin/system-design-primer/blob/master/solutions/system_design/scaling_aws/README.md>
- Load balancer (ELB, HAProxy), plusieurs serveurs web sur plusieurs zones, terminaison SSL, CDN (CloudFront) — <https://github.com/donnemartin/system-design-primer/blob/master/solutions/system_design/scaling_aws/README.md>
- Cache mémoire (ElastiCache) pour le contenu fréquent et les sessions ; essayer d’abord le cache de MySQL ; 1 Mo en mémoire ≈ 250 µs, SSD 4×, disque 80× — <https://github.com/donnemartin/system-design-primer/blob/master/solutions/system_design/scaling_aws/README.md>
- Read replicas et séparation lectures/écritures dans le serveur web — <https://github.com/donnemartin/system-design-primer/blob/master/solutions/system_design/scaling_aws/README.md>
- Autoscaling : trafic aux heures de bureau, min et max, déclenchement par horaire ou métrique (CPU, latence, réseau), complexité et délai de démarrage — <https://github.com/donnemartin/system-design-primer/blob/master/solutions/system_design/scaling_aws/README.md>
- Ensuite : grossir le cache, sharding, fédération, dénormalisation, NoSQL, queues et workers — <https://github.com/donnemartin/system-design-primer/blob/master/solutions/system_design/scaling_aws/README.md>
- Scale out : serveurs stateless, sans sessions ni photos de profil ; sessions dans une base ou un cache persistant (Redis, Memcached) — <https://github.com/donnemartin/system-design-primer#horizontal-scaling>
- Réplication : chaque replica rejoue les écritures ; plus de replicas, plus de replication lag — <https://github.com/donnemartin/system-design-primer#disadvantages-replication>
- Pull CDN : TTL, contenu potentiellement ancien avant expiration, URL à faire pointer vers le CDN — <https://github.com/donnemartin/system-design-primer#pull-cdns>
- RDS : read replica en lecture seule, copie asynchrone depuis la primaire, pour les charges riches en lectures — <https://docs.aws.amazon.com/AmazonRDS/latest/UserGuide/USER_ReadRepl.html>
- Elastic Load Balancing : health checks, trafic envoyé seulement aux cibles saines, ajout et retrait de serveurs sans interruption, déchiffrement délégué, inscription automatique des instances d’Auto Scaling — <https://docs.aws.amazon.com/elasticloadbalancing/latest/userguide/what-is-load-balancing.html>
- EC2 Auto Scaling : capacité désirée entre un minimum et un maximum, remplacement des instances en échec de health check, mise à l’échelle par politique ou par horaire — <https://docs.aws.amazon.com/autoscaling/ec2/userguide/auto-scaling-groups.html>
- CloudFront : edge locations ; fichier servi tout de suite s’il est en cache, sinon récupéré à l’origine (par exemple un bucket S3) — <https://docs.aws.amazon.com/AmazonCloudFront/latest/DeveloperGuide/Introduction.html>

### Concevoir un web crawler
- Requirements (inverted index, titres et extraits, haute disponibilité, fraîcheur, pas de boucle infinie), hypothèses 1 milliard de liens, revisite hebdomadaire, 4 milliards de pages/mois, 500 Ko/page, 2 Po/mois, 72 Po en 3 ans, 1 600 écritures/s ; boucle du Crawler Service, `links_to_crawl` (sorted set Redis) et `crawled_links` avec signatures, baisse de priorité des pages similaires, jobs en file vers l’indexation, MapReduce pour dédoublonner les URL, Jaccard et cosinus pour le contenu, DNS local rafraîchi périodiquement, connection pooling, bande passante : <https://github.com/donnemartin/system-design-primer/blob/master/solutions/system_design/web_crawler/README.md>
- Robots Exclusion Protocol (septembre 2022) : fichier `/robots.txt` à la racine, groupes `user-agent`, règles `allow`/`disallow`, la correspondance la plus longue l’emporte, `4xx` → tout permis, `5xx`/réseau → tout interdit, 30 jours avant de pouvoir changer d’attitude, cache ≤ 24 h, limite d’analyse ≥ 500 Kio, pas un contrôle d’accès : <https://www.rfc-editor.org/rfc/rfc9309.txt>
- Crawler distribué, politeness explicite et implicite, spider traps générés dynamiquement, DNS lent (jusqu’à quelques secondes) et bloquant, cache DNS et résolveur par lots, normalisation des URL relatives, « content seen » par fingerprints ou shingles, cache de robots.txt, partition des hôtes par hash, frontier Mercator (front queues pour la priorité, back queues d’un seul hôte, heap du prochain créneau, écart ≫ dernier téléchargement, 3 back queues par thread), la priority queue simple crée des rafales vers un même site : <https://web.stanford.edu/class/cs276/handouts/lecture16-crawling-handout-1-per.pdf> (diapositives du chapitre 20 d’*Introduction to Information Retrieval* ; le texte du livre, <https://nlp.stanford.edu/IR-book/html/htmledition/the-url-frontier-1.html>, était injoignable)
- Google ignore `crawl-delay`, cache robots.txt jusqu’à 24 h, limite de 500 Kio : <https://developers.google.com/search/docs/crawling-indexing/robots/robots_txt>
- Google crawle moins quand un site répond `5xx` ou `429` ; éliminer les doublons ; versions triées différemment d’une même page : <https://developers.google.com/search/docs/crawling-indexing/large-site-managing-crawl-budget>
- La navigation à facettes crée des espaces d’URL infinis ; bloquer ces URL par robots.txt : <https://developers.google.com/search/docs/crawling-indexing/crawling-managing-faceted-navigation>
- Exemple classique d’espace infini : un calendrier avec un lien « mois suivant » : <https://developers.google.com/search/blog/2008/08/to-infinity-and-beyond-no>
- Shingles : sous-suites contiguës de mots d’un document, qui se chevauchent ; la ressemblance de deux ensembles de shingles est le coefficient de Jaccard : <https://en.wikipedia.org/wiki/W-shingling>

### Concevoir un système de notifications
- Quota FCM par défaut : 600 000 messages par minute et par projet, `429` au-delà ; 240 messages/min et 5 000/h vers un même appareil Android : <https://firebase.google.com/docs/cloud-messaging/throttling-and-quotas>
- Codes d’erreur FCM : `404 UNREGISTERED` (supprimer le token), `503 UNAVAILABLE` et `500 INTERNAL` (réessayer avec backoff, respecter `Retry-After`), `429 QUOTA_EXCEEDED` (backoff d’au moins 1 minute), contenu limité à 4 096 octets pour la plupart des messages : <https://firebase.google.com/docs/cloud-messaging/error-codes>
- Tokens FCM périmés après un mois sans connexion par défaut, expirés sur Android après 270 jours d’inactivité, à supprimer sur `UNREGISTERED` : <https://firebase.google.com/docs/cloud-messaging/manage-tokens>
- APNs : `410 Unregistered` avec la date d’invalidation (arrêter d’envoyer jusqu’à un token plus récent), `400 BadDeviceToken`, `429 TooManyRequests` (trop de requêtes consécutives vers le même token), contenu de 4 Ko (4 096 octets), `apns-collapse-id` (affichées comme une seule, 64 octets max), `apns-expiration` (non nul : stockée et réessayée ; 0 : pas stockée). Documentation archivée d’Apple, la page actuelle n’étant pas lisible sans JavaScript : <https://developer.apple.com/library/archive/documentation/NetworkingInternet/Conceptual/RemoteNotificationsPG/CommunicatingwithAPNs.html>
- Amazon SQS : dead letter queue, `maxReceiveCount`, isoler les messages pour le débogage, *redrive* : <https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/sqs-dead-letter-queues.html>
- Amazon SQS (file standard) : livraison au moins une fois, concevoir l’application idempotente : <https://docs.aws.amazon.com/AWSSimpleQueueService/latest/SQSDeveloperGuide/standard-queues-at-least-once-delivery.html>
- Amazon SES : suivi des ouvertures par une image GIF transparente de 1 × 1 pixel, HTML seulement, chiffres faussés par les protections de la vie privée et le cache d’images : <https://docs.aws.amazon.com/ses/latest/dg/faqs-metrics.html>
- Gmail, au-delà de 5 000 messages par jour : désabonnement en un clic pour les messages marketing (`List-Unsubscribe`, `List-Unsubscribe-Post`, RFC 8058), taux de spam sous 0,30 % : <https://support.google.com/a/answer/81126>
- Twilio : statuts `sent`, `delivered`, `undelivered`, `failed` et `POST` vers `StatusCallback` à chaque changement : <https://www.twilio.com/docs/messaging/api/message-resource>
- Twilio : erreur `21610` après « STOP », envois bloqués jusqu’à « START » : <https://www.twilio.com/docs/api/errors/21610>
- `202 Accepted` : requête acceptée, traitement pas encore terminé : <https://www.rfc-editor.org/rfc/rfc9110.html>

### Concevoir une billetterie
- `SELECT … FOR UPDATE` verrouille les lignes jusqu’à la fin de la transaction ; les verrous de ligne ne bloquent pas les simples lectures ; deadlocks détectés en annulant une transaction ; verrouiller dans un ordre constant pour les éviter : <https://www.postgresql.org/docs/current/explicit-locking.html>
- `NOWAIT` et `SKIP LOCKED` : ne pas attendre une ligne verrouillée ; `SKIP LOCKED` donne une vue incohérente, adaptée aux tables de type file : <https://www.postgresql.org/docs/current/sql-select.html>
- Read Committed est le niveau par défaut ; un `UPDATE` concurrent attend puis réévalue sa condition `WHERE` sur la nouvelle version de la ligne ; en Repeatable Read, erreur « could not serialize access due to concurrent update » et transaction à rejouer : <https://www.postgresql.org/docs/current/transaction-iso.html>
- Redis `SET … NX EX` : n’écrit que si la clé n’existe pas, avec une expiration en secondes ; jeton aléatoire et suppression seulement si la valeur correspond ; ce verrou simple est déconseillé au profit de Redlock : <https://redis.io/docs/latest/commands/set/>
- Cloudflare Waiting Room : seuils d’utilisateurs actifs et de nouveaux utilisateurs par minute, file FIFO suivie par un cookie, temps d’attente estimé rafraîchi toutes les 20 secondes : <https://developers.cloudflare.com/waiting-room/about/>
- Méthodes de file Cloudflare : FIFO, aléatoire, passthrough, reject : <https://developers.cloudflare.com/waiting-room/reference/queueing-methods/>
- Événements planifiés Cloudflare : pre-queue avant l’ouverture, ordre tiré au sort à l’ouverture (« lottery ») : <https://developers.cloudflare.com/waiting-room/additional-options/create-events/>

### Concevoir une application de VTC
- Uber a créé H3 et l’a publié en open source ; la grille sert à optimiser les prix et le dispatch, et à calculer le surge pricing en mesurant l’offre et la demande dans des hexagones ; 16 résolutions, cellules d’un septième de la surface du parent, 122 cellules de base, 12 pentagones placés en mer : <https://www.uber.com/blog/h3/>
- Un hexagone a 6 voisins tous équidistants (8 pour un carré, à deux distances) ; les anneaux de voisins approchent des cercles : <https://h3geo.org/docs/highlights/aggregation>
- Chaque hexagone a 7 enfants (aperture 7) ; des lieux proches ont en général des index numériquement proches : <https://h3geo.org/docs/highlights/indexing>
- `gridDisk` renvoie les cellules à au plus k pas de la cellule d’origine : <https://h3geo.org/docs/api/traversal>
- Surface moyenne d’un hexagone : 0,74 km² en résolution 8, 0,11 km² en résolution 9 : <https://h3geo.org/docs/core-library/restable/>
- `GEOADD` range les points dans un sorted set, avec un geohash de 52 bits comme score ; O(log N) par élément ; les recherches examinent 1 + 8 zones : <https://redis.io/docs/latest/commands/geoadd/>
- `GEOSEARCH` (depuis Redis 6.2) : `FROMLONLAT`, `BYRADIUS` / `BYBOX`, `ASC`, `COUNT`, `WITHDIST` : <https://redis.io/docs/latest/commands/geosearch/>
- `SET … NX EX` comme verrou simple qui expire seul ; valeur aléatoire et suppression conditionnelle ; Redlock recommandé pour plus de robustesse : <https://redis.io/docs/latest/commands/set/>
- La WebSocket ouvre une session bidirectionnelle entre le navigateur et le serveur, sans polling ; protocole RFC 6455 : <https://developer.mozilla.org/en-US/docs/Web/API/WebSockets_API>
- L’API Guest Rides d’Uber envoie la position du chauffeur par webhook toutes les 4 secondes par défaut pendant la course : <https://developer.uber.com/docs/guest-rides/references/api/webhooks/driver-location>
- Les huit statuts d’une course de l’API Ride Requests d’Uber : `processing`, `no_drivers_available`, `accepted`, `arriving`, `in_progress`, `driver_canceled`, `rider_canceled`, `completed` : <https://developer.uber.com/docs/riders/ride-requests/tutorials/api/best-practices>

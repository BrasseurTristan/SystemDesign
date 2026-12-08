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

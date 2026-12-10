# Labo Blueprint

Le labo des exercices « Mettre en pratique » du cours. On y trouve une petite API Node.js en 3 instances derrière un load balancer nginx, avec PostgreSQL et Redis. k6 sert aux tests de charge.

Les exercices d'object-oriented design n'ont besoin que de Python : voir [ood/README.md](ood/README.md).

## Démarrer

Il faut Docker avec Docker Compose v2.

```bash
cd lab
docker compose up -d --build --wait
```

## Vérifier que tout marche

```bash
curl "localhost:8089/health"
curl "localhost:8089/whoami"
docker compose run --rm k6 run /scripts/smoke.js
```

`whoami` doit changer d'instance à chaque appel. Le test k6 doit afficher `checks_succeeded...: 100.00%`.

## Régler l'API

```bash
CACHE_MODE=aside CACHE_TTL=10 docker compose up -d --wait api
```

| Variable | Défaut | Effet |
|---|---|---|
| `CACHE_MODE` | `none` | `aside` : cache-aside dans Redis sur `GET /items/:id` |
| `CACHE_TTL` | `30` | Durée de vie d'une entrée du cache (secondes) |
| `RATE_LIMIT` | `0` | Jetons par seconde et par client (token bucket) ; `0` désactive |
| `RATE_BURST` | `10` | Taille du seau |
| `DB_POOL_MAX` | `10` | Connexions PostgreSQL par instance |
| `LAB_PORT` | `8089` | Port du load balancer |

Pour changer le nombre d'instances, recharge ensuite nginx, qui ne résout `api` qu'à son démarrage :

```bash
docker compose up -d --wait --scale api=4
docker compose exec lb nginx -s reload
```

## Arrêter

```bash
docker compose down -v
```

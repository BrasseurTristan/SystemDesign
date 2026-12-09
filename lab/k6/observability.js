// Leçon Observability : 5 % des requêtes sont lentes, la moyenne le cache.
// docker compose run --rm k6 run /scripts/observability.js
// Réglages : RATE (requêtes par seconde), DURATION, SLOW_SHARE (part de requêtes lentes, 0.05 par défaut).
import http from 'k6/http'
import { check } from 'k6'

export const options = {
  scenarios: {
    mix: {
      executor: 'constant-arrival-rate',
      rate: Number(__ENV.RATE || 100),
      timeUnit: '1s',
      duration: __ENV.DURATION || '2m',
      preAllocatedVUs: 50,
      maxVUs: 500,
    },
  },
  summaryTrendStats: ['avg', 'med', 'p(95)', 'p(99)', 'max'],
}

export default function () {
  const slow = Math.random() < Number(__ENV.SLOW_SHARE || 0.05)
  const r = http.get(`${__ENV.BASE_URL}/slow?ms=${slow ? 3000 : 120}`)
  check(r, { 'statut 200': (res) => res.status === 200 })
}

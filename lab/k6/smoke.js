// Vérifie que le labo répond : docker compose run --rm k6 run /scripts/smoke.js
import http from 'k6/http'
import { check } from 'k6'

export const options = { vus: 1, iterations: 10, thresholds: { checks: ['rate==1'] } }

export default function () {
  const base = __ENV.BASE_URL
  check(http.get(`${base}/health`), { 'health 200': (r) => r.status === 200 })
  check(http.get(`${base}/items/42`), { 'item 200': (r) => r.status === 200 && r.json('id') === 42 })
}

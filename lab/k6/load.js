// Charge à débit constant.
// docker compose run --rm -e TARGET=/items/1 -e RATE=200 -e DURATION=30s k6 run /scripts/load.js
// TARGET=random-items tire un produit au hasard parmi les 10 000.
import http from 'k6/http'
import { check } from 'k6'

export const options = {
  scenarios: {
    load: {
      executor: 'constant-arrival-rate',
      rate: Number(__ENV.RATE || 100),
      timeUnit: '1s',
      duration: __ENV.DURATION || '30s',
      preAllocatedVUs: Number(__ENV.VUS || 50),
      maxVUs: Number(__ENV.MAX_VUS || 500),
    },
  },
  summaryTrendStats: ['avg', 'med', 'p(95)', 'p(99)', 'max'],
}

export default function () {
  const target = __ENV.TARGET || '/items/1'
  const path = target === 'random-items' ? `/items/${1 + Math.floor(Math.random() * 10000)}` : target
  const r = http.get(`${__ENV.BASE_URL}${path}`, { headers: { 'X-Client-Id': __ENV.CLIENT || 'k6' } })
  check(r, { 'statut 2xx': (res) => res.status >= 200 && res.status < 300 })
}

// Leçon « Timeouts & circuit breakers » : k6 joue la boutique, qui appelle un service de recommandations.
// Chaque utilisateur virtuel (VU) est un thread de la boutique ; il y en a THREADS au plus.
// docker compose run --rm -e TARGET="/slow?ms=3000" -e MODE=none k6 run /scripts/resilience.js
//   MODE=none     : on attend la réponse, sans limite (60 s, le maximum de k6)
//   MODE=timeout  : timeout de TIMEOUT (500ms par défaut), puis fallback
//   MODE=breaker  : timeout + circuit breaker (ouvert après 3 échecs de suite, pendant 5 s)
import http from 'k6/http'
import { Counter, Trend } from 'k6/metrics'

const MODE = __ENV.MODE || 'none'
const TIMEOUT = __ENV.TIMEOUT || '500ms'
const FAILURES_TO_OPEN = 3
const OPEN_MS = 5000

const page = new Trend('page_duration', true)
const calls = new Counter('calls_to_reco')
const fallbacks = new Counter('fallbacks')
const pages = new Counter('pages_served')

export const options = {
  scenarios: {
    boutique: {
      executor: 'constant-arrival-rate',
      rate: Number(__ENV.RATE || 50),
      timeUnit: '1s',
      duration: __ENV.DURATION || '20s',
      preAllocatedVUs: Number(__ENV.THREADS || 40),
      maxVUs: Number(__ENV.THREADS || 40),
      gracefulStop: '0s',
    },
  },
  summaryTrendStats: ['avg', 'med', 'p(95)', 'max'],
}

// État du circuit breaker, propre à chaque thread (comme dans une instance de la boutique).
let failures = 0
let openUntil = 0

export default function () {
  const start = Date.now()
  if (MODE === 'breaker' && Date.now() < openUntil) {
    // Open : échec immédiat, sans appeler le service.
    fallbacks.add(1)
  } else {
    // Closed, ou half-open quand le délai est passé : un appel d'essai.
    calls.add(1)
    const params = MODE === 'none' ? { timeout: '60s' } : { timeout: TIMEOUT }
    const r = http.get(`${__ENV.BASE_URL}${__ENV.TARGET || '/slow?ms=3000'}`, params)
    if (r.status === 200) {
      failures = 0
    } else {
      fallbacks.add(1)
      failures++
      if (MODE === 'breaker' && failures >= FAILURES_TO_OPEN) openUntil = Date.now() + OPEN_MS
    }
  }
  pages.add(1)
  page.add(Date.now() - start)
}

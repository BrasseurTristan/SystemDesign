// Beaucoup d'acheteurs veulent la même place en même temps.
// docker compose run --rm -e MODE=naive k6 run /scripts/race.js   (puis MODE=conditional)
import http from 'k6/http'

export const options = { vus: 50, iterations: 50 }

export default function () {
  const seat = __ENV.SEAT || 1
  http.post(`${__ENV.BASE_URL}/seats/${seat}/hold?mode=${__ENV.MODE || 'naive'}`, JSON.stringify({ user: `u${__VU}` }), {
    headers: { 'Content-Type': 'application/json' },
  })
}

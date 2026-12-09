// Tail latency et fan-out : chaque « page » appelle FANOUT serveurs en parallèle et attend le plus lent.
// Un appel sur 100 (SLOW_PCT) est lent (1 s), comme un serveur en pause ; les autres prennent 10 ms.
// HEDGE=50 : si un appel n'a pas répondu après 50 ms, on en relance une copie et on garde la première réponse.
// docker compose run --rm -e FANOUT=100 -e HEDGE=50 k6 run /scripts/tail-fanout.js
import http from 'k6/http'
import { Counter, Trend } from 'k6/metrics'
import { setTimeout } from 'k6/timers'

const FANOUT = Number(__ENV.FANOUT || 1)
const HEDGE = Number(__ENV.HEDGE || 0)
const SLOW_PCT = Number(__ENV.SLOW_PCT || 1)

const page = new Trend('page_duration', true)
const calls = new Counter('server_calls')

export const options = {
  vus: Number(__ENV.VUS || 2),
  iterations: Number(__ENV.PAGES || 100),
  summaryTrendStats: ['med', 'p(90)', 'p(99)', 'max'],
}

// Un appel à un serveur : lent une fois sur 100.
function callServer() {
  calls.add(1)
  const ms = Math.random() * 100 < SLOW_PCT ? 1000 : 10
  return http.asyncRequest('GET', `${__ENV.BASE_URL}/slow?ms=${ms}`)
}

// Avec HEDGE : relancer une copie si la première tarde, et garder la plus rapide.
async function hedgedCall() {
  const first = callServer()
  if (!HEDGE) return first
  const timer = new Promise((resolve) => setTimeout(() => resolve('timeout'), HEDGE))
  const winner = await Promise.race([first, timer])
  if (winner !== 'timeout') return winner
  return Promise.race([first, callServer()])
}

export default async function () {
  const start = Date.now()
  await Promise.all(Array.from({ length: FANOUT }, hedgedCall))
  page.add(Date.now() - start)
}

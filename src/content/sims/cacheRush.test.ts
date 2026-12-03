import { describe, expect, it } from 'vitest'
import { simulateCacheRush } from './cacheRush'

const run = (placed: Record<string, string>, ttl: string, invalidation: string) =>
  simulateCacheRush({ placed, settings: { ttl, invalidation } })

describe('Cache des soldes', () => {
  it('sans rien, la base s’écroule', () => {
    expect(run({}, '30s', 'none').pass).toBe(false)
  })
  it('deux réplicas ne suffisent pas', () => {
    expect(run({ r1: 'replica', r2: 'replica' }, '30s', 'none').pass).toBe(false)
  })
  it('un TTL de 2 s laisse la base trop chargée', () => {
    expect(run({ cache: 'cache' }, '2s', 'delete').checks[0].ok).toBe(false)
  })
  it('sans invalidation, on sert des prix périmés', () => {
    const r = run({ cache: 'cache' }, '30s', 'none')
    expect(r.checks[0].ok).toBe(true)
    expect(r.checks[2].ok).toBe(false)
  })
  it('cache + TTL 30 s + invalidation réussit', () => {
    expect(run({ cache: 'cache' }, '30s', 'delete').pass).toBe(true)
  })
  it('les réplicas en retard polluent le cache', () => {
    expect(run({ cache: 'cache', r1: 'replica', r2: 'replica' }, '30s', 'delete').checks[2].ok).toBe(false)
  })
})

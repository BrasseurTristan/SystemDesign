import { describe, expect, it } from 'vitest'
import { simulateBlackFriday } from './blackFriday'

const all = { lb: 'lb', s1: 'server', s2: 'server', s3: 'old', s4: 'server', s5: 'server' }
const run = (placed: Record<string, string>, algo: string) => simulateBlackFriday({ placed, settings: { algo } })

describe('Black Friday', () => {
  it('le round-robin échoue même avec tous les serveurs', () => {
    const r = run(all, 'rr')
        expect(r.pass).toBe(false)
  })
  it('moins de connexions surcharge encore la vieille machine', () => {
    const r = run(all, 'lc')
    expect(r.pass).toBe(false)
  })
  it('pondéré réussit avec tous les serveurs', () => {
    const r = run(all, 'wrr')
        expect(r.pass).toBe(true)
  })
  it('échoue avec un serveur de moins, quel que soit l’algorithme', () => {
    const three = { lb: 'lb', s1: 'server', s2: 'server', s3: 'old', s4: 'server' }
    for (const a of ['rr', 'lc', 'wrr']) {
      const r = run(three, a)
      expect(r.pass).toBe(false)
    }
  })
  it('échoue sans répartiteur', () => {
    const { lb: _lb, ...noLb } = all
    expect(run(noLb, 'wrr').pass).toBe(false)
  })
  it('est déterministe', () => {
    expect(run(all, 'lc').checks).toEqual(run(all, 'lc').checks)
  })
})

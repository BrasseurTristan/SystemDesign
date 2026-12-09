import { describe, expect, it } from 'vitest'
import { simulateRide } from './rideSim'

const run = (store: string, assign: string, shard: string) => simulateRide({ placed: {}, settings: { store, assign, shard } })

describe('VTC : matching', () => {
  it('passe en mémoire, offre exclusive avec expiration, blocs de cellules', () => {
    const r = run('memory', 'exclusive', 'cells')
    expect(r.pass, JSON.stringify(r.checks)).toBe(true)
  })

  it('passe seulement avec cette combinaison', () => {
    for (const store of ['sql', 'memory'])
      for (const assign of ['first', 'lock', 'exclusive'])
        for (const shard of ['single', 'city', 'cells']) {
          const ok = store === 'memory' && assign === 'exclusive' && shard === 'cells'
          expect(run(store, assign, shard).pass, `${store} ${assign} ${shard}`).toBe(ok)
        }
  })

  it('la base SQL sature sur les positions, même découpée en blocs', () => {
    const r = run('sql', 'exclusive', 'cells')
    expect(r.checks[0].ok).toBe(false)
    expect(r.checks[1].ok).toBe(true)
    expect(r.insight).toMatch(/mémoire/)
  })

  it('le découpage par ville sature Paris au pic du concert', () => {
    const r = run('memory', 'exclusive', 'city')
    expect(r.checks[0].ok).toBe(false)
    expect(r.checks[0].detail).toMatch(/Paris/)
    expect(r.insight).toMatch(/hot spot/)
  })

  it('un seul nœud tient la soirée ordinaire, pas le pic', () => {
    const r = run('memory', 'exclusive', 'single')
    expect(r.checks[0].ok).toBe(false)
    const before = r.frames.find((f) => f.t === 2)!
    expect(before.badges?.s1?.status).not.toBe('hot')
  })

  it('lire puis écrire attribue des chauffeurs à deux passagers', () => {
    const r = run('memory', 'first', 'cells')
    expect(r.pass).toBe(false)
    expect(r.checks[1].ok).toBe(false)
    expect(r.checks[2].ok).toBe(true)
  })

  it('une réservation sans expiration laisse des passagers sans chauffeur', () => {
    const r = run('memory', 'lock', 'cells')
    expect(r.checks[1].ok).toBe(true)
    expect(r.checks[2].ok).toBe(false)
    expect(r.insight).toMatch(/expiration/)
  })

  it('chaque vérification échouée a un détail', () => {
    for (const store of ['sql', 'memory'])
      for (const assign of ['first', 'lock', 'exclusive'])
        for (const shard of ['single', 'city', 'cells'])
          for (const c of run(store, assign, shard).checks) expect(c.detail.length).toBeGreaterThan(0)
  })

  it('produit des frames et des événements, de façon déterministe', () => {
    const a = run('memory', 'first', 'city')
    const b = run('memory', 'first', 'city')
    expect(a.frames.length).toBeGreaterThan(10)
    expect(a.events.length).toBeGreaterThan(10)
    expect(a.checks).toEqual(b.checks)
  })
})

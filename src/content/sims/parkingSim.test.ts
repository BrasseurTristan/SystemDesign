import { describe, expect, it } from 'vitest'
import { buildLot, simulateParking } from './parkingSim'

const run = (fit: string, bus: string, leave: string) => simulateParking({ placed: {}, settings: { fit, bus, leave } })

describe('parking', () => {
  it('le parking a 2 niveaux de 20 places', () => {
    const lot = buildLot()
    expect(lot).toHaveLength(40)
    expect(lot.filter((s) => s.size === 2)).toHaveLength(20)
  })

  it('passe avec la plus petite place, 5 places consécutives et clear_spots()', () => {
    const r = run('smallest', 'consecutive5', 'clear')
    expect(r.pass, JSON.stringify(r.checks)).toBe(true)
  })

  it('passe seulement avec cette combinaison', () => {
    for (const fit of ['first', 'smallest'])
      for (const bus of ['one', 'any5', 'consecutive5'])
        for (const leave of ['forget', 'clear'])
          expect(run(fit, bus, leave).pass, `${fit} ${bus} ${leave}`).toBe(fit === 'smallest' && bus === 'consecutive5' && leave === 'clear')
  })

  it('chaque piège casse pour sa propre raison', () => {
    expect(run('first', 'consecutive5', 'clear').checks[0].ok).toBe(false)
    const any = run('smallest', 'any5', 'clear')
    expect(any.checks[1].ok).toBe(false)
    expect(any.checks[0].ok).toBe(true)
    const forget = run('smallest', 'consecutive5', 'forget')
    expect(forget.checks[0].ok).toBe(false)
    expect(forget.checks[1].ok).toBe(true)
    expect(run('smallest', 'one', 'clear').checks[1].ok).toBe(false)
  })

  it('produit des frames et des événements', () => {
    const r = run('smallest', 'consecutive5', 'clear')
    expect(r.frames.length).toBeGreaterThan(0)
    expect(r.events.length).toBeGreaterThan(0)
  })
})

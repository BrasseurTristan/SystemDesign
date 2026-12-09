import { describe, expect, it } from 'vitest'
import { hashKeys, runHashMap, simulateHashMap } from './hashMapSim'

const run = (collision: string, resize: string) => simulateHashMap({ placed: {}, settings: { collision, resize } })
const COLLISIONS = ['overwrite', 'chain']
const RESIZES = ['none', 'plusone', 'loadfactor']

describe('ood-hash-map', () => {
  it('passe avec le chaînage et le doublement à 2/3', () => {
    const r = run('chain', 'loadfactor')
    expect(r.pass, JSON.stringify(r.checks)).toBe(true)
  })

  it('passe seulement avec cette combinaison', () => {
    for (const c of COLLISIONS)
      for (const z of RESIZES) expect(run(c, z).pass, `${c} ${z}`).toBe(c === 'chain' && z === 'loadfactor')
  })

  it('les clés sont distinctes et déterministes', () => {
    expect(new Set(hashKeys()).size).toBe(200)
    expect(hashKeys()).toEqual(hashKeys())
  })

  it('une seule case par bucket perd des clés, quelle que soit la taille', () => {
    for (const z of RESIZES) {
      const r = run('overwrite', z)
      expect(r.checks[0].ok, z).toBe(false)
    }
  })

  it('sans redimensionnement, les chaînes s’allongent', () => {
    const x = runHashMap('chain', 'none')
    expect(x.lost).toBe(0)
    expect(x.avgCompares).toBeGreaterThan(10)
    expect(run('chain', 'none').checks[1].ok).toBe(false)
  })

  it('un bucket de plus à chaque insertion coûte un rehash par set', () => {
    const r = run('chain', 'plusone')
    expect(r.checks[0].ok && r.checks[1].ok).toBe(true)
    expect(r.checks[2].ok).toBe(false)
    expect(runHashMap('chain', 'plusone').setCost).toBeGreaterThan(20 * runHashMap('chain', 'loadfactor').setCost)
  })

  it('le doublement garde le load factor sous 2/3', () => {
    const x = runHashMap('chain', 'loadfactor')
    for (const s of x.trace) expect(s.load).toBeLessThanOrEqual(2 / 3)
    expect(x.finalSize).toBe(512)
  })

  it('est déterministe et anime les appels', () => {
    const a = run('chain', 'loadfactor')
    expect(a.events).toEqual(run('chain', 'loadfactor').events)
    expect(a.frames.length).toBe(64)
    expect(a.events.length).toBeGreaterThan(0)
  })

  it('chaque vérification a un détail et chaque échec une explication', () => {
    for (const c of COLLISIONS)
      for (const z of RESIZES) {
        const r = run(c, z)
        for (const k of r.checks) expect(k.detail.length).toBeGreaterThan(0)
        expect(r.insight).not.toMatch(/^Presque/)
      }
  })
})

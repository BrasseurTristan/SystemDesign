import { describe, expect, it } from 'vitest'
import { growth, growthTraffic, simulateGrowth } from './growthSim'

const run = (sessions: string, reads: string) => simulateGrowth({ placed: {}, settings: { sessions, reads } })

describe('growthSim', () => {
  it('passe avec les sessions dans un cache partagé et un cache devant la base', () => {
    const r = run('store', 'cache')
    expect(r.pass, JSON.stringify(r.checks)).toBe(true)
    expect(r.checks.every((c) => c.ok)).toBe(true)
  })

  it('passe seulement avec cette combinaison', () => {
    for (const s of growth.settings[0].options.map((o) => o.value))
      for (const rd of growth.settings[1].options.map((o) => o.value))
        expect(run(s, rd).pass, `${s} ${rd}`).toBe(s === 'store' && rd === 'cache')
  })

  it('échoue avec les sessions en mémoire locale : des utilisateurs sont déconnectés', () => {
    const r = run('local', 'cache')
    expect(r.pass).toBe(false)
    expect(r.checks[0].ok).toBe(true)
    expect(r.checks[1].ok).toBe(false)
  })

  it('échoue avec les sessions dans la base : la base sature', () => {
    const r = run('db', 'cache')
    expect(r.checks[0].ok).toBe(false)
    expect(r.checks[1].ok).toBe(true)
  })

  it('échoue avec un CDN, une base plus grosse ou deux read replicas', () => {
    for (const rd of ['cdn', 'bigger', 'replicas']) {
      const r = run('store', rd)
      expect(r.checks[0].ok, rd).toBe(false)
      expect(r.checks[1].ok, rd).toBe(true)
      expect(r.insight.length).toBeGreaterThan(40)
    }
  })

  it('le trafic monte, plafonne puis redescend', () => {
    expect(growthTraffic(0)).toBeCloseTo(0.35)
    expect(growthTraffic(5)).toBe(1)
    expect(growthTraffic(15)).toBeCloseTo(0.35)
  })

  it('produit des frames et des événements, et ajoute puis retire le 3e serveur', () => {
    const r = run('store', 'cache')
    expect(r.frames.length).toBe(64)
    expect(r.events.length).toBeGreaterThan(20)
    expect(r.frames[0].hidden).toContain('w3')
    expect(r.frames[24].hidden).not.toContain('w3')
    expect(r.frames[60].hidden).toContain('w3')
  })

  it('est déterministe', () => {
    expect(run('local', 'replicas')).toEqual(run('local', 'replicas'))
  })
})

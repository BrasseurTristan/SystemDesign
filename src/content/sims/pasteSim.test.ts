import { describe, expect, it } from 'vitest'
import { dbVolume, simulatePaste } from './pasteSim'

const run = (store: string, front: string) => simulatePaste({ placed: {}, settings: { store, front } })

describe('pastebin', () => {
  it('passe avec l’object storage et un CDN au TTL borné', () => {
    const r = run('object', 'ttl')
    expect(r.pass, JSON.stringify(r.checks)).toBe(true)
  })

  it('passe seulement avec cette combinaison', () => {
    for (const store of ['db', 'object'])
      for (const front of ['none', 'forever', 'ttl'])
        expect(run(store, front).pass, `${store} ${front}`).toBe(store === 'object' && front === 'ttl')
  })

  it('le texte en base fait déborder les disques', () => {
    expect(dbVolume('db')).toBeGreaterThan(4)
    expect(dbVolume('object')).toBeLessThan(1)
    const r = run('db', 'ttl')
    expect(r.checks[1].ok).toBe(false)
    expect(r.checks[0].ok && r.checks[2].ok).toBe(true)
  })

  it('sans CDN, la base sature pendant le pic viral', () => {
    const r = run('object', 'none')
    expect(r.checks[0].ok).toBe(false)
    expect(r.checks[1].ok && r.checks[2].ok).toBe(true)
    expect(r.frames.some((f) => f.load.db > 1)).toBe(true)
  })

  it('un CDN qui garde tout 1 an sert des pastes expirées', () => {
    const r = run('object', 'forever')
    expect(r.checks[2].ok).toBe(false)
    expect(r.checks[0].ok && r.checks[1].ok).toBe(true)
  })

  it('est déterministe et anime la lecture', () => {
    const a = run('object', 'ttl')
    const b = run('object', 'ttl')
    expect(a.events).toEqual(b.events)
    expect(a.frames.length).toBe(64)
    expect(a.events.length).toBeGreaterThan(0)
    expect(a.frames[0].hidden).toEqual([])
    expect(run('db', 'none').frames[0].hidden).toEqual(['cdn', 'blob'])
  })

  it('chaque vérification a un détail et chaque échec une explication', () => {
    for (const store of ['db', 'object'])
      for (const front of ['none', 'forever', 'ttl']) {
        const r = run(store, front)
        for (const c of r.checks) expect(c.detail.length).toBeGreaterThan(0)
        expect(r.insight).not.toMatch(/^Presque/)
      }
  })
})

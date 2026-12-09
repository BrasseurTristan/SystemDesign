import { describe, expect, it } from 'vitest'
import { lruTrace, runLru, simulateLru } from './lruSim'

const run = (structure: string, evict: string, touch: string) => simulateLru({ placed: {}, settings: { structure, evict, touch } })
const STRUCTURES = ['list', 'dict', 'dictlist']
const EVICTS = ['head', 'tail']
const TOUCHES = ['set', 'move']

describe('ood-lru-cache', () => {
  it('passe avec dict + liste doublement chaînée, éviction en queue, get qui remet en tête', () => {
    const r = run('dictlist', 'tail', 'move')
    expect(r.pass, JSON.stringify(r.checks)).toBe(true)
  })

  it('passe seulement avec cette combinaison', () => {
    for (const s of STRUCTURES)
      for (const e of EVICTS)
        for (const t of TOUCHES)
          expect(run(s, e, t).pass, `${s} ${e} ${t}`).toBe(s === 'dictlist' && e === 'tail' && t === 'move')
  })

  it('la trace est déterministe', () => {
    expect(lruTrace()).toEqual(lruTrace())
    expect(lruTrace().length).toBe(2000)
  })

  it('évincer la tête jette l’entrée la plus récente', () => {
    const r = runLru('dictlist', 'head', 'move')
    expect(r.wrong).toBe(r.evictions)
    expect(r.hits).toBeLessThan(runLru('dictlist', 'tail', 'move').hits)
  })

  it('si get ne remet pas en tête, le cache devient un FIFO', () => {
    const r = run('dictlist', 'tail', 'set')
    expect(r.checks[0].ok).toBe(false)
    expect(r.checks[1].ok).toBe(true)
  })

  it('l’ordre est le même quelle que soit la structure, seul le coût change', () => {
    for (const s of ['list', 'dict']) {
      const r = run(s, 'tail', 'move')
      expect(r.checks[0].ok, s).toBe(true)
      expect(r.checks[1].ok, s).toBe(false)
      expect(runLru(s, 'tail', 'move').hits).toBe(runLru('dictlist', 'tail', 'move').hits)
    }
  })

  it('est déterministe et anime les appels', () => {
    const a = run('dictlist', 'tail', 'move')
    expect(a.events).toEqual(run('dictlist', 'tail', 'move').events)
    expect(a.frames.length).toBe(64)
    expect(a.events.length).toBeGreaterThan(0)
    expect(a.frames[0].hidden).toEqual([])
    expect(run('dict', 'tail', 'move').frames[0].hidden).toEqual(['list', 'head', 'tail'])
  })

  it('chaque vérification a un détail et chaque échec une explication', () => {
    for (const s of STRUCTURES)
      for (const e of EVICTS)
        for (const t of TOUCHES) {
          const r = run(s, e, t)
          for (const c of r.checks) expect(c.detail.length).toBeGreaterThan(0)
          expect(r.insight).not.toMatch(/^Presque/)
        }
  })
})

import { describe, expect, it } from 'vitest'
import { callArrivals, runCallCenter, simulateCallCenter } from './callCenterSim'

const run = (queue: string, dispatch: string, onFree: string) => simulateCallCenter({ placed: {}, settings: { queue, dispatch, onFree } })

describe('centre d’appels', () => {
  it('passe avec une deque, la cascade et la reprise de la file', () => {
    const r = run('deque', 'cascade', 'pull')
    expect(r.pass, JSON.stringify(r.checks)).toBe(true)
  })

  it('passe seulement avec cette combinaison', () => {
    for (const queue of ['list', 'stack', 'deque'])
      for (const dispatch of ['own-rank', 'cascade', 'any-free'])
        for (const onFree of ['nothing', 'pull'])
          expect(run(queue, dispatch, onFree).pass, `${queue} ${dispatch} ${onFree}`).toBe(queue === 'deque' && dispatch === 'cascade' && onFree === 'pull')
  })

  it('sans reprise de la file, des appels restent sans réponse', () => {
    const r = run('deque', 'cascade', 'nothing')
    expect(r.checks[0].ok).toBe(false)
  })

  it('list.pop(0) coûte bien plus qu’une deque', () => {
    const list = runCallCenter({ queue: 'list', dispatch: 'cascade', onFree: 'pull' })
    const deque = runCallCenter({ queue: 'deque', dispatch: 'cascade', onFree: 'pull' })
    expect(list.avgCost).toBeGreaterThan(3 * deque.avgCost)
    const r = run('list', 'cascade', 'pull')
    expect(r.checks[3].ok).toBe(false)
    expect(r.checks[0].ok && r.checks[1].ok && r.checks[2].ok).toBe(true)
  })

  it('une pile fait attendre les premiers appelants', () => {
    const r = run('stack', 'cascade', 'pull')
    expect(r.checks[2].ok).toBe(false)
    expect(r.checks[0].ok && r.checks[1].ok && r.checks[3].ok).toBe(true)
  })

  it('chaque rang pour soi laisse des supervisors inactifs pendant le pic', () => {
    const s = runCallCenter({ queue: 'deque', dispatch: 'own-rank', onFree: 'pull' })
    expect(s.idleWhileWaiting).toBeGreaterThan(0)
    expect(s.misrouted).toBe(0)
  })

  it('le premier libre confie des appels à un rang trop bas', () => {
    expect(runCallCenter({ queue: 'deque', dispatch: 'any-free', onFree: 'pull' }).misrouted).toBeGreaterThan(0)
  })

  it('est déterministe et anime la matinée', () => {
    expect(callArrivals().length).toBe(77)
    const a = run('deque', 'cascade', 'pull')
    const b = run('deque', 'cascade', 'pull')
    expect(a.checks).toEqual(b.checks)
    expect(a.frames.length).toBeGreaterThan(50)
    expect(a.events.length).toBeGreaterThan(10)
  })
})

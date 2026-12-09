import { describe, expect, it } from 'vitest'
import { simulateTicketing } from './ticketSim'

const run = (lock: string, hold: string, room: string) => simulateTicketing({ placed: {}, settings: { lock, hold, room } })
const check = (lock: string, hold: string, room: string, label: string) => run(lock, hold, room).checks.find((c) => c.label.startsWith(label))!

describe('ticketing', () => {
  it('passe avec UPDATE conditionnel, hold de 10 min et waiting room', () => {
    const r = run('cond', '10m', 'yes')
    expect(r.pass, JSON.stringify(r.checks)).toBe(true)
  })

  it('passe seulement avec cette combinaison', () => {
    for (const lock of ['none', 'read', 'cond'])
      for (const hold of ['none', '10m', '24h'])
        for (const room of ['no', 'yes'])
          expect(run(lock, hold, room).pass, `${lock} ${hold} ${room}`).toBe(lock === 'cond' && hold === '10m' && room === 'yes')
  })

  it('lire puis écrire laisse passer des ventes en double, même avec la waiting room', () => {
    const c = check('read', '10m', 'yes', 'Aucune place')
    expect(c.ok).toBe(false)
    expect(c.detail).toMatch(/deux personnes/)
  })

  it('un UPDATE sans condition vend bien plus de places en double que lire puis écrire', () => {
    const none = run('none', '10m', 'yes').frames.at(-1)!.metrics.doubles
    const read = run('read', '10m', 'yes').frames.at(-1)!.metrics.doubles
    expect(none).toBeGreaterThan(read * 10)
  })

  it('sans waiting room, l’API est noyée même avec le bon verrou', () => {
    expect(check('cond', '10m', 'no', 'Erreurs').ok).toBe(false)
    expect(check('cond', '10m', 'no', 'Aucune place').ok).toBe(true)
  })

  it('sans hold, des acheteurs perdent leur place en payant', () => {
    const c = check('cond', 'none', 'yes', '≤')
    expect(c.ok).toBe(false)
    expect(check('cond', 'none', 'yes', 'Aucune place').ok).toBe(true)
  })

  it('un hold de 24 h bloque les places abandonnées', () => {
    const r = run('cond', '24h', 'yes')
    expect(check('cond', '24h', 'yes', '≥').ok).toBe(false)
    expect(r.checks.filter((c) => !c.ok)).toHaveLength(1)
  })

  it('anime la vente', () => {
    const r = run('cond', '10m', 'yes')
    expect(r.frames.length).toBeGreaterThan(50)
    expect(r.events.length).toBeGreaterThan(20)
    expect(r.insight).toMatch(/Ça tient/)
  })
})

import { describe, expect, it } from 'vitest'
import { simulateNotify } from './notifySim'

const run = (queues: string, retry: string, dedup: string) => simulateNotify({ placed: {}, settings: { queues, retry, dedup } })

describe('notifications', () => {
  it('passe avec une queue par canal, backoff + DLQ et une clé par événement', () => {
    const r = run('per-channel', 'backoff', 'event')
    expect(r.pass, JSON.stringify(r.checks)).toBe(true)
  })

  it('passe seulement avec cette combinaison', () => {
    for (const queues of ['shared', 'per-channel'])
      for (const retry of ['none', 'immediate', 'backoff'])
        for (const dedup of ['none', 'uuid', 'event'])
          expect(run(queues, retry, dedup).pass, `${queues} ${retry} ${dedup}`).toBe(
            queues === 'per-channel' && retry === 'backoff' && dedup === 'event',
          )
  })

  it('une file commune bloque les push pendant la panne SMS, même avec backoff', () => {
    const r = run('shared', 'backoff', 'event')
    expect(r.pass).toBe(false)
    expect(r.checks[0].ok).toBe(false)
    expect(r.checks[1].ok).toBe(true)
    expect(r.checks[2].ok).toBe(true)
  })

  it('sans retry ou avec des retries immédiats, les SMS de la panne sont perdus', () => {
    for (const retry of ['none', 'immediate']) {
      const r = run('per-channel', retry, 'event')
      expect(r.checks[1].ok, retry).toBe(false)
      expect(r.checks[0].ok, retry).toBe(true)
    }
  })

  it('un UUID par message ne reconnaît pas un événement republié', () => {
    for (const dedup of ['none', 'uuid']) {
      const r = run('per-channel', 'backoff', dedup)
      expect(r.checks[2].ok, dedup).toBe(false)
      expect(r.checks[2].detail).toMatch(/deux fois/)
    }
  })

  it('les numéros invalides vont dans la DLQ', () => {
    expect(run('per-channel', 'backoff', 'event').checks[1].detail).toMatch(/DLQ/)
  })

  it('produit des frames et des événements', () => {
    const r = run('per-channel', 'backoff', 'event')
    expect(r.frames.length).toBe(120)
    expect(r.events.length).toBeGreaterThan(50)
    expect(r.insight).toMatch(/Ça tient/)
    expect(r.frames.some((f) => f.down.includes('sms'))).toBe(true)
  })
})

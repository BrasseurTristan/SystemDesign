import { describe, expect, it } from 'vitest'
import { runChatServer, simulateChatServer } from './chatServerSim'

const run = (friends: string, approve: string, chat: string) => simulateChatServer({ placed: {}, settings: { friends, approve, chat } })

describe('serveur de chat', () => {
  it('passe avec un dict, une approbation des deux côtés et un PrivateChat partagé', () => {
    const r = run('dict', 'both', 'shared')
    expect(r.pass, JSON.stringify(r.checks)).toBe(true)
  })

  it('passe seulement avec cette combinaison', () => {
    for (const friends of ['list', 'dict'])
      for (const approve of ['one-side', 'keep', 'both'])
        for (const chat of ['new', 'sender', 'shared'])
          expect(run(friends, approve, chat).pass, `${friends} ${approve} ${chat}`).toBe(friends === 'dict' && approve === 'both' && chat === 'shared')
  })

  it('une amitié à sens unique bloque les messages de celui qui a demandé', () => {
    const r = run('dict', 'one-side', 'shared')
    expect(r.checks[0].ok).toBe(false)
    expect(r.checks[1].ok && r.checks[2].ok && r.checks[3].ok).toBe(true)
  })

  it('garder les demandes traitées les laisse en attente', () => {
    const r = run('dict', 'keep', 'shared')
    expect(r.checks[1].ok).toBe(false)
    expect(r.checks[0].ok && r.checks[2].ok && r.checks[3].ok).toBe(true)
  })

  it('un PrivateChat chez l’expéditeur seulement en crée deux par paire', () => {
    const s = runChatServer({ friends: 'dict', approve: 'both', chat: 'sender' })
    const ok = runChatServer({ friends: 'dict', approve: 'both', chat: 'shared' })
    expect(s.duplicatePairs).toBeGreaterThan(0)
    expect(s.chats).toBe(2 * ok.chats)
  })

  it('une liste d’amis coûte un parcours à chaque message', () => {
    const r = run('list', 'both', 'shared')
    expect(r.checks[3].ok).toBe(false)
    expect(r.checks[0].ok && r.checks[1].ok && r.checks[2].ok).toBe(true)
    expect(runChatServer({ friends: 'list', approve: 'both', chat: 'shared' }).avgCheckCost).toBeGreaterThan(5)
  })

  it('est déterministe et anime les échanges', () => {
    const a = run('dict', 'both', 'shared')
    const b = run('dict', 'both', 'shared')
    expect(a.checks).toEqual(b.checks)
    expect(a.frames.length).toBeGreaterThan(50)
    expect(a.events.length).toBeGreaterThan(10)
  })
})

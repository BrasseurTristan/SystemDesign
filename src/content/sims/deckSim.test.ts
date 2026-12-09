import { describe, expect, it } from 'vitest'
import { bestScore, scoreWith, shuffledDeck, simulateDeck } from './deckSim'

const run = (ace: string, deal: string) => simulateDeck({ placed: {}, settings: { ace, deal } })

describe('jeu de cartes', () => {
  it('le paquet a 52 cartes, 4 de chaque valeur', () => {
    const deck = shuffledDeck()
    expect(deck).toHaveLength(52)
    for (let v = 1; v <= 13; v++) expect(deck.filter((c) => c === v)).toHaveLength(4)
  })

  it('compte l’as au mieux', () => {
    expect(bestScore([1, 13])).toBe(21)
    expect(bestScore([1, 7, 8])).toBe(16)
    expect(bestScore([1, 1])).toBe(12)
    expect(bestScore([10, 12, 5])).toBe(25)
    expect(scoreWith('one', [1, 13])).toBe(11)
    expect(scoreWith('eleven', [1, 7, 8])).toBe(26)
  })

  it('passe avec as à 1 ou 11 et un index de distribution', () => {
    const r = run('both', 'index')
    expect(r.pass, JSON.stringify(r.checks)).toBe(true)
  })

  it('passe seulement avec cette combinaison', () => {
    for (const ace of ['one', 'eleven', 'both'])
      for (const deal of ['pop0', 'index', 'random'])
        expect(run(ace, deal).pass, `${ace} ${deal}`).toBe(ace === 'both' && deal === 'index')
  })

  it('chaque piège casse sa propre vérification', () => {
    expect(run('one', 'index').checks[0].ok).toBe(false)
    expect(run('eleven', 'index').checks[0].ok).toBe(false)
    const pop = run('both', 'pop0')
    expect(pop.checks[2].ok).toBe(false)
    expect(pop.checks[0].ok && pop.checks[1].ok).toBe(true)
    const random = run('both', 'random')
    expect(random.checks[1].ok).toBe(false)
    expect(random.checks[2].ok).toBe(true)
  })

  it('produit des frames et des événements', () => {
    const r = run('both', 'index')
    expect(r.frames.length).toBeGreaterThan(0)
    expect(r.events.length).toBeGreaterThan(0)
  })
})

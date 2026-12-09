import { describe, expect, it } from 'vitest'
import { simulateCrawler } from './crawlerSim'

const run = (frontier: string, dedupe: string, polite: string) => simulateCrawler({ placed: {}, settings: { frontier, dedupe, polite } })
const check = (r: ReturnType<typeof run>, label: string) => r.checks.find((c) => c.label.startsWith(label))!

describe('web crawler', () => {
  it('passe avec une file par site, URL + signature, robots.txt et délai', () => {
    const r = run('per-host', 'url-content', 'robots-delay')
    expect(r.pass, JSON.stringify(r.checks)).toBe(true)
  })

  it('passe seulement avec cette combinaison', () => {
    for (const frontier of ['global', 'per-host'])
      for (const dedupe of ['none', 'url', 'url-content'])
        for (const polite of ['ignore', 'robots', 'robots-delay'])
          expect(run(frontier, dedupe, polite).pass, `${frontier} ${dedupe} ${polite}`).toBe(
            frontier === 'per-host' && dedupe === 'url-content' && polite === 'robots-delay',
          )
  })

  it('une file globale sans délai martèle le forum', () => {
    const r = run('global', 'url-content', 'robots')
    expect(check(r, 'Aucun site martelé').ok).toBe(false)
  })

  it('une file globale avec délai protège le forum mais bloque les workers', () => {
    const r = run('global', 'url-content', 'robots-delay')
    expect(check(r, 'Aucun site martelé').ok).toBe(true)
    expect(check(r, '≥').ok).toBe(false)
  })

  it('une file par site sans délai enchaîne quand même les requêtes', () => {
    expect(check(run('per-host', 'url-content', 'robots'), 'Aucun site martelé').ok).toBe(false)
  })

  it('ignorer robots.txt fait entrer dans le calendrier infini', () => {
    const r = run('per-host', 'url-content', 'ignore')
    expect(check(r, 'robots.txt').ok).toBe(false)
    expect(check(r, '≥').ok).toBe(false)
  })

  it('sans dédoublonnage, les cycles font chuter les pages nouvelles', () => {
    expect(check(run('per-host', 'none', 'robots-delay'), '≥').ok).toBe(false)
  })

  it('le dédoublonnage par URL seul laisse passer les copies', () => {
    const r = run('per-host', 'url', 'robots-delay')
    expect(check(r, '≥').ok).toBe(true)
    expect(check(r, 'Aucun doublon').ok).toBe(false)
  })

  it('produit des frames et des événements', () => {
    const r = run('per-host', 'url-content', 'robots-delay')
    expect(r.frames.length).toBeGreaterThan(10)
    expect(r.events.length).toBeGreaterThan(10)
    expect(r.insight).toMatch(/Ça tient/)
  })
})

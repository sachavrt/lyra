// Date de création d'une note (`created`) : une copie faite depuis la note ouverte naît au moment de la copie.
import { test, expect } from 'vitest'
import { avecLyra, jeuExploration } from './exploration-aides.mjs'
import { HORLOGE } from './capturer.mjs'

test('dupliquer la note ouverte : la copie est datée de maintenant, pas de la création de l’original', async () => {
  const jeu = jeuExploration()
  const original = jeu.notes.find((n) => !n.deleted && !n.chat && n.space !== 'ia')
  original.created = 1000
  const erreurs = await avecLyra(jeu, async ({ page, clic, attendre }) => {
    await clic('notes')
    await clic(`open:${original.id}`)
    await clic('more')
    await clic('duplicate')
    await attendre(1500)
    const notes = JSON.parse(await page.evaluate(() => localStorage.lyra)).notes
    const copie = notes.find((n) => n.id !== original.id && n.title.startsWith(original.title))
    expect(copie).toBeTruthy()
    expect(Math.abs(copie.created - HORLOGE.getTime())).toBeLessThan(60000)
    expect(notes.find((n) => n.id === original.id).created).toBe(1000)
  })
  expect(erreurs).toEqual([])
})

test('modifier une note d’avant la 2.3 lui donne pour date de création sa dernière modification d’avant, pas aujourd’hui', async () => {
  const jeu = jeuExploration()
  const ancienne = jeu.notes.find((n) => !n.deleted && !n.chat && n.space !== 'ia')
  const temoin = jeu.notes.find((n) => n !== ancienne && !n.deleted && !n.chat && n.space !== 'ia')
  for (const note of jeu.notes) delete note.created // un espace de la 2.2 : aucune note n'a de date de création
  ancienne.edited = Date.parse('2024-03-01T10:00:00Z')
  temoin.edited = Date.parse('2024-03-02T10:00:00Z')
  const erreurs = await avecLyra(jeu, async ({ page, clic, attendre }) => {
    await clic('notes')
    await clic(`open:${ancienne.id}`)
    await page.locator('.ProseMirror').click()
    await page.keyboard.press('Meta+ArrowDown')
    await page.keyboard.type(' Ajout.')
    await attendre(1500)
    const notes = JSON.parse(await page.evaluate(() => localStorage.lyra)).notes
    const relue = notes.find((n) => n.id === ancienne.id)
    expect(relue.body).toContain('Ajout.')
    expect(Math.abs(relue.edited - HORLOGE.getTime())).toBeLessThan(60000)
    expect(relue.created).toBe(Date.parse('2024-03-01T10:00:00Z'))
    expect(notes.find((n) => n.id === temoin.id).created).toBe(Date.parse('2024-03-02T10:00:00Z'))
  })
  expect(erreurs).toEqual([])
})

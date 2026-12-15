// « Mon univers » référence toutes les notes : celles de l'espace Notes et celles de l'espace IA.
import { test, expect } from 'vitest'
import { webkit } from 'playwright'
import { servir, ouvrir } from './capturer.mjs'
import { fausseCoqueIA } from './coque-ia.mjs'
import { espaceIA, PROJETS } from '../jeux/espace-ia.mjs'

async function avecLyra(jeu, fn) {
  const { url, fermer } = await servir('interface/dist')
  const navigateur = await webkit.launch()
  try {
    const { page, erreurs } = await ouvrir(navigateur, url, JSON.stringify(jeu), { avant: fausseCoqueIA })
    const attendre = async (ms = 500) => {
      await page.waitForTimeout(60)
      await page.clock.runFor(ms)
    }
    await fn({ page, attendre })
    expect(erreurs).toEqual([])
  } finally {
    await navigateur.close()
    fermer()
  }
}
const lisibles = (jeu) => jeu.notes.filter((n) => !n.deleted && !n.chat && !n.box && !n.boxa)
const sousTitre = (page) => page.locator('main .top small').first().innerText()

test('l’Univers compte les notes des deux espaces', async () => {
  const jeu = espaceIA()
  const toutes = lisibles(jeu)
  expect(toutes.some((n) => n.space === 'ia')).toBe(true)
  expect(toutes.some((n) => n.space !== 'ia')).toBe(true)
  await avecLyra(jeu, async ({ page }) => {
    expect(await page.locator('main h1').first().innerText()).toBe('Mon univers')
    expect(await sousTitre(page)).toContain(toutes.length + ' notes')
  })
})

test('le filtre de l’Univers propose les projets, et n’en montre alors que les notes', async () => {
  const jeu = espaceIA()
  const atlas = lisibles(jeu).filter((n) => n.space === 'ia' && n.project === PROJETS.atlas)
  expect(atlas.length).toBeGreaterThan(1)
  await avecLyra(jeu, async ({ page, attendre }) => {
    expect(await page.locator('#filter optgroup[label="Projets"] option').allInnerTexts()).toEqual(['Atlas', 'Boréal', 'Comète'])
    await page.locator('#filter').selectOption(PROJETS.atlas)
    await attendre()
    expect(await sousTitre(page)).toContain(atlas.length + ' notes')
    expect(await page.locator('main .picker .cut').innerText()).toBe('Atlas')
  })
})

test('sans projet ni note IA, le filtre de l’Univers reste celui de la 1.0', async () => {
  const jeu = espaceIA()
  jeu.projects = []
  jeu.notes = jeu.notes.filter((n) => n.space !== 'ia')
  await avecLyra(jeu, async ({ page }) => {
    expect(await page.locator('#filter optgroup').count()).toBe(0)
    expect(await page.locator('main .picker .cut').innerText()).toBe('Toutes les collections')
  })
})

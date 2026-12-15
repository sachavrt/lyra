// La vitrine à l'écran : l'espace de démonstration s'ouvre sans erreur, le script des captures du dépôt
// (outils/captures-vitrine.mjs) prend une image par forme de la galaxie, et un espace neuf montre les exemples anglais.
import { test, expect } from 'vitest'
import { webkit } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import { PNG } from 'pngjs'
import { servir, ouvrir } from './capturer.mjs'
import { FORMES } from '../../interface/src/univers/reglages.js'
import { CAPTURES, listeDesCaptures, capturerVitrine, SORTIE } from '../../outils/captures-vitrine.mjs'
import { FICHIER_VITRINE } from '../../outils/vitrine.mjs'

const FIXES = ['universe-note', 'universe-immersive', 'notes', 'note', 'search', 'ai-dashboard', 'ai-project', 'ai-note', 'settings', 'universe-galaxy-fr', 'hero']

test('une capture par forme de la galaxie, lue dans FORMES, puis les écrans du dépôt', () => {
  expect(CAPTURES.map((c) => c.nom)).toEqual([...FORMES.map((f) => 'universe-' + f[2]), ...FIXES])
  // Une forme ajoutée à l'app est photographiée sans toucher au script, avec `shape` à son rang.
  const demain = listeDesCaptures([...FORMES, ['Waves', 'Vague', 'wave'], ['Shell', 'Coquillage', 'shell']])
  expect(demain.map((c) => c.nom)).toEqual([...FORMES.map((f) => 'universe-' + f[2]), 'universe-wave', 'universe-shell', ...FIXES])
  expect(demain.find((c) => c.nom === 'universe-shell').reglages).toEqual({ shape: FORMES.length + 1 })
  expect(typeof demain.find((c) => c.nom === 'universe-shell').etapes).toBe('function')
})

test('docs/screenshots contient chaque capture, en JPEG (sinon : node outils/captures-vitrine.mjs)', () => {
  const presentes = fs.readdirSync(SORTIE).filter((f) => !f.startsWith('.')).sort()
  expect(presentes).toEqual(CAPTURES.map((c) => c.nom + '.jpg').sort())
  // Un JPEG commence par FF D8 ; aucune image ne dépasse 2 Mo (le README les charge toutes).
  for (const fichier of presentes) {
    const octets = fs.readFileSync(path.join(SORTIE, fichier))
    expect([fichier, octets[0], octets[1]]).toEqual([fichier, 0xff, 0xd8])
    expect(octets.length, fichier).toBeLessThan(2 * 1024 * 1024)
  }
})

test('le script capture la vitrine sans erreur de page ; « --seulement » n’en refait que quelques-unes', async () => {
  const images = await capturerVitrine({ seulement: ['universe-note', 'ai-note'] })
  expect(Object.keys(images)).toEqual(['universe-note', 'ai-note'])
  for (const png of Object.values(images)) {
    const { width, height } = PNG.sync.read(png)
    expect([width, height]).toEqual([1440, 900])
  }
  // Le haut du README est pris en double densité.
  const { width } = PNG.sync.read((await capturerVitrine({ seulement: ['hero'] })).hero)
  expect(width).toBe(2880)
  await expect(capturerVitrine({ seulement: ['inconnue'] })).rejects.toThrow(/captures inconnues/)
})

async function avecPage(espace, suite) {
  const { url, fermer } = await servir('interface/dist')
  const navigateur = await webkit.launch()
  try {
    const { page, erreurs } = await ouvrir(navigateur, url, espace)
    await suite(page)
    expect(erreurs).toEqual([])
  } finally { await navigateur.close(); fermer() }
}

test('la vitrine s’ouvre dans l’app : toutes ses notes lisibles sont dans l’Univers, collections et projets dans la barre', async () => {
  const texte = fs.readFileSync(FICHIER_VITRINE, 'utf8')
  const vitrine = JSON.parse(texte)
  await avecPage(texte, async (page) => {
    expect(await page.locator('main h1').textContent()).toBe('My universe')
    expect(await page.locator('main .top small').textContent()).toContain(String(vitrine.notes.filter((n) => !n.chat).length))
    for (const collection of vitrine.folders) await expect(page.locator(`aside [data-a="folder:${collection.id}"]`).count()).resolves.toBe(1)
    await page.locator('[data-a="espace:ia"]').first().click()
    await page.clock.runFor(400)
    for (const projet of vitrine.projects) await expect(page.locator(`#projets [data-a="iaProjet:${projet.id}"]`).count()).resolves.toBe(1)
    // Rien n'a été réécrit dans les notes à l'ouverture.
    expect(JSON.parse(await page.evaluate(() => localStorage.lyra)).notes).toEqual(vitrine.notes)
  })
})

test('un espace neuf s’ouvre en anglais, avec les notes d’exemple anglaises', async () => {
  await avecPage(null, async (page) => {
    expect(await page.locator('main h1').textContent()).toBe('My universe')
    const espace = JSON.parse(await page.evaluate(() => localStorage.lyra))
    expect(espace.prefs.lang).toBe('en')
    expect(espace.folders.map((f) => f.name)).toEqual(['Ideas', 'Projects', 'Studio', 'Reading', 'Personal', 'Learning'])
    await page.locator('[data-a="notes"]').first().click()
    await page.clock.runFor(400)
    const titres = await page.locator('#items article h3').allTextContents()
    expect(titres.length).toBe(35)
    expect(titres).toContain('Digital garden')
    expect(titres.join(' ')).not.toMatch(/[àâäçéèêëîïôöùûü]/)
    // Les liens des exemples mènent quelque part : la note ouverte liste ses liens entrants.
    await page.locator('#items article', { has: page.locator('h3', { hasText: /^Digital garden$/ }) }).click()
    await page.clock.runFor(900)
    expect(await page.locator('#links button').count()).toBeGreaterThan(0)
  })
})

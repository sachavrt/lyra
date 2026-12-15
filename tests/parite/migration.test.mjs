import { test, expect } from 'vitest'
import { webkit } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import { servir, ouvrir, RACINE } from './capturer.mjs'

async function espaceApresOuverture(jeu) {
  const { url, fermer } = await servir('interface/dist')
  const navigateur = await webkit.launch()
  try {
    const { page, erreurs } = await ouvrir(navigateur, url, jeu)
    await page.clock.runFor(1000)
    expect(erreurs).toEqual([])
    return JSON.parse(await page.evaluate(() => localStorage.lyra))
  } finally { await navigateur.close(); fermer() }
}

test('un espace de la 1.0 est réécrit en version 2 dès l’ouverture, notes intactes', async () => {
  const v1 = fs.readFileSync(path.join(RACINE, 'tests/jeux/espace-exemples.json'), 'utf8')
  const apres = await espaceApresOuverture(v1)
  expect(apres.version).toBe(2)
  expect(apres.projects).toEqual([])
  // Depuis la 2.3, l'enregistrement date chaque note : `created` reprend sa dernière modification (univers/filtres.js).
  expect(apres.notes).toEqual(JSON.parse(v1).notes.map(n => ({ ...n, created: n.edited })))
})

test('un espace neuf est créé en version 2', async () => {
  const apres = await espaceApresOuverture(null)
  expect(apres.version).toBe(2)
  expect(apres.notes.length).toBe(35)
})

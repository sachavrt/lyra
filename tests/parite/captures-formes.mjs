// node tests/parite/captures-formes.mjs [nom de capture…]
// Enregistre dans docs/captures/2.3/formes/ les captures des formes de l'Univers et de ses panneaux, en français
// et en anglais, sur un espace synthétique (tests/jeux/espace-formes.mjs). À lancer après `npm run build`.
// Sans argument : toutes les captures. Avec des arguments : seulement celles dont le nom commence par l'un d'eux.
import { webkit } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import { servir, ouvrir, RACINE } from './capturer.mjs'
import { espaceFormes } from '../jeux/espace-formes.mjs'

const SORTIE = path.join(RACINE, 'docs/captures/2.3/formes')
const FORMES = ['galaxy', 'sphere', 'network', 'brain', 'tree', 'archipelago', 'helix', 'constellations']
const clic = async (page, action) => {
  await page.locator(`[data-a="${action}"]`).first().click()
  await page.clock.runFor(400)
}

const captures = []
// Chaque nouvelle forme : 180 notes en français et en anglais, puis 30 et 300 notes pour juger les deux extrêmes.
for (const forme of FORMES.slice(3)) {
  const shape = FORMES.indexOf(forme)
  captures.push([`${forme}-fr`, { prefs: { shape } }])
  captures.push([`${forme}-en`, { prefs: { shape }, langue: 'en' }])
  captures.push([`${forme}-30-notes-fr`, { prefs: { shape }, notes: 30 }])
  captures.push([`${forme}-300-notes-fr`, { prefs: { shape }, notes: 300 }])
}
for (const langue of ['fr', 'en']) {
  // Le panneau « Formes », ouvert depuis la barre du bas, une des nouvelles formes choisie.
  captures.push([`panneau-formes-${langue}`, { langue, prefs: { shape: 3 } }, (page) => clic(page, 'formes')])
  // Le panneau « Personnaliser » : le haut, puis le bas après défilement.
  captures.push([`panneau-personnaliser-${langue}`, { langue }, (page) => clic(page, 'custom')])
  captures.push([
    `panneau-personnaliser-bas-${langue}`,
    { langue },
    async (page) => {
      await clic(page, 'custom')
      await page.locator('#panel .popover').evaluate((panneau) => (panneau.scrollTop = panneau.scrollHeight))
    },
  ])
}
// Les ambiances, sur la galaxie.
for (const [nom, ambiance] of [['nuit-calme', 'Nuit calme'], ['grand-eclat', 'Grand éclat'], ['epure', 'Épure']])
  captures.push([
    `ambiance-${nom}-fr`,
    {},
    async (page) => {
      await clic(page, 'custom')
      await page.locator('#ambiance').selectOption(ambiance)
      await page.clock.runFor(400)
    },
  ])

const voulues = process.argv.slice(2)
const { url, fermer } = await servir('interface/dist')
const navigateur = await webkit.launch()
fs.mkdirSync(SORTIE, { recursive: true })
try {
  for (const [nom, jeu, etapes] of captures) {
    if (voulues.length && !voulues.some((v) => nom.startsWith(v))) continue
    const { page, erreurs } = await ouvrir(navigateur, url, JSON.stringify(espaceFormes(jeu)), { police: true })
    // La police se charge en différé : la carte est redessinée une fois qu'elle est là.
    await page.evaluate(() => document.fonts.ready)
    await page.setViewportSize({ width: 1441, height: 900 })
    await page.setViewportSize({ width: 1440, height: 900 })
    await page.clock.runFor(400)
    if (etapes) await etapes(page)
    await page.clock.runFor(400)
    await page.waitForTimeout(300)
    fs.writeFileSync(path.join(SORTIE, nom + '.png'), await page.screenshot())
    if (erreurs.length) throw new Error(`${nom} : ${erreurs.join(' | ')}`)
    await page.close()
    console.log(nom)
  }
} finally {
  await navigateur.close()
  fermer()
}

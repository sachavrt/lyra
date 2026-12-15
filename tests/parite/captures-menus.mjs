// node tests/parite/captures-menus.mjs [dossier de sortie]
// Enregistre les captures des menus déroulants (interface/src/menu.js), en français et en anglais, sur l'univers de
// démonstration (tests/jeux/vitrine.json). À lancer après `npm run build`. Sortie par défaut : docs/captures/2.3.1/menus.
import { webkit } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import { servir, ouvrir, RACINE } from './capturer.mjs'

const SORTIE = path.resolve(process.argv[2] || path.join(RACINE, 'docs/captures/2.3.1/menus'))
const VITRINE = JSON.parse(fs.readFileSync(path.join(RACINE, 'tests/jeux/vitrine.json'), 'utf8'))
const NOTE = VITRINE.notes.find((n) => n.space !== 'ia' && !n.chat && n.folder && !n.deleted).id

const clic = async (page, action) => {
  await page.locator(`[data-a="${action}"]`).first().click()
  await page.clock.runFor(400)
}
const menu = async (page, selecteur) => {
  await page.locator(selecteur).scrollIntoViewIfNeeded()
  await page.locator(selecteur).click({ force: true })
  await page.clock.runFor(300)
}

// [nom, réglages de l'espace, étapes]
const CAPTURES = [
  ['univers-filtre', {}, (page) => menu(page, '#filter')],
  ['univers-ambiance', {}, async (page) => (await clic(page, 'custom'), await menu(page, '#ambiance'))],
  ['note-rangement', {}, async (page) => (await clic(page, 'notes'), await clic(page, `open:${NOTE}`), await menu(page, '#category'))],
  ['liste-tri', {}, async (page) => (await clic(page, 'notes'), await menu(page, '[data-pref=sort]'))],
  ['reglages-papier', { theme: 'Papier' }, async (page) => (await clic(page, 'prefs'), await menu(page, '[data-pref=theme]'))],
  ['note-rangement-papier', { theme: 'Papier' }, async (page) => (await clic(page, 'notes'), await clic(page, `open:${NOTE}`), await menu(page, '#category'))],
  ['reglages-graphite', { theme: 'Graphite' }, async (page) => (await clic(page, 'prefs'), await menu(page, '[data-pref=lang]'))],
]

const { url, fermer } = await servir('interface/dist')
const navigateur = await webkit.launch()
fs.mkdirSync(SORTIE, { recursive: true })
try {
  for (const langue of ['fr', 'en'])
    for (const [nom, prefs, etapes] of CAPTURES) {
      const espace = structuredClone(VITRINE)
      Object.assign(espace.prefs, prefs, { lang: langue })
      const { page, erreurs } = await ouvrir(navigateur, url, JSON.stringify(espace), { police: true })
      // La police se charge en différé : l'écran est redessiné une fois qu'elle est là (avant d'ouvrir le menu,
      // qu'un changement de taille de la fenêtre refermerait).
      await page.evaluate(() => document.fonts.ready)
      await page.setViewportSize({ width: 1441, height: 900 })
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.clock.runFor(400)
      await etapes(page)
      await page.clock.runFor(600)
      await page.waitForTimeout(300)
      if (erreurs.length) throw new Error(`${nom} : ${erreurs.join(' ; ')}`)
      await page.screenshot({ path: path.join(SORTIE, `${nom}-${langue}.png`) })
      await page.close()
      console.log(`${nom}-${langue}.png`)
    }
} finally {
  await navigateur.close()
  fermer()
}

// node outils/captures-coeur.mjs [nom…]
// Enregistre les captures des écrans du cœur dans docs/captures/2.3/coeur/, en anglais et en français
// (<écran>-en.png, <écran>-fr.png), sur le jeu synthétique tests/jeux/espace-coeur.mjs. Aucune vraie donnée.
import { webkit } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import { servir, ouvrir, RACINE } from '../tests/parite/capturer.mjs'
import { espaceCoeur, CONVERSATION_VIDE } from '../tests/jeux/espace-coeur.mjs'

const SORTIE = path.join(RACINE, 'docs/captures/2.3/coeur')
const attendre = async (page) => {
  await page.waitForTimeout(60)
  await page.clock.runFor(500)
}
const clic = async (page, a) => {
  await page.locator(`[data-a="${a}"]`).first().click()
  await attendre(page)
}
const reglages = (onglet) => async (page) => {
  await clic(page, 'notes')
  await clic(page, 'prefs')
  await clic(page, 'tab:' + onglet)
}

export const CAPTURES = {
  'reglages-apparence': reglages('Apparence'),
  'reglages-ecriture': reglages('Écriture'),
  'reglages-confidentialite': reglages('Confidentialité'),
  'reglages-donnees': reglages('Données'),
  'reglages-misesajour': reglages('Mises à jour'),
  'notes-liste': (page) => clic(page, 'notes'),
  journal: (page) => clic(page, 'daily'),
  taches: (page) => clic(page, 'tasks'),
  conversations: (page) => clic(page, 'chats'),
  'conversation-vide': async (page) => {
    await clic(page, 'chats')
    await clic(page, 'open:' + CONVERSATION_VIDE)
  },
  corbeille: (page) => clic(page, 'trash'),
  'corbeille-suppression': async (page) => {
    await clic(page, 'trash')
    await page.locator('#items [data-a^="purge:"]').first().click()
    await attendre(page)
  },
  recherche: async (page) => {
    await clic(page, 'notes')
    await clic(page, 'search')
    await page.locator('#query').fill('carte')
    await attendre(page)
  },
  'collection-modifier': async (page) => {
    await clic(page, 'notes')
    // Le bouton n'apparaît qu'au survol : on le déclenche sans déplacer la souris.
    await page.locator('aside [data-a^="editfolder:"]').first().dispatchEvent('click')
    await attendre(page)
  },
}

export async function capturerCoeur(seulement = []) {
  const { url, fermer } = await servir('interface/dist')
  const navigateur = await webkit.launch()
  const images = {}
  try {
    for (const [nom, etapes] of Object.entries(CAPTURES)) {
      if (seulement.length && !seulement.includes(nom)) continue
      for (const lang of ['en', 'fr']) {
        const { page, erreurs } = await ouvrir(navigateur, url, espaceCoeur(lang))
        await etapes(page)
        await page.clock.runFor(1500)
        await page.waitForTimeout(250)
        if (erreurs.length) throw new Error(nom + ' : erreurs de page ' + erreurs.join(' | '))
        images[nom + '-' + lang] = await page.screenshot()
        await page.close()
      }
    }
  } finally {
    await navigateur.close()
    fermer()
  }
  return images
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const images = await capturerCoeur(process.argv.slice(2))
  fs.mkdirSync(SORTIE, { recursive: true })
  for (const [nom, png] of Object.entries(images)) fs.writeFileSync(path.join(SORTIE, nom + '.png'), png)
  console.log(Object.keys(images).length + ' captures dans docs/captures/2.3/coeur')
}

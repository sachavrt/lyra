// node outils/captures-etape-4.mjs [nom…]
// Enregistre les captures de l'espace IA dans docs/captures/etape-4/, sur le jeu synthétique
// tests/jeux/espace-ia.mjs et une coque simulée (tests/parite/coque-ia.mjs). Aucune vraie donnée.
import { webkit } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import { servir, ouvrir, RACINE } from '../tests/parite/capturer.mjs'
import { fausseCoqueIA } from '../tests/parite/coque-ia.mjs'
import { espaceIA, PROJETS } from '../tests/jeux/espace-ia.mjs'

const SORTIE = path.join(RACINE, 'docs/captures/etape-4')
const clic = async (page, a) => {
  await page.locator(`[data-a="${a}"]`).first().click()
  await page.waitForTimeout(60)
  await page.clock.runFor(500)
}
const projet = (onglet) => async (page) => {
  await clic(page, 'espace:ia')
  await clic(page, 'iaProjet:' + PROJETS.atlas)
  if (onglet) await clic(page, 'iaOnglet:' + onglet)
}
const fichier = async (page) => {
  await projet('structure')(page)
  await page.locator('.iaFichiers button', { hasText: 'mesurer-tuiles' }).click()
  await page.waitForTimeout(60)
  await page.clock.runFor(500)
}

export const CAPTURES = {
  'barre-laterale-notes': async () => {},
  'barre-laterale-ia': (page) => clic(page, 'espace:ia'),
  'vue-ensemble': (page) => clic(page, 'espace:ia'),
  'toutes-les-notes-ia': async (page) => {
    await clic(page, 'espace:ia')
    await clic(page, 'iaNotes')
  },
  'projet-notes': projet(),
  'projet-comptes-rendus': projet('comptes-rendus'),
  'projet-structure': projet('structure'),
  'projet-liens': projet('liens'),
  'projet-modifier': async (page) => {
    await projet()(page)
    await clic(page, 'iaProjetModifier:' + PROJETS.atlas)
  },
  'note-de-claude': async (page) => {
    await clic(page, 'espace:ia')
    await page.locator('#nouveautes button').first().click()
    await page.clock.runFor(600)
  },
  'structure-fichier': fichier,
  'structure-versions': async (page) => {
    await fichier(page)
    await page.locator('#iaTexte').fill((await page.locator('#iaTexte').inputValue()) + '\n4. Ranger la mesure dans docs/mesures.\n')
    await clic(page, 'iaFichierEnregistrer')
    await clic(page, 'iaFichierVersions')
  },
  'structure-conflit': async (page) => {
    await fichier(page)
    // Pendant que le fichier est ouvert dans Lyra, il change sur le disque.
    await page.evaluate(() => {
      const chemin = Object.keys(window.__disque).find((c) => c.includes('mesurer-tuiles'))
      window.__disque[chemin] += '\n4. Publier la mesure dans le tableau de suivi.\n'
    })
    await page.locator('#iaTexte').fill((await page.locator('#iaTexte').inputValue()) + '\n4. Ranger la mesure dans docs/mesures.\n')
    await clic(page, 'iaFichierEnregistrer')
  },
  'skills-et-agents': async (page) => {
    await clic(page, 'espace:ia')
    await clic(page, 'iaSkills')
  },
  'recherche-mention-ia': async (page) => {
    await clic(page, 'search')
    await page.locator('#query').fill('plan')
    await page.clock.runFor(400)
  },
}

export async function capturerEtape4(seulement) {
  const { url, fermer } = await servir('interface/dist')
  const navigateur = await webkit.launch()
  const images = {}
  try {
    for (const [nom, etapes] of Object.entries(CAPTURES)) {
      if (seulement?.length && !seulement.includes(nom)) continue
      const { page, erreurs } = await ouvrir(navigateur, url, JSON.stringify(espaceIA()), { avant: fausseCoqueIA })
      await etapes(page)
      await page.clock.runFor(1500)
      await page.waitForTimeout(250)
      if (erreurs.length) throw new Error(nom + ' : erreurs de page ' + erreurs.join(' | '))
      images[nom] = await page.screenshot()
      await page.close()
    }
  } finally {
    await navigateur.close()
    fermer()
  }
  return images
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const images = await capturerEtape4(process.argv.slice(2))
  fs.mkdirSync(SORTIE, { recursive: true })
  for (const [nom, png] of Object.entries(images)) fs.writeFileSync(path.join(SORTIE, nom + '.png'), png)
  console.log(Object.keys(images).length + ' captures dans docs/captures/etape-4')
}

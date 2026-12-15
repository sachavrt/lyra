// node tests/parite/exploration-captures.mjs [nom…]
// Enregistre les captures de l'exploration de l'Univers dans docs/captures/2.3/exploration/, en français et en anglais,
// sur le jeu synthétique tests/jeux/espace-exploration.mjs. Aucune vraie donnée. (Après `npm run build`.)
import fs from 'node:fs'
import path from 'node:path'
import { RACINE } from './capturer.mjs'
import { avecLyra, jeuExploration, filtrer, cliquerEtoile } from './exploration-aides.mjs'

const SORTIE = path.join(RACINE, 'docs/captures/2.3/exploration')

export const CAPTURES = {
  // L'écran sans filtre : seul le bouton « Explorer » s'ajoute à l'en-tête.
  'univers': async () => {},
  'panneau-explorer': async ({ clic }) => clic('explorer'),
  'filtre-actif': async ({ page, attendre }) => {
    await filtrer(page, attendre, 'periode', '30j')
    await filtrer(page, attendre, 'favoris', true)
  },
  'aucune-note': async ({ page, attendre, clic }) => {
    await filtrer(page, attendre, 'etiquette', 'jardin')
    await filtrer(page, attendre, 'favoris', true)
    await clic('dismiss')
  },
  'apercu-voir-ses-liens': async ({ page, attendre }) => cliquerEtoile(page, attendre, 'Kyoto'),
  'voir-ses-liens': async ({ page, attendre, clic }) => {
    await cliquerEtoile(page, attendre, 'Kyoto')
    await clic('exploCentre:' + jeuExploration().notes.find((n) => n.title === 'Kyoto').id)
  },
  'curseur-du-temps': async ({ page, attendre, clic }) => {
    await clic('explorer')
    await clic('exploTemps')
    await page.locator('#temps input').fill('500')
    await attendre()
  },
  'lecture-du-temps': async ({ page, attendre, clic }) => {
    await clic('explorer')
    await clic('exploTemps')
    await clic('exploLecture')
    await page.clock.runFor(11000)
    await attendre(0)
  },
}

if (process.argv[1] === import.meta.filename) {
  const voulues = process.argv.slice(2)
  fs.mkdirSync(SORTIE, { recursive: true })
  for (const langue of ['fr', 'en'])
    for (const [nom, etapes] of Object.entries(CAPTURES)) {
      if (voulues.length && !voulues.includes(nom)) continue
      // La police Inter est servie, comme dans l'app.
      const erreurs = await avecLyra(
        jeuExploration(langue),
        async (lyra) => {
          await lyra.page.evaluate(() => document.fonts.ready)
          await lyra.clic('reset')
          await etapes(lyra)
          await lyra.page.waitForTimeout(250)
          await lyra.page.screenshot({ path: path.join(SORTIE, `${nom}-${langue}.png`) })
        },
        { police: true },
      )
      console.log(`${nom}-${langue}.png`, erreurs.length ? 'ERREURS : ' + erreurs.join(' | ') : '')
    }
}

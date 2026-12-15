// Aides communes aux tests d'écran de l'exploration (exploration.test.mjs) et à ses captures (exploration-captures.mjs).
import { webkit } from 'playwright'
import { servir, ouvrir } from './capturer.mjs'
import { espaceExploration } from '../jeux/espace-exploration.mjs'

export const jeuExploration = (lang) => {
  const jeu = espaceExploration()
  if (lang) jeu.prefs.lang = lang
  return jeu
}

// Sur une machine chargée, l'horloge de la page a parfois déjà avancé quand `ouvrir` veut la figer : on recommence.
async function ouvrirSansRater(navigateur, url, espace, options) {
  for (let essai = 0; ; essai++) {
    try {
      return await ouvrir(navigateur, url, espace, options)
    } catch (erreur) {
      if (essai >= 3 || !/fast-forward to the past/.test(String(erreur))) throw erreur
      await Promise.all(navigateur.contexts().map((contexte) => contexte.close()))
    }
  }
}

// Ouvre Lyra (interface/dist) sur un espace, dans WebKit, horloge figée. `fn({ page, attendre, clic })`.
export async function avecLyra(jeu, fn, options = {}) {
  const { url, fermer } = await servir('interface/dist')
  const navigateur = await webkit.launch()
  try {
    const { page, erreurs } = await ouvrirSansRater(navigateur, url, JSON.stringify(jeu), options)
    const attendre = async (ms = 500) => {
      await page.waitForTimeout(60)
      await page.clock.runFor(ms)
    }
    const clic = async (action) => {
      await page.locator(`[data-a="${action}"]`).first().click()
      await attendre()
    }
    await fn({ page, attendre, clic, erreurs })
    return erreurs
  } finally {
    await navigateur.close()
    fermer()
  }
}

// Le compteur de l'en-tête : « 13 notes   ·   8 liens » rendu [13, 8].
export const compteur = async (page) => {
  const texte = await page.locator('main .top small').first().innerText()
  return (texte.match(/\d+/g) || []).map(Number)
}

// Choisit une valeur dans une ligne du panneau « Explorer » (ouvert au besoin).
export async function filtrer(page, attendre, champ, valeur) {
  if (!(await page.locator('#panel [data-explo]').count())) {
    await page.locator('[data-a="explorer"]').click()
    await attendre()
  }
  const ligne = page.locator(`#panel [data-explo="${champ}"]`)
  if (typeof valeur === 'boolean') await ligne.setChecked(valeur)
  else await ligne.selectOption(valeur)
  await attendre()
}

// Les endroits du canvas où se trouve une étoile cliquable : la galaxie y donne au pointeur la forme d'une main.
async function etoiles(page) {
  return page.evaluate(() => {
    const canvas = document.querySelector('main canvas')
    const cadre = canvas.getBoundingClientRect()
    const trouvees = []
    const survoler = (x, y) => canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: cadre.left + x, clientY: cadre.top + y, bubbles: true }))
    for (let y = 100; y < cadre.height - 100; y += 8)
      for (let x = 8; x < cadre.width - 8; x += 8) {
        survoler(x, y)
        if (canvas.style.cursor === 'pointer' && !trouvees.some(([a, b]) => Math.hypot(a - x, b - y) < 26)) trouvees.push([x, y])
      }
    survoler(4, 4)
    return trouvees.map(([x, y]) => [cadre.left + x, cadre.top + y])
  })
}

// Clique sur l'étoile de la note qui porte ce titre : son aperçu s'ouvre. Les étoiles sont essayées une à une.
export async function cliquerEtoile(page, attendre, titre) {
  for (const [x, y] of await etoiles(page)) {
    // Le milieu de la zone trouvée, pour ne pas viser le bord de l'étoile.
    await page.mouse.click(x + 6, y + 6)
    await attendre(200)
    const ouvert = page.locator('#panel .popover h2')
    if ((await ouvert.count()) && (await ouvert.innerText()) === titre) return
  }
  throw new Error('étoile introuvable : ' + titre)
}

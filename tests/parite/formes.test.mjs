// Les formes de l'Univers et ses réglages, à l'écran (WebKit, horloge figée), sur un espace synthétique.
import { test, expect, beforeAll, afterAll } from 'vitest'
import { webkit } from 'playwright'
import fs from 'node:fs'
import { PNG } from 'pngjs'
import { servir, ouvrir, capturer, reference20, HORLOGE } from './capturer.mjs'
import { espaceFormes } from '../jeux/espace-formes.mjs'
import { FORMES, BORNES_UNIVERS } from '../../interface/src/univers/reglages.js'
import EN from '../../interface/src/i18n/en/univers.js'
import { ADMIS } from './admis/formes.mjs'

let navigateur
let service
beforeAll(async () => {
  service = await servir('interface/dist')
  navigateur = await webkit.launch()
})
afterAll(async () => {
  await navigateur.close()
  service.fermer()
})

// Ouvre Lyra sur un espace synthétique et rend de quoi le piloter.
async function avecLyra(jeu, fn) {
  const { page, erreurs } = await ouvrir(navigateur, service.url, JSON.stringify(espaceFormes(jeu)))
  const attendre = async (ms = 500) => {
    await page.waitForTimeout(40)
    await page.clock.runFor(ms)
  }
  const clic = async (action) => {
    await page.locator(`[data-a="${action}"]`).first().click()
    await attendre()
  }
  const prefs = () => page.evaluate(() => JSON.parse(localStorage.lyra).prefs)
  // La part du canvas qui n'est pas du fond de ciel : une forme dessinée y laisse des étoiles et de la poussière.
  const lumiere = () =>
    page.evaluate(() => {
      const toile = document.querySelector('canvas')
      const points = toile.getContext('2d').getImageData(0, 0, toile.width, toile.height).data
      let clairs = 0
      for (let i = 0; i < points.length; i += 16) if (points[i] + points[i + 1] + points[i + 2] > 240) clairs++
      return clairs / (points.length / 16)
    })
  const regler = async (cle, valeur) => {
    await page.locator(`#panel [data-pref="${cle}"]`).evaluate((champ, v) => {
      champ.type === 'checkbox' ? (champ.checked = v) : (champ.value = v)
      champ.dispatchEvent(new Event('input', { bubbles: true }))
    }, valeur)
    await attendre()
  }
  try {
    await fn({ page, attendre, clic, prefs, lumiere, regler })
    expect(erreurs).toEqual([])
  } finally {
    await page.close()
  }
}
const textes = (page, selecteur) => page.locator(selecteur).allInnerTexts()
const NOMS_FR = FORMES.map((f) => f[1])
const NOMS_EN = NOMS_FR.map((nom) => EN[nom])
// Aucun de ces textes français de l'interface ne doit rester visible en anglais (ceux dont la traduction diffère).
const FRANCAIS = Object.keys(EN).filter((cle) => EN[cle] !== cle && !cle.includes('{') && cle.length > 3)
// « Archipel » n'est pas resté en français parce qu'on lit « Archipelago » : on cherche le mot entier.
const contient = (page, texte) => new RegExp('(^|[^\\p{L}])' + texte.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '([^\\p{L}]|$)', 'u').test(page)

// --- Choisir une forme ---

test('la barre du bas garde ses trois boutons et gagne un seul bouton « Formes »', async () => {
  await avecLyra({}, async ({ page }) => {
    expect(await textes(page, '#dock button:not(.ib)')).toEqual(['Galaxie', 'Sphère', 'Réseau', 'Formes'])
    expect(await page.locator('#dock button').evaluateAll((boutons) => boutons.map((b) => b.dataset.a))).toEqual(['shape:0', 'shape:1', 'shape:2', 'formes', 'play', 'reset'])
    // Avec une des trois formes d'origine, le bouton « Formes » n'est pas allumé.
    expect(await page.locator('#dock .on').getAttribute('data-a')).toBe('shape:0')
    expect(await page.locator('#dock [data-a="formes"] svg').count()).toBe(1)
  })
})

test('le panneau « Formes » liste les huit formes, avec leur icône et leur nom', async () => {
  await avecLyra({}, async ({ page, clic }) => {
    await clic('formes')
    expect(await page.locator('#panel .popover h2').innerText()).toBe('Formes')
    expect(await textes(page, '#panel .popover .nav')).toEqual(NOMS_FR)
    expect(await page.locator('#panel .popover .nav svg').count()).toBe(8)
    expect(await page.locator('#panel .popover .chosen').innerText()).toBe('Galaxie')
    // Le même bouton referme le panneau ; « Personnaliser » le remplace.
    await clic('formes')
    expect(await page.locator('#panel .popover').count()).toBe(0)
    await clic('formes')
    await clic('custom')
    expect(await page.locator('#panel .popover h2').innerText()).toBe('Personnaliser')
    await clic('formes')
    expect(await page.locator('#panel .popover h2').innerText()).toBe('Formes')
    await clic('dismiss')
    expect(await page.locator('#panel .popover').count()).toBe(0)
  })
})

// --- Composer la barre du bas (2.3.1) ---

const barre = (page) => page.locator('#dock button').evaluateAll((boutons) => boutons.map((b) => b.dataset.a))
const signes = (page) => page.locator('#panel .formes .ligne .ib').evaluateAll((boutons) => boutons.map((b) => [b.dataset.a, b.title]))

test('dans le panneau « Formes », chaque forme a un − si elle est dans la barre du bas, un + sinon', async () => {
  await avecLyra({}, async ({ page, clic }) => {
    await clic('formes')
    expect(await signes(page)).toEqual(FORMES.map((f, rang) => ['barre:' + rang, rang < 3 ? 'Retirer de la barre du bas' : 'Ajouter à la barre du bas']))
    expect(await page.locator('#panel .formes .ligne').count()).toBe(8)
    // Le nom de la forme garde toute la ligne, le signe tient au bout.
    const [nom, signe] = await Promise.all(['.nav', '.ib'].map((s) => page.locator('#panel .formes .ligne ' + s).first().boundingBox()))
    expect(signe.x).toBeGreaterThan(nom.x + nom.width - 1)
    expect(Math.abs(signe.y + signe.height / 2 - (nom.y + nom.height / 2))).toBeLessThan(2)
  })
})

test('+ ajoute la forme à la barre du bas, − la retire ; la vue ne bouge pas et le choix est enregistré', async () => {
  await avecLyra({}, async ({ page, clic, prefs }) => {
    await clic('in')
    await clic('formes')
    await clic('barre:3')
    expect(await barre(page)).toEqual(['shape:0', 'shape:1', 'shape:2', 'shape:3', 'formes', 'play', 'reset'])
    expect(await textes(page, '#dock button:not(.ib)')).toEqual(['Galaxie', 'Sphère', 'Réseau', 'Cerveau', 'Formes'])
    expect((await prefs()).dock).toEqual([0, 1, 2, 3])
    // Le panneau reste ouvert, le signe a changé, le zoom n'a pas été remis à 100 %.
    expect((await signes(page))[3]).toEqual(['barre:3', 'Retirer de la barre du bas'])
    expect(await page.locator('.percent').innerText()).toBe('120 %')
    // Le nouveau bouton choisit la forme, comme les trois d'origine.
    await clic('shape:3')
    expect((await prefs()).shape).toBe(3)
    expect(await page.locator('#dock .on').getAttribute('data-a')).toBe('shape:3')
    // Retirer la forme affichée : elle reste affichée, et c'est « Formes » qui s'allume.
    await clic('formes')
    await clic('barre:3')
    expect(await barre(page)).toEqual(['shape:0', 'shape:1', 'shape:2', 'formes', 'play', 'reset'])
    expect((await prefs()).shape).toBe(3)
    expect(await page.locator('#dock .on').getAttribute('data-a')).toBe('formes')
    // Une forme d'origine se retire aussi ; la barre peut même ne garder que « Formes ».
    for (const rang of [0, 1, 2]) await clic('barre:' + rang)
    expect(await barre(page)).toEqual(['formes', 'play', 'reset'])
    expect((await prefs()).dock).toEqual([])
    await clic('barre:7')
    await clic('barre:1')
    expect(await textes(page, '#dock button:not(.ib)')).toEqual(['Sphère', 'Constellations', 'Formes'])
  })
})

test('la barre composée est retrouvée à la réouverture', async () => {
  await avecLyra({ prefs: { dock: [1, 4, 6] } }, async ({ page, clic }) => {
    expect(await textes(page, '#dock button:not(.ib)')).toEqual(['Sphère', 'Arbre', 'Double hélice', 'Formes'])
    await clic('formes')
    expect((await signes(page)).map(([, titre]) => titre === 'Retirer de la barre du bas')).toEqual([false, true, false, false, true, false, true, false])
  })
})

test('une barre trop longue passe en icônes : elle ne recouvre ni l’aide ni le zoom', async () => {
  await avecLyra({ prefs: { dock: [0, 1, 2, 3, 4, 5, 6, 7] } }, async ({ page }) => {
    const [bas, zoom, aide] = await Promise.all(['#dock', '.zoom', '.tip'].map((s) => page.locator(s).boundingBox()))
    expect(bas.x).toBeGreaterThan(aide.x + aide.width)
    expect(bas.x + bas.width).toBeLessThan(zoom.x)
    // Seule la forme affichée garde son nom ; les autres gardent leur icône et disent leur nom au survol.
    expect(await page.locator('#dock').getAttribute('class')).toMatch(/compact/)
    const largeurs = await page.locator('#dock button:not(.ib)').evaluateAll((boutons) => boutons.map((b) => [b.className, Math.round(b.getBoundingClientRect().width), b.title]))
    expect(largeurs.filter(([classe, largeur]) => !classe && largeur !== 36)).toEqual([])
    expect(largeurs.find(([classe]) => classe === 'on')[1]).toBeGreaterThan(60)
    expect(largeurs.map(([, , titre]) => titre)).toEqual([...NOMS_FR, 'Formes'])
  })
  // La barre d'origine, elle, garde ses noms.
  await avecLyra({}, async ({ page }) => {
    expect(await page.locator('#dock').getAttribute('class')).toBe('glass')
    expect(await page.locator('#dock button:not(.ib)').first().getAttribute('title')).toBe(null)
  })
})

test('Personnaliser : la fluidité de la rotation se choisit, fluide (60 images par seconde) ou légère (30)', async () => {
  await avecLyra({}, async ({ page, clic, attendre, prefs }) => {
    await clic('custom')
    const choix = page.locator('#panel select[data-pref="fps"]')
    expect(await choix.locator('option').allInnerTexts()).toEqual(['Fluide (60 images/s)', 'Légère (30 images/s)'])
    expect(await choix.inputValue()).toBe('60')
    expect(await page.locator('#panel label.pref', { has: page.locator('select[data-pref="fps"]') }).innerText()).toContain('Fluidité de la rotation')
    await choix.selectOption('30')
    await attendre()
    expect((await prefs()).fps).toBe(30)
    // Le panneau reste ouvert et garde le choix.
    expect(await page.locator('#panel select[data-pref="fps"]').inputValue()).toBe('30')
  })
  await avecLyra({ langue: 'en' }, async ({ page, clic }) => {
    await clic('custom')
    expect(await page.locator('#panel select[data-pref="fps"] option').allInnerTexts()).toEqual(['Smooth (60 frames/s)', 'Light (30 frames/s)'])
    expect(await page.locator('#panel label.pref', { has: page.locator('select[data-pref="fps"]') }).innerText()).toContain('Rotation smoothness')
  })
})

test('chacune des cinq nouvelles formes se choisit dans le panneau et se dessine sans erreur', async () => {
  await avecLyra({}, async ({ page, clic, prefs, lumiere }) => {
    const vues = []
    for (let forme = 3; forme < FORMES.length; forme++) {
      await clic('formes')
      await clic('forme:' + forme)
      // La forme est enregistrée, le bouton « Formes » s'allume, la liste reste ouverte sur la forme choisie.
      expect((await prefs()).shape).toBe(forme)
      expect(await page.locator('#dock .on').getAttribute('data-a')).toBe('formes')
      expect(await page.locator('#panel .popover .chosen').innerText()).toBe(NOMS_FR[forme])
      expect(await page.locator('main h1').innerText()).toBe('Mon univers')
      await clic('dismiss')
      expect(await lumiere()).toBeGreaterThan(0.004)
      vues.push((await page.locator('canvas').screenshot()).toString('base64'))
      // Même zoom et même rotation que les autres formes.
      await clic('in')
      expect(await page.locator('.percent').innerText()).toBe('120 %')
      await clic('reset')
      await clic('play')
      await clic('play')
    }
    // Cinq dessins différents.
    expect(new Set(vues).size).toBe(5)
    // Retour à une forme d'origine par son bouton : « Formes » s'éteint.
    await clic('shape:1')
    expect((await prefs()).shape).toBe(1)
    expect(await page.locator('#dock .on').getAttribute('data-a')).toBe('shape:1')
  })
})

test('un espace vide, ou d’une seule note, se dessine dans chaque forme', async () => {
  for (const notes of [0, 1]) {
    await avecLyra({ notes }, async ({ page, clic }) => {
      expect(await page.locator('.noStars').count()).toBe(notes ? 0 : 1)
      // La liste reste ouverte : on passe d'une forme à l'autre sans la rouvrir.
      await clic('formes')
      for (let forme = 3; forme < FORMES.length; forme++) await clic('forme:' + forme)
      expect(await page.locator('#panel .popover .chosen').innerText()).toBe('Constellations')
    })
  }
})

test('en anglais : la barre, le panneau « Formes » et l’écran de l’Univers', async () => {
  await avecLyra({ langue: 'en' }, async ({ page, clic }) => {
    expect(await textes(page, '#dock button:not(.ib)')).toEqual(['Galaxy', 'Sphere', 'Network', 'Shapes'])
    expect(await page.locator('#dock .ib').evaluateAll((boutons) => boutons.map((b) => b.title))).toEqual(['Auto-rotate', 'Recenter'])
    expect(await page.locator('.zoom button').evaluateAll((boutons) => boutons.map((b) => b.title || b.innerText))).toEqual(['Zoom out', '100%', 'Zoom in'])
    expect(await page.locator('.tip').innerText()).toBe('Help')
    expect(await page.locator('main .picker .cut').innerText()).toBe('All collections')
    expect(await textes(page, '#filter option')).toEqual(expect.arrayContaining(['All collections', 'No collection']))
    expect(await page.locator('main .top small').innerText()).toMatch(/^180 notes\s+·\s+\d+ links$/)
    expect(await page.locator('canvas').getAttribute('aria-label')).toBe('Interactive map of your notes')
    expect(await page.locator('[data-a="custom"]').innerText()).toBe('Customize')
    await clic('in')
    expect(await page.locator('.percent').innerText()).toBe('120%')
    await clic('formes')
    expect(await page.locator('#panel .popover h2').innerText()).toBe('Shapes')
    expect(await textes(page, '#panel .popover .nav')).toEqual(NOMS_EN)
    expect((await signes(page)).map(([, titre]) => titre)).toEqual(NOMS_EN.map((nom, rang) => (rang < 3 ? 'Remove from the bottom bar' : 'Add to the bottom bar')))
    expect(NOMS_EN).toEqual(['Galaxy', 'Sphere', 'Network', 'Brain', 'Tree', 'Archipelago', 'Double helix', 'Constellations'])
    await clic('forme:6')
    expect(await page.locator('#panel .popover .chosen').innerText()).toBe('Double helix')
    const visible = await page.locator('main').innerText()
    for (const texte of FRANCAIS) expect(contient(visible, texte), texte).toBe(false)
    // L'aide de l'Univers.
    await clic('help')
    expect(await page.locator('#overlay h2').first().innerText()).toBe('Explore Lyra')
    expect(await page.locator('#overlay').innerText()).toContain('double-click to step into its collection')
  })
})

test('en anglais, un espace vide invite à créer sa première note', async () => {
  await avecLyra({ langue: 'en', notes: 0 }, async ({ page }) => {
    expect(await page.locator('.noStars h2').innerText()).toBe('Your first star')
    expect(await page.locator('.noStars p').innerText()).toBe('Add a note to see it appear here.')
    expect(await page.locator('.noStars button').innerText()).toBe('New note')
  })
})

// --- Personnaliser ---

const REGLAGES_FR = ['Couleurs', 'Poussière d’étoiles', 'Intensité des liens', 'Noms des notes', 'Fond étoilé', 'Rotation à l’ouverture', 'Ambiance', 'Éclat des étoiles', 'Taille des étoiles', 'Écartement des notes', 'Épaisseur des liens', 'Profondeur 3D', 'Vitesse de rotation', 'Fluidité de la rotation', 'Fond animé', 'Mode économie d’énergie']
// Le libellé d'un réglage : le texte de sa ligne, sans la valeur affichée ni les options de sa liste.
const libelles = (page) => page.locator('#panel .pref').evaluateAll((lignes) => lignes.map((ligne) => ligne.firstChild.textContent))

test('le panneau « Personnaliser » garde ses réglages et en gagne, dans un panneau qui défile', async () => {
  await avecLyra({}, async ({ page, clic, prefs, regler }) => {
    await clic('custom')
    expect(await libelles(page)).toEqual(REGLAGES_FR)
    // Chaque curseur de la 2.3 porte les bornes de univers/reglages.js, et sa valeur par défaut.
    for (const [cle, [bas, haut]] of Object.entries(BORNES_UNIVERS)) {
      const curseur = page.locator(`#panel input[type=range][data-pref="${cle}"]`)
      expect([Number(await curseur.getAttribute('min')), Number(await curseur.getAttribute('max'))]).toEqual([bas, haut])
      expect(Number(await curseur.inputValue())).toBe(cle === 'speed' ? 1 : 100)
    }
    // Le panneau ne grandit pas avec ses réglages : il défile, et tient dans l'écran.
    const boite = await page.locator('#panel .popover').evaluate((p) => ({ visible: p.clientHeight, contenu: p.scrollHeight, bas: p.getBoundingClientRect().bottom }))
    expect(boite.contenu).toBeGreaterThan(boite.visible)
    expect(boite.bas).toBeLessThan(900 - 60)
    expect(await page.locator('#panel .popover').evaluate((p) => getComputedStyle(p).overflowY)).toBe('auto')
    // Un réglage changé est enregistré et appliqué tout de suite ; le panneau reste ouvert.
    await regler('glow', 150)
    await regler('eco', true)
    expect(await prefs()).toMatchObject({ glow: 150, eco: true, starSize: 100 })
    expect(await page.locator('#panel [data-pref="glow"]').evaluate((c) => c.parentElement.querySelector('output').textContent)).toBe('150')
    expect(await page.locator('#panel .popover h2').innerText()).toBe('Personnaliser')
  })
})

test('la vitesse de rotation part de ×1, ne va que vers le plus rapide, et s’affiche lisiblement', async () => {
  await avecLyra({}, async ({ page, clic, prefs, regler }) => {
    await clic('custom')
    const affichee = () => page.locator('#panel [data-pref="speed"]').evaluate((c) => c.parentElement.querySelector('output').textContent)
    expect(await affichee()).toBe('×1')
    expect(await page.locator('#panel [data-pref="speed"]').getAttribute('min')).toBe('1')
    await regler('speed', 2.5)
    expect(await affichee()).toBe('×2,5')
    expect((await prefs()).speed).toBe(2.5)
    // Sous le minimum, le curseur lui-même ramène à ×1.
    await regler('speed', 0.2)
    expect((await prefs()).speed).toBe(1)
    expect(await affichee()).toBe('×1')
    // Le panneau rouvert garde l'affichage.
    await regler('speed', 4)
    await clic('custom')
    await clic('custom')
    expect(await affichee()).toBe('×4')
  })
  // Une valeur enregistrée sous ×1 revient à ×1 à l'ouverture de l'espace.
  await avecLyra({ prefs: { speed: 0.4 } }, async ({ page, clic }) => {
    await clic('custom')
    expect(await page.locator('#panel [data-pref="speed"]').inputValue()).toBe('1')
  })
})

test('une ambiance pose tous les réglages d’apparence d’un coup ; « Par défaut » les repose', async () => {
  await avecLyra({ prefs: { automatic: true } }, async ({ page, clic, prefs, regler }) => {
    await clic('custom')
    const ambiance = page.locator('#ambiance')
    expect(await ambiance.inputValue()).toBe('Par défaut')
    expect(await textes(page, '#ambiance option')).toEqual(['Par défaut', 'Nuit calme', 'Grand éclat', 'Épure'])
    await ambiance.selectOption('Grand éclat')
    await page.clock.runFor(400)
    expect(await prefs()).toMatchObject({ palette: 'Aurore', dust: 100, glow: 160, starSize: 125, linkWidth: 160, speed: 2, liveBackdrop: true })
    // Le panneau montre les nouvelles valeurs.
    expect(await page.locator('#panel [data-pref="glow"]').inputValue()).toBe('160')
    expect(await page.locator('#panel [data-pref="palette"]').inputValue()).toBe('Aurore')
    expect(await page.locator('#panel [data-pref="liveBackdrop"]').isChecked()).toBe(true)
    expect(await page.locator('#ambiance').inputValue()).toBe('Grand éclat')
    // Un réglage retouché : l'ambiance devient « Personnalisée ».
    await regler('glow', 120)
    expect(await page.locator('#ambiance').inputValue()).toBe('')
    expect(await page.locator('#ambiance option:checked').innerText()).toBe('Personnalisée')
    // « Par défaut » repose tout, sans toucher à la rotation à l'ouverture.
    await page.locator('#ambiance').selectOption('Par défaut')
    await page.clock.runFor(400)
    expect(await prefs()).toMatchObject({ palette: 'Collections', dust: 85, lines: 65, labels: true, stars: true, glow: 100, starSize: 100, spread: 100, linkWidth: 100, depth: 100, speed: 1, liveBackdrop: false, automatic: true })
    expect(await textes(page, '#ambiance option')).toEqual(['Par défaut', 'Nuit calme', 'Grand éclat', 'Épure'])
  })
})

test('en anglais : le panneau « Personnaliser »', async () => {
  await avecLyra({ langue: 'en' }, async ({ page, clic, prefs, regler }) => {
    await clic('custom')
    expect(await page.locator('#panel .popover h2').innerText()).toBe('Customize')
    expect(await libelles(page)).toEqual(REGLAGES_FR.map((nom) => EN[nom]))
    expect(await libelles(page)).toEqual(['Colors', 'Stardust', 'Link intensity', 'Note names', 'Starry background', 'Rotate on open', 'Mood', 'Star glow', 'Star size', 'Note spacing', 'Link thickness', '3D depth', 'Rotation speed', 'Rotation smoothness', 'Animated background', 'Low power mode'])
    // Les palettes et les ambiances gardent leur valeur enregistrée ; seul leur libellé est traduit.
    expect(await textes(page, '#panel [data-pref="palette"] option')).toEqual(['Collections', 'Emerald', 'Silver', 'Aurora'])
    expect(await textes(page, '#ambiance option')).toEqual(['Default', 'Quiet night', 'Full glow', 'Minimal'])
    await page.locator('#panel [data-pref="palette"]').selectOption({ label: 'Emerald' })
    await page.locator('#panel [data-pref="palette"]').dispatchEvent('input')
    await page.clock.runFor(400)
    expect((await prefs()).palette).toBe('Émeraude')
    await regler('speed', 2.5)
    expect(await page.locator('#panel [data-pref="speed"]').evaluate((c) => c.parentElement.querySelector('output').textContent)).toBe('×2.5')
    await page.locator('#ambiance').selectOption({ label: 'Quiet night' })
    await page.clock.runFor(400)
    expect((await prefs()).palette).toBe('Argent')
    const visible = await page.locator('#panel').innerText()
    for (const texte of FRANCAIS) expect(contient(visible, texte), texte).toBe(false)
  })
})

// --- Entrer dans une collection ---

// Cherche une étoile sous le pointeur : le curseur devient une main quand il en survole une.
async function trouverEtoile(page) {
  const cadre = await page.locator('canvas').boundingBox()
  for (let y = cadre.y + 220; y < cadre.y + 700; y += 9)
    for (let x = cadre.x + 250; x < cadre.x + 950; x += 9) {
      await page.mouse.move(x, y)
      if ((await page.locator('canvas').evaluate((c) => c.style.cursor)) === 'pointer') return { x, y }
    }
  throw new Error('aucune étoile trouvée')
}

test('un double-clic sur une étoile filtre l’Univers sur sa collection ; le sélecteur du haut en ressort', async () => {
  for (const forme of [0, 5]) {
    await avecLyra({ notes: 60, prefs: { shape: forme } }, async ({ page, attendre }) => {
      const jeu = espaceFormes({ notes: 60 })
      const etoile = await trouverEtoile(page)
      // Un clic : l'aperçu de la note, avec le nom de sa collection.
      await page.mouse.click(etoile.x, etoile.y)
      await attendre()
      const collection = await page.locator('#panel .popover small').innerText()
      const titre = await page.locator('#panel .popover h2').innerText()
      const note = jeu.notes.find((n) => n.title === titre)
      const rangement = jeu.folders.find((f) => f.id === note.folder)
      expect(collection).toBe(rangement?.name ?? 'Sans collection')
      const dansLaCollection = jeu.notes.filter((n) => n.folder === note.folder).length
      // Un double-clic : l'Univers ne montre plus que cette collection, comme avec le sélecteur du haut.
      await page.mouse.dblclick(etoile.x, etoile.y)
      await attendre()
      expect(await page.locator('main .picker .cut').innerText()).toBe(collection)
      expect(await page.locator('#filter').inputValue()).toBe(rangement?.id ?? 'none')
      expect(await page.locator('main .top small').innerText()).toMatch(new RegExp('^' + dansLaCollection + ' notes?\\s'))
      // Le sélecteur du haut permet d'en ressortir.
      await page.locator('#filter').selectOption('')
      await attendre()
      expect(await page.locator('main .picker .cut').innerText()).toBe('Toutes les collections')
      expect(await page.locator('main .top small').innerText()).toMatch(/^60 notes\s/)
    })
  }
})

// --- La rotation : un réglage enregistré (à l'ouverture) et un état de l'écran (lecture / pause) ---

// L'icône Pause est faite de deux barres ; l'icône Lecture, d'un triangle.
const enPause = async (page) => (await page.locator('[data-a="play"] svg rect').count()) !== 2
// L'Univers tourne-t-il ? Deux vues du canvas à quelques images d'écart.
async function tourne(page) {
  const avant = await page.locator('canvas').screenshot()
  await page.clock.runFor(300)
  return !avant.equals(await page.locator('canvas').screenshot())
}

test('avec « Rotation à l’ouverture », l’Univers tourne dès l’arrivée ; le bouton pause est un état de l’écran', async () => {
  await avecLyra({ notes: 40, prefs: { automatic: true } }, async ({ page, clic, prefs }) => {
    // À l'arrivée : ça tourne, le bouton montre Pause.
    expect(await enPause(page)).toBe(false)
    expect(await tourne(page)).toBe(true)
    // Pause : l'écran s'arrête, le réglage enregistré ne change pas.
    await clic('play')
    expect(await enPause(page)).toBe(true)
    expect(await tourne(page)).toBe(false)
    expect((await prefs()).automatic).toBe(true)
    // Un simple redessin (changement de forme, de filtre) garde la pause.
    await clic('shape:1')
    expect(await enPause(page)).toBe(true)
    expect(await tourne(page)).toBe(false)
    await clic('formes')
    await clic('forme:4')
    await clic('dismiss')
    expect(await enPause(page)).toBe(true)
    expect(await tourne(page)).toBe(false)
    await page.locator('#filter').selectOption('none')
    await page.clock.runFor(400)
    expect(await enPause(page)).toBe(true)
    // Quitter l'Univers et y revenir : la rotation repart.
    await clic('notes')
    await clic('space')
    expect(await enPause(page)).toBe(false)
    expect(await tourne(page)).toBe(true)
    expect((await prefs()).automatic).toBe(true)
    // Lecture puis redessin : ça tourne toujours.
    await clic('shape:0')
    expect(await enPause(page)).toBe(false)
    expect(await tourne(page)).toBe(true)
  })
})

test('sans « Rotation à l’ouverture », l’Univers arrive à l’arrêt ; lecture ne touche pas au réglage', async () => {
  await avecLyra({ notes: 40 }, async ({ page, clic, prefs }) => {
    expect(await enPause(page)).toBe(true)
    expect(await tourne(page)).toBe(false)
    await clic('play')
    expect(await enPause(page)).toBe(false)
    expect(await tourne(page)).toBe(true)
    expect((await prefs()).automatic).toBe(false)
    // La lecture tient à travers un redessin, et retombe quand on revient d'une autre vue.
    await clic('shape:2')
    expect(await enPause(page)).toBe(false)
    await clic('notes')
    await clic('space')
    expect(await enPause(page)).toBe(true)
    expect(await tourne(page)).toBe(false)
    // La case « Rotation à l'ouverture » du panneau reste le réglage enregistré, et lui seul.
    await clic('custom')
    expect(await page.locator('#panel [data-pref="automatic"]').isChecked()).toBe(false)
  })
})

// --- montrer(ids), sur le vrai canvas ---

test('montrer(ids) : les notes absentes s’effacent en fondu, ne se cliquent plus, et reviennent à l’identique', async () => {
  const moteur = await servir('interface')
  const page = await navigateur.newPage({ viewport: { width: 1000, height: 700 }, deviceScaleFactor: 1 })
  const erreurs = []
  page.on('pageerror', (e) => erreurs.push(e.message))
  try {
    await page.clock.install({ time: HORLOGE })
    await page.clock.pauseAt(HORLOGE)
    await page.route('**/banc-moteur.html', (route) =>
      route.fulfill({ contentType: 'text/html', body: '<!doctype html><body style="margin:0;background:#000"><canvas style="display:block;width:1000px;height:700px"></canvas>' }),
    )
    await page.goto(moteur.url + 'banc-moteur.html')
    // Le moteur est chargé tel quel (module du dossier interface/src), sur un jeu de dix-huit notes en trois groupes.
    await page.evaluate(`(async () => {
      const { creerGalaxie } = await import('/src/galaxie.js')
      const groupes = ['#ab8aff', '#5ec8ff', '#ff8eb9'].map((color, g) => ({
        name: 'Groupe ' + g,
        color,
        notes: Array.from({ length: 6 }, (_, k) => ({ id: 'n' + (g * 6 + k), title: 'Note ' + (g * 6 + k), tags: [], edited: k })),
      }))
      const liens = [['n0', 'n1'], ['n1', 'n7'], ['n7', 'n13'], ['n2', 'n3']]
      window.choisies = []
      const reglages = { shape: 2, automatic: false, dust: 0, lines: 100, labels: false, stars: false, palette: 'Collections' }
      window.galaxie = creerGalaxie(document.querySelector('canvas'), groupes, liens, reglages, { zoom() {}, pick: (note) => window.choisies.push(note ? note.id : null) })
    })()`)
    const etoile = (id) => page.evaluate((i) => window.galaxie.etoiles().find((e) => e.id === i), id)
    // La lumière d'un petit carré du canvas autour d'un point.
    const lumiere = ({ x, y }) =>
      page.evaluate(([px, py]) => {
        const points = document.querySelector('canvas').getContext('2d').getImageData(px - 3, py - 3, 7, 7).data
        let somme = 0
        for (let i = 0; i < points.length; i += 4) somme += points[i] + points[i + 1] + points[i + 2]
        return somme / 49
      }, [Math.round(x), Math.round(y)])
    const vue = async () => (await page.locator('canvas').screenshot()).toString('base64')
    const tout = await vue()
    const places = await page.evaluate(() => JSON.stringify(window.galaxie.etoiles().map((e) => [e.id, e.x, e.y])))
    const masquee = await etoile('n4')
    const gardee = await etoile('n7')
    const milieu = async (a, b) => {
      const [p, q] = [await etoile(a), await etoile(b)]
      return { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }
    }
    // Le ciel nu, loin de toute étoile, sert d'étalon : une étoile masquée laisse la même lumière que lui.
    const ciel = await lumiere({ x: 30, y: 30 })
    const pleine = await lumiere(masquee)
    expect(pleine).toBeGreaterThan(600)
    const liens = { masque: await lumiere(await milieu('n2', 'n3')), garde: await lumiere(await milieu('n7', 'n13')) }
    // On ne montre que n1, n7 et n13 : n4 s'efface en fondu.
    await page.evaluate(() => window.galaxie.montrer(new Set(['n1', 'n7', 'n13'])))
    await page.clock.runFor(100)
    const enFondu = await lumiere(masquee)
    expect(enFondu).toBeLessThan(pleine - 50)
    expect(enFondu).toBeGreaterThan(ciel + 40)
    await page.clock.runFor(400)
    expect(await lumiere(masquee)).toBeLessThan(ciel + 15)
    expect(await lumiere(gardee)).toBeGreaterThan(600)
    // Les positions ne changent pas.
    expect(await page.evaluate(() => JSON.stringify(window.galaxie.etoiles().map((e) => [e.id, e.x, e.y])))).toBe(places)
    expect(await page.evaluate(() => window.galaxie.etoiles().filter((e) => e.visible).map((e) => e.id))).toEqual(['n1', 'n7', 'n13'])
    // Une note masquée ne se clique plus ; une note montrée, si.
    await page.mouse.click(masquee.x, masquee.y)
    await page.mouse.click(gardee.x, gardee.y)
    expect(await page.evaluate(() => window.choisies)).toEqual([null, 'n7'])
    await page.mouse.move(5, 5)
    await page.clock.runFor(100)
    // Le lien n2–n3 (deux notes masquées) a disparu ; le lien n7–n13 (deux notes montrées) n'a pas bougé.
    // (Au milieu de l'écran le ciel est plus clair que dans les coins : on compare le même point, avant et après.)
    expect(await lumiere(await milieu('n2', 'n3'))).toBeLessThan(liens.masque - 8)
    expect(await lumiere(await milieu('n7', 'n13'))).toBe(liens.garde)
    // null : tout revient, à l'identique.
    await page.mouse.move(5, 5)
    await page.evaluate(() => window.galaxie.montrer(null))
    await page.clock.runFor(500)
    expect(await vue()).toBe(tout)
    expect(erreurs).toEqual([])
  } finally {
    await page.close()
    moteur.fermer()
  }
})

// --- Parité : le canvas des trois formes d'origine n'a pas bougé ---

// Le haut de l'écran, jusqu'au-dessus de la barre du bas (barre des formes, zoom, aide) : tout le canvas utile.
const HAUT_DE_LA_BARRE = 815
const zoneHorsBarre = (png) => {
  const image = PNG.sync.read(png)
  return image.data.subarray(0, image.width * HAUT_DE_LA_BARRE * 4)
}
// L'écart entre deux images, point par point : le plus grand écart d'une couleur (sur 255), et la part des points
// qui s'écartent de plus de 2 et de plus de 8 niveaux.
const ecartEntre = (a, b) => {
  let max = 0,
    plusDe2 = 0,
    plusDe8 = 0
  for (let i = 0; i < a.length; i += 4) {
    const e = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]))
    e > max && (max = e)
    e > 2 && plusDe2++
    e > 8 && plusDe8++
  }
  return { max, plusDe2: plusDe2 / (a.length / 4), plusDe8: plusDe8 / (a.length / 4) }
}

// Jusqu'à la 2.3.0, ces trois écrans étaient identiques à la 1.0 au point près. Depuis la 2.3.1, la poussière est
// posée en pixels et les halos sont des images pré-dessinées (galaxie.js), pour tourner à 60 images par seconde :
// l'image n'est plus la même au niveau près, mais l'écart reste invisible. Mesuré : 5 à 11 % des points diffèrent,
// presque tous d'un seul niveau sur 255 ; le cœur du halo de chaque étoile (une vingtaine de points) de 17 au plus.
test('Galaxie, Sphère, Réseau : hors barre du bas, l’écran ne s’écarte de l’image de référence que d’un écart invisible', async () => {
  const ids = ['univers-galaxie', 'univers-sphere', 'univers-reseau']
  for (const id of ids) {
    const reference = zoneHorsBarre(reference20(id).png)
    // Comme le banc : WebKit compose parfois en différé, on recapture jusqu'à trois fois avant de conclure.
    let ecart = { max: Infinity, plusDe2: 1, plusDe8: 1 }
    for (let essai = 0; essai < 4 && ecart.max > 24; essai++) {
      const obtenu = (await capturer('interface/dist', 'tests/jeux/espace-exemples.json', { seulement: [id] }))[id]
      expect(obtenu.erreurs).toEqual([])
      ecart = ecartEntre(zoneHorsBarre(obtenu.png), reference)
    }
    expect(ecart.max, id).toBeLessThanOrEqual(24)
    expect(ecart.plusDe8, id).toBeLessThan(0.001)
    expect(ecart.plusDe2, id).toBeLessThan(0.015)
  }
})

test('les ajouts déclarés au banc sont bien ceux de l’écran : le bouton « Formes » et les réglages de la 2.3', async () => {
  const obtenu = await capturer('interface/dist', 'tests/jeux/espace-exemples.json', { seulement: ['univers-galaxie', 'univers-palette-emeraude'] })
  const sansAjouts = (html) => ADMIS.reduce((h, ajout) => h.replaceAll(ajout, ''), html)
  // Chaque ajout est présent dans l'écran, et le retirer ôte exactement ce morceau.
  expect(obtenu['univers-galaxie'].html).toMatch(/data-a="formes"/)
  expect(sansAjouts(obtenu['univers-galaxie'].html)).not.toMatch(/data-a="formes"/)
  const panneau = obtenu['univers-palette-emeraude'].html
  for (const cle of ['glow', 'starSize', 'spread', 'linkWidth', 'depth', 'speed', 'liveBackdrop', 'eco']) expect(panneau).toContain(`data-pref="${cle}"`)
  expect(panneau).toContain('id="ambiance"')
  const reste = sansAjouts(panneau)
  expect(reste).not.toMatch(/data-pref="(glow|starSize|spread|linkWidth|depth|speed|liveBackdrop|eco)"|id="ambiance"|data-a="formes"|data-pref="fps"/)
  // Les réglages de la 1.0 sont toujours là, dans le même ordre.
  expect([...reste.matchAll(/data-pref="(\w+)"/g)].map((m) => m[1])).toEqual(['palette', 'dust', 'lines', 'labels', 'stars', 'automatic'])
  expect(fs.existsSync('tests/parite/reference-2.0/univers-galaxie.png')).toBe(true)
})

// « Réglages → Mises à jour » n'existait pas en 1.0 : sa référence est le HTML de la 2.0, Univers compris derrière la
// fenêtre, et le banc n'y retire pas les ajouts admis. Il signale donc « HTML différent » pour cet écran tant que sa
// référence n'est pas réenregistrée (à la fusion). Ce test montre que le bouton « Formes » est la seule différence.
test('Réglages → Mises à jour : derrière la fenêtre, seul le bouton « Formes » s’ajoute à l’Univers', async () => {
  const obtenu = (await capturer('interface/dist', 'tests/jeux/espace-exemples.json', { seulement: ['reglages-misesajour'] }))['reglages-misesajour']
  const reference = reference20('reglages-misesajour').html
  const bouton = obtenu.html.match(ADMIS[0])
  expect(bouton.length).toBe(1)
  // Avant la fusion, la référence n'a pas le bouton ; une fois réenregistrée, elle l'a : les deux cas sont bons.
  expect([obtenu.html, obtenu.html.replace(bouton[0], '')]).toContain(reference)
})

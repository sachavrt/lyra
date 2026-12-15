// Les menus déroulants maison (interface/src/menu.js) et le rangement d'une note dans un projet depuis la note.
// Chaque <select> garde son HTML : seul le menu natif de macOS est remplacé par un menu dessiné dans le style de Lyra.
import { test, expect, beforeAll, afterAll } from 'vitest'
import { webkit } from 'playwright'
import { servir, ouvrir } from './capturer.mjs'
import { fausseCoqueIA } from './coque-ia.mjs'
import { espaceIA, PROJETS } from '../jeux/espace-ia.mjs'
import { enAnglais } from './langue.mjs'

const JEU = JSON.stringify(espaceIA())
const COLLECTION = espaceIA().folders[0]
const idDe = (titre) => espaceIA().notes.find((n) => n.title === titre).id

let serveur, navigateur
beforeAll(async () => {
  serveur = await servir('interface/dist')
  navigateur = await webkit.launch()
})
afterAll(async () => {
  await navigateur.close()
  serveur.fermer()
})

async function avecLyra(fn, jeu = JEU) {
  const { page, erreurs } = await ouvrir(navigateur, serveur.url, jeu, { avant: fausseCoqueIA })
  const attendre = async (ms = 500) => {
    await page.waitForTimeout(60)
    await page.clock.runFor(ms)
  }
  const o = {
    page,
    attendre,
    clic: async (a) => {
      await page.locator(`[data-a="${a}"]`).first().click()
      await attendre()
    },
    menu: page.locator('.menu[role=listbox]'),
    lignes: page.locator('.menu [role=option]'),
    // Les libellés du menu ouvert, dans l'ordre, intertitres compris (entre crochets).
    libelles: () =>
      page.locator('.menu').evaluate((m) => [...m.children].map((e) => (e.matches('[role=option]') ? e.textContent.trim() : '[' + e.textContent.trim() + ']'))),
    // Appuie sur un <select> comme le fait la souris, et dit si le menu natif a été empêché.
    appuyer: async (selecteur) => {
      const empeche = await page.evaluate((s) => {
        window.__empeche = null
        document.querySelector(s).addEventListener('mousedown', (e) => setTimeout(() => (window.__empeche = e.defaultPrevented)), { once: true })
      }, selecteur)
      await page.locator(selecteur).click({ force: true })
      await attendre(200)
      return page.evaluate(() => window.__empeche)
    },
    choisir: async (libelle) => {
      await page.locator('.menu [role=option]').filter({ hasText: libelle }).first().click()
      await attendre()
    },
    espace: () => page.evaluate(() => JSON.parse(localStorage.lyra)),
    toast: () => page.locator('#toast.show').textContent({ timeout: 2000 }).catch(() => ''),
  }
  try {
    await fn(o)
    expect(erreurs).toEqual([])
  } finally {
    await page.close()
  }
}

test('appuyer sur un sélecteur ouvre le menu maison, pas le menu natif', async () => {
  await avecLyra(async ({ page, appuyer, menu, lignes, libelles }) => {
    expect(await menu.count()).toBe(0)
    expect(await appuyer('#filter')).toBe(true)
    expect(await menu.count()).toBe(1)
    // Les mêmes choix que le <select>, les groupes en intertitres.
    expect(await libelles()).toEqual(['Toutes les collections', 'Carnet', 'Sans collection', '[Projets]', 'Atlas', 'Boréal', 'Comète'])
    // Le choix courant est marqué, et lui seul.
    expect(await lignes.evaluateAll((l) => l.filter((b) => b.getAttribute('aria-selected') === 'true').map((b) => b.textContent.trim()))).toEqual(['Toutes les collections'])
    expect(await page.locator('.menu [aria-selected=true] svg').count()).toBe(1)
    // Le sélecteur a le focus (le clavier pilote le menu), et son HTML n'a pas bougé.
    expect(await page.evaluate(() => document.activeElement.id)).toBe('filter')
    expect(await page.locator('#filter').evaluate((s) => s.getAttributeNames().sort())).toEqual(['id'])
  })
})

test('choisir une ligne change la valeur, prévient l’écran et referme le menu', async () => {
  await avecLyra(async ({ page, appuyer, choisir, menu }) => {
    await appuyer('#filter')
    await choisir('Atlas')
    expect(await menu.count()).toBe(0)
    expect(await page.locator('#filter').inputValue()).toBe(PROJETS.atlas)
    // L'écran a suivi : le filtre de l'Univers affiche le projet.
    expect(await page.locator('.picker .cut').innerText()).toBe('Atlas')
    // Rouvert, le menu marque le nouveau choix.
    await appuyer('#filter')
    expect(await page.locator('.menu [aria-selected=true]').innerText()).toBe('Atlas')
    // Rappuyer sur le sélecteur referme le menu.
    await appuyer('#filter')
    expect(await menu.count()).toBe(0)
  })
})

test('le menu se place sous son sélecteur, au moins aussi large, et ne sort pas de la fenêtre', async () => {
  await avecLyra(async ({ page, appuyer, clic, menu }) => {
    await appuyer('#filter')
    const declencheur = await page.locator('.picker').boundingBox()
    let boite = await menu.boundingBox()
    expect(boite.y).toBeGreaterThanOrEqual(declencheur.y + declencheur.height)
    expect(boite.y).toBeLessThan(declencheur.y + declencheur.height + 12)
    expect(boite.width).toBeGreaterThanOrEqual(Math.max(180, declencheur.width) - 0.5)
    await page.keyboard.press('Escape')
    // Fenêtre basse : le menu « Ambiance » du panneau Personnaliser n'a pas la place de s'ouvrir vers le bas.
    await page.setViewportSize({ width: 1100, height: 520 })
    await clic('custom')
    await page.locator('#ambiance').scrollIntoViewIfNeeded()
    await appuyer('#ambiance')
    boite = await menu.boundingBox()
    expect(boite.x).toBeGreaterThanOrEqual(0)
    expect(boite.y).toBeGreaterThanOrEqual(0)
    expect(boite.x + boite.width).toBeLessThanOrEqual(1100)
    expect(boite.y + boite.height).toBeLessThanOrEqual(520)
  })
})

test('au clavier : ↓ ouvre, les flèches déplacent, Entrée choisit, Échap referme sans rien changer', async () => {
  await avecLyra(async ({ page, attendre, menu }) => {
    const actif = () => page.locator('.menu .actif').innerText()
    await page.locator('#filter').focus()
    await page.keyboard.press('ArrowDown')
    await attendre(200)
    expect(await menu.count()).toBe(1)
    // Le menu s'ouvre sur le choix courant, sans avoir changé la valeur.
    expect(await page.locator('#filter').inputValue()).toBe('')
    expect(await actif()).toBe('Toutes les collections')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    expect(await actif()).toBe('Sans collection')
    await page.keyboard.press('End')
    expect(await actif()).toBe('Comète')
    await page.keyboard.press('ArrowDown') // pas de boucle
    expect(await actif()).toBe('Comète')
    await page.keyboard.press('Home')
    expect(await actif()).toBe('Toutes les collections')
    await page.keyboard.type('bo') // saisie de lettres : première ligne qui commence ainsi
    expect(await actif()).toBe('Boréal')
    await page.keyboard.press('Escape')
    await attendre(200)
    expect(await menu.count()).toBe(0)
    expect(await page.locator('#filter').inputValue()).toBe('')
    // Espace ouvre aussi ; Entrée choisit la ligne active.
    await page.keyboard.press('Space')
    await attendre(200)
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await attendre()
    expect(await menu.count()).toBe(0)
    expect(await page.locator('#filter').inputValue()).toBe(COLLECTION.id)
  })
})

test('dans une fenêtre : Échap et un clic à côté ne ferment que le menu, et le réglage choisi s’applique', async () => {
  await avecLyra(async ({ page, clic, appuyer, attendre, choisir, menu, espace }) => {
    await clic('prefs')
    expect(await page.locator('.modal').count()).toBe(1)
    await appuyer('[data-pref=theme]')
    expect(await menu.count()).toBe(1)
    await page.keyboard.press('Escape')
    await attendre(200)
    expect(await menu.count()).toBe(0)
    expect(await page.locator('.modal').count()).toBe(1)
    // Un clic à côté (sur le voile, qui d'habitude ferme la fenêtre) ne ferme que le menu.
    await appuyer('[data-pref=theme]')
    await page.mouse.click(20, 20)
    await attendre(200)
    expect(await menu.count()).toBe(0)
    expect(await page.locator('.modal').count()).toBe(1)
    // Choisir un thème dans le menu l'applique et l'enregistre, comme avec le menu natif.
    await appuyer('[data-pref=theme]')
    await choisir('Papier')
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('Papier')
    await attendre(2500)
    expect((await espace()).prefs.theme).toBe('Papier')
  })
})

test('le menu se referme quand son sélecteur disparaît (changement de vue)', async () => {
  await avecLyra(async ({ page, appuyer, attendre, menu }) => {
    await appuyer('#filter')
    expect(await menu.count()).toBe(1)
    await page.evaluate(() => document.querySelector('aside [data-a=notes]').click())
    await attendre()
    expect(await page.locator('#filter').count()).toBe(0)
    expect(await menu.count()).toBe(0)
  })
})

test('le menu suit la langue et le thème : libellés anglais, fond clair en thème Papier', async () => {
  const jeu = JSON.parse(enAnglais(JEU))
  jeu.prefs.theme = 'Papier'
  await avecLyra(async ({ page, clic, appuyer, libelles, menu }) => {
    await clic('notes')
    await appuyer('[data-pref=sort]')
    expect(await libelles()).toEqual(['Last modified', 'Title A–Z'])
    // Fond clair, comme les fenêtres du thème Papier ; dans l'Univers (toujours sombre) le menu reste sombre.
    // `rgb(255, 254, 250)` ou `color(srgb 1 0.99 0.98 / 0.96)` selon la façon dont la couleur est écrite.
    const clair = (couleur) => {
      const [r, v, b] = couleur.replace('srgb', '').match(/[\d.]+/g).map(Number)
      return (r + v + b) / 3 > (couleur.startsWith('color(') ? 0.8 : 200)
    }
    expect(clair(await menu.evaluate((m) => getComputedStyle(m).backgroundColor))).toBe(true)
    await page.keyboard.press('Escape')
    await clic('space')
    await appuyer('#filter')
    expect(clair(await menu.evaluate((m) => getComputedStyle(m).backgroundColor))).toBe(false)
  }, JSON.stringify(jeu))
})

// --- Ranger une note dans un projet de l'espace IA, depuis la note ---

test('la note propose ses collections puis les projets de l’espace IA', async () => {
  await avecLyra(async ({ page, clic, appuyer, libelles }) => {
    await clic('notes')
    await clic(`open:${idDe('Liste de courses')}`)
    expect(await page.locator('#category').inputValue()).toBe(COLLECTION.id)
    await appuyer('#category')
    expect(await libelles()).toEqual(['Sans collection', 'Carnet', '[Projets]', 'Atlas', 'Boréal', 'Comète'])
    expect(await page.locator('.menu [aria-selected=true]').innerText()).toBe('Carnet')
  })
})

test('choisir un projet range la note dans l’espace IA, rattachée au projet ; la note reste ouverte', async () => {
  await avecLyra(async ({ page, clic, appuyer, choisir, attendre, espace, toast }) => {
    const id = idDe('Liste de courses')
    await clic('notes')
    await clic(`open:${id}`)
    await appuyer('#category')
    await choisir('Boréal')
    expect(await toast()).toBe('Déplacée vers Boréal')
    // La note est toujours à l'écran, rangée dans le projet.
    expect(await page.locator('#title').inputValue()).toBe('Liste de courses')
    expect(await page.locator('#category').inputValue()).toBe('projet:' + PROJETS.boreal)
    expect(await page.locator('.bar span.cut').first().innerText()).toBe('Boréal')
    await attendre(2500)
    const note = (await espace()).notes.find((n) => n.id === id)
    expect([note.space, note.project, note.folder]).toEqual(['ia', PROJETS.boreal, ''])
    // Elle a quitté l'espace Notes et figure dans le projet.
    await clic('espace:ia')
    await clic(`iaProjet:${PROJETS.boreal}`)
    expect(await page.locator('main').innerText()).toContain('Liste de courses')
  })
})

test('depuis l’espace IA : une collection renvoie la note dans l’espace Notes, dans cette collection', async () => {
  await avecLyra(async ({ page, clic, appuyer, choisir, attendre, espace, libelles }) => {
    const id = idDe('Textes à demander')
    await clic('espace:ia')
    await clic(`iaProjet:${PROJETS.boreal}`)
    await clic(`open:${id}`)
    expect(await page.locator('#category').inputValue()).toBe('projet:' + PROJETS.boreal)
    await appuyer('#category')
    expect(await libelles()).toEqual(['Sans collection', 'Carnet', '[Projets]', 'Atlas', 'Boréal', 'Comète'])
    await choisir('Carnet')
    expect(await page.locator('#title').inputValue()).toBe('Textes à demander')
    expect(await page.locator('#category').inputValue()).toBe(COLLECTION.id)
    await attendre(2500)
    let note = (await espace()).notes.find((n) => n.id === id)
    expect([note.space, note.project, note.folder]).toEqual(['notes', undefined, COLLECTION.id])
    // Et d'un projet à l'autre.
    await appuyer('#category')
    await choisir('Atlas')
    await appuyer('#category')
    await choisir('Comète')
    await attendre(2500)
    note = (await espace()).notes.find((n) => n.id === id)
    expect([note.space, note.project]).toEqual(['ia', PROJETS.comete])
  })
})

test('une note de l’espace IA sans projet le dit, et « Sans collection » la renvoie dans Notes', async () => {
  const jeu = espaceIA()
  const orpheline = jeu.notes.find((n) => n.title === 'Textes à demander')
  delete orpheline.project
  await avecLyra(async ({ page, clic, appuyer, choisir, attendre, espace, libelles }) => {
    await clic('espace:ia')
    await clic('iaNotes')
    await clic(`open:${orpheline.id}`)
    expect(await page.locator('#category').inputValue()).toBe('projet:')
    await appuyer('#category')
    expect(await libelles()).toEqual(['Sans collection', 'Carnet', '[Projets]', 'Atlas', 'Boréal', 'Comète', 'Sans projet'])
    await choisir('Sans collection')
    await attendre(2500)
    const note = (await espace()).notes.find((n) => n.id === orpheline.id)
    expect([note.space, note.folder]).toEqual(['notes', ''])
    // Dans l'espace Notes, « Sans projet » n'est plus proposé.
    await appuyer('#category')
    expect(await libelles()).toEqual(['Sans collection', 'Carnet', '[Projets]', 'Atlas', 'Boréal', 'Comète'])
  }, JSON.stringify(jeu))
})

test('une note qui a des sous-pages demande s’il faut les emmener ; sans réponse, rien ne bouge', async () => {
  const jeu = espaceIA()
  const mere = jeu.notes.find((n) => n.title === 'Liste de courses')
  jeu.notes.push({ id: 'f'.repeat(24), title: 'Marché du samedi', tags: [], body: '<p>Fruits.</p>', folder: mere.folder, parent: mere.id, edited: mere.edited })
  await avecLyra(async ({ page, clic, appuyer, choisir, attendre, espace }) => {
    await clic('notes')
    await clic(`open:${mere.id}`)
    await appuyer('#category')
    await choisir('Atlas')
    // La question est posée : tant qu'on n'a pas répondu, la note n'a pas bougé et la liste le montre.
    expect(await page.locator('.modal').innerText()).toContain('sous-page')
    expect(await page.locator('#category').inputValue()).toBe(mere.folder)
    await clic('iaDeplacerAvec:1')
    await attendre(2500)
    const notes = (await espace()).notes
    expect(notes.filter((n) => n.project === PROJETS.atlas && n.space === 'ia').map((n) => n.title)).toEqual(expect.arrayContaining(['Liste de courses', 'Marché du samedi']))
    expect(await page.locator('#category').inputValue()).toBe('projet:' + PROJETS.atlas)
  }, JSON.stringify(jeu))
})

test('sans aucun projet, la liste de la note ne change pas : collections seules', async () => {
  const jeu = espaceIA()
  jeu.projects = []
  jeu.notes = jeu.notes.filter((n) => n.space !== 'ia')
  await avecLyra(async ({ page, clic }) => {
    await clic('notes')
    await clic(`open:${jeu.notes[0].id}`)
    expect(await page.locator('#category').innerHTML()).not.toContain('optgroup')
    expect(await page.locator('#category option').allInnerTexts()).toEqual(['Sans collection', 'Carnet'])
  }, JSON.stringify(jeu))
})

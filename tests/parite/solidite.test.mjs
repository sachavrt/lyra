// Défauts trouvés par la vérification globale du 15 décembre 2026, chacun rejoué à l'écran (WebKit, coque simulée).
import { test, expect } from 'vitest'
import { webkit } from 'playwright'
import { servir, ouvrir } from './capturer.mjs'
import { fausseCoqueIA } from './coque-ia.mjs'
import { espaceIA, PROJETS } from '../jeux/espace-ia.mjs'

const ID = (n) => n.toString(16).padStart(24, '0')

async function avecLyra(jeu, fn) {
  const { url, fermer } = await servir('interface/dist')
  const navigateur = await webkit.launch()
  try {
    const { page, erreurs } = await ouvrir(navigateur, url, JSON.stringify(jeu), { avant: fausseCoqueIA })
    const attendre = async (ms = 500) => {
      await page.waitForTimeout(60)
      await page.clock.runFor(ms)
    }
    const clic = async (a) => {
      await page.locator(`[data-a="${a}"]`).first().click()
      await attendre()
    }
    const espace = () => page.evaluate(() => JSON.parse(localStorage.lyra))
    const actes = (nom) => page.evaluate((n) => window.__actes.filter((a) => a.act === n).length, nom)
    const question = () => page.evaluate(() => document.querySelector('#overlay h2')?.textContent || '')
    // Ouvre le menu d'un sélecteur et y choisit une ligne, à la souris.
    const choisir = async (selecteur, libelle) => {
      await page.locator(selecteur).click({ force: true })
      await attendre(200)
      await page.locator('.menu [role=option]').filter({ hasText: libelle }).click()
      await attendre()
    }
    await fn({ page, clic, attendre, espace, actes, question, choisir })
    expect(erreurs).toEqual([])
  } finally {
    await navigateur.close()
    fermer()
  }
}

// --- Structure : un fichier modifié n'est jamais abandonné sans question ---

const LIGNE = 'LIGNE AJOUTÉE À LA MAIN'
async function ouvrirEtModifier({ page, clic, attendre }) {
  await clic('espace:ia')
  await clic('iaProjet:' + PROJETS.atlas)
  await clic('iaOnglet:structure')
  await page.locator('.iaFichiers button', { hasText: 'mesurer-tuiles' }).click()
  await attendre()
  const chemin = await page.locator('.page.fichier small').innerText()
  const zone = page.locator('#iaTexte')
  await zone.fill((await zone.inputValue()) + '\n' + LIGNE + '\n')
  expect(await page.locator('#saved').innerText()).toBe('Modifié, pas encore enregistré')
  return chemin
}

test('Structure : quitter un fichier modifié par la barre latérale pose la question, et « Annuler » garde le texte', async () => {
  await avecLyra(espaceIA(), async (lyra) => {
    const { page, clic, attendre, question } = lyra
    const chemin = await ouvrirEtModifier(lyra)
    await clic('ia')
    expect(await question()).toBe('Fermer sans enregistrer')
    // Rien n'a bougé derrière la question.
    expect(await page.locator('#iaTexte').inputValue()).toContain(LIGNE)
    await page.keyboard.press('Escape')
    await attendre()
    expect(await question()).toBe('')
    expect(await page.locator('#iaTexte').inputValue()).toContain(LIGNE)
    // Les autres sorties posent la même question : autre projet, autre espace, nouvelle note.
    for (const sortie of ['iaSkills', 'espace:notes', 'iaNotes']) {
      await clic(sortie)
      expect(await question(), sortie).toBe('Fermer sans enregistrer')
      await page.keyboard.press('Escape')
      await attendre()
      expect(await page.locator('#iaTexte').inputValue(), sortie).toContain(LIGNE)
    }
    await page.locator('h1').click()
    await page.keyboard.press('Meta+n')
    await attendre()
    expect(await question()).toBe('Fermer sans enregistrer')
    // « Fermer » abandonne les modifications et fait ce qui était demandé ; le disque n'a pas changé.
    await clic('accept')
    expect(await page.locator('#iaTexte').count()).toBe(0)
    expect(await page.locator('#title').count()).toBe(1)
    expect(await page.evaluate((c) => window.__disque[c], chemin)).not.toContain(LIGNE)
  })
})

test('Structure : sans modification, ou une fois enregistré, on sort sans question ; rester dans le fichier n’en pose pas non plus', async () => {
  await avecLyra(espaceIA(), async (lyra) => {
    const { page, clic, attendre, question } = lyra
    const chemin = await ouvrirEtModifier(lyra)
    // Une action du fichier lui-même (ses versions précédentes) ne pose pas la question.
    await clic('iaFichierVersions')
    expect(await question()).not.toBe('Fermer sans enregistrer')
    await page.keyboard.press('Escape')
    await attendre()
    expect(await page.locator('#iaTexte').inputValue()).toContain(LIGNE)
    await clic('iaFichierEnregistrer')
    expect(await page.evaluate((c) => window.__disque[c], chemin)).toContain(LIGNE)
    await clic('ia')
    expect(await question()).toBe('')
    expect(await page.locator('main h1').first().innerText()).toBe('Espace IA')
    void attendre
  })
})

test('Structure : quitter Lyra avec un fichier modifié est retenu, avec la question ; après « Fermer », Lyra se quitte', async () => {
  await avecLyra(espaceIA(), async (lyra) => {
    const { page, clic, attendre, actes, question } = lyra
    await ouvrirEtModifier(lyra)
    await page.evaluate(() => window.quitLyra())
    await attendre()
    expect(await actes('stay')).toBe(1)
    expect(await actes('quit')).toBe(0)
    expect(await question()).toBe('Fermer sans enregistrer')
    expect(await page.locator('#iaTexte').inputValue()).toContain(LIGNE)
    await clic('accept')
    await page.evaluate(() => window.quitLyra())
    await attendre()
    expect(await actes('quit')).toBe(1)
  })
})

// --- Listes ---

function jeuEtiquettes() {
  const jeu = espaceIA()
  for (let i = 0; i < 6; i++)
    jeu.notes.push({ id: ID(0x700 + i), title: 'Note ' + i, tags: i < 2 ? ['voyage'] : ['travail'], body: '<p>texte ' + i + '</p>', folder: '', edited: 1000 + i })
  jeu.folders.push({ id: ID(0xf2), name: 'Travail', color: '#5ec8ff' })
  return jeu
}
const cartes = (page) => page.locator('#items > article, #items > .row').count()

test('filtre par étiquette : quand ses dernières notes partent, la liste remontre les autres au lieu de rester vide', async () => {
  await avecLyra(jeuEtiquettes(), async ({ page, clic, attendre, choisir }) => {
    await clic('notes')
    const toutes = await cartes(page)
    await choisir('#tag', '#voyage')
    expect(await cartes(page)).toBe(2)
    await clic('selMode')
    await clic('selTout')
    await clic('selSupprimer')
    expect(await cartes(page)).toBe(toutes - 2)
    expect(await page.locator('#items .empty').count()).toBe(0)
    expect(await page.locator('#tag').evaluate((s) => s.selectedOptions[0].textContent)).toBe('Toutes les étiquettes')
    void attendre
  })
})

// --- Menus déroulants ---

test('après un choix à la souris, le clavier revient à la page : ⌘A sélectionne la liste, une lettre ne change pas le rangement', async () => {
  await avecLyra(jeuEtiquettes(), async ({ page, clic, attendre, espace, choisir }) => {
    await clic('notes')
    await choisir('#tag', '#travail')
    await page.keyboard.press('Meta+a')
    await attendre(200)
    expect(await page.locator('#items [aria-selected=true]').count()).toBe(4)
    await page.keyboard.press('Escape')
    await clic('open:' + ID(0x702))
    await choisir('#category', 'Carnet')
    const rangee = (await espace()).notes.find((n) => n.id === ID(0x702)).folder
    expect(rangee).toBeTruthy()
    // « t » : avec le focus resté sur le sélecteur, la note passait dans « Travail » sans rien dire.
    await page.keyboard.type('t')
    await attendre(600)
    expect((await espace()).notes.find((n) => n.id === ID(0x702)).folder).toBe(rangee)
    expect(await page.evaluate(() => document.activeElement?.id || '')).not.toBe('category')
  })
})

test('ouvert au clavier, le menu rend le focus au sélecteur : on peut le rouvrir sans la souris', async () => {
  await avecLyra(jeuEtiquettes(), async ({ page, clic, attendre }) => {
    await clic('notes')
    await page.locator('#tag').focus()
    await page.keyboard.press('ArrowDown')
    await attendre(200)
    expect(await page.locator('.menu').count()).toBe(1)
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Enter')
    await attendre()
    expect(await page.locator('.menu').count()).toBe(0)
    expect(await page.evaluate(() => document.activeElement?.id || '')).toBe('tag')
  })
})

test('Échap referme le menu sans défaire la sélection de la liste', async () => {
  await avecLyra(jeuEtiquettes(), async ({ page, clic, attendre }) => {
    await clic('notes')
    await clic('selMode')
    await clic('selTout')
    const selectionnees = await page.locator('#items [aria-selected=true]').count()
    expect(selectionnees).toBeGreaterThan(3)
    await page.locator('select[data-pref=sort]').click({ force: true })
    await attendre(200)
    expect(await page.locator('.menu').count()).toBe(1)
    await page.keyboard.press('Escape')
    await attendre(200)
    expect(await page.locator('.menu').count()).toBe(0)
    expect(await page.locator('#items [aria-selected=true]').count()).toBe(selectionnees)
  })
})

test('appuyer sur le sélecteur, glisser jusqu’à une ligne et relâcher la choisit, comme dans un menu de macOS', async () => {
  await avecLyra(jeuEtiquettes(), async ({ page, clic, attendre, espace }) => {
    await clic('notes')
    const cadre = await page.locator('select[data-pref=sort]').boundingBox()
    await page.mouse.move(cadre.x + cadre.width / 2, cadre.y + cadre.height / 2)
    await page.mouse.down()
    await attendre(300)
    const ligne = await page.locator('.menu [role=option]').nth(1).boundingBox()
    const voulu = await page.locator('.menu [role=option]').nth(1).getAttribute('data-v')
    await page.mouse.move(ligne.x + ligne.width / 2, ligne.y + ligne.height / 2, { steps: 6 })
    await page.mouse.up()
    await attendre()
    expect(await page.locator('.menu').count()).toBe(0)
    expect((await espace()).prefs.sort).toBe(voulu)
    // Un simple clic (appui et relâchement sur le sélecteur) laisse le menu ouvert.
    await page.locator('select[data-pref=sort]').click({ force: true })
    await attendre(200)
    expect(await page.locator('.menu').count()).toBe(1)
  })
})

// --- Univers : pas de charge quand on ne le regarde pas ---

test('Lyra au second plan ou sous une fenêtre : la galaxie cesse de tourner, puis reprend', async () => {
  const jeu = espaceIA()
  Object.assign(jeu.prefs, { automatic: true, rotation23: true, start: 'space' })
  await avecLyra(jeu, async ({ page, clic, attendre }) => {
    // Une empreinte de la toile : elle change d'une image à l'autre tant que la galaxie tourne.
    const image = () =>
      page.evaluate(() => {
        const toile = document.querySelector('canvas')
        const points = toile.getContext('2d').getImageData(0, 0, toile.width, toile.height).data
        let somme = 0
        for (let i = 0; i < points.length; i += 97) somme = (somme * 31 + points[i]) >>> 0
        return somme
      })
    const bouge = async () => {
      const avant = await image()
      await attendre(800)
      return (await image()) !== avant
    }
    expect(await bouge()).toBe(true)
    await page.evaluate(() => window.onHideLyra())
    await attendre(200)
    expect(await bouge()).toBe(false)
    await page.evaluate(() => window.onLyraActive())
    expect(await bouge()).toBe(true)
    // Les Réglages ouverts par-dessus : au repos ; refermés : elle repart.
    await clic('prefs')
    expect(await page.locator('#overlay .modal').count()).toBe(1)
    await attendre(200)
    expect(await bouge()).toBe(false)
    await page.keyboard.press('Escape')
    await attendre(200)
    expect(await bouge()).toBe(true)
    // Filet : si le retour au premier plan n'a pas été annoncé, le premier geste dans la fenêtre réveille la galaxie.
    await page.evaluate(() => window.onHideLyra())
    await attendre(200)
    expect(await bouge()).toBe(false)
    await page.mouse.click(700, 200)
    expect(await bouge()).toBe(true)
  })
})

// --- Espace IA : glisser-déposer, comme pour les collections ---

// Glisser-déposer avec des événements synthétiques (un seul DataTransfer du début à la fin), comme selection.test.mjs.
async function glisser(page, source, cible, position = 0.5) {
  const dt = await page.evaluateHandle(() => new DataTransfer())
  await source.dispatchEvent('mousedown')
  await source.dispatchEvent('dragstart', { dataTransfer: dt })
  const cadre = await cible.boundingBox()
  const point = { clientX: cadre.x + cadre.width / 2, clientY: cadre.y + cadre.height * position }
  await cible.dispatchEvent('dragover', { dataTransfer: dt, ...point })
  const marque = await page.evaluate(() => [...document.querySelectorAll('aside .depot, aside .avant, aside .apres')].map((e) => e.className.match(/depot|avant|apres/)[0]).join(','))
  await cible.dispatchEvent('drop', { dataTransfer: dt, ...point })
  await source.dispatchEvent('dragend', { dataTransfer: dt }, { timeout: 300 }).catch(() => {})
  await page.clock.runFor(500)
  return marque
}
const projet = (page, id) => page.locator(`aside [data-a="iaProjet:${id}"]`)

test('espace IA : glisser une note sur un projet de la barre latérale la range dans ce projet', async () => {
  await avecLyra(espaceIA(), async ({ page, clic, espace }) => {
    await clic('espace:ia')
    await clic('iaNotes')
    const carte = page.locator('#items > [data-a]', { hasText: 'Arborescence du site' })
    expect(await glisser(page, carte, projet(page, PROJETS.comete))).toBe('depot')
    const note = (await espace()).notes.find((n) => n.title === 'Arborescence du site')
    expect(note.project).toBe(PROJETS.comete)
    expect(note.space).toBe('ia')
    expect(await page.locator('#toast').innerText()).toContain('Comète')
    // On reste sur la liste, et les compteurs de la barre latérale suivent.
    expect(await page.locator('main h1').first().innerText()).toBe('Toutes les notes IA')
    expect(await projet(page, PROJETS.boreal).locator('small').innerText()).toBe('1')
    expect(await projet(page, PROJETS.comete).locator('small').innerText()).toBe('2')
  })
})

test('espace IA : une sélection glissée part entière ; la déposer sur son propre projet ne change rien', async () => {
  await avecLyra(espaceIA(), async ({ page, clic, espace }) => {
    await clic('espace:ia')
    await clic('iaProjet:' + PROJETS.atlas)
    await clic('selMode')
    for (const titre of ['Plan de la refonte', 'Questions à trancher']) await page.locator('#items > [data-a]', { hasText: titre }).click()
    await page.clock.runFor(300)
    await glisser(page, page.locator('#items > [data-a]', { hasText: 'Questions à trancher' }), projet(page, PROJETS.boreal))
    const notes = (await espace()).notes
    expect(notes.filter((n) => n.project === PROJETS.boreal).length).toBe(4)
    expect(notes.find((n) => n.title === 'Questions à trancher').project).toBe(PROJETS.boreal)
    const avant = JSON.stringify((await espace()).notes.map((n) => [n.id, n.project]))
    await glisser(page, page.locator('#items > [data-a]').first(), projet(page, PROJETS.atlas))
    expect(JSON.stringify((await espace()).notes.map((n) => [n.id, n.project]))).toBe(avant)
  })
})

test('espace IA : les projets se réordonnent en les glissant dans la barre latérale, comme les collections', async () => {
  await avecLyra(espaceIA(), async ({ page, clic, espace }) => {
    await clic('espace:ia')
    const noms = () => page.locator('aside [data-a^="iaProjet:"] .cut').allInnerTexts()
    expect(await noms()).toEqual(['Atlas', 'Boréal', 'Comète'])
    // Comète glissé sur la moitié haute d'Atlas : il passe devant.
    expect(await glisser(page, projet(page, PROJETS.comete), projet(page, PROJETS.atlas), 0.2)).toBe('avant')
    expect(await noms()).toEqual(['Comète', 'Atlas', 'Boréal'])
    expect((await espace()).projects.map((p) => p.name)).toEqual(['Comète', 'Atlas', 'Boréal'])
    // Sur la moitié basse de Boréal : il passe après.
    expect(await glisser(page, projet(page, PROJETS.comete), projet(page, PROJETS.boreal), 0.8)).toBe('apres')
    expect(await noms()).toEqual(['Atlas', 'Boréal', 'Comète'])
    // L'ordre est celui de la vue d'ensemble aussi.
    await clic('ia')
    expect((await espace()).projects.map((p) => p.name)).toEqual(['Atlas', 'Boréal', 'Comète'])
  })
})

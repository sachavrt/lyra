// Gestion des notes « façon Finder » à l'écran (WebKit) : sélection, barre flottante, annulation, glisser-déposer.
import { test, expect, beforeAll, afterAll } from 'vitest'
import { webkit } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import { servir, ouvrir, RACINE } from './capturer.mjs'

const JEU = fs.readFileSync(path.join(RACINE, 'tests/jeux/espace-exemples.json'), 'utf8')
const jeu = JSON.parse(JEU)
const IDEES = jeu.folders.find((c) => c.name === 'Idées').id
const PROJETS = jeu.folders.find((c) => c.name === 'Projets').id
const LECTURES = jeu.folders.find((c) => c.name === 'Lectures').id
const TOTAL = jeu.notes.length

// Coque simulée : garde l'espace en mémoire et note les exports demandés.
function fausseCoque() {
  window.__exports = []
  window.webkit = { messageHandlers: { lyra: { postMessage: async ({ act, data, name }) => {
    if (act === 'read') return localStorage.lyra || ''
    if (act === 'write') { localStorage.lyra = data; return 'ok' }
    if (act === 'export') window.__exports.push({ nom: name, contenu: data })
    return 'ok'
  } } } }
}

let serveur, navigateur
beforeAll(async () => {
  serveur = await servir('interface/dist')
  navigateur = await webkit.launch()
})
afterAll(async () => {
  await navigateur.close()
  serveur.fermer()
})

// Ouvre Lyra sur le jeu d'exemples et donne de quoi piloter la liste.
async function avecLyra(fn, { coque = false } = {}) {
  const { page, erreurs } = await ouvrir(navigateur, serveur.url, JEU, coque ? { avant: fausseCoque } : {})
  const o = {
    page,
    clic: async (a) => { await page.locator(`[data-a="${a}"]`).first().click(); await page.clock.runFor(400) },
    cartes: page.locator('#items > article, #items > .row'),
    // La carte dont le titre est exactement celui-là (le texte d'une autre note peut contenir le même mot).
    carte: (titre) => page.locator('#items > article, #items > .row').filter({ has: page.locator('h3, b').getByText(titre, { exact: true }) }).first(),
    cmdClic: async (titre) => { await o.carte(titre).click({ modifiers: ['Meta'] }); await page.clock.runFor(100) },
    majClic: async (titre) => { await o.carte(titre).click({ modifiers: ['Shift'] }); await page.clock.runFor(100) },
    touche: async (t) => { await page.keyboard.press(t); await page.clock.runFor(500) },
    selectionnees: () => page.locator('#items > [aria-selected="true"]').evaluateAll((l) => l.map((c) => (c.querySelector('h3, b')).textContent)),
    barre: page.locator('#selection'),
    toast: () => page.locator('#toast.show').textContent({ timeout: 2000 }).catch(() => ''),
    // L'espace tel qu'il est enregistré (l'écriture est différée de 320 ms).
    espace: async () => { await page.clock.runFor(500); return JSON.parse(await page.evaluate(() => localStorage.lyra)) },
    note: async (titre) => (await o.espace()).notes.find((n) => n.title === titre),
    // Glisser-déposer avec des événements synthétiques (un seul DataTransfer du début à la fin).
    glisser: async (source, cible, { lacher = true, position } = {}) => {
      const dt = await page.evaluateHandle(() => new DataTransfer())
      await source.dispatchEvent('mousedown')
      await source.dispatchEvent('dragstart', { dataTransfer: dt })
      const cadre = await cible.boundingBox()
      const point = { clientX: cadre.x + cadre.width / 2, clientY: cadre.y + cadre.height * (position ?? 0.5) }
      await cible.dispatchEvent('dragover', { dataTransfer: dt, ...point })
      if (lacher) {
        await cible.dispatchEvent('drop', { dataTransfer: dt, ...point })
        await source.dispatchEvent('dragend', { dataTransfer: dt }, { timeout: 300 }).catch(() => {}) // la source a pu disparaître de la liste
      }
      await page.clock.runFor(500)
    },
    deposerFichiers: async (cible, fichiers) => {
      const dt = await page.evaluateHandle((liste) => {
        const dt = new DataTransfer()
        for (const f of liste) dt.items.add(new File([Uint8Array.from(atob(f.base64), (c) => c.charCodeAt(0))], f.nom, { type: f.type }))
        return dt
      }, fichiers.map((f) => ({ nom: f.nom, type: f.type || '', base64: Buffer.from(f.contenu).toString('base64') })))
      await cible.dispatchEvent('dragover', { dataTransfer: dt })
      await cible.dispatchEvent('drop', { dataTransfer: dt })
      await page.waitForTimeout(300)
      await page.clock.runFor(600)
    },
  }
  try {
    await fn(o)
    expect(erreurs).toEqual([])
  } finally { await page.close() }
}

const collection = (page, id) => page.locator(`aside [data-a="folder:${id}"]`)

test('⌘ + clic sélectionne sans quitter la liste ; la barre apparaît à deux notes', async () => {
  await avecLyra(async (o) => {
    await o.clic('notes')
    await o.cmdClic('Jardin numérique')
    expect(await o.page.locator('#items').count()).toBe(1) // la note ne s'est pas ouverte
    expect(await o.page.locator('#title').count()).toBe(0)
    expect(await o.selectionnees()).toEqual(['Jardin numérique'])
    expect(await o.barre.count()).toBe(0)
    await o.cmdClic('Penser par analogie')
    expect(await o.selectionnees()).toEqual(['Jardin numérique', 'Penser par analogie'])
    expect(await o.barre.innerText()).toContain('2 notes sélectionnées')
    for (const action of ['Collection', 'Étiqueter', 'Favori', 'Verrouiller', 'Exporter', 'Supprimer'])
      expect(await o.barre.getByRole('button', { name: action, exact: true }).count()).toBe(1)
    // La barre est au bas de la zone principale, entièrement visible.
    const cadre = await o.barre.locator('.glass').boundingBox()
    expect(cadre.y + cadre.height).toBeLessThan(900 - 20)
    expect(cadre.y).toBeGreaterThan(900 - 110)
    // Un clic sur le fond de la barre ne change rien ; un clic dans le vide de la liste désélectionne.
    await o.barre.locator('b').click()
    expect(await o.selectionnees()).toHaveLength(2)
    await o.page.locator('#items').click({ position: { x: 5, y: 5 } })
    expect(await o.selectionnees()).toEqual([])
    expect(await o.barre.count()).toBe(0)
    await o.cmdClic('Jardin numérique')
    await o.cmdClic('Penser par analogie')
    await o.cmdClic('Jardin numérique')
    expect(await o.selectionnees()).toEqual(['Penser par analogie'])
    expect(await o.barre.count()).toBe(0)
  })
})

test('un clic simple ouvre la note comme en 1.0, et la sélection ne survit pas au changement de vue', async () => {
  await avecLyra(async (o) => {
    await o.clic('notes')
    await o.cmdClic('Jardin numérique')
    await o.cmdClic('Boîte à idées')
    await o.carte('Questions ouvertes').click()
    await o.page.clock.runFor(400)
    expect(await o.page.locator('#title').inputValue()).toBe('Questions ouvertes')
    await o.clic('back')
    expect(await o.selectionnees()).toEqual([])
    expect(await o.barre.count()).toBe(0)
    await o.cmdClic('Jardin numérique')
    await o.clic(`folder:${IDEES}`)
    expect(await o.selectionnees()).toEqual([])
  })
})

test('⇧ + clic sélectionne la série, en grille comme en lignes', async () => {
  await avecLyra(async (o) => {
    await o.clic('notes')
    await o.cmdClic('Boîte à idées')
    await o.majClic('L’art de simplifier')
    expect(await o.selectionnees()).toEqual(['Boîte à idées', 'Penser par analogie', 'Questions ouvertes', 'L’art de simplifier'])
    expect(await o.barre.innerText()).toContain('4 notes sélectionnées')
    expect(await o.page.locator('#items').count()).toBe(1)
    // Changer de présentation garde la sélection.
    await o.clic('view')
    expect(await o.page.locator('#items.rows').count()).toBe(1)
    expect(await o.selectionnees()).toHaveLength(4)
    await o.touche('Escape')
    expect(await o.selectionnees()).toEqual([])
    await o.cmdClic('Studio Atlas')
    await o.majClic('Rituels créatifs')
    expect(await o.selectionnees()).toEqual(['Rituels créatifs', 'Studio Atlas'])
    expect(await o.page.locator('#items').count()).toBe(1)
  })
})

test('⌘ A sélectionne la liste affichée (filtre compris), pas depuis un champ ; Échap désélectionne', async () => {
  await avecLyra(async (o) => {
    await o.clic('notes')
    await o.touche('Meta+a')
    expect(await o.selectionnees()).toHaveLength(TOTAL)
    expect(await o.barre.innerText()).toContain(`${TOTAL} notes sélectionnées`)
    await o.touche('Escape')
    expect(await o.selectionnees()).toEqual([])
    // Dans le champ de filtre, ⌘ A reste celui du texte.
    await o.page.locator('#find').fill('atelier')
    await o.page.clock.runFor(200)
    const affichees = await o.cartes.count()
    expect(affichees).toBeGreaterThan(0)
    expect(affichees).toBeLessThan(TOTAL)
    await o.touche('Meta+a')
    expect(await o.selectionnees()).toEqual([])
    await o.page.locator('h1').click()
    await o.touche('Meta+a')
    expect(await o.selectionnees()).toHaveLength(affichees)
    // Le filtre change : ce qui n'est plus affiché sort de la sélection.
    await o.page.locator('#find').fill('couleurs')
    await o.page.clock.runFor(200)
    expect(await o.cartes.count()).toBe(3) // dont « Théorie des couleurs », qui n'était pas dans le premier filtre
    expect(await o.selectionnees()).toEqual(['Direction artistique', 'Palettes de couleurs'])
    await o.page.locator('#find').fill('')
    await o.page.clock.runFor(200)
    expect(await o.selectionnees()).toEqual(['Direction artistique', 'Palettes de couleurs'])
  })
})

test('⌘ ⌫ met la sélection à la corbeille, ⌘ Z la remet', async () => {
  await avecLyra(async (o) => {
    await o.clic('notes')
    for (const titre of ['Jardin numérique', 'Penser par analogie', 'Studio Atlas']) await o.cmdClic(titre)
    await o.touche('Meta+Backspace')
    expect(await o.cartes.count()).toBe(TOTAL - 3)
    expect(await o.toast()).toBe('3 notes déplacées dans la corbeille — Annuler (⌘ Z)')
    expect(await o.barre.count()).toBe(0)
    expect(await o.page.locator('.top small').innerText()).toBe(`${TOTAL - 3} notes`)
    expect((await o.espace()).notes.filter((n) => n.deleted).map((n) => n.title).sort()).toEqual(['Jardin numérique', 'Penser par analogie', 'Studio Atlas'])
    await o.touche('Meta+z')
    expect(await o.cartes.count()).toBe(TOTAL)
    expect(await o.toast()).toBe('3 notes restaurées')
    expect((await o.espace()).notes.filter((n) => n.deleted)).toEqual([])
    // Plus rien à annuler : ⌘ Z ne fait rien.
    await o.touche('Meta+z')
    expect(await o.cartes.count()).toBe(TOTAL)
  })
})

test('« Déplacer dans la corbeille » depuis une note s’annule aussi avec ⌘ Z', async () => {
  await avecLyra(async (o) => {
    await o.clic('notes')
    await o.carte('Boîte à idées').click()
    await o.page.clock.runFor(400)
    await o.clic('more')
    await o.clic('delete')
    expect(await o.cartes.count()).toBe(TOTAL - 1)
    expect(await o.toast()).toBe('Déplacé dans la corbeille — Annuler (⌘ Z)')
    await o.touche('Meta+z')
    expect(await o.cartes.count()).toBe(TOTAL)
    expect((await o.note('Boîte à idées')).deleted).toBeUndefined()
  })
})

test('dans une note ouverte, ⌘ Z reste celui de l’éditeur', async () => {
  await avecLyra(async (o) => {
    await o.clic('notes')
    await o.cmdClic('Jardin numérique')
    await o.touche('Meta+Backspace')
    await o.carte('Boîte à idées').click()
    await o.page.clock.runFor(400)
    await o.page.locator('#title').click()
    await o.page.locator('h1, .bar').first().click() // hors de tout champ
    await o.touche('Meta+z')
    expect((await o.note('Jardin numérique')).deleted).toBe(true)
  })
})

test('⌘ D duplique la sélection et sélectionne les copies', async () => {
  await avecLyra(async (o) => {
    await o.clic('notes')
    await o.cmdClic('Jardin numérique')
    await o.cmdClic('Studio Atlas')
    await o.touche('Meta+d')
    expect(await o.cartes.count()).toBe(TOTAL + 2)
    expect(await o.selectionnees()).toEqual(['Jardin numérique · copie', 'Studio Atlas · copie'])
    expect(await o.toast()).toBe('2 notes dupliquées')
    const copie = await o.note('Jardin numérique · copie')
    const origine = await o.note('Jardin numérique')
    expect(copie.body).toBe(origine.body)
    expect(copie.folder).toBe(origine.folder)
    expect(copie.id).not.toBe(origine.id)
  })
})

test('barre : Favori, Étiqueter et Collection s’appliquent à toute la sélection', async () => {
  await avecLyra(async (o) => {
    await o.clic('notes')
    for (const titre of ['Boîte à idées', 'Carnet de voyage', 'Typographie']) await o.cmdClic(titre)

    await o.clic('selFavori')
    expect(await o.toast()).toBe('3 notes ajoutées aux favoris')
    expect(await o.page.locator('aside .fav').allInnerTexts()).toEqual(expect.arrayContaining(['Boîte à idées', 'Carnet de voyage', 'Typographie']))
    expect(await o.selectionnees()).toHaveLength(3) // la sélection reste pour enchaîner
    await o.clic('selFavori')
    expect(await o.toast()).toBe('3 notes retirées des favoris')
    expect((await o.note('Typographie')).fav).toBe(false)

    await o.clic('selEtiqueter')
    await o.page.locator('#etiquette').fill('#relire, hiver')
    await o.touche('Enter')
    expect(await o.toast()).toBe('Étiquettes #relire #hiver ajoutées à 3 notes')
    expect((await o.note('Carnet de voyage')).tags).toEqual(['design', 'relire', 'hiver'])
    expect((await o.note('Carnet de voyage')).edited).toBe(jeu.notes.find((n) => n.title === 'Carnet de voyage').edited)

    await o.clic('selCollection')
    expect(await o.page.locator('#overlay .modal .nav').allInnerTexts()).toEqual([...jeu.folders.map((c) => c.name), 'Sans collection'])
    await o.clic(`selVers:${LECTURES}`)
    expect(await o.toast()).toBe('3 notes déplacées vers « Lectures » — Annuler (⌘ Z)')
    for (const titre of ['Boîte à idées', 'Carnet de voyage', 'Typographie']) expect((await o.note(titre)).folder).toBe(LECTURES)
    expect(await collection(o.page, LECTURES).locator('small').innerText()).toBe('8')
    await o.touche('Meta+z')
    expect(await o.toast()).toBe('3 notes remises à leur place')
    expect((await o.note('Boîte à idées')).folder).toBe(IDEES)
    expect((await o.note('Carnet de voyage')).folder).toBe(PROJETS)
    expect(await collection(o.page, LECTURES).locator('small').innerText()).toBe('5')
  })
})

test('barre : Supprimer, puis dans la corbeille Restaurer et Supprimer définitivement', async () => {
  await avecLyra(async (o) => {
    await o.clic('notes')
    for (const titre of ['Textures', 'Pile à lire', 'Concentration']) await o.cmdClic(titre)
    await o.clic('selSupprimer')
    expect(await o.toast()).toBe('3 notes déplacées dans la corbeille — Annuler (⌘ Z)')
    await o.clic('trash')
    expect(await o.cartes.count()).toBe(3)
    await o.cmdClic('Textures')
    await o.cmdClic('Pile à lire')
    expect(await o.barre.innerText()).toContain('2 éléments sélectionnés')
    expect(await o.barre.locator('button').allInnerTexts()).toEqual(['Restaurer', 'Supprimer définitivement', ''])
    await o.clic('selRestaurer')
    expect(await o.cartes.count()).toBe(1)
    expect((await o.note('Textures')).deleted).toBeUndefined()
    await o.touche('Meta+a')
    await o.cmdClic('Concentration') // une seule carte : ⌘ A l'a prise, ⌘ + clic la retire
    expect(await o.selectionnees()).toEqual([])
    await o.clic('notes')
    await o.cmdClic('Textures')
    await o.cmdClic('Pile à lire')
    await o.clic('selSupprimer')
    await o.clic('trash')
    await o.touche('Meta+a')
    expect(await o.barre.innerText()).toContain('3 éléments sélectionnés')
    await o.clic('selPurger')
    expect(await o.page.locator('#overlay').innerText()).toContain('Ces 3 éléments seront supprimés')
    await o.clic('accept')
    expect(await o.cartes.count()).toBe(0)
    expect((await o.espace()).notes).toHaveLength(TOTAL - 3)
  })
})

test('barre : Verrouiller demande le code une fois et chiffre chaque note', async () => {
  await avecLyra(async (o) => {
    await o.clic(`folder:${IDEES}`)
    await o.cmdClic('Ville sensible')
    await o.cmdClic('Rituels créatifs')
    await o.clic('selVerrouiller')
    expect(await o.page.locator('#overlay').innerText()).toContain('ces 2 notes')
    await o.page.locator('#pin').fill('2468')
    await o.page.locator('#again').fill('2469')
    await o.clic('selVerrouillerOk')
    expect(await o.page.locator('#overlay .bad').innerText()).toBe('Les codes diffèrent.')
    await o.page.locator('#again').fill('2468')
    await o.page.locator('[data-a="selVerrouillerOk"]').click()
    await o.page.waitForFunction(() => !document.querySelector('#overlay .modal'), null, { timeout: 30000 }) // PBKDF2 en temps réel
    await o.page.clock.runFor(500)
    expect(await o.toast()).toBe('2 notes chiffrées et verrouillées')
    const notes = (await o.espace()).notes
    const verrouillees = notes.filter((n) => n.box)
    expect(verrouillees).toHaveLength(2)
    for (const n of verrouillees) {
      expect(Object.keys(n).sort()).toEqual(['box', 'chat', 'edited', 'id', 'iv', 'salt'])
      expect(JSON.stringify(n)).not.toContain('Ville sensible')
    }
    expect(verrouillees[0].salt).not.toBe(verrouillees[1].salt)
    // Comme en 1.0, une note verrouillée ne se voit plus que dans « Toutes les notes ».
    expect(await o.cartes.count()).toBe(5)
    expect(await o.selectionnees()).toEqual([])
    await o.clic('notes')
    expect(await o.cartes.filter({ hasText: 'Note privée' }).count()).toBe(2)
    // Une note verrouillée dans la sélection : les actions la laissent telle quelle et le disent.
    await o.touche('Meta+a')
    await o.clic('selCollection')
    await o.clic(`selVers:${LECTURES}`)
    expect(await o.toast()).toBe(`${TOTAL - 7} notes déplacées vers « Lectures »  ·  2 notes verrouillées laissées telles quelles — Annuler (⌘ Z)`)
    await o.touche('Meta+z')
    expect(await o.toast()).toBe(`${TOTAL - 7} notes remises à leur place`)
    expect((await o.espace()).notes.filter((n) => n.folder === LECTURES)).toHaveLength(5)
    expect((await o.espace()).notes.filter((n) => n.box)).toEqual(verrouillees)
    await o.touche('Escape')
    expect(await o.selectionnees()).toEqual([])
    // Le code choisi ouvre bien la note.
    await o.cartes.filter({ hasText: 'Note privée' }).first().click()
    await o.page.clock.runFor(300)
    await o.page.locator('#pin').fill('2468')
    await o.page.locator('[data-a="validate"]').click()
    await o.page.waitForSelector('#title', { timeout: 30000 })
    expect(['Ville sensible', 'Rituels créatifs']).toContain(await o.page.locator('#title').inputValue())
  })
})

test('barre : Exporter produit un seul fichier Markdown qui enchaîne les notes', async () => {
  await avecLyra(async (o) => {
    await o.clic('notes')
    await o.cmdClic('Jardin numérique')
    await o.cmdClic('Boîte à idées')
    await o.clic('selExporter')
    const exports = await o.page.evaluate(() => window.__exports)
    expect(exports).toHaveLength(1)
    expect(exports[0].nom).toBe('Lyra-2-notes-2026-12-13.md')
    expect(exports[0].contenu.startsWith('# Jardin numérique\n\n')).toBe(true)
    expect(exports[0].contenu).toContain('\n\n---\n\n# Boîte à idées\n\n')
    expect(await o.toast()).toBe('2 notes exportées dans un seul fichier Markdown')
  }, { coque: true })
})

test('glisser une note sur une collection la déplace, ⌘ Z la remet', async () => {
  await avecLyra(async (o) => {
    await o.clic('notes')
    await o.glisser(o.carte('Jardin numérique'), collection(o.page, PROJETS), { lacher: false })
    expect(await collection(o.page, PROJETS).getAttribute('class')).toContain('depot') // la collection survolée est en évidence
    await o.glisser(o.carte('Jardin numérique'), collection(o.page, PROJETS))
    expect((await o.note('Jardin numérique')).folder).toBe(PROJETS)
    expect(await o.toast()).toBe('1 note déplacée vers « Projets » — Annuler (⌘ Z)')
    expect(await o.page.locator('aside .depot').count()).toBe(0)
    expect(await collection(o.page, PROJETS).locator('small').innerText()).toBe('7')
    await o.touche('Meta+z')
    expect((await o.note('Jardin numérique')).folder).toBe(IDEES)
  })
})

test('glisser une note sélectionnée emporte toute la sélection ; la corbeille reçoit aussi', async () => {
  await avecLyra(async (o) => {
    await o.clic('notes')
    await o.clic('view') // en lignes
    for (const titre of ['Jardin numérique', 'Boîte à idées', 'Typographie']) await o.cmdClic(titre)
    await o.glisser(o.carte('Boîte à idées'), collection(o.page, LECTURES))
    for (const titre of ['Jardin numérique', 'Boîte à idées', 'Typographie']) expect((await o.note(titre)).folder).toBe(LECTURES)
    expect(await o.toast()).toBe('3 notes déplacées vers « Lectures » — Annuler (⌘ Z)')
    // Une note hors sélection part seule.
    await o.glisser(o.carte('Studio Atlas'), o.page.locator('aside [data-a="trash"]'))
    expect((await o.note('Studio Atlas')).deleted).toBe(true)
    expect((await o.note('Typographie')).deleted).toBeUndefined()
    await o.touche('Meta+z')
    expect((await o.note('Studio Atlas')).deleted).toBeUndefined()
  })
})

test('glisser pour de bon (souris) : une note vers une collection, en grille et en lignes', async () => {
  await avecLyra(async (o) => {
    await o.clic('notes')
    await o.carte('Penser par analogie').dragTo(collection(o.page, LECTURES))
    await o.page.clock.runFor(500)
    expect((await o.note('Penser par analogie')).folder).toBe(LECTURES)
    expect(await o.page.locator('#items').count()).toBe(1) // le glisser n'a pas ouvert la note
    await o.clic('view')
    await o.carte('Questions ouvertes').dragTo(collection(o.page, PROJETS))
    await o.page.clock.runFor(500)
    expect((await o.note('Questions ouvertes')).folder).toBe(PROJETS)
  })
})

test('réordonner deux collections en les glissant dans la barre latérale', async () => {
  await avecLyra(async (o) => {
    const ordre = async () => (await o.espace()).folders.map((c) => c.name)
    const affiche = () => o.page.locator('aside [data-a^="folder:"] .cut').allInnerTexts()
    expect(await ordre()).toEqual(['Idées', 'Projets', 'Création', 'Lectures', 'Personnel', 'Apprentissage'])
    // Idées sous Projets.
    await o.glisser(collection(o.page, IDEES), collection(o.page, PROJETS), { position: 0.9 })
    expect(await affiche()).toEqual(['Projets', 'Idées', 'Création', 'Lectures', 'Personnel', 'Apprentissage'])
    expect(await ordre()).toEqual(['Projets', 'Idées', 'Création', 'Lectures', 'Personnel', 'Apprentissage'])
    // Lectures au-dessus de Projets, à la souris.
    await collection(o.page, LECTURES).dragTo(collection(o.page, PROJETS), { targetPosition: { x: 60, y: 4 } })
    await o.page.clock.runFor(500)
    expect(await affiche()).toEqual(['Lectures', 'Projets', 'Idées', 'Création', 'Personnel', 'Apprentissage'])
    expect(await ordre()).toEqual(['Lectures', 'Projets', 'Idées', 'Création', 'Personnel', 'Apprentissage'])
    // Les notes n'ont pas changé de collection, et aucune vue ne s'est ouverte.
    expect((await o.espace()).notes.filter((n) => n.folder === IDEES)).toHaveLength(7)
    expect(await o.page.locator('canvas').count()).toBe(1)
  })
})

test('déposer un fichier .md depuis le Finder crée une note ; le reste est ignoré avec un message', async () => {
  await avecLyra(async (o) => {
    await o.clic('notes')
    await o.deposerFichiers(o.page.locator('main'), [
      { nom: 'essai.md', type: 'text/markdown', contenu: '# Note déposée\n\nUn **essai** de dépôt.\n' },
      { nom: 'tableur.xlsx', contenu: 'binaire' },
    ])
    expect(await o.cartes.count()).toBe(TOTAL + 1)
    const note = await o.note('Note déposée')
    expect(note.body).toContain('<strong>essai</strong>')
    expect(await o.toast()).toBe('1 note importée  ·  1 fichier ignoré (ni .md ni .txt)')
    await o.deposerFichiers(o.page.locator('aside'), [{ nom: 'photo.heic', contenu: 'binaire' }])
    expect(await o.cartes.count()).toBe(TOTAL + 1)
    expect(await o.toast()).toBe('Seuls les fichiers .md et .txt peuvent être importés')
  })
})

test('le dépôt est d’abord proposé par « lyra:depot-fichiers » ; qui le prend évite l’import', async () => {
  await avecLyra(async (o) => {
    await o.clic('notes')
    await o.page.evaluate(() => {
      document.addEventListener('lyra:depot-fichiers', (e) => {
        window.__depot = { noms: e.detail.fichiers.map((f) => f.name), entrees: Array.isArray(e.detail.entrees) }
        e.preventDefault()
      })
    })
    await o.deposerFichiers(o.page.locator('main'), [{ nom: 'page.md', contenu: '# Prise par un autre\n' }])
    expect(await o.page.evaluate(() => window.__depot)).toEqual({ noms: ['page.md'], entrees: true })
    expect(await o.cartes.count()).toBe(TOTAL)
    expect(await o.note('Prise par un autre')).toBeUndefined()
  })
})

test('une image déposée dans une note ouverte y est insérée, même hors du texte', async () => {
  const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64')
  await avecLyra(async (o) => {
    await o.clic('notes')
    await o.carte('Boîte à idées').click()
    await o.page.clock.runFor(400)
    await o.page.locator('.ProseMirror').click()
    await o.deposerFichiers(o.page.locator('.bar'), [{ nom: 'point.png', type: 'image/png', contenu: PNG }])
    expect(await o.page.locator('.ProseMirror img').count()).toBe(1)
    expect((await o.note('Boîte à idées')).body).toContain('<img src="data:image/png;base64,')
    expect((await o.espace()).notes).toHaveLength(TOTAL) // rien n'a été importé comme note
  })
})

// Le bouton « Sélectionner » : la sélection multiple sans raccourci clavier.
test('le bouton « Sélectionner » rend la sélection visible : un clic simple coche, la barre apparaît dès une note', async () => {
  await avecLyra(async ({ page, clic, carte, selectionnees, touche }) => {
    await clic('notes')
    const bouton = page.locator('.tools [data-a="selMode"]')
    expect(await bouton.getAttribute('aria-label')).toBe('Sélectionner des notes')
    expect(await bouton.getAttribute('aria-pressed')).toBe('false')
    await clic('selMode')
    expect(await bouton.getAttribute('aria-pressed')).toBe('true')

    await carte('Boîte à idées').click(); await page.clock.runFor(200)
    expect(await page.locator('#items').count()).toBe(1) // la note ne s'est pas ouverte
    expect(await selectionnees()).toEqual(['Boîte à idées'])
    expect(await page.locator('#selection b').innerText()).toBe('1 note sélectionnée')

    await carte('Penser par analogie').click(); await page.clock.runFor(200)
    expect((await selectionnees()).sort()).toEqual(['Boîte à idées', 'Penser par analogie'])
    await carte('Boîte à idées').click(); await page.clock.runFor(200) // un second clic décoche
    expect(await selectionnees()).toEqual(['Penser par analogie'])

    // Échap vide la sélection, puis quitte le mode : le clic simple ouvre de nouveau la note.
    await touche('Escape')
    expect(await selectionnees()).toEqual([])
    expect(await page.locator('.tools [data-a="selMode"]').getAttribute('aria-pressed')).toBe('true')
    await touche('Escape')
    expect(await page.locator('.tools [data-a="selMode"]').getAttribute('aria-pressed')).toBe('false')
    await carte('Boîte à idées').click(); await page.clock.runFor(400)
    expect(await page.locator('#items').count()).toBe(0)
  })
})

test('le mode « Sélectionner » se quitte par son bouton, par la croix de la barre, ou en changeant de vue', async () => {
  await avecLyra(async ({ page, clic, carte, selectionnees }) => {
    const enfonce = () => page.locator('.tools [data-a="selMode"]').getAttribute('aria-pressed')
    await clic('notes'); await clic('selMode')
    await carte('Boîte à idées').click(); await page.clock.runFor(200)
    await clic('selVider')
    expect(await selectionnees()).toEqual([])
    expect(await enfonce()).toBe('false')
    await clic('selMode'); await clic('selMode')
    expect(await enfonce()).toBe('false')
    await clic('selMode'); await clic('daily'); await clic('notes')
    expect(await enfonce()).toBe('false')
    // Hors du mode, la barre attend toujours deux notes (⌘ + clic), comme avant.
    await carte('Boîte à idées').click({ modifiers: ['Meta'] }); await page.clock.runFor(200)
    expect(await page.locator('#selection').count()).toBe(0)
  })
})

// Le bouton « Tout sélectionner » : toute la liste d'un clic, par exemple pour vider la corbeille.
test('le bouton « Tout sélectionner » coche toutes les notes affichées, un second clic les décoche', async () => {
  await avecLyra(async ({ page, clic, cartes, selectionnees }) => {
    await clic('notes')
    const bouton = page.locator('.tools [data-a="selTout"]')
    expect(await bouton.getAttribute('aria-label')).toBe('Tout sélectionner')
    const total = await cartes.count()
    expect(total).toBeGreaterThan(2)
    await clic('selTout')
    expect((await selectionnees()).length).toBe(total)
    expect(await page.locator('#selection b').innerText()).toBe(total + ' notes sélectionnées')
    // On est en mode « Sélectionner » : un clic simple décoche une note au lieu de l'ouvrir.
    expect(await page.locator('.tools [data-a="selMode"]').getAttribute('aria-pressed')).toBe('true')
    await cartes.first().click(); await page.clock.runFor(200)
    expect(await page.locator('#items').count()).toBe(1)
    expect((await selectionnees()).length).toBe(total - 1)
    // Il en manque une : le bouton complète la sélection. Tout est coché : il décoche tout.
    await clic('selTout')
    expect((await selectionnees()).length).toBe(total)
    await clic('selTout')
    expect(await selectionnees()).toEqual([])
  })
})

test('« Tout sélectionner » ne prend que les notes que le filtre laisse affichées', async () => {
  await avecLyra(async ({ page, clic, cartes, selectionnees }) => {
    await clic('notes')
    const total = await cartes.count()
    await page.locator('#find').fill('idées'); await page.clock.runFor(300)
    const filtrees = await cartes.count()
    expect(filtrees).toBeGreaterThan(0)
    expect(filtrees).toBeLessThan(total)
    await clic('selTout')
    expect((await selectionnees()).length).toBe(filtrees)
    expect(await page.locator('#selection b').innerText()).toContain(filtrees + ' note')
  })
})

test('vider la corbeille : « Tout sélectionner », puis « Supprimer définitivement »', async () => {
  await avecLyra(async (o) => {
    await o.clic('notes')
    for (const titre of ['Textures', 'Pile à lire', 'Concentration']) await o.cmdClic(titre)
    await o.clic('selSupprimer')
    await o.clic('trash')
    expect(await o.cartes.count()).toBe(3)
    await o.clic('selTout')
    expect(await o.barre.innerText()).toContain('3 éléments sélectionnés')
    await o.clic('selPurger')
    expect(await o.page.locator('#overlay').innerText()).toContain('Ces 3 éléments seront supprimés')
    await o.clic('accept')
    expect(await o.cartes.count()).toBe(0)
    expect((await o.espace()).notes).toHaveLength(TOTAL - 3)
  })
})

test('sur une liste vide, « Tout sélectionner » ne fait rien', async () => {
  await avecLyra(async ({ page, clic, cartes }) => {
    await clic('trash')
    expect(await cartes.count()).toBe(0)
    await clic('selTout')
    expect(await page.locator('#selection').count()).toBe(0)
    expect(await page.locator('.tools [data-a="selMode"]').getAttribute('aria-pressed')).toBe('false')
  })
})

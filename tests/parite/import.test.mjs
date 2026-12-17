// L'écran d'import Notion dans WebKit : aperçu, import, rapport, réimport, dépôt depuis le Finder,
// affichage des sous-pages et des propriétés. La coque est simulée (voir pont.test.mjs).
import { test, expect } from 'vitest'
import { webkit } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import { servir, ouvrir, RACINE } from './capturer.mjs'
import { fichiersExport, deposerExport, validerImport } from './depot-notion.mjs'

const JEU = JSON.parse(fs.readFileSync(path.join(RACINE, 'tests/jeux/espace-exemples.json'), 'utf8'))
const EXPORT = fichiersExport()

// Coque simulée : garde l'espace en mémoire, note chaque acte, répond à « importChoisir » par l'export synthétique.
const fausseCoque = (reponse) => `
  window.__actes = []
  window.webkit = { messageHandlers: { lyra: { postMessage: async ({ act, data, name }) => {
    window.__actes.push(act + (name ? ':' + name : ''))
    if (act === 'read') return localStorage.lyra || ''
    if (act === 'write') { localStorage.lyra = data; return 'ok' }
    if (act === 'info') return JSON.stringify({ coque: '2.0.0', interface: '2.0.0', format: 2, precedente: null, historique: [] })
    if (act === 'majChercher') return ''
    if (act === 'importChoisir') return ${JSON.stringify(reponse)}
    return 'ok'
  } } } }
`

async function avecLyra(fn, { espace = JEU, coque = JSON.stringify({ nom: 'Export Notion', fichiers: EXPORT }) } = {}) {
  const { url, fermer } = await servir('interface/dist')
  const navigateur = await webkit.launch()
  try {
    const { page, erreurs } = await ouvrir(navigateur, url, JSON.stringify(espace), { avant: coque === null ? undefined : fausseCoque(coque) })
    const clic = async (a) => {
      await page.locator(`[data-a="${a}"]`).first().click()
      await page.clock.runFor(400)
    }
    const notes = async () => JSON.parse(await page.evaluate(() => localStorage.lyra)).notes
    const actes = () => page.evaluate(() => window.__actes)
    await fn({ page, clic, notes, actes })
    expect(erreurs).toEqual([])
  } finally {
    await navigateur.close()
    fermer()
  }
}

const ouvrirApercu = async ({ page, clic }) => {
  await clic('prefs')
  await clic('tab:Données')
  await clic('importNotion')
  await page.locator('#overlay .importe').waitFor()
  await page.clock.runFor(400)
}
const ligne = (page, libelle) => page.locator('#overlay .importe > .pref', { hasText: new RegExp('^' + libelle) }).locator('output').innerText()

test('aperçu : les nombres de l’export, et rien n’est écrit avant « Importer »', async () => {
  await avecLyra(async (lyra) => {
    const { page, notes, actes } = lyra
    const avant = (await notes()).length
    await page.evaluate(() => { window.__actes.length = 0 })
    await ouvrirApercu(lyra)
    expect(await page.locator('#overlay h2').innerText()).toBe('Importer un export Notion')
    expect(await ligne(page, 'Pages')).toBe('18')
    expect(await ligne(page, 'Tableaux')).toBe('2 · 5 lignes')
    expect(await ligne(page, 'Lignes sans page')).toBe('1')
    expect(await ligne(page, 'Liens vers une page absente')).toBe('1')
    expect(await ligne(page, 'Sous-pages')).toBe('7')
    expect(await ligne(page, 'Déjà dans Lyra')).toBe('0')
    expect(await ligne(page, 'Liens internes')).toBe('7, dont 1 ambigu')
    expect(await ligne(page, 'Images')).toBe('1 intégrée, 1 manquante')
    expect(await ligne(page, 'Éléments ignorés')).toBe('1')
    const texte = await page.locator('#overlay').innerText()
    expect(texte).toContain('plan-du-potager.pdf — format non pris en charge')
    expect(texte).toContain('Soupes — 1 lien vers ce titre, porté par plusieurs notes')
    expect(texte).toContain('absente.jpg — absente de l’export')
    expect(await page.locator('[data-a="importNotionValider"]').innerText()).toBe('Importer 20 notes')
    // Rien n'a bougé : ni écriture, ni sauvegarde, ni note. « info » est une lecture : l'onglet Données demande à la
    // coque si elle connaît le dossier de secours (2.4.0) ; celle-ci ne le connaît pas, et rien d'autre n'est tenté.
    const sansLecture = async () => (await actes()).filter((a) => a !== 'info')
    expect(await sansLecture()).toEqual(['importChoisir'])
    expect((await notes()).length).toBe(avant)
    // Annuler ne laisse rien derrière.
    await lyra.clic('close')
    expect(await sansLecture()).toEqual(['importChoisir'])
    expect((await notes()).length).toBe(avant)
  })
})

test('import : sauvegarde « avant-import » puis écriture, rapport final ; un second import ne crée rien', async () => {
  await avecLyra(async (lyra) => {
    const { page, notes, actes } = lyra
    const avant = (await notes()).length
    await ouvrirApercu(lyra)
    await page.evaluate(() => { window.__actes.length = 0 })
    await validerImport(page)
    const ordre = await actes()
    expect(ordre.indexOf('sauvegarder:avant-import')).toBe(0)
    expect(ordre.indexOf('write')).toBeGreaterThan(0)
    expect(await ligne(page, 'Notes importées')).toBe('20')
    // « Semences » est créée ; « Lectures » existe déjà dans l'espace d'exemple, la base s'y range.
    expect(await ligne(page, 'Collections créées')).toBe('1')
    expect(await ligne(page, 'Ignorés')).toBe('1')
    expect(await page.locator('#overlay').innerText()).toContain('plan-du-potager.pdf — format non pris en charge')
    const apres = await notes()
    expect(apres.length).toBe(avant + 20)
    expect(apres.filter((n) => n.source?.type === 'notion').length).toBe(20)
    expect(apres.every((n) => !n.space || n.space === 'notes')).toBe(true)
    // « Voir les notes » ferme le rapport et montre la liste.
    await page.locator('#overlay [data-a="notes"]').click()
    await page.clock.runFor(400)
    expect(await page.locator('#overlay').innerHTML()).toBe('')
    expect(await page.locator('main h1').innerText()).toBe('Toutes les notes')

    // Second passage sur le même export.
    await ouvrirApercu(lyra)
    expect(await page.locator('#overlay').innerText()).toContain('est déjà dans Lyra. Il n’y a rien à importer.')
    expect(await ligne(page, 'Déjà dans Lyra')).toBe('20')
    expect(await page.locator('[data-a="importNotionValider"]').count()).toBe(0)
    expect((await notes()).length).toBe(avant + 20)
  })
})

test('pages dont la note est à la corbeille : listées, importées par défaut, et décochables', async () => {
  const espace = structuredClone(JEU)
  espace.notes.push({ id: 'ab'.repeat(12), title: 'Brouillon', body: '<p>Un brouillon rangé sous une page sans titre.</p>', tags: [], folder: '', edited: 1, deleted: true })
  await avecLyra(async (lyra) => {
    const { page, notes } = lyra
    await ouvrirApercu(lyra)
    expect(await page.locator('#overlay h5', { hasText: 'Dans la corbeille' }).innerText()).toMatch(/DANS LA CORBEILLE · 1/i)
    const coche = page.locator('#overlay [data-corbeille]')
    expect(await coche.isChecked()).toBe(true)
    expect(await page.locator('[data-a="importNotionValider"]').innerText()).toBe('Importer 20 notes')
    await coche.uncheck()
    await page.clock.runFor(400)
    expect(await page.locator('[data-a="importNotionValider"]').innerText()).toBe('Importer 19 notes')
    expect(await page.locator('#overlay [data-corbeille]').isChecked()).toBe(false)
    await validerImport(page)
    expect(await ligne(page, 'Notes importées')).toBe('19')
    expect(await ligne(page, 'Laissées de côté')).toBe('1')
    const brouillons = (await notes()).filter((n) => n.title === 'Brouillon')
    expect(brouillons).toHaveLength(1)
    expect(brouillons[0]).toMatchObject({ id: 'ab'.repeat(12), deleted: true })
    expect(brouillons[0].source).toBeUndefined()
  }, { espace })
})

test('la coque ne rend rien (choix annulé) ou une erreur : pas d’aperçu, rien d’écrit', async () => {
  await avecLyra(async (lyra) => {
    const { page, clic, actes } = lyra
    await clic('prefs'); await clic('tab:Données')
    await page.evaluate(() => { window.__actes.length = 0 })
    await clic('importNotion')
    expect(await page.locator('#overlay .importe').count()).toBe(0)
    expect(await actes()).toEqual(['importChoisir'])
  }, { coque: '' })
})

test('dépôt depuis le Finder : un dossier d’export ouvre l’aperçu, un simple fichier texte est laissé à l’import Markdown', async () => {
  await avecLyra(async (lyra) => {
    const { page } = lyra
    expect(await deposerExport(page)).toBe(true)
    expect(await ligne(page, 'Pages')).toBe('18')
    expect(await page.locator('#overlay').innerText()).toContain('Voici ce que contient Export Notion.')
    await lyra.clic('close')
    // Des fichiers à identifiant Notion déposés en vrac sont pris aussi ; un .md ordinaire ne l'est pas.
    const depot = (noms) => page.evaluate((noms) => {
      const e = new CustomEvent('lyra:depot-fichiers', { cancelable: true, detail: { fichiers: noms.map((n) => new File(['# Titre\n\nTexte.\n'], n)), entrees: noms.map(() => null) } })
      document.dispatchEvent(e)
      return e.defaultPrevented
    }, noms)
    expect(await depot(['notes de lecture.md', 'liste.txt'])).toBe(false)
    expect(await page.locator('#overlay .importe').count()).toBe(0)
    expect(await depot(['Page 0123456789abcdef0123456789abcdef.md'])).toBe(true)
    await page.locator('#overlay .importe').waitFor()
    expect(await ligne(page, 'Pages')).toBe('1')
  }, { coque: null })
})

test('après l’import : mention « ↳ mère » sur les cartes, fil d’Ariane, sous-pages et propriétés dans la note', async () => {
  await avecLyra(async (lyra) => {
    const { page, clic, notes } = lyra
    await deposerExport(page)
    await validerImport(page)
    await page.locator('#overlay [data-a="notes"]').click()
    await page.clock.runFor(400)
    const carte = (titre) => page.locator('#items article', { has: page.locator('h3', { hasText: new RegExp('^' + titre + '$') }) })
    expect(await carte('Desserts').locator('.mere').innerText()).toBe('↳ Recettes')
    expect(await carte('Tarte aux pommes').locator('.mere').innerText()).toBe('↳ Desserts')
    expect(await carte('Recettes').locator('.mere').count()).toBe(0)
    expect(await carte('Le Phare des brumes').locator('header small').innerText()).toBe('Lectures')
    // La grille reste triée par date : les notes importées (les plus récentes) viennent en premier.
    expect(await page.locator('#items').getAttribute('class')).toBe('grid')

    const parTitre = Object.fromEntries((await notes()).filter((n) => n.source).map((n) => [n.title, n]))
    await clic('open:' + parTitre['Le Phare des brumes'].id)
    expect(await page.locator('.props dt').allInnerTexts()).toEqual(['Auteur', 'Statut', 'Note', 'Commentaire'])
    expect(await page.locator('.props dd').allInnerTexts()).toEqual(['Maud Kervella', 'Lu', '5', 'Très beau, à relire'])
    expect(await page.locator('#souspages h5').innerText()).toMatch(/SOUS-PAGES · 1/i)
    expect(await page.locator('#souspages button').allInnerTexts()).toEqual(['Citations'])
    expect(await page.locator('.ariane').count()).toBe(0)
    expect(await page.locator('#editor').innerText()).toContain('Un gardien de phare')

    await clic('open:' + parTitre['Citations'].id)
    expect(await page.locator('.ariane').innerText()).toMatch(/Le Phare des brumes\s*Citations/)
    await page.locator('.ariane button').click()
    await page.clock.runFor(400)
    expect(await page.locator('#title').inputValue()).toBe('Le Phare des brumes')

    await clic('notes')
    await clic('open:' + parTitre['Tarte aux pommes'].id)
    expect(await page.locator('.ariane button').allInnerTexts()).toEqual(['Recettes', 'Desserts'])
    expect(await page.locator('#editor img').count()).toBe(1)
    // Depuis le fil d'Ariane : la mère, avec le lien [[…]] écrit par l'import et sa propre sous-page.
    await clic('open:' + parTitre['Desserts'].id)
    expect(await page.locator('#souspages button').allInnerTexts()).toEqual(['Tarte aux pommes'])
    expect(await page.locator('#editor .wiki').innerText()).toBe('[[Tarte aux pommes]]')
  }, { coque: null })
})

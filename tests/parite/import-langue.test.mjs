// L'import Notion et la langue, dans WebKit : dans un espace en anglais, l'aperçu et le rapport sont en anglais ;
// l'export d'un compte en anglais (tests/jeux/notion-en) s'importe comme l'export français (tests/jeux/notion) ;
// en français l'écran dit ce qu'il disait.
// LYRA_CAPTURES=1 enregistre en plus les captures de docs/captures/2.3/import/.
import { test, expect } from 'vitest'
import { webkit } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import { servir, ouvrir, RACINE } from './capturer.mjs'
import { deposerExport, fichiersExport } from './depot-notion.mjs'
import { jeu, jeuAnglais } from './langue.mjs'
import { lireArborescence } from '../../outils/importer-notion.mjs'

const EXPORT_FR = fichiersExport()
const EXPORT_EN = lireArborescence(path.join(RACINE, 'tests/jeux/notion-en'))
const DOSSIER_CAPTURES = path.join(RACINE, 'docs/captures/2.3/import')

// Un texte français de l'interface resté dans la fenêtre d'import. L'export anglais n'a ni accent ni mot français :
// tout ce que ce motif attrape vient de l'interface.
const FRANCAIS = /[àâçéèêëîïôùûœ«»]|\b(le|la|les|des|une|du|est|sont|dans|pas|par|sur|vers|avec|sans|déjà|rien|tout|lien|liens|ligne|lignes|importer|annuler|fermer|voir|dont|ce|ces)\b/i

// Coque simulée : l'espace en mémoire, chaque acte noté ; la sauvegarde d'avant import peut échouer.
const fausseCoque = (panne) => `
  window.__actes = []
  window.webkit = { messageHandlers: { lyra: { postMessage: async ({ act, data, name }) => {
    window.__actes.push(act + (name ? ':' + name : ''))
    if (act === 'read') return localStorage.lyra || ''
    if (act === 'write') { localStorage.lyra = data; return 'ok' }
    if (act === 'info') return JSON.stringify({ coque: '2.0.0', interface: '2.0.0', format: 2, precedente: null, historique: [] })
    if (act === 'majChercher') return ''
    if (act === 'sauvegarder' && ${JSON.stringify(panne)}) throw new Error(${JSON.stringify(panne)})
    return 'ok'
  } } } }
`

async function avecLyra(espace, fn, { panne } = {}) {
  const { url, fermer } = await servir('interface/dist')
  const navigateur = await webkit.launch()
  try {
    const { page, erreurs } = await ouvrir(navigateur, url, espace, { avant: panne ? fausseCoque(panne) : undefined, police: !!process.env.LYRA_CAPTURES })
    const outils = {
      page,
      clic: async (a) => {
        await page.locator(`[data-a="${a}"]`).first().click()
        await page.clock.runFor(400)
      },
      disque: async () => JSON.parse(await page.evaluate(() => localStorage.lyra)),
      // La valeur d'une ligne de compteur, reconnue au début de son libellé.
      ligne: (libelle) => page.locator('#overlay .importe > .pref', { hasText: new RegExp('^' + libelle) }).locator('output').innerText(),
      // Clique le bouton d'import et attend le rapport (le titre de la fenêtre change).
      valider: async (titre) => {
        await page.locator('[data-a="importNotionValider"]').click()
        await page.locator('#overlay h2', { hasText: titre }).waitFor()
        await page.clock.runFor(400)
      },
      capture: async (nom) => {
        if (!process.env.LYRA_CAPTURES) return
        fs.mkdirSync(DOSSIER_CAPTURES, { recursive: true })
        await page.waitForTimeout(400)
        await page.screenshot({ path: path.join(DOSSIER_CAPTURES, nom + '.png') })
      },
    }
    await fn(outils)
    expect(erreurs).toEqual([])
  } finally {
    await navigateur.close()
    fermer()
  }
}

test('espace en anglais, export anglais : l’aperçu puis le rapport sont en anglais, sans texte français de l’interface', async () => {
  await avecLyra(jeuAnglais(), async ({ page, clic, disque, ligne, valider, capture }) => {
    const avant = (await disque()).notes.length
    await clic('notes')
    expect(await deposerExport(page, EXPORT_EN, 'Notion export')).toBe(true)
    expect(await page.locator('#overlay h2').innerText()).toBe('Import a Notion export')
    expect(await page.locator('#overlay .importe > p').first().innerText()).toBe(
      'Here is what Notion export contains. Nothing is written until you click Import. Everything goes into the Notes space.',
    )
    expect(await ligne('Pages')).toBe('18')
    expect(await ligne('Tables')).toBe('2 · 5 rows')
    expect(await ligne('Rows without a page')).toBe('1')
    expect(await ligne('Subpages')).toBe('7')
    expect(await ligne('Already in Lyra')).toBe('0')
    expect(await ligne('Internal links')).toBe('7, including 1 ambiguous')
    expect(await ligne('Links to a page missing')).toBe('1')
    expect(await ligne('Images')).toBe('1 embedded, 1 missing')
    expect(await ligne('Ignored items')).toBe('1')
    let texte = await page.locator('#overlay').innerText()
    expect(texte).toContain('garden-plan.pdf — unsupported format')
    expect(texte).toContain('Soups — 1 link to this title, which several notes share')
    expect(texte).toContain('missing.jpg — missing from the export')
    expect(await page.locator('#overlay .actions button').allInnerTexts()).toEqual(['Cancel', 'Import 20 notes'])
    expect(texte.match(FRANCAIS)?.[0]).toBeUndefined()
    await capture('apercu-en')

    await valider('Import complete')
    expect(await page.locator('#overlay .importe > p').first().innerText()).toBe('Notion export is in Lyra. A backup of your space was made just before.')
    expect(await ligne('Notes imported')).toBe('20')
    expect(await ligne('Collections created')).toBe('2')
    expect(await ligne('Linked to a note already there')).toBe('0')
    expect(await ligne('Ignored')).toBe('1')
    expect(await page.locator('#overlay .actions button').allInnerTexts()).toEqual(['Close', 'View notes'])
    texte = await page.locator('#overlay').innerText()
    expect(texte).toContain('garden-plan.pdf — unsupported format')
    expect(texte.match(FRANCAIS)?.[0]).toBeUndefined()
    await capture('rapport-en')
    const apres = await disque()
    expect(apres.notes.length).toBe(avant + 20)
    expect(apres.notes.filter((n) => n.source?.type === 'notion')).toHaveLength(20)
    expect(apres.prefs.lang).toBe('en')
  })
})

test('espace en anglais, export anglais : arborescence, tableaux, propriétés et dates arrivent dans les notes', async () => {
  await avecLyra(jeuAnglais(), async ({ page, clic, disque, ligne, valider, capture }) => {
    await clic('notes')
    await deposerExport(page, EXPORT_EN, 'Notion export')
    await valider('Import complete')
    await page.locator('#overlay [data-a="notes"]').click()
    await page.clock.runFor(400)
    const espace = await disque()
    const parTitre = Object.fromEntries(espace.notes.filter((n) => n.source).map((n) => [n.title, n]))
    const collection = (n) => espace.folders.find((c) => c.id === n.folder)?.name
    expect(collection(parTitre['The Fog Lighthouse'])).toBe('Reading list')
    expect(collection(parTitre['Basil'])).toBe('Seeds')
    expect(parTitre['Apple pie'].parent).toBe(parTitre['Desserts'].id)
    expect(parTitre['Desserts'].parent).toBe(parTitre['Recipes'].id)
    const carte = (titre) => page.locator('#items article', { has: page.locator('h3', { hasText: new RegExp('^' + titre + '$') }) })
    expect(await carte('Apple pie').locator('.mere').innerText()).toBe('↳ Desserts')

    await clic('open:' + parTitre['The Fog Lighthouse'].id)
    expect(await page.locator('.props dt').allInnerTexts()).toEqual(['Author', 'Status', 'Rating', 'Finished', 'Created', 'Owned', 'Comment'])
    expect(await page.locator('.props dd').allInnerTexts()).toEqual(['Maud Kervella', 'Read', '5', 'March 5, 2026', 'January 12, 2026 9:30 AM', 'Yes', 'Beautiful, worth rereading'])
    expect(await page.locator('#souspages h5').innerText()).toMatch(/^SUBPAGES · 1$/i)
    expect(await page.locator('#souspages button').allInnerTexts()).toEqual(['Quotes'])
    expect(await page.locator('#editor').innerText()).toContain('A lighthouse keeper collects the letters')
    await capture('note-proprietes-en')

    await clic('notes')
    await clic('open:' + parTitre['Apple pie'].id)
    expect(await page.locator('.ariane').getAttribute('aria-label')).toBe('Breadcrumb')
    expect(await page.locator('.ariane button').allInnerTexts()).toEqual(['Recipes', 'Desserts'])
    expect(await page.locator('#editor img').count()).toBe(1)
    await capture('note-sous-page-en')

    // La note index du tableau : en-têtes et dates tels que Notion les a écrits, titres devenus des liens.
    await clic('notes')
    await clic('open:' + parTitre['Reading list'].id)
    expect(await page.locator('#editor table tr').first().locator('th').allInnerTexts()).toEqual(['Name', 'Author', 'Status', 'Rating', 'Finished', 'Created', 'Owned', 'Comment'])
    expect(await page.locator('#editor table tr').nth(1).locator('td').allInnerTexts()).toEqual([
      '[[The Fog Lighthouse]]', 'Maud Kervella', 'Read', '5', 'March 5, 2026', 'January 12, 2026 9:30 AM', 'Yes', 'Beautiful, worth rereading',
    ])

    // Second passage, après avoir jeté une des notes importées : tout est reconnu, la page jetée est proposée.
    espace.notes.find((n) => n.title === 'Draft').deleted = 1
    await page.evaluate((texte) => { localStorage.lyra = texte }, JSON.stringify(espace))
    await page.reload()
    await page.addStyleTag({ content: '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important}' })
    await page.clock.runFor(1200)
    await clic('notes')
    await deposerExport(page, EXPORT_EN, 'Notion export')
    expect(await ligne('Already in Lyra')).toBe('19')
    expect(await page.locator('#overlay h5', { hasText: 'Trash' }).innerText()).toMatch(/^IN THE TRASH · 1$/i)
    expect(await page.locator('#overlay label.pref').allInnerTexts()).toEqual(['Draft'])
    expect(await page.locator('#overlay .actions button').allInnerTexts()).toEqual(['Cancel', 'Import 1 note'])
    expect((await page.locator('#overlay').innerText()).match(FRANCAIS)?.[0]).toBeUndefined()
    await capture('second-passage-en')
  })
})

test('l’export anglais dans un espace en français : mêmes nombres que l’export français, écran en français', async () => {
  const nombres = async (fichiers) => {
    let releve
    await avecLyra(jeu(), async ({ page, clic, ligne, valider, capture, disque }) => {
      await clic('notes')
      await deposerExport(page, fichiers)
      expect(await page.locator('#overlay h2').innerText()).toBe('Importer un export Notion')
      releve = {}
      for (const libelle of ['Pages', 'Tableaux', 'Lignes sans page', 'Sous-pages', 'Déjà dans Lyra', 'Liens internes', 'Liens vers une page absente', 'Images', 'Éléments ignorés'])
        releve[libelle] = await ligne(libelle)
      releve.bouton = await page.locator('[data-a="importNotionValider"]').innerText()
      if (fichiers === EXPORT_FR) await capture('apercu-fr')
      await valider('Import terminé')
      releve.importees = await ligne('Notes importées')
      if (fichiers === EXPORT_FR) await capture('rapport-fr')
      releve.notion = (await disque()).notes.filter((n) => n.source?.type === 'notion').length
    })
    return releve
  }
  const fr = await nombres(EXPORT_FR)
  expect(fr).toMatchObject({ Pages: '18', Tableaux: '2 · 5 lignes', 'Liens internes': '7, dont 1 ambigu', Images: '1 intégrée, 1 manquante', bouton: 'Importer 20 notes', importees: '20', notion: 20 })
  expect(await nombres(EXPORT_EN)).toEqual(fr)
})

test('l’export français dans un espace en anglais : mêmes nombres, raisons traduites, rien de l’export n’est traduit', async () => {
  await avecLyra(jeuAnglais(), async ({ page, clic, ligne, valider, disque }) => {
    await clic('notes')
    await deposerExport(page, EXPORT_FR, 'Export Notion')
    expect(await ligne('Pages')).toBe('18')
    expect(await ligne('Tables')).toBe('2 · 5 rows')
    expect(await ligne('Internal links')).toBe('7, including 1 ambiguous')
    const texte = await page.locator('#overlay').innerText()
    expect(texte).toContain('Here is what Export Notion contains.')
    expect(texte).toContain('plan-du-potager.pdf — unsupported format')
    expect(texte).toContain('absente.jpg — missing from the export')
    expect(texte).toContain('Soupes — 1 link to this title, which several notes share')
    await valider('Import complete')
    // « Lectures » existe déjà dans l'espace d'exemple : seule « Semences » est créée.
    expect(await ligne('Collections created')).toBe('1')
    const espace = await disque()
    const phare = espace.notes.find((n) => n.title === 'Le Phare des brumes')
    expect(phare.props).toEqual({ Auteur: 'Maud Kervella', Statut: 'Lu', Note: '5', Commentaire: 'Très beau, à relire' })
    expect(espace.notes.filter((n) => n.source && n.title === 'Untitled')).toHaveLength(4)
    expect(espace.folders.map((c) => c.name)).toContain('Semences')
  })
})

test('la sauvegarde d’avant import échoue : le message est dans la langue de l’espace, rien n’est importé', async () => {
  for (const [espace, attendu] of [
    [jeuAnglais(), 'Backup failed, nothing was imported. disk is full'],
    [jeu(), 'Sauvegarde impossible, rien n’a été importé. disk is full'],
  ])
    await avecLyra(espace, async ({ page, clic, disque }) => {
      const avant = (await disque()).notes.length
      await clic('notes')
      await deposerExport(page, EXPORT_EN, 'Notion export')
      await page.locator('[data-a="importNotionValider"]').click()
      await page.locator('#toast.show').waitFor()
      expect(await page.locator('#toast').innerText()).toBe(attendu)
      expect((await disque()).notes.length).toBe(avant)
    }, { panne: 'disk is full' })
})

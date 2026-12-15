// Chantier « notes » de la traduction, à l'écran (WebKit) : dans un espace en anglais, la note ouverte, le menu « / »,
// les fenêtres de code, la barre de sélection multiple et les fenêtres « Hors IA » ne montrent plus de français.
// Le français, lui, est tenu par le banc de parité et par tests/unitaires/notes-langue.test.js.
// LYRA_CAPTURES=1 enregistre en plus les captures de docs/captures/2.3/notes/.
import { test, expect, beforeAll, afterAll } from 'vitest'
import { webkit } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import { servir, ouvrir, RACINE } from './capturer.mjs'
import { jeuAnglais } from './langue.mjs'
import EN from '../../interface/src/i18n/en/index.js'

const JEU = jeuAnglais()
const jeu = JSON.parse(JEU)
const NOTE = jeu.notes.find((n) => n.title === 'Jardin numérique')
const LIBRE = { ...NOTE, id: 'a'.repeat(24), title: '', body: '', folder: '', tags: [], fav: false } // une note vide, sans collection
const IDEES = jeu.folders.find((c) => c.name === 'Idées')
const CAPTURES = path.join(RACINE, 'docs/captures/2.3/notes')
const CLE64 = Buffer.from(Uint8Array.from({ length: 32 }, (_, i) => (i * 11 + 3) & 255)).toString('base64')

// Les textes français de l'interface : toute clé du dictionnaire dont la traduction diffère.
const CLES_FRANCAISES = Object.entries(EN).filter(([cle, valeur]) => cle.split('|').pop() !== valeur).map(([cle]) => cle.split('|').pop())

// Coque simulée : garde l'espace en mémoire, donne (ou refuse) une clé d'appareil fixe. Jamais le Trousseau.
function fausseCoque({ cle, refus }) {
  window.webkit = { messageHandlers: { lyra: { postMessage: async ({ act, data }) => {
    if (act === 'read') return localStorage.lyra || ''
    if (act === 'write') { localStorage.lyra = data; return 'ok' }
    if (act === 'cleAppareil') { if (refus) throw new Error(refus); return cle }
    if (act === 'sauvegardesLister') return '[]'
    return 'ok'
  } } } }
}

// Dans la page : ce qui se lit dans des zones (textes, infobulles, textes d'invite) et qui est resté en français.
// `sauf` : ce qu'on ne regarde pas — ce que l'utilisateur a écrit, ou un morceau dessiné par un autre domaine.
function restesFrancaisDansLaPage({ zones, sauf, cles }) {
  const motFrancais = /[àâçéèêëîïôùûœ«»]|(^|[^\p{L}])(le|la|les|un|une|des|du|de|et|ou|dans|sur|sans|avec|par|pour|ce|cette|ces|ton|tes|est|sont|ne|pas|sera|vers)(?=$|[^\p{L}])/iu
  const lus = new Set()
  for (const zone of document.querySelectorAll(zones))
    for (const element of [zone, ...zone.querySelectorAll('*')]) {
      if (sauf && element.closest(sauf)) continue
      for (const attribut of ['aria-label', 'title', 'placeholder', 'data-placeholder']) element.getAttribute(attribut) && lus.add(element.getAttribute(attribut))
      for (const noeud of element.childNodes) noeud.nodeType === 3 && noeud.textContent.trim() && lus.add(noeud.textContent.trim())
    }
  return { lus: lus.size, restes: [...lus].filter((texte) => cles.includes(texte) || motFrancais.test(texte)) }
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

async function avecLyra(fn, { espace = JEU, coque } = {}) {
  const avant = coque ? `(${fausseCoque})(${JSON.stringify({ cle: CLE64, ...coque })})` : undefined
  const { page, erreurs } = await ouvrir(navigateur, serveur.url, espace, { avant, police: !!process.env.LYRA_CAPTURES })
  const o = {
    page,
    clic: async (a) => { await page.locator(`[data-a="${a}"]`).first().click(); await page.clock.runFor(400) },
    // Laisse passer les échanges avec la coque (promesses), puis les minuteries de l'interface.
    attendre: async () => { await page.waitForTimeout(250); await page.clock.runFor(500); await page.waitForTimeout(100) },
    texte: (selecteur) => page.locator(selecteur).first().innerText(),
    libelles: (selecteur) => page.locator(selecteur).evaluateAll((l) => l.map((b) => b.getAttribute('aria-label') || b.textContent)),
    toast: () => page.locator('#toast.show').textContent({ timeout: 2000 }).catch(() => ''),
    // Rien de français dans ces zones — et il y avait bien quelque chose à lire.
    sansFrancais: async (zones, sauf = '') => {
      const { lus, restes } = await page.evaluate(restesFrancaisDansLaPage, { zones, sauf, cles: CLES_FRANCAISES })
      expect(lus).toBeGreaterThan(0)
      expect(restes).toEqual([])
    },
    capture: async (nom) => {
      if (!process.env.LYRA_CAPTURES) return
      fs.mkdirSync(CAPTURES, { recursive: true })
      await page.waitForTimeout(400)
      await page.screenshot({ path: path.join(CAPTURES, nom + '.png') })
    },
  }
  try {
    await fn(o)
    expect(erreurs).toEqual([])
  } finally {
    await page.close()
  }
}

// Dans une fenêtre, la croix « Fermer » de l'en-tête et le « Annuler » d'une confirmation viennent de vues/fenetre.js.
const CROIX = 'header [data-a=close]'
const CADRE = 'header [data-a=close], .actions [data-a=close]'
// La note ouverte, sans ce que l'utilisateur a écrit (nom de sa collection, texte) ni les morceaux d'autres domaines.
const NOTE_OUVERTE = '.bar, .toolbar, #title, .meta > input, #stats, .tiptap'
const HORS_NOTE = '.bar .cut, .tiptap *'
const avecNoteLibre = JSON.stringify({ ...jeu, notes: [LIBRE, ...jeu.notes] })

test('le détecteur voit bien le français : sur le même écran en français, il en trouve partout', async () => {
  await avecLyra(async ({ page, clic }) => {
    await clic(`open:${NOTE.id}`)
    const { lus, restes } = await page.evaluate(restesFrancaisDansLaPage, { zones: NOTE_OUVERTE, sauf: HORS_NOTE, cles: CLES_FRANCAISES })
    expect(lus).toBeGreaterThan(20)
    expect(restes.length).toBeGreaterThan(20)
    expect(restes).toContain('Mode concentration')
  }, { espace: JSON.stringify({ ...jeu, prefs: { ...jeu.prefs, lang: 'fr' } }) })
})

test('note ouverte en anglais : barre, champs, barre d’outils, options', async () => {
  await avecLyra(async ({ page, clic, texte, libelles, sansFrancais, capture }) => {
    await clic(`open:${NOTE.id}`)
    expect(await libelles('.bar button')).toEqual(['Back', 'Favorite', 'Protect with a passcode', 'Focus mode', 'Options'])
    expect(await texte('#saved')).toBe('Saved on this Mac')
    expect(await page.locator('#tags').getAttribute('placeholder')).toBe('Add tags…')
    expect(await libelles('.toolbar button')).toEqual(['Bold · ⌘ B', 'Italic · ⌘ I', 'Strikethrough', 'Highlight', 'Heading', 'Subheading', 'Bulleted list', 'Numbered list', 'Task list', 'Quote', 'Code block', 'Table', 'Link a note', 'Local image', 'Divider', 'Undo', 'Redo'])
    expect(await texte('#stats')).toMatch(/^\d+ words\s+·\s+\d+ min read$/)
    await sansFrancais(NOTE_OUVERTE, HORS_NOTE)
    await capture('note-ouverte')

    await clic('more')
    expect(await texte('#overlay h2')).toBe('Options')
    expect(await libelles('#overlay button.nav')).toEqual(['Lock with a passcode', 'Duplicate', 'Add a template', 'Export as Markdown', 'Move to a project…', 'Move to Trash'])
    expect(await texte('#overlay .horsia-choix .grow')).toBe('Off AI')
    await sansFrancais('#overlay', CROIX)
    await capture('note-options')
    await clic('close')

    // Une note vide, sans collection : textes d'invite et emplacement par défaut.
    await clic('notes')
    await clic(`open:${LIBRE.id}`)
    expect(await texte('.bar .cut')).toBe('All notes')
    expect(await page.locator('#title').getAttribute('placeholder')).toBe('Untitled')
    expect(await page.locator('.tiptap p').getAttribute('data-placeholder')).toBe('Write here, or type / to insert a block…')
    expect(await texte('#stats')).toMatch(/^0 words\s+·\s+1 min read$/)
    await sansFrancais(NOTE_OUVERTE)
    await capture('note-vide')
  }, { espace: avecNoteLibre })
})

test('menu « / » en anglais : les blocs portent leur nom anglais, et « Heading » ou « Table » posent le bon bloc', async () => {
  await avecLyra(async ({ page, clic, texte, libelles, sansFrancais, capture }) => {
    await clic('notes')
    await clic(`open:${LIBRE.id}`)
    const menu = async () => {
      await page.locator('.ProseMirror').click()
      await page.keyboard.press('Meta+ArrowDown')
      await page.keyboard.press('Enter')
      await page.keyboard.type('/')
      await page.clock.runFor(400)
    }
    await menu()
    expect(await texte('#overlay h2')).toBe('Insert a block')
    expect(await libelles('#overlay button.nav')).toEqual(['Heading', 'Subheading', 'Bulleted list', 'Numbered list', 'Task list', 'Quote', 'Code block', 'Table', 'Link a note', 'Local image', 'Divider'])
    await sansFrancais('#overlay', CROIX)
    await capture('note-menu-slash')
    await page.locator('#overlay button.nav', { hasText: /^Heading$/ }).click()
    await page.clock.runFor(400)
    expect(await page.locator('.ProseMirror h1').count()).toBe(1)
    await menu()
    await page.locator('#overlay button.nav', { hasText: /^Table$/ }).click()
    await page.clock.runFor(400)
    expect(await page.locator('.ProseMirror table').count()).toBe(1)
    // Dans un tableau, « Table » ouvre ses commandes.
    await clic('cmd:table')
    expect(await texte('#overlay h2')).toBe('Table')
    expect(await libelles('#overlay button.nav')).toEqual(['Add row', 'Add column', 'Delete row', 'Delete column', 'Delete table'])
    await clic('close')
    await clic('cmd:link')
    expect(await texte('#overlay h2')).toBe('Link a note')
    expect(await page.locator('#word').getAttribute('placeholder')).toBe('Search or create…')
    expect(await page.locator('#overlay .results button').last().innerText()).toBe('Insert the typed title')
  }, { espace: avecNoteLibre })
})

test('fenêtres de code en anglais : protéger, se tromper, déverrouiller', async () => {
  await avecLyra(async ({ page, clic, texte, toast, sansFrancais, capture }) => {
    await clic(`open:${NOTE.id}`)
    await clic('secure')
    expect(await texte('#overlay h2')).toBe('Protect with a passcode')
    expect(await texte('#overlay p')).toBe('Choose four digits. Without this passcode, the encrypted content can’t be recovered. Older copies stay unchanged.')
    expect(await texte('#overlay small')).toBe('Confirm your passcode')
    expect(await texte('#overlay [data-a=validate]')).toBe('Save and lock')
    await sansFrancais('#overlay', CROIX)
    await clic('validate')
    expect(await texte('#overlay .bad')).toBe('Enter exactly four digits.')
    await page.locator('#pin').fill('1234')
    await page.locator('#again').fill('4321')
    await clic('validate')
    expect(await texte('#overlay .bad')).toBe('The passcodes don’t match.')
    await capture('code-proteger')
    await page.locator('#again').fill('1234')
    await page.locator('[data-a=validate]').click()
    await expect.poll(toast, { timeout: 15000 }).toBe('Content encrypted and locked')

    await page.clock.runFor(400)
    await clic(`open:${NOTE.id}`)
    expect(await texte('#overlay h2')).toBe('Unlock')
    expect(await texte('#overlay p')).toBe('Enter the four-digit passcode for this item.')
    expect(await texte('#overlay [data-a=validate]')).toBe('Unlock')
    await sansFrancais('#overlay', CROIX)
    await page.locator('#pin').fill('0000')
    await page.locator('[data-a=validate]').click()
    await expect.poll(() => texte('#overlay .bad'), { timeout: 15000 }).toBe('Wrong passcode or unreadable file. 2 tries left before a 30-minute wait.')
    await capture('code-deverrouiller')
    await page.locator('#pin').fill('1234')
    await page.locator('[data-a=validate]').click()
    await expect.poll(() => page.locator('.bar .cut').innerText().catch(() => ''), { timeout: 15000 }).toBe('Private space')
    expect(await texte('.bar [data-a=relock]')).toBe('Lock')
    await clic('more')
    expect(await page.locator('#overlay button.nav').first().innerText()).toBe('Remove passcode')
    await sansFrancais('#overlay', CROIX)
    await clic('close')
    await clic('relock')
    expect(await toast()).toBe('Locked')
  })
})

test('sélection multiple en anglais : barre et messages dans une liste, puis dans la corbeille', async () => {
  await avecLyra(async ({ page, clic, texte, libelles, toast, sansFrancais, capture }) => {
    await clic('notes')
    const carte = (titre) => page.locator('#items > article, #items > .row').filter({ has: page.locator('h3, b').getByText(titre, { exact: true }) }).first()
    const cmdClic = async (titre) => { await carte(titre).click({ modifiers: ['Meta'] }); await page.clock.runFor(100) }
    expect(await libelles('.tools [data-a^=sel]')).toEqual(['Select notes', 'Select all'])
    await cmdClic('Boîte à idées')
    await cmdClic('Questions ouvertes')
    await cmdClic('Typographie')
    expect(await texte('#selection b')).toBe('3 notes selected')
    expect(await libelles('#selection button:not([data-a^=ia])')).toEqual(['Collection', 'Tag', 'Favorite', 'Lock', 'Export', 'Delete', 'Deselect (Esc)'])
    // Les boutons d'actions venus de l'espace IA (« Projet ») appartiennent à un autre domaine.
    await sansFrancais('#selection, .tools [data-a^=sel]', '[data-a^=ia]')
    await capture('selection-liste')

    await clic('selFavori')
    expect(await toast()).toBe('3 notes added to favorites')
    await clic('selCollection')
    expect(await texte('#overlay h2')).toBe('Move to a collection')
    expect(await page.locator('#overlay button.nav').last().innerText()).toBe('No collection')
    await clic(`selVers:${IDEES.id}`)
    expect(await toast()).toBe('1 note moved to “Idées” — Undo (⌘ Z)')
    await clic('selEtiqueter')
    expect(await texte('#overlay h2')).toBe('Tag')
    await sansFrancais('#overlay', CROIX)
    await page.locator('#etiquette').fill('review')
    await clic('selEtiqueterOk')
    expect(await toast()).toBe('Tag #review added to 3 notes')
    await clic('selVerrouiller')
    expect(await texte('#overlay p')).toBe('Choose four digits for these 3 notes. Without this passcode, the encrypted content can’t be recovered. Older copies stay unchanged.')
    await sansFrancais('#overlay', CROIX)
    await clic('close')
    await clic('selSupprimer')
    expect(await toast()).toBe('3 notes moved to Trash — Undo (⌘ Z)')

    await clic('trash')
    await clic('selTout')
    expect(await texte('#selection b')).toBe('3 items selected')
    expect(await libelles('#selection button')).toEqual(['Restore', 'Delete permanently', 'Deselect (Esc)'])
    await sansFrancais('#selection')
    await capture('selection-corbeille')
    await clic('selPurger')
    expect(await texte('#overlay h2')).toBe('Delete permanently')
    expect(await texte('#overlay p')).toBe('These 3 items will be deleted. This can’t be undone.')
    expect(await texte('#overlay [data-a=accept]')).toBe('Delete')
    await sansFrancais('#overlay', CADRE)
    await capture('selection-suppression-definitive')
    await clic('accept')
    expect(await toast()).toBe('3 items permanently deleted')
  })
})

test('« Hors IA » en anglais : interrupteur, activation, pastille, retrait', async () => {
  await avecLyra(async ({ page, clic, attendre, texte, toast, sansFrancais, capture }) => {
    await clic(`open:${NOTE.id}`)
    await clic('more')
    expect(await page.locator('#overlay .horsia-choix').getAttribute('title')).toBe('Encrypted on this Mac: another program, Claude included, can’t read it in the file.')
    await page.locator('#overlay input[data-horsia]').click()
    await attendre()
    expect(await texte('#overlay h2')).toBe('Off AI enabled')
    const message = await texte('#overlay')
    // L'explication reste exacte : chiffrée sur ce Mac, clé dans le Trousseau de macOS, illisible pour tout autre programme.
    expect(message).toContain('This note is now encrypted on this Mac. Lyra opens it as before, with no passcode; another program, Claude included, can no longer read it in the file.')
    expect(message).toContain('Lyra’s backup folder doesn’t contain any copy yet.')
    expect(message).toContain('The key stays on this Mac, in the macOS Keychain.')
    expect(await texte('#overlay .actions button')).toBe('Got it')
    await sansFrancais('#overlay', CROIX)
    await capture('horsia-active')
    await clic('close')
    expect(await texte('.bar .horsia')).toBe('Off AI')
    await capture('horsia-pastille')
    // Sur le disque, la note est bien chiffrée : la traduction n'a rien changé à ce qui est enregistré.
    const surDisque = JSON.parse(await page.evaluate(() => localStorage.lyra)).notes.find((n) => n.id === NOTE.id)
    expect(surDisque).toMatchObject({ noai: true, title: '', body: '' })
    expect(surDisque.boxa).toBeTruthy()

    await clic('more')
    await page.locator('#overlay input[data-horsia]').click()
    await attendre()
    expect(await texte('#overlay h2')).toBe('Remove “Off AI”')
    expect(await texte('#overlay p')).toBe('The note will be saved unencrypted: other programs, Claude included, will be able to read it again.')
    expect(await texte('#overlay [data-a=accept]')).toBe('Remove')
    await sansFrancais('#overlay', CADRE)
    await capture('horsia-retirer')
    await clic('accept')
    expect(await toast()).toBe('Off AI removed')
  }, { coque: {} })
})

test('« Hors IA » en anglais, sans clé : refus expliqué, note indisponible', async () => {
  const refus = 'macOS did not give the key.' // ce que dirait la coque, dans sa langue
  await avecLyra(async ({ page, clic, attendre, texte, libelles, sansFrancais, capture }) => {
    await clic(`open:${NOTE.id}`)
    await clic('more')
    await page.locator('#overlay input[data-horsia]').click()
    await attendre()
    expect(await texte('#overlay h2')).toBe('Off AI unavailable')
    expect(await page.locator('#overlay p').allInnerTexts()).toEqual([refus, 'Nothing was changed.'])
    expect(await texte('#overlay .actions button')).toBe('Close')
    await sansFrancais('#overlay', CROIX)
    await capture('horsia-indisponible')
  }, { coque: { refus } })

  // Une note restée chiffrée faute de clé : la fenêtre qui l'explique.
  const scellee = { id: NOTE.id, edited: NOTE.edited, chat: false, noai: true, iv: 'aXZpdml2aXZpdml2', boxa: 'Ym9pdGVib2l0ZWJvaXRlYm9pdGU=', title: '', body: '', tags: [] }
  const espace = JSON.stringify({ ...jeu, notes: jeu.notes.map((n) => (n.id === NOTE.id ? scellee : n)) })
  await avecLyra(async ({ page, clic, attendre, libelles, sansFrancais, capture }) => {
    await clic('notes')
    await attendre()
    await clic(`open:${NOTE.id}`)
    expect(await page.locator('#overlay p').allInnerTexts()).toEqual([
      'This content is encrypted with this device’s key, and Lyra couldn’t get it.',
      refus,
      'It stays intact in your space, as is, and will open again when its key is available.',
    ])
    expect(await libelles('#overlay .actions button')).toEqual(['Close', 'Try again'])
    // Le titre de la fenêtre est celui de la note (donnees/acces.js, autre domaine).
    await sansFrancais('#overlay', 'header')
    await capture('horsia-note-indisponible')
  }, { espace, coque: { refus } })

  // Hors de l'app (pas de coque) : le refus est dit en anglais.
  await avecLyra(async ({ page, clic, attendre }) => {
    await clic(`open:${NOTE.id}`)
    await clic('more')
    await page.locator('#overlay input[data-horsia]').click()
    await attendre()
    expect(await page.locator('#overlay p').first().innerText()).toBe('Off AI is only available in the Lyra app.')
  })
})

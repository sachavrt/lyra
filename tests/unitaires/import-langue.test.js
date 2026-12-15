// @vitest-environment jsdom
// L'import et la langue (2.3) : l'aperçu, le rapport et les messages suivent la langue de l'espace ; ce que l'import
// écrit dans les notes aussi ; un export Notion fait par un compte en anglais s'importe comme un export français ;
// en français, les écrans restent identiques à l'octet près (références dans tests/jeux/import-ecrans-fr,
// relevées sur le code d'avant la traduction ; LYRA_REFERENCE=1 les réécrit).
import { test, expect, beforeAll, afterAll, beforeEach } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { lireArborescence } from '../../outils/importer-notion.mjs'
import { idNotion as idFr } from '../jeux/fabriquer-export-notion.mjs'
import { idNotion as idEn } from '../jeux/fabriquer-export-notion-en.mjs'

const RACINE = path.resolve(__dirname, '../..')
const REFERENCES = path.join(RACINE, 'tests/jeux/import-ecrans-fr')
const OUTIL = path.join(RACINE, 'outils/importer-notion.mjs')

let etat, notion, ecran, sp, ACTIONS, executer, importerFichiers, lireEspace, REGLAGES_DEFAUT, texteDuHtml, EN, FRAGMENT, convertir
let EXPORT_FR, EXPORT_EN
beforeAll(async () => {
  document.body.innerHTML = '<aside></aside><main></main><div id="overlay"></div><div id="toast"></div><div id="error"></div>'
  ;({ etat } = await import('../../interface/src/etat.js'))
  ;({ ACTIONS, executer } = await import('../../interface/src/vues/navigation.js'))
  notion = await import('../../interface/src/import/notion.js')
  ecran = await import('../../interface/src/import/ecran.js')
  sp = await import('../../interface/src/import/souspages.js')
  ;({ importerFichiers } = await import('../../interface/src/donnees/import.js'))
  ;({ lireEspace } = await import('../../interface/src/donnees/format.js'))
  ;({ REGLAGES_DEFAUT } = await import('../../interface/src/donnees/exemples.js'))
  ;({ texteDuHtml } = await import('../../interface/src/outils.js'))
  EN = (await import('../../interface/src/i18n/en/index.js')).default
  FRAGMENT = (await import('../../interface/src/i18n/en/import.js')).default
  convertir = (await import('../../interface/src/import/conversion.js')).creerConvertisseur()
  EXPORT_FR = lireArborescence(path.join(RACINE, 'tests/jeux/notion'))
  EXPORT_EN = lireArborescence(path.join(RACINE, 'tests/jeux/notion-en'))
})
afterAll(() => convertir.fermer())

const ID = (n) => String(n).repeat(32).slice(0, 32)
const idLyra = (c) => c.repeat(24).slice(0, 24)
const noteLyra = (c, title, body, plus = {}) => ({ id: idLyra(c), title, body, tags: [], folder: '', edited: 5, ...plus })

// Ouvre un espace dans la langue voulue, comme le fait le démarrage de l'app.
function ouvrirEspace(lang, notes = []) {
  localStorage.clear()
  const remplissage = noteLyra('f', 'Zeta', '<p>Filler.</p>')
  etat.espace = lireEspace(JSON.stringify({ version: 2, folders: [], projects: [], notes: [remplissage, ...notes], prefs: { ...REGLAGES_DEFAUT, lang } }))
  etat.prefs = etat.espace.prefs
  Object.assign(etat, { vue: 'notes', collectionOuverte: '', note: undefined, galaxie: undefined, filtreTexte: '', filtreEtiquette: '' })
  document.querySelector('#overlay').innerHTML = ''
  document.querySelector('#toast').textContent = ''
}
beforeEach(() => ouvrirEspace('fr'))

const fenetre = () => document.querySelector('#overlay')
const textes = (selecteur) => [...fenetre().querySelectorAll(selecteur)].map((e) => e.textContent)
const toastAffiche = () => document.querySelector('#toast').textContent
// Les libellés des lignes de compteurs (sans leur valeur) et leurs valeurs.
const libelles = () => [...fenetre().querySelectorAll('.importe > .pref')].map((l) => l.textContent.slice(0, l.textContent.length - l.querySelector('output').textContent.length))
const valeur = (libelle) => [...fenetre().querySelectorAll('.importe > .pref')].find((l) => l.textContent.startsWith(libelle))?.querySelector('output').textContent
const importer = () => ACTIONS.importNotionValider()

// Un texte français de l'interface resté à l'écran : une lettre accentuée ou un mot courant. Les exports d'essai
// de ce fichier sont en anglais et sans accent : tout ce que ce motif attrape vient donc de l'interface.
const FRANCAIS = /[àâçéèêëîïôùûœ«»]|\b(le|la|les|des|une|du|est|sont|dans|pas|par|sur|vers|avec|sans|déjà|rien|tout|lien|liens|ligne|lignes|importer|annuler|fermer|voir|dont|ce|ces)\b/i
const sansFrancais = (texte) => expect(texte.match(FRANCAIS)?.[0]).toBeUndefined()

// Compare à la référence relevée sur le code d'avant la traduction.
function identiqueALaReference(nom, html) {
  const fichier = path.join(REFERENCES, nom + '.html')
  if (process.env.LYRA_REFERENCE) {
    fs.mkdirSync(REFERENCES, { recursive: true })
    fs.writeFileSync(fichier, html)
  }
  expect(html).toBe(fs.readFileSync(fichier, 'utf8'))
}

// Un export qui fait apparaître toutes les lignes de l'aperçu, face à un espace qui en connaît déjà une partie.
const RICHE = () => [
  { chemin: `Alpha ${ID(1)}.md`, texte: `# Alpha\n\nSee [Beta](Beta%20${ID(2)}.md) and [Gone](Gone%20${ID(9)}.md).\n\n![online](https://example.org/a.png)\n\n![lost](lost.png)\n\n![kept](kept.png)\n` },
  { chemin: 'kept.png', base64: 'iVBORw0KGgo=', taille: 8 },
  { chemin: `Beta ${ID(2)}.md`, texte: '# Beta\n\nSecond page.\n' },
  { chemin: `Alpha/Child ${ID(3)}.md`, texte: '# Child\n\nA subpage.\n' },
  { chemin: `Tasks ${ID(4)}.md`, texte: `# Tasks\n\n[Tasks](Tasks%20${ID(4)}.csv)\n` },
  { chemin: `Tasks ${ID(4)}.csv`, texte: 'Name,Done,Due\nOne,Yes,"March 5, 2026"\nTwo,No,\n' },
  { chemin: `Tasks/One ${ID(5)}.md`, texte: '# One\n\nDone: Yes\nDue: March 5, 2026\n\nFirst task.\n' },
  { chemin: `Gamma ${ID(6)}.md`, texte: '# Gamma\n\nAlready here.\n' },
  { chemin: `Delta ${ID(7)}.md`, texte: '# Delta\n\nThrown away.\n' },
  { chemin: `${ID(8)}.md`, texte: 'Nameless text.\n' },
  { chemin: 'notes.pdf', taille: 10 },
]
const NOTES_RICHE = () => [
  noteLyra('a', 'Beta', '<p>Another text.</p>'),
  noteLyra('b', 'Gamma', '<p>Already here.</p>'),
  noteLyra('c', 'Delta', '<p>Thrown away.</p>', { deleted: true }),
  noteLyra('d', '', '<p>Nameless text.</p>', { deleted: true }),
]
// Les mêmes compteurs au pluriel : deux lignes, deux liens ambigus vers le même titre, deux images intégrées.
const PLURIELS = () => [
  { chemin: `Alpha ${ID(1)}.md`, texte: `# Alpha\n\nSee [Beta](Beta%20${ID(2)}.md), then [Beta again](Beta%20${ID(2)}.md).\n\n![one](one.png)\n\n![two](two.png)\n\n![lost](lost.png)\n` },
  { chemin: 'one.png', base64: 'iVBORw0KGgo=', taille: 8 },
  { chemin: 'two.png', base64: 'iVBORw0KGgo=', taille: 8 },
  { chemin: `Beta ${ID(2)}.md`, texte: '# Beta\n\nSecond page.\n' },
  { chemin: `Tasks ${ID(4)}.csv`, texte: 'Name,Done\nOne,Yes\nTwo,No\n' },
  { chemin: `Tasks/One ${ID(5)}.md`, texte: '# One\n\nFirst task.\n' },
  { chemin: `Tasks/Two ${ID(6)}.md`, texte: '# Two\n\nSecond task.\n' },
]
const DEJA_LA = () => [{ chemin: `Gamma ${ID(6)}.md`, texte: '# Gamma\n\nAlready here.\n' }]

// --- En français, rien ne bouge ----------------------------------------------------------------------------------

test('en français, l’aperçu et le rapport sont identiques à l’octet près à ceux d’avant la traduction', async () => {
  ouvrirEspace('fr', NOTES_RICHE())
  ecran.ouvrirApercu('Export', RICHE())
  identiqueALaReference('apercu-riche', fenetre().innerHTML)
  await importer()
  identiqueALaReference('rapport-riche', fenetre().innerHTML)

  ouvrirEspace('fr', [noteLyra('a', 'Beta', '<p>Another text.</p>')])
  ecran.ouvrirApercu('Export', PLURIELS())
  identiqueALaReference('apercu-pluriels', fenetre().innerHTML)

  // Une seule page, déjà dans Lyra sans lien avec Notion : rien à créer, une note à relier. Puis plus rien à faire.
  ouvrirEspace('fr', [noteLyra('b', 'Gamma', '<p>Already here.</p>')])
  ecran.ouvrirApercu('Export', DEJA_LA())
  identiqueALaReference('apercu-a-relier', fenetre().innerHTML)
  await importer()
  identiqueALaReference('rapport-a-relier', fenetre().innerHTML)
  ecran.ouvrirApercu('Export', DEJA_LA())
  identiqueALaReference('apercu-rien-a-faire', fenetre().innerHTML)
})

test('en français, les messages gardent leur texte', async () => {
  ecran.ouvrirApercu('Export', [{ chemin: 'notes.pdf', taille: 10 }])
  expect(toastAffiche()).toBe('Aucune page Notion trouvée ici.')
  await importerFichiers([{ name: 'a.md', text: async () => '# Un\n\nTexte.\n' }])
  expect(toastAffiche()).toBe('1 note importée')
  await importerFichiers([{ name: 'a.md', text: async () => '# Un\n\nTexte.\n' }, { name: 'b.txt', text: async () => 'Deux' }])
  expect(toastAffiche()).toBe('2 notes importées')
})

// --- En anglais : l'aperçu ---------------------------------------------------------------------------------------

test('en anglais, l’aperçu est en anglais : titre, phrase d’introduction, compteurs, corbeille, détails, boutons', () => {
  ouvrirEspace('en', NOTES_RICHE())
  ecran.ouvrirApercu('Export', RICHE())
  expect(textes('h2')).toEqual(['Import a Notion export'])
  expect(fenetre().querySelector('.importe > p').innerHTML).toBe(
    'Here is what <b>Export</b> contains. Nothing is written until you click Import. Everything goes into the Notes space.',
  )
  expect(libelles()).toEqual([
    'Pages',
    'Tables one collection and one index note each',
    'Pages of a table merged with it into a single note',
    'Rows without a page kept in the index table',
    'Subpages',
    'Already in Lyra linked, not duplicated',
    'Same title as a Lyra note, different text imported alongside',
    'Internal links',
    'Links to a page missing from the export left as text',
    'Images',
    'Ignored items',
  ])
  expect(valeur('Tables')).toBe('1 · 1 row')
  expect(valeur('Internal links')).toBe('1, including 1 ambiguous')
  expect(valeur('Images')).toBe('1 embedded, 2 missing')
  expect(textes('.importe h5')).toEqual(['In the Trash · 2', 'Ambiguous links · 1', 'Images not embedded · 2', 'Ignored items · 1'])
  expect(textes('.importe h5 + p')).toEqual([
    'These pages match notes you moved to the Trash. They will be imported as new, leaving the Trash untouched. Uncheck the ones you don’t want back.',
  ])
  // Une page sans titre s'appelle « Untitled » dans la liste de la corbeille.
  expect(textes('.importe label.pref')).toEqual(['Untitled', 'Delta'])
  expect(textes('.importe .liste p')).toEqual([
    'Beta — 1 link to this title, which several notes share',
    'a.png — online image, not downloaded',
    'lost.png — missing from the export',
    'notes.pdf — unsupported format',
  ])
  expect(textes('.actions button')).toEqual(['Cancel', 'Import 7 notes'])
  sansFrancais(fenetre().querySelector('.modal').textContent.replace('Fermer', ''))
})

test('en anglais, les compteurs s’accordent : « 2 rows », « 2 links », « 0 embedded »', () => {
  ouvrirEspace('en', [noteLyra('a', 'Beta', '<p>Another text.</p>')])
  ecran.ouvrirApercu('Export', PLURIELS())
  expect(valeur('Tables')).toBe('1 · 2 rows')
  expect(valeur('Internal links')).toBe('2, including 2 ambiguous')
  expect(valeur('Images')).toBe('2 embedded, 1 missing')
  expect(textes('.importe .liste p')).toContain('Beta — 2 links to this title, which several notes share')
  expect(textes('.actions button')).toEqual(['Cancel', 'Import 5 notes'])
  // L'anglais met le pluriel à zéro, le français non.
  const sansImage = [{ chemin: `Alpha ${ID(1)}.md`, texte: '# Alpha\n\n![lost](lost.png)\n' }]
  ecran.ouvrirApercu('Export', sansImage)
  expect(valeur('Images')).toBe('0 embedded, 1 missing')
  expect(textes('.actions button')).toEqual(['Cancel', 'Import 1 note'])
  ouvrirEspace('fr')
  ecran.ouvrirApercu('Export', sansImage)
  expect(valeur('Images')).toBe('0 intégrée, 1 manquante')
})

test('en anglais, tout est déjà là : la phrase et le seul bouton « Close »', async () => {
  ouvrirEspace('en', [noteLyra('b', 'Gamma', '<p>Already here.</p>')])
  ecran.ouvrirApercu('Export', DEJA_LA())
  // Rien à créer, une note à relier : le bouton n'annonce aucun nombre.
  expect(textes('.actions button').map((t) => t.trim())).toEqual(['Cancel', 'Import'])
  await importer()
  ecran.ouvrirApercu('Export', DEJA_LA())
  expect(fenetre().querySelector('.importe > p').innerHTML).toBe('Everything in <b>Export</b> is already in Lyra. There is nothing to import.')
  expect(textes('.actions button')).toEqual(['Close'])
  sansFrancais(fenetre().querySelector('.modal').textContent.replace('Fermer', ''))
})

// --- En anglais : le rapport et les messages ---------------------------------------------------------------------

test('en anglais, le rapport après import est en anglais', async () => {
  ouvrirEspace('en', NOTES_RICHE())
  ecran.ouvrirApercu('Export', RICHE())
  fenetre().querySelector('[data-corbeille="1"]').click() // « Delta » restera de côté
  expect(textes('.actions button')).toEqual(['Cancel', 'Import 6 notes'])
  await importer()
  expect(textes('h2')).toEqual(['Import complete'])
  expect(fenetre().querySelector('.importe > p').innerHTML).toBe('<b>Export</b> is in Lyra. A backup of your space was made just before.')
  expect(libelles()).toEqual(['Notes imported', 'Collections created', 'Linked to a note already there', 'Left out unchecked in the preview', 'Ignored'])
  expect(valeur('Notes imported')).toBe('6')
  expect(textes('.importe h5')).toEqual(['Ambiguous links · 1', 'Images not embedded · 2', 'Ignored items · 1'])
  expect(textes('.actions button')).toEqual(['Close', 'View notes'])
  sansFrancais(fenetre().querySelector('.modal').textContent.replace('Fermer', ''))

  // Second passage : « Already imported earlier » apparaît dans le rapport quand il reste quelque chose à faire.
  ecran.ouvrirApercu('Export', [...RICHE(), { chemin: `Epsilon ${ID(0)}.md`, texte: '# Epsilon\n\nNew page.\n' }])
  fenetre().querySelector('[data-corbeille="0"]').click()
  await importer()
  expect(valeur('Notes imported')).toBe('1')
  expect(libelles()).toEqual(['Notes imported', 'Linked to a note already there', 'Already imported earlier', 'Left out unchecked in the preview', 'Ignored'])
})

test('en anglais, les messages d’erreur et les toasts sont en anglais', async () => {
  ouvrirEspace('en')
  ecran.ouvrirApercu('Export', [{ chemin: 'notes.pdf', taille: 10 }])
  expect(toastAffiche()).toBe('No Notion pages found here.')
  await importerFichiers([{ name: 'a.md', text: async () => '# One\n\nText.\n' }])
  expect(toastAffiche()).toBe('1 note imported')
  await importerFichiers([{ name: 'a.md', text: async () => '# One\n\nText.\n' }, { name: 'b.txt', text: async () => 'Two' }])
  expect(toastAffiche()).toBe('2 notes imported')
  await importerFichiers([])
  expect(toastAffiche()).toBe('0 notes imported')
})

test('en anglais, un dépôt illisible dit « Import failed. » suivi de la cause', async () => {
  ouvrirEspace('en')
  const depot = () => {
    const illisible = { name: 'Export', isDirectory: true, isFile: false, createReader: () => ({ readEntries: (ok, non) => non(Error('boom')) }) }
    document.dispatchEvent(new CustomEvent('lyra:depot-fichiers', { cancelable: true, detail: { fichiers: [], entrees: [illisible] } }))
    return new Promise((ok) => setTimeout(ok, 20))
  }
  await depot()
  expect(toastAffiche()).toBe('Import failed. boom')
  ouvrirEspace('fr')
  await depot()
  expect(toastAffiche()).toBe('Import impossible. boom')
  // Une archive ZIP hors de l'app : le conseil est traduit lui aussi.
  const zip = (lang) => {
    ouvrirEspace(lang)
    document.dispatchEvent(new CustomEvent('lyra:depot-fichiers', { cancelable: true, detail: { fichiers: [{ name: 'Export.zip', size: 10 }], entrees: [null] } }))
    return new Promise((ok) => setTimeout(ok, 20))
  }
  await zip('en')
  expect(toastAffiche()).toBe('Import failed. In the browser, unzip the archive first, then choose its folder.')
  await zip('fr')
  expect(toastAffiche()).toBe('Import impossible. Dans le navigateur, décompresse d’abord l’archive puis choisis son dossier.')
})

test('toutes les raisons qu’un fichier soit ignoré ou une image absente ont leur traduction', () => {
  expect(notion.RAISONS_CONNUES.length).toBeGreaterThanOrEqual(11)
  for (const raison of notion.RAISONS_CONNUES) expect(FRAGMENT[raison], raison).toEqual(expect.any(String))
  // Le plan garde la raison telle quelle (un libellé fixe, en français) : c'est l'écran qui la traduit.
  ouvrirEspace('en')
  const fichiers = [
    { chemin: `Alpha ${ID(1)}.md`, texte: '# Alpha\n\n![big](big.png)\n\n![odd](odd.svg)\n' },
    { chemin: 'big.png', taille: notion.LIMITE_IMAGE + 1, raison: 'trop-gros' },
    { chemin: 'odd.svg', taille: 10 },
    { chemin: 'spare.png', base64: 'iVBORw0KGgo=', taille: 8 },
    { chemin: `copy/Alpha ${ID(1)}.md`, texte: '# Alpha\n\nTwice.\n' },
    { chemin: `Huge ${ID(2)}.md`, taille: 9e6, raison: 'trop-gros' },
    { chemin: 'shortcut.md', taille: 0, raison: 'lien' },
    { chemin: 'broken.md', taille: 3 },
    { chemin: 'late.md', taille: 3, raison: 'limite' },
  ]
  const plan = notion.construirePlan(fichiers, etat.espace)
  for (const { raison } of [...plan.ignores, ...plan.imagesAbsentes]) expect(notion.RAISONS_CONNUES).toContain(raison)
  ecran.ouvrirApercu('Export', fichiers)
  expect(textes('.importe .liste p').sort()).toEqual(
    [
      'big.png — over 3\xA0MB',
      'odd.svg — unsupported image format',
      `Huge ${ID(2)}.md — file too large`,
      'broken.md — unreadable file',
      `copy/Alpha ${ID(1)}.md — duplicate page in the export`,
      'late.md — export too large',
      'shortcut.md — symbolic link',
      'spare.png — image not used by any page',
    ].sort(),
  )
  sansFrancais(fenetre().querySelector('.modal').textContent.replace('Fermer', ''))
})

// --- Sous-pages et propriétés ------------------------------------------------------------------------------------

test('en anglais, les sous-pages d’une note : « Subpages », fil d’Ariane, question au déplacement', () => {
  const notes = [
    noteLyra('1', 'Recipes', '<p>x</p>'),
    noteLyra('2', 'Desserts', '<p>x</p>', { parent: idLyra('1') }),
    noteLyra('3', 'Apple pie', '<p>x</p>', { parent: idLyra('2') }),
  ]
  const n = (c) => etat.espace.notes.find((x) => x.id === idLyra(c))
  const question = (lang, dossier) => {
    ouvrirEspace(lang, structuredClone(notes))
    etat.espace.folders.push({ id: idLyra('9'), name: 'Kitchen', color: '#ab8aff' })
    n('1').folder = dossier
    if (!dossier) n('2').folder = n('3').folder = idLyra('9')
    sp.proposerDeplacement(n('1'))
    // Le bouton « Annuler » de la confirmation appartient à vues/fenetre.js : on ne regarde que le nôtre.
    return [...textes('h2'), ...textes('.modal > p'), textes('.actions button').at(-1)]
  }
  expect(question('en', idLyra('9'))).toEqual([
    'Move its 2 subpages too?',
    'The note has been moved. Its 2 subpages can follow it into “Kitchen”, or stay where they are.',
    'Also move',
  ])
  expect(question('en', '')[1]).toBe('The note has been moved. Its 2 subpages can follow it out of any collection, or stay where they are.')
  expect(question('fr', idLyra('9'))).toEqual([
    'Déplacer aussi ses 2 sous-pages\xA0?',
    'La note est déplacée. Ses 2 sous-pages peuvent la suivre dans «\xA0Kitchen\xA0», ou rester où elles sont.',
    'Déplacer aussi',
  ])
  expect(question('fr', '')[1]).toBe('La note est déplacée. Ses 2 sous-pages peuvent la suivre hors de toute collection, ou rester où elles sont.')

  const uneSeule = (lang, dossier) => {
    ouvrirEspace(lang, structuredClone(notes.slice(0, 2)))
    etat.espace.folders.push({ id: idLyra('9'), name: 'Kitchen', color: '#ab8aff' })
    n('1').folder = dossier
    if (!dossier) n('2').folder = idLyra('9')
    sp.proposerDeplacement(n('1'))
    return [...textes('h2'), ...textes('.modal > p')]
  }
  expect(uneSeule('en', idLyra('9'))).toEqual(['Move its subpage too?', 'The note has been moved. Its subpage can follow it into “Kitchen”, or stay where it is.'])
  expect(uneSeule('en', '')[1]).toBe('The note has been moved. Its subpage can follow it out of any collection, or stay where it is.')
  expect(uneSeule('fr', idLyra('9'))).toEqual(['Déplacer aussi sa sous-page\xA0?', 'La note est déplacée. Sa sous-page peut la suivre dans «\xA0Kitchen\xA0», ou rester où elle est.'])
  expect(uneSeule('fr', '')[1]).toBe('La note est déplacée. Sa sous-page peut la suivre hors de toute collection, ou rester où elle est.')
  executer('close')

  ouvrirEspace('en', structuredClone(notes))
  expect(sp.listeSousPages(n('1'))).toContain('<section id="souspages"><h5>Subpages · 1</h5>')
  expect(sp.filAriane(n('3'))).toContain('<nav class="ariane" aria-label="Breadcrumb">')
  ouvrirEspace('fr', structuredClone(notes))
  expect(sp.listeSousPages(n('1'))).toContain('<section id="souspages"><h5>Sous-pages · 1</h5>')
  expect(sp.filAriane(n('3'))).toContain('<nav class="ariane" aria-label="Fil d’Ariane">')
})

// --- Ce que l'import écrit dans les notes ------------------------------------------------------------------------

const SANS_NOM = () => [{ chemin: `${ID(3)}.csv`, texte: 'Name,Kind\nOne,a\n' }]

test('le nom fabriqué pour une collection sans nom suit la langue de l’espace au moment de l’import', async () => {
  // Le cœur ne connaît pas la langue : on lui donne le texte ; sans rien, il écrit le français.
  const vide = () => ({ folders: [], notes: [] })
  expect(notion.construirePlan(SANS_NOM(), vide()).collections.map((c) => c.name)).toEqual(['Sans titre'])
  expect(notion.construirePlan(SANS_NOM(), vide(), { sansTitre: 'Untitled' }).collections.map((c) => c.name)).toEqual(['Untitled'])

  ouvrirEspace('en')
  ecran.ouvrirApercu('Export', SANS_NOM())
  await importer()
  expect(etat.espace.folders.map((c) => c.name)).toEqual(['Untitled'])

  ouvrirEspace('fr')
  ecran.ouvrirApercu('Export', SANS_NOM())
  await importer()
  expect(etat.espace.folders.map((c) => c.name)).toEqual(['Sans titre'])
  // Un texte déjà importé ne change plus : l'espace passe en anglais, la collection garde son nom, et un nouvel
  // import du même export la retrouve au lieu d'en créer une autre.
  etat.prefs.lang = 'en'
  ecran.ouvrirApercu('Export', SANS_NOM())
  expect(fenetre().querySelector('.importe > p').textContent).toContain('is already in Lyra')
  ecran.ouvrirApercu('Export', [...SANS_NOM(), { chemin: `Epsilon ${ID(0)}.md`, texte: '# Epsilon\n\nNew page.\n' }])
  await importer()
  expect(etat.espace.folders.map((c) => c.name)).toEqual(['Sans titre'])
})

test('ce qui vient de l’export n’est jamais traduit : titres, colonnes, valeurs', async () => {
  ouvrirEspace('en')
  ecran.ouvrirApercu('Export', [
    { chemin: `Sorties ${ID(4)}.csv`, texte: 'Nom,Vu,Statut\nSans titre,Oui,Fermer\n' },
    { chemin: `Sorties/Sans titre ${ID(5)}.md`, texte: '# Sans titre\n\nVu: Oui\nStatut: Fermer\n\nAnnuler\n' },
  ])
  await importer()
  const page = etat.espace.notes.find((n) => n.source?.id === ID(5))
  expect(page).toMatchObject({ title: 'Sans titre', props: { Vu: 'Oui', Statut: 'Fermer' }, body: '<p>Annuler</p>' })
  expect(etat.espace.folders.map((c) => c.name)).toEqual(['Sorties'])
  expect(texteDuHtml(etat.espace.notes.find((n) => n.source?.id === ID(4)).body).replace(/\s+/g, ' ')).toBe('Nom Vu Statut [[Sans titre]] Oui Fermer')
  expect(sp.proprietes(page)).toBe('<dl class="props"><dt class="cut">Vu</dt><dd>Oui</dd><dt class="cut">Statut</dt><dd>Fermer</dd></dl>')
})

// --- Un export fait par un compte en anglais ---------------------------------------------------------------------

const planifier = (fichiers, espace = { folders: [], notes: [] }, options = {}) => notion.construirePlan(fichiers, espace, { convertir, texteDuHtml, maintenant: 1000, ...options })
function importerDans(fichiers) {
  const espace = { version: 2, folders: [], notes: [], prefs: {}, projects: [] }
  const plan = planifier(fichiers, espace)
  notion.appliquerPlan(espace, plan)
  return { espace, plan }
}
// La forme d'un espace importé, sans aucun texte : pour chaque note, sa profondeur, le nombre de ses sous-pages,
// si elle est dans une collection, si elle a des propriétés, si c'est l'index d'un tableau.
function forme(espace) {
  const parId = new Map(espace.notes.map((n) => [n.id, n]))
  const profondeur = (n) => (n.parent ? 1 + profondeur(parId.get(n.parent)) : 0)
  return espace.notes
    .map((n) => [profondeur(n), espace.notes.filter((x) => x.parent === n.id).length, n.folder ? 'collection' : '-', n.props ? 'props' : '-', n.body.includes('<table>') && !n.props ? 'tableau' : '-'].join(' '))
    .sort()
}

test('l’export anglais a la même structure que l’export français : mêmes nombres, même arborescence', () => {
  expect(notion.analyserExport(EXPORT_EN).compte).toEqual(notion.analyserExport(EXPORT_FR).compte)
  const fr = importerDans(EXPORT_FR), en = importerDans(EXPORT_EN)
  expect(en.plan.compte).toEqual(fr.plan.compte)
  expect(en.plan.compte).toMatchObject({ aCreer: 20, collections: 2, sousPages: 7, liensInternes: 7, liensAmbigus: 1, liensCasses: 1, imagesIntegrees: 1, imagesAbsentes: 1, ignores: 1 })
  expect(forme(en.espace)).toEqual(forme(fr.espace))
  expect(en.plan.ignores.map((i) => i.raison)).toEqual(fr.plan.ignores.map((i) => i.raison))
  expect(en.plan.imagesAbsentes.map((i) => i.raison)).toEqual(fr.plan.imagesAbsentes.map((i) => i.raison))
  expect(lireEspace(JSON.stringify(en.espace)).notes).toHaveLength(20)
})

test('export anglais : sous-pages sur deux niveaux, dossier à identifiant court, liens internes', () => {
  const { espace } = importerDans(EXPORT_EN)
  const note = (titre, n = 0) => espace.notes.filter((x) => x.title === titre)[n]
  const parSource = (etiquette) => espace.notes.find((n) => n.source.id === idEn(etiquette))
  expect(note('Desserts').parent).toBe(note('Recipes').id)
  expect(note('Apple pie').parent).toBe(note('Desserts').id)
  expect(note('Recipes').parent).toBeUndefined()
  expect(note('Spring sowing').parent).toBe(note('🌱 Garden').id)
  expect(note('Quotes').parent).toBe(note('The Fog Lighthouse').id)
  expect(note('Draft').parent).toBe(parSource('Untitled A').id)
  expect(espace.notes.filter((n) => n.parent === parSource('Untitled B').id)).toEqual([])
  expect(espace.notes.filter((n) => n.title === 'Untitled')).toHaveLength(4)
  expect(note('Recipes').body).toBe('<p>The house recipes, sorted by craving.</p><p>[[Desserts]]</p>')
  expect(texteDuHtml(note('Logbook').body)).toContain('See [[Recipes]] for cooking, [[Soups]] for winter and [[🌱 Garden]] for the vegetable patch.')
  expect(texteDuHtml(note('Logbook').body)).toContain('The list of books is in [[Reading list]]. An Old page is gone, and the club website (https://example.org/club) is still useful.')
  expect(note('Apple pie').body).toMatch(/<img src="data:image\/png;base64,[^"]+" alt="The pie fresh out of the oven">/)
})

test('export anglais : tableaux, collections, propriétés, dates à l’américaine et cases « Yes » / « No » gardées telles quelles', () => {
  const { espace } = importerDans(EXPORT_EN)
  const note = (titre) => espace.notes.find((x) => x.title === titre)
  const collection = (n) => espace.folders.find((c) => c.id === n.folder)?.name
  expect(espace.folders.map((c) => c.name).sort()).toEqual(['Reading list', 'Seeds'])
  const phare = note('The Fog Lighthouse')
  expect(collection(phare)).toBe('Reading list')
  expect(phare.props).toEqual({
    Author: 'Maud Kervella',
    Status: 'Read',
    Rating: '5',
    Finished: 'March 5, 2026',
    Created: 'January 12, 2026 9:30 AM',
    Owned: 'Yes',
    Comment: 'Beautiful, worth rereading',
  })
  // Les lignes de propriétés (dont une heure, avec ses deux-points) ne restent pas dans le texte.
  expect(phare.body).toBe('<p>A lighthouse keeper collects the letters the sea brings back.</p>')
  expect(note('Atlas of Tides').props).toEqual({ Author: 'Ilan Roche', Status: 'In progress', Created: 'February 3, 2026 6:05 PM', Owned: 'Yes' })
  expect(note('Atlas of Tides').body).toBe("<p>A mapmaker's travel notebook.</p>")
  expect(note('Basil').props).toEqual({ Sown: 'April', Exposure: 'Partial shade', 'Planted on': 'April 2, 2026', Perennial: 'Yes' })
  expect(note('Basil').body).toBe('<p></p>')
  expect(collection(note('Cherry tomato'))).toBe('Seeds')
  // La ligne sans titre du tableau retrouve sa page « Untitled ».
  const sansTitre = espace.notes.find((n) => n.source.id === idEn('Reading list/Untitled C'))
  expect(sansTitre.props).toEqual({ Status: 'To read', Created: 'February 20, 2026 8:00 AM', Owned: 'No' })
  expect(sansTitre.body).toBe('<p></p>')

  const index = note('Reading list')
  expect(collection(index)).toBe('Reading list')
  const lignes = [...new DOMParser().parseFromString(index.body, 'text/html').querySelectorAll('tr')].map((tr) => [...tr.children].map((c) => c.textContent))
  expect(lignes).toEqual([
    ['Name', 'Author', 'Status', 'Rating', 'Finished', 'Created', 'Owned', 'Comment'],
    ['[[The Fog Lighthouse]]', 'Maud Kervella', 'Read', '5', 'March 5, 2026', 'January 12, 2026 9:30 AM', 'Yes', 'Beautiful, worth rereading'],
    ['[[Atlas of Tides]]', 'Ilan Roche', 'In progress', '', '', 'February 3, 2026 6:05 PM', 'Yes', ''],
    ['[[Untitled]]', '', 'To read', '', '', 'February 20, 2026 8:00 AM', 'No', ''],
    ['The Blue Hours', 'Sofia Lindt', 'To read', '', 'March 1, 2026 → March 8, 2026', 'March 1, 2026 11:45 AM', 'No', 'Recommended by "the club"one rainy evening'],
  ])
  // Le tableau rangé dans une page : sa note index est une sous-page du jardin.
  expect(note('Seeds').parent).toBe(note('🌱 Garden').id)
})

test('les dates sont gardées telles que Notion les écrit, à la française comme à l’américaine', () => {
  const base = (nom, colonnes, valeurs) => [
    { chemin: `${nom} ${ID(4)}.csv`, texte: colonnes.join(',') + '\n' + valeurs.map((v) => `"${v}"`).join(',') + '\n' },
    { chemin: `${nom}/Concert ${ID(5)}.md`, texte: '# Concert\n\n' + colonnes.slice(1).map((c, i) => `${c}: ${valeurs[i + 1]}`).join('\n') + '\n\nNotes.\n' },
  ]
  const fr = importerDans(base('Sorties', ['Nom', 'Date', 'Créée le', 'Période', 'Vu'], ['Concert', '5 mars 2026', '12 janvier 2026 09:30', '1 mars 2026 → 8 mars 2026', 'Oui'])).espace
  const en = importerDans(base('Outings', ['Name', 'Date', 'Created', 'Period', 'Seen'], ['Concert', 'March 5, 2026', 'January 12, 2026 9:30 AM', 'March 1, 2026 → March 8, 2026', 'Yes'])).espace
  const concert = (espace) => espace.notes.find((n) => n.title === 'Concert')
  expect(concert(fr).props).toEqual({ Date: '5 mars 2026', 'Créée le': '12 janvier 2026 09:30', Période: '1 mars 2026 → 8 mars 2026', Vu: 'Oui' })
  expect(concert(en).props).toEqual({ Date: 'March 5, 2026', Created: 'January 12, 2026 9:30 AM', Period: 'March 1, 2026 → March 8, 2026', Seen: 'Yes' })
  expect(concert(fr).body).toBe('<p>Notes.</p>')
  expect(concert(en).body).toBe('<p>Notes.</p>')
  expect(forme(en)).toEqual(forme(fr))
})

test('une ligne sans titre retrouve sa page, que Notion l’ait appelée « Untitled » ou « Sans titre »', () => {
  for (const nom of ['Untitled', 'Sans titre', 'sans titre']) {
    const { espace, plan } = importerDans([
      { chemin: `Tasks ${ID(4)}.csv`, texte: 'Name,Status\nOne,Done\n,To do\n' },
      { chemin: `Tasks/One ${ID(5)}.md`, texte: '# One\n\nStatus: Done\n' },
      { chemin: `Tasks/${nom} ${ID(6)}.md`, texte: `# ${nom}\n\nStatus: To do\n\nNo name yet.\n` },
    ])
    expect(plan.compte.lignesSansPage, nom).toBe(0)
    const page = espace.notes.find((n) => n.source.id === ID(6))
    expect(page.props, nom).toEqual({ Status: 'To do' })
    // Le tableau de l'index garde deux lignes : la page n'est pas ajoutée une seconde fois à la fin.
    expect((espace.notes.find((n) => n.source.id === ID(4)).body.match(/<tr>/g) ?? []).length, nom).toBe(3)
  }
})

test('les deux exports d’essai ne se mélangent pas : importés l’un après l’autre, chacun donne ses 20 notes', () => {
  const espace = { version: 2, folders: [], notes: [], prefs: {}, projects: [] }
  notion.appliquerPlan(espace, planifier(EXPORT_FR, espace))
  const plan = planifier(EXPORT_EN, espace)
  expect(plan.compte).toMatchObject({ aCreer: 20, reliees: 0, dejaImportees: 0 })
  expect(idEn('Untitled A')).not.toBe(idFr('Untitled A'))
})

// --- Le dictionnaire ---------------------------------------------------------------------------------------------

test('le fragment « import » ne contient aucune traduction restée en français', () => {
  for (const [cle, anglais] of Object.entries(FRAGMENT)) {
    expect(anglais, cle).toEqual(expect.any(String))
    expect(anglais.match(/[àâçéèêëîïôùûœ«»]/)?.[0], cle).toBeUndefined()
    // Les mêmes valeurs entre accolades des deux côtés.
    expect((anglais.match(/\{\w+\}/g) ?? []).sort(), cle).toEqual((cle.match(/\{\w+\}/g) ?? []).sort())
  }
  expect(EN['fichier']).toBe('file')
})

// --- L'outil en ligne de commande --------------------------------------------------------------------------------

const outil = (...args) => spawnSync(process.execPath, [OUTIL, ...args], { encoding: 'utf8', cwd: RACINE })

test('l’outil en ligne de commande parle anglais par défaut, et n’affiche que des nombres', () => {
  const { stdout, stderr, status } = outil('--compter', 'tests/jeux/notion-en')
  expect(status).toBe(0)
  expect(stderr).toBe('')
  const lignes = stdout.trimEnd().split('\n')
  expect(lignes).toHaveLength(21)
  for (const ligne of lignes) expect(ligne).toMatch(/^[A-Za-z0-9 ]+: \d+$/)
  expect(lignes.slice(0, 5)).toEqual(['pages: 18', 'tables: 2', 'CSV files: 3', 'pages merged with their table into a single note: 0', 'subpages: 7'])
  expect(lignes.at(-1)).toBe('collections to create: 2')
  // Aucun titre, aucun nom de fichier de l'export.
  for (const mot of ['Logbook', 'Recipes', 'Garden', 'Reading', 'Lighthouse', 'Untitled', '.md', '.csv']) expect(stdout).not.toContain(mot)
  // « --count » est le nom anglais du même mode.
  expect(outil('--count', 'tests/jeux/notion-en').stdout).toBe(stdout)
  expect(outil('--count', 'tests/jeux/notion-en', '--lang', 'en').stdout).toBe(stdout)
})

test('avec --lang fr, l’outil affiche exactement ce qu’il affichait avant la traduction', () => {
  const attendu = [
    'pages : 18',
    'tableaux : 2',
    'fichiers CSV : 3',
    'pages réunies avec leur tableau dans une seule note : 0',
    'sous-pages : 7',
    'pages dans un dossier sans page mère retrouvée : 0',
    'niveaux de sous-pages : 2',
    'lignes de tableau avec leur page : 5',
    'lignes de tableau sans page : 1',
    'liens internes : 7',
    'liens ambigus : 1',
    'liens internes sans cible : 1',
    'dont liens sans identifiant Notion : 0',
    'images intégrées : 1',
    'images non intégrées : 1',
    'dont images en ligne : 0',
    'dont images absentes de l’export : 1',
    'dont images de plus de 3 Mo : 0',
    'ignorés : 1',
    'notes à créer dans un espace vide : 20',
    'collections à créer : 2',
  ]
  expect(outil('--compter', 'tests/jeux/notion', '--lang', 'fr').stdout).toBe(attendu.join('\n') + '\n')
  expect(outil('--lang', 'fr', '--compter', 'tests/jeux/notion').stdout).toBe(attendu.join('\n') + '\n')
  // Les mêmes nombres dans les deux langues, sur les deux exports.
  const nombres = (...args) => outil(...args).stdout.match(/\d+$/gm)
  expect(nombres('--compter', 'tests/jeux/notion')).toEqual(nombres('--compter', 'tests/jeux/notion', '--lang', 'fr'))
  expect(nombres('--compter', 'tests/jeux/notion-en')).toEqual(nombres('--compter', 'tests/jeux/notion', '--lang', 'fr'))
})

test('les erreurs de l’outil sont dans la langue demandée et ne citent aucun chemin', () => {
  expect(outil()).toMatchObject({ status: 2, stdout: '', stderr: 'usage: node outils/importer-notion.mjs --count <folder> [--lang fr]\n' })
  expect(outil('--lang', 'fr')).toMatchObject({ status: 2, stderr: 'usage : node outils/importer-notion.mjs --compter <dossier> [--lang en]\n' })
  expect(outil('--compter', 'tests/jeux/notion', '--lang', 'de')).toMatchObject({ status: 2, stdout: '' })
  expect(outil('--compter', 'tests/jeux/dossier-absent')).toMatchObject({ status: 1, stdout: '', stderr: 'cannot read (ENOENT)\n' })
  expect(outil('--compter', 'tests/jeux/dossier-absent', '--lang', 'fr')).toMatchObject({ status: 1, stdout: '', stderr: 'lecture impossible (ENOENT)\n' })
})

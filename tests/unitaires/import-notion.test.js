// @vitest-environment jsdom
// Import Notion : le cœur, règle par règle (structure 5.6), sur l'export synthétique de tests/jeux/notion.
import { test, expect, beforeAll, afterAll } from 'vitest'
import path from 'node:path'
import { lireArborescence, compter } from '../../outils/importer-notion.mjs'
import { idNotion } from '../jeux/fabriquer-export-notion.mjs'

const DOSSIER = path.resolve(__dirname, '../jeux/notion')
const ID_LYRA = /^[a-f0-9]{24}$/

let analyserExport, construirePlan, appliquerPlan, lireCsv, decouperNom, aUnIdNotion, LIMITE_IMAGE
let lireEspace, texteDuHtml, convertir, EXPORT
beforeAll(async () => {
  document.body.innerHTML = '<aside></aside><main></main><div id="overlay"></div><div id="toast"></div><div id="error"></div>'
  ;({ analyserExport, construirePlan, appliquerPlan, lireCsv, decouperNom, aUnIdNotion, LIMITE_IMAGE } = await import(
    '../../interface/src/import/notion.js'
  ))
  ;({ lireEspace } = await import('../../interface/src/donnees/format.js'))
  ;({ texteDuHtml } = await import('../../interface/src/outils.js'))
  convertir = (await import('../../interface/src/import/conversion.js')).creerConvertisseur()
  EXPORT = lireArborescence(DOSSIER)
})
afterAll(() => convertir.fermer())

const espaceVide = () => ({ version: 2, folders: [], notes: [], prefs: {}, projects: [] })
const planifier = (fichiers, espace, options = {}) => construirePlan(fichiers, espace, { convertir, texteDuHtml, maintenant: 1000, ...options })
const importer = (fichiers, espace, options) => {
  const plan = planifier(fichiers, espace, options)
  return { plan, bilan: appliquerPlan(espace, plan) }
}
const note = (espace, titre, n = 0) => espace.notes.filter((x) => x.title === titre)[n]
const texte = (n) => texteDuHtml(n.body)
const page = (titre, corps, id = idNotion(titre), dossier = '') => ({ chemin: `${dossier}${titre} ${id}.md`, texte: `# ${titre}\n\n${corps}\n` })
const noteLyra = (id, title, body, plus = {}) => ({ id: id.repeat(24).slice(0, 24), title, body, tags: [], folder: '', edited: 5, ...plus })

// --- Lecture des noms et des CSV ---------------------------------------------------------------------------

test('l’identifiant Notion est reconnu en fin de nom, pas ailleurs', () => {
  const id = '0123456789abcdef0123456789abcdef'
  expect(decouperNom(`Ma page ${id}.md`)).toMatchObject({ nom: 'Ma page', id, ext: 'md', complet: false })
  expect(decouperNom(`Base ${id}_all.csv`)).toMatchObject({ nom: 'Base', id, ext: 'csv', complet: true })
  expect(decouperNom(`${id}.md`)).toMatchObject({ nom: '', id })
  expect(decouperNom('Notes de 2026.md')).toMatchObject({ nom: 'Notes de 2026', id: '' })
  expect(decouperNom(`decade${id}.md`).id).toBe('')
  expect(aUnIdNotion(`Dossier/Ma page ${id.toUpperCase()}.md`)).toBe(true)
  expect(aUnIdNotion('liste.md')).toBe(false)
})

test('le CSV de Notion se lit : BOM, guillemets doublés, retour à la ligne dans une cellule', () => {
  const { colonnes, lignes } = lireCsv('\uFEFFTitre,Note\r\n"Un, deux",5\n"Dit ""oui""\nle soir",\n\n')
  expect(colonnes).toEqual(['Titre', 'Note'])
  expect(lignes).toEqual([
    ['Un, deux', '5'],
    ['Dit "oui"\nle soir', ''],
  ])
})

// --- Structure de l'export ---------------------------------------------------------------------------------

test('l’export synthétique est compté : pages, tableaux, sous-pages, lignes', () => {
  expect(analyserExport(EXPORT).compte).toEqual({
    pages: 18,
    tableaux: 2,
    fichiersCsv: 3,
    pagesFondues: 0,
    sousPages: 7,
    lignes: 5,
    lignesSansPage: 1,
    niveaux: 2,
    pagesSansMere: 0,
  })
})

test('une page devient une note : identifiant retiré du titre, gardé dans source, rangée dans l’espace Notes', () => {
  const espace = espaceVide()
  const { bilan } = importer(EXPORT, espace)
  expect(bilan.creees).toBe(20) // 18 pages + la note index de chacune des 2 bases
  expect(espace.notes).toHaveLength(20)
  const carnet = note(espace, 'Carnet de bord')
  expect(carnet.source).toEqual({ type: 'notion', id: idNotion('Carnet de bord') })
  expect(carnet.id).toMatch(ID_LYRA)
  expect(carnet.edited).toBe(1000)
  expect(carnet.folder).toBe('')
  for (const n of espace.notes) {
    expect(n.title).not.toMatch(/[0-9a-f]{32}/)
    expect(n.space ?? 'notes').toBe('notes')
    expect(n.project).toBeUndefined()
    expect(n.source.type).toBe('notion')
  }
  expect(new Set(espace.notes.map((n) => n.source.id)).size).toBe(20)
  // L'espace obtenu est un espace Lyra valide.
  expect(lireEspace(JSON.stringify(espace)).notes).toHaveLength(20)
})

test('le Markdown passe par la conversion de la 1.0 : titres, tâches, tableau, code', () => {
  const espace = espaceVide()
  importer(EXPORT, espace)
  const corps = note(espace, 'Carnet de bord').body
  expect(corps).not.toContain('<h1>')
  expect(corps).toContain('<h2>À faire</h2>')
  expect(corps).toContain('data-type="taskList"')
  expect(corps).toMatch(/<table>.*Printemps.*<\/table>/s)
  expect(corps).toContain('<pre><code>')
})

test('le texte ne commence ni ne finit par un paragraphe vide (titre et propriétés retirés proprement)', () => {
  const espace = espaceVide()
  importer(EXPORT, espace)
  expect(note(espace, 'Recettes').body).toBe('<p>Les recettes de la maison, rangées par envie.</p><p>[[Desserts]]</p>')
  expect(note(espace, 'Le Phare des brumes').body).toBe('<p>Un gardien de phare recueille les lettres que la mer rapporte.</p>')
  expect(note(espace, 'Basilic').body).toBe('<p></p>')
})

test('sous-pages sur deux niveaux : chacune garde sa mère dans parent', () => {
  const espace = espaceVide()
  importer(EXPORT, espace)
  const recettes = note(espace, 'Recettes'), desserts = note(espace, 'Desserts'), tarte = note(espace, 'Tarte aux pommes')
  expect(recettes.parent).toBeUndefined()
  expect(desserts.parent).toBe(recettes.id)
  expect(tarte.parent).toBe(desserts.id)
  const soupes = espace.notes.filter((n) => n.title === 'Soupes')
  expect(soupes.map((n) => n.parent).sort()).toEqual([recettes.id, undefined].sort())
})

test('un dossier de sous-pages à identifiant court est rattaché à la bonne page de même titre', () => {
  const espace = espaceVide()
  importer(EXPORT, espace)
  const mere = espace.notes.find((n) => n.source.id === idNotion('Untitled A'))
  const autre = espace.notes.find((n) => n.source.id === idNotion('Untitled B'))
  expect(mere.title).toBe('Untitled')
  expect(note(espace, 'Brouillon').parent).toBe(mere.id)
  expect(espace.notes.filter((n) => n.parent === autre.id)).toEqual([])
})

test('un emoji dans un nom de dossier ne gêne ni l’arborescence ni les liens', () => {
  const espace = espaceVide()
  importer(EXPORT, espace)
  const jardin = note(espace, '🌱 Jardin'), semis = note(espace, 'Semis de printemps')
  expect(semis.parent).toBe(jardin.id)
  expect(texte(semis)).toContain('Retour au [[🌱 Jardin]].')
})

test('anciens exports (dossier « Titre <id> »), noms décomposés par le Finder, identifiant court en fin d’id', () => {
  const a = idNotion('a'), b = idNotion('b'), c = idNotion('c'), d = idNotion('d')
  const nfd = (t) => t.normalize('NFD')
  const fichiers = [
    page('Été', 'Mère.', a),
    { chemin: nfd(`Été ${a}/Récolte ${b}.md`), texte: '# Récolte\n\nFille.\n' },
    page('Été', 'Homonyme.', c),
    { chemin: `Été ${c.slice(-5)}/Glanage ${d}.md`, texte: `# Glanage\n\nVoir [Récolte](${encodeURIComponent(nfd(`../Été ${a}/Récolte ${b}.md`))}).\n` },
  ]
  const espace = espaceVide()
  importer(fichiers, espace)
  const parSource = (id) => espace.notes.find((n) => n.source.id === id)
  expect(parSource(b).parent).toBe(parSource(a).id)
  expect(parSource(d).parent).toBe(parSource(c).id)
  expect(parSource(b).title).toBe('Récolte')
  expect(texte(parSource(d))).toBe('Voir [[Récolte]].')
})

// --- Bases ---------------------------------------------------------------------------------------------------

test('une base devient une collection ; ses lignes sont des notes avec props, sans mère', () => {
  const espace = espaceVide()
  const { plan } = importer(EXPORT, espace)
  expect(plan.collections.map((c) => c.name).sort()).toEqual(['Lectures', 'Semences'])
  const lectures = espace.folders.find((c) => c.name === 'Lectures')
  expect(lectures.id).toMatch(ID_LYRA)
  expect(lectures.color).toMatch(/^#[0-9a-f]{6}$/)
  const phare = note(espace, 'Le Phare des brumes')
  expect(phare.folder).toBe(lectures.id)
  expect(phare.parent).toBeUndefined()
  expect(phare.props).toEqual({ Auteur: 'Maud Kervella', Statut: 'Lu', Note: '5', Commentaire: 'Très beau, à relire' })
  // Les propriétés ne sont pas répétées dans le texte.
  expect(texte(phare)).toBe('Un gardien de phare recueille les lettres que la mer rapporte.')
  expect(note(espace, 'Atlas des marées').props).toEqual({ Auteur: 'Ilan Roche', Statut: 'En cours' })
  // La sous-page d'une ligne : sa mère est la ligne, elle n'entre pas dans la collection.
  expect(note(espace, 'Citations')).toMatchObject({ parent: phare.id, folder: '' })
  expect(note(espace, 'Citations').props).toBeUndefined()
  const sansTitre = espace.notes.find((n) => n.source.id === idNotion('Lectures/Untitled C'))
  expect(sansTitre).toMatchObject({ title: 'Untitled', folder: lectures.id, props: { Statut: 'À lire' } })
})

test('la note index d’une base contient le tableau complet, liens vers les lignes compris', () => {
  const espace = espaceVide()
  importer(EXPORT, espace)
  const lectures = espace.folders.find((c) => c.name === 'Lectures')
  const index = note(espace, 'Lectures')
  expect(index.folder).toBe(lectures.id)
  expect(index.source).toEqual({ type: 'notion', id: idNotion('Lectures') })
  expect(index.props).toBeUndefined()
  const tableau = document.createElement('template')
  tableau.innerHTML = index.body
  const lignes = [...tableau.content.querySelectorAll('tr')].map((tr) => [...tr.children].map((c) => c.textContent))
  expect(lignes).toEqual([
    ['Titre', 'Auteur', 'Statut', 'Note', 'Commentaire'],
    ['[[Le Phare des brumes]]', 'Maud Kervella', 'Lu', '5', 'Très beau, à relire'],
    ['[[Atlas des marées]]', 'Ilan Roche', 'En cours', '', ''],
    ['[[Untitled]]', '', 'À lire', '', ''],
    ['Les Heures bleues', 'Sofia Lindt', 'À lire', '', 'Conseillé par "le club"un soir de pluie'],
  ])
  expect(tableau.content.querySelectorAll('th')).toHaveLength(5)
  // Les lignes partagent la collection, elles ne sont pas des sous-pages de l'index.
  expect(espace.notes.filter((n) => n.parent === index.id)).toEqual([])
  expect(espace.notes.filter((n) => n.folder === lectures.id)).toHaveLength(4)
})

test('une base rangée dans une page : l’index est sa sous-page, la colonne de titre est retrouvée', () => {
  const espace = espaceVide()
  importer(EXPORT, espace)
  const jardin = note(espace, '🌱 Jardin'), index = note(espace, 'Semences')
  expect(index.parent).toBe(jardin.id)
  expect(index.body).toContain('[[Tomate cerise]]')
  const tomate = note(espace, 'Tomate cerise')
  expect(tomate.props).toEqual({ Semis: 'Mars', Exposition: 'Plein soleil' })
  expect(tomate.parent).toBeUndefined()
  expect(texte(tomate)).toBe('À repiquer quand les gelées sont passées.')
})

test('lignes au titre vide ou sur plusieurs lignes : la page est retrouvée ; une page sans ligne rejoint le tableau', () => {
  const b = idNotion('base'), p1 = idNotion('p1'), p2 = idNotion('p2'), p3 = idNotion('p3')
  const fichiers = [
    { chemin: `Suivi ${b}_all.csv`, texte: 'Nom,Statut\n"Première ligne du titre\nsuite du titre, sur une deuxième ligne",Fait\n,À trier\nFantôme,Jamais\n' },
    { chemin: `Suivi/Première ligne du titre ${p1}.md`, texte: '# Première ligne du titre\nsuite du titre, sur une deuxième ligne\n\nStatut: Fait\n\nCorps.\n' },
    { chemin: `Suivi/Untitled ${p2}.md`, texte: '# Untitled\n\nStatut: À trier\n' },
    { chemin: `Suivi/Orpheline ${p3}.md`, texte: '# Orpheline\n\nStatut: Perdue\n\nTexte.\n' },
  ]
  const espace = espaceVide()
  const { plan } = importer(fichiers, espace)
  expect(plan.compte).toMatchObject({ lignes: 3, lignesSansPage: 1, aCreer: 4 })
  const longue = note(espace, 'Première ligne du titre')
  expect(longue.props).toEqual({ Statut: 'Fait' })
  expect(texte(longue)).toBe('suite du titre, sur une deuxième ligne Corps.')
  expect(note(espace, 'Untitled')).toMatchObject({ props: { Statut: 'À trier' } })
  expect(texte(note(espace, 'Untitled'))).toBe('')
  expect(note(espace, 'Orpheline').props).toEqual({ Statut: 'Perdue' })
  expect(texte(note(espace, 'Orpheline'))).toBe('Texte.')
  const tableau = document.createElement('template')
  tableau.innerHTML = note(espace, 'Suivi').body
  expect([...tableau.content.querySelectorAll('tr')].map((tr) => [...tr.children].map((c) => c.textContent))).toEqual([
    ['Nom', 'Statut'],
    ['[[Première ligne du titre]]', 'Fait'],
    ['[[Untitled]]', 'À trier'],
    ['Fantôme', 'Jamais'],
    ['[[Orpheline]]', 'Perdue'],
  ])
})

test('une base dont la collection existe déjà s’y range, sans en créer une seconde', () => {
  const espace = espaceVide()
  espace.folders.push({ id: 'c'.repeat(24), name: 'lectures', color: '#ab8aff' })
  const { plan } = importer(EXPORT, espace)
  expect(plan.collections.map((c) => c.name)).toEqual(['Semences'])
  expect(note(espace, 'Le Phare des brumes').folder).toBe('c'.repeat(24))
})

test('réimport d’une base enrichie : les nouvelles lignes rejoignent la collection de son index, même renommée', () => {
  const b = idNotion('base'), p1 = idNotion('p1'), p2 = idNotion('p2')
  const csv = (lignes) => ({ chemin: `Suivi ${b}_all.csv`, texte: 'Nom,Statut\n' + lignes.join('\n') + '\n' })
  const ligne = (nom, id) => ({ chemin: `Suivi/${nom} ${id}.md`, texte: `# ${nom}\n\nStatut: Fait\n` })
  const espace = espaceVide()
  importer([csv(['Un,Fait']), ligne('Un', p1)], espace)
  espace.folders[0].name = 'Suivi (Notion)'
  const { plan } = importer([csv(['Un,Fait', 'Deux,Fait']), ligne('Un', p1), ligne('Deux', p2)], espace)
  expect(plan.collections).toEqual([])
  expect(plan.notes.map((n) => n.title)).toEqual(['Deux'])
  expect(note(espace, 'Deux').folder).toBe(espace.folders[0].id)
  expect(espace.folders).toHaveLength(1)
})

test('une base exportée avec sa page (même identifiant) : une seule note, le texte de la page puis le tableau', () => {
  const a = idNotion('a'), b = idNotion('b'), c = idNotion('c'), p1 = idNotion('p1')
  const fichiers = [
    { chemin: `Accueil ${a}.md`, texte: `# Accueil\n\nVoir [Projets](Projets%20${b}.md) et [le tableau](Projets%20${b}.csv).\n` },
    { chemin: `Projets ${b}.md`, texte: `# Projets\n\n[Projets](Projets%20${b}.csv)\n` },
    { chemin: `Projets ${b}.csv`, texte: 'Nom,Statut\nAlpha,Fait\n' },
    { chemin: `Projets/Alpha ${p1}.md`, texte: '# Alpha\n\nStatut: Fait\n' },
    { chemin: `Journal ${c}.md`, texte: `# Journal de bord\n\nIntroduction du tableau.\n\n[Journal](Journal%20${c}_all.csv)\n\nSuite.\n` },
    { chemin: `Journal ${c}_all.csv`, texte: 'Jour,Humeur\nLundi,Bonne\n' },
  ]
  const espace = espaceVide()
  const { plan } = importer(fichiers, espace)
  expect(plan.compte).toMatchObject({ pages: 4, tableaux: 2, pagesFondues: 2, aCreer: 4, collections: 2, liensInternes: 2, liensAmbigus: 0, homonymes: 0 })
  expect(espace.notes.map((n) => n.title).sort()).toEqual(['Accueil', 'Alpha', 'Journal de bord', 'Projets'])
  expect(new Set(espace.notes.map((n) => n.source.id)).size).toBe(4)
  const projets = note(espace, 'Projets')
  expect(projets.body).toBe('<table><tbody><tr><th><p>Nom</p></th><th><p>Statut</p></th></tr><tr><td><p>[[Alpha]]</p></td><td><p>Fait</p></td></tr></tbody></table>')
  expect(projets).toMatchObject({ source: { type: 'notion', id: b }, folder: espace.folders.find((f) => f.name === 'Projets').id })
  expect(note(espace, 'Alpha')).toMatchObject({ folder: projets.folder, props: { Statut: 'Fait' } })
  const journal = note(espace, 'Journal de bord')
  expect(journal.body).toBe('<p>Introduction du tableau.</p><p>Suite.</p><table><tbody><tr><th><p>Jour</p></th><th><p>Humeur</p></th></tr><tr><td><p>Lundi</p></td><td><p>Bonne</p></td></tr></tbody></table>')
  expect(espace.folders.map((f) => f.name).sort()).toEqual(['Journal de bord', 'Projets'])
  // Les liens vers la page comme vers son CSV mènent à cette note unique.
  expect(texte(note(espace, 'Accueil'))).toBe('Voir [[Projets]] et [[Projets]].')
  expect(importer(fichiers, espace).bilan).toMatchObject({ creees: 0, dejaImportees: 4 })
})

test('une base vide (CSV sans ligne, ou sans colonne) donne quand même sa collection et sa note index', () => {
  const espace = espaceVide()
  importer([{ chemin: `Vide ${idNotion('v')}_all.csv`, texte: '\uFEFFNom\n' }, { chemin: `Rien ${idNotion('r')}.csv`, texte: '' }], espace)
  expect(espace.folders.map((c) => c.name)).toEqual(['Rien', 'Vide'])
  expect(note(espace, 'Vide').body).toBe('<table><tbody><tr><th><p>Nom</p></th></tr></tbody></table>')
  expect(note(espace, 'Rien').body).toBe('<p></p>')
  expect(lireEspace(JSON.stringify(espace)).notes).toHaveLength(2)
})

// --- Liens internes ------------------------------------------------------------------------------------------

test('un lien interne devient [[Titre]] ; un lien externe garde son adresse ; le code n’est pas touché', () => {
  const espace = espaceVide()
  importer(EXPORT, espace)
  const carnet = note(espace, 'Carnet de bord')
  expect(texte(carnet)).toContain('Voir [[Recettes]] pour la cuisine, [[Soupes]] pour l\'hiver et [[🌱 Jardin]] pour le potager.')
  expect(texte(carnet)).toContain('La liste des livres est dans [[Lectures]].')
  expect(texte(carnet)).toContain('Une Ancienne page a disparu')
  expect(texte(carnet)).toContain('site du club (https://example.org/club)')
  expect(texte(carnet)).toContain(`[pas un lien](Recettes%20${idNotion('Recettes')}.md)`)
  expect(carnet.body).not.toMatch(/[\uE000\uE001]/)
  expect(texte(note(espace, 'Desserts'))).toContain('La préférée : [[Tarte aux pommes]].')
})

test('les liens sont comptés ; celui qui vise un titre porté par plusieurs notes est ambigu, et écrit quand même', () => {
  const { plan } = importer(EXPORT, espaceVide())
  expect(plan.compte).toMatchObject({ liensInternes: 7, liensAmbigus: 1, liensCasses: 1 })
  expect(plan.liensAmbigus).toEqual([{ titre: 'Soupes', nombre: 1 }])
})

test('un lien vers un titre déjà porté par une note de Lyra est ambigu lui aussi', () => {
  const espace = espaceVide()
  espace.notes.push(noteLyra('a', 'recettes', '<p>Une autre note du même nom.</p>'))
  const { plan } = importer(EXPORT, espace)
  expect(plan.liensAmbigus).toEqual([
    { titre: 'Recettes', nombre: 1 },
    { titre: 'Soupes', nombre: 1 },
  ])
  expect(plan.compte.liensAmbigus).toBe(2)
})

test('le titre visé vient de la page, pas du texte du lien ni du nom de fichier', () => {
  const a = idNotion('longue'), b = idNotion('source')
  const espace = espaceVide()
  importer(
    [
      { chemin: `Compte rendu de la reunion ${a}.md`, texte: '# Compte rendu de la réunion : mars & avril\n\nTexte.\n' },
      { chemin: `Source ${b}.md`, texte: `# Source\n\nLire [le compte rendu](Compte%20rendu%20de%20la%20reunion%20${a}.md) et [ici](autre/dossier/${a}.md).\n` },
    ],
    espace,
  )
  expect(texte(note(espace, 'Source'))).toBe('Lire [[Compte rendu de la réunion : mars & avril]] et [[Compte rendu de la réunion : mars & avril]].')
})

// --- Images --------------------------------------------------------------------------------------------------

test('une image présente et légère est intégrée, une image absente est signalée', () => {
  const espace = espaceVide()
  const { plan } = importer(EXPORT, espace)
  const tarte = note(espace, 'Tarte aux pommes')
  expect(tarte.body).toMatch(/<img src="data:image\/png;base64,[A-Za-z0-9+/=]+" alt="La tarte à la sortie du four">/)
  expect(plan.compte).toMatchObject({ imagesIntegrees: 1, imagesAbsentes: 1 })
  expect(plan.imagesAbsentes).toEqual([
    { page: expect.stringContaining('Tarte aux pommes'), chemin: 'Recettes/Desserts/photos/absente.jpg', raison: 'absente de l’export' },
  ])
  expect(texte(tarte)).toContain('Photo perdue')
  // Le HTML produit survit tel quel au nettoyage de l'ouverture.
  expect(lireEspace(JSON.stringify(espace)).notes.find((n) => n.id === tarte.id).body).toBe(tarte.body)
})

test('une image de plus de 3 Mo, ou d’un format inconnu de Lyra, n’est pas intégrée mais listée', () => {
  const fichiers = [
    page('Album', '![grande](grande.png)\n\n![dessin](dessin.svg)\n\n![loin](https://example.org/photo.png)'),
    { chemin: 'grande.png', taille: LIMITE_IMAGE + 1, raison: 'trop-gros' },
    { chemin: 'dessin.svg', taille: 120 },
    { chemin: 'oubliee.png', taille: 3, base64: 'AAAA' },
  ]
  const espace = espaceVide()
  const { plan } = importer(fichiers, espace)
  expect(note(espace, 'Album').body).not.toContain('<img')
  expect(plan.imagesAbsentes.map((i) => [i.chemin, i.raison])).toEqual([
    ['grande.png', 'plus de 3\xA0Mo'],
    ['dessin.svg', 'format d’image non pris en charge'],
    ['https://example.org/photo.png', 'image en ligne, non téléchargée'],
  ])
  expect(plan.ignores).toEqual([{ chemin: 'oubliee.png', raison: 'image qui n’appartient à aucune page' }])
})

// --- Ce qui n'est pas importé --------------------------------------------------------------------------------

test('un fichier non pris en charge est ignoré, avec la raison', () => {
  const { plan } = importer(EXPORT, espaceVide())
  expect(plan.ignores).toEqual([{ chemin: 'plan-du-potager.pdf', raison: 'format non pris en charge' }])
  expect(plan.compte.ignores).toBe(1)
})

test('fichiers cachés sautés, page trop lourde ou en double signalée', () => {
  const a = idNotion('a')
  const { plan } = importer(
    [
      page('Une', 'Texte.', a),
      { chemin: `copie/Une ${a}.md`, texte: '# Une\n\nTexte.\n' },
      { chemin: 'Énorme 0123456789abcdef0123456789abcdef.md', taille: 9e6, raison: 'trop-gros' },
      { chemin: '.DS_Store', taille: 10 },
      { chemin: '__MACOSX/._Une.md', texte: 'x' },
      { chemin: 'raccourci.md', taille: 0, raison: 'lien' },
    ],
    espaceVide(),
  )
  expect(plan.notes).toHaveLength(1)
  expect(plan.ignores).toEqual([
    { chemin: 'copie/Une ' + a + '.md', raison: 'page en double dans l’export' },
    { chemin: 'raccourci.md', raison: 'lien symbolique' },
    { chemin: 'Énorme 0123456789abcdef0123456789abcdef.md', raison: 'fichier trop lourd' },
  ])
})

// --- Réimport et notes déjà présentes ------------------------------------------------------------------------

test('le plan ne modifie pas l’espace ; rien n’est écrit avant appliquerPlan', () => {
  const espace = espaceVide()
  espace.notes.push(noteLyra('a', 'Recettes', '<p>Autre chose.</p>'))
  const avant = JSON.stringify(espace)
  planifier(EXPORT, espace)
  expect(JSON.stringify(espace)).toBe(avant)
})

test('deuxième import du même export : zéro note créée, zéro collection, rien à relier', () => {
  const espace = espaceVide()
  importer(EXPORT, espace)
  const avant = JSON.stringify(espace)
  const { plan, bilan } = importer(EXPORT, espace)
  expect(plan.notes).toEqual([])
  expect(plan.collections).toEqual([])
  expect(plan.liaisons).toEqual([])
  expect(plan.compte).toMatchObject({ aCreer: 0, dejaImportees: 20, reliees: 0, liensAmbigus: 0 })
  expect(bilan.creees).toBe(0)
  expect(JSON.stringify(espace)).toBe(avant)
})

test('appliquer deux fois le même plan ne crée rien de plus', () => {
  const espace = espaceVide()
  const plan = planifier(EXPORT, espace)
  appliquerPlan(espace, plan)
  expect(appliquerPlan(espace, plan)).toMatchObject({ creees: 0, collectionsCreees: 0 })
  expect(espace.notes).toHaveLength(20)
  expect(espace.folders).toHaveLength(2)
})

test('déjà dans Lyra (même titre et même texte, mise en forme ignorée) : la note est reliée, pas dupliquée', () => {
  const espace = espaceVide()
  // Telle qu'on l'aurait tapée à la main : autre mise en forme, autres espaces.
  const existante = noteLyra('a', 'recettes', '<h2>Les recettes de la maison,</h2><p>rangées   par <strong>envie</strong>.</p><p>[[Desserts]]</p>', { fav: true })
  espace.notes.push(existante)
  const { plan, bilan } = importer(EXPORT, espace)
  expect(plan.reliees.map((r) => r.titre)).toEqual(['Recettes'])
  expect(bilan).toMatchObject({ creees: 19, liees: 1 })
  expect(espace.notes.filter((n) => normal(n.title) === 'recettes')).toHaveLength(1)
  expect(existante).toMatchObject({ title: 'recettes', fav: true, edited: 5, source: { type: 'notion', id: idNotion('Recettes') } })
  expect(existante.body).toContain('<h2>Les recettes de la maison,</h2>')
  // Ses sous-pages, créées par l'import, la prennent pour mère.
  expect(note(espace, 'Desserts').parent).toBe(existante.id)
})
const normal = (t) => t.toLowerCase()

test('déjà dans Lyra depuis l’import de fichiers de la 1.0 (liens à plat, propriétés dans le texte) : reliée aussi', () => {
  const espace = espaceVide()
  const lien = noteLyra('a', 'Desserts', convertir('Tout ce qui finit un repas. La préférée : Tarte aux pommes.'))
  const ligne = noteLyra('b', 'Le Phare des brumes', convertir('Auteur: Maud Kervella\nStatut: Lu\nNote: 5\nCommentaire: Très beau, à relire\n\nUn gardien de phare recueille les lettres que la mer rapporte.'))
  espace.notes.push(lien, ligne)
  const { plan } = importer(EXPORT, espace)
  expect(plan.reliees.map((r) => r.titre).sort()).toEqual(['Desserts', 'Le Phare des brumes'])
  expect(plan.notes).toHaveLength(18)
  // Une sous-page créée par l'import prend pour mère la ligne déjà présente.
  expect(note(espace, 'Citations').parent).toBe(ligne.id)
  // Reliée : source et mère, rien d'autre. Ni le texte, ni la collection, ni les propriétés ne changent.
  expect(lien).toMatchObject({ source: { type: 'notion', id: idNotion('Recettes/Desserts') }, parent: note(espace, 'Recettes').id })
  expect(ligne.source.id).toBe(idNotion('Lectures/Le Phare des brumes'))
  expect(ligne.folder).toBe('')
  expect(ligne.props).toBeUndefined()
  expect(texte(ligne)).toContain('Auteur: Maud Kervella')
})

test('même titre mais texte différent : la page est importée à côté, rien n’est écrasé, le cas est signalé', () => {
  const espace = espaceVide()
  const modifiee = noteLyra('a', 'Recettes', '<p>Les recettes de la maison, revues et corrigées.</p>')
  espace.notes.push(modifiee)
  const { plan } = importer(EXPORT, espace)
  expect(plan.homonymes).toEqual([{ cle: expect.stringContaining('Recettes'), titre: 'Recettes', genre: 'page' }])
  expect(plan.compte).toMatchObject({ homonymes: 1, aCreer: 20, reliees: 0 })
  expect(espace.notes.filter((n) => n.title === 'Recettes')).toHaveLength(2)
  expect(modifiee).toEqual(noteLyra('a', 'Recettes', '<p>Les recettes de la maison, revues et corrigées.</p>'))
})

test('deux pages de même titre et de même texte pour une seule note de Lyra : une reliée, une créée', () => {
  const a = idNotion('a'), b = idNotion('b')
  const espace = espaceVide()
  espace.notes.push(noteLyra('a', 'Untitled', '<p></p>'))
  const fichiers = [{ chemin: `Untitled ${a}.md`, texte: '# Untitled\n' }, { chemin: `Untitled ${b}.md`, texte: '# Untitled\n' }]
  expect(importer(fichiers, espace).bilan).toMatchObject({ creees: 1, liees: 1 })
  expect(espace.notes.map((n) => n.source.id).sort()).toEqual([a, b].sort())
  expect(importer(fichiers, espace).bilan).toMatchObject({ creees: 0, liees: 0 })
})

test('la note correspondante est dans la corbeille : importée à neuf, celle de la corbeille intacte, et décochable', () => {
  const espace = espaceVide()
  const jetee = noteLyra('a', 'Soupes', '<p>Potimarron et châtaignes, poireaux et pommes de terre.</p>', { deleted: true })
  espace.notes.push(jetee)
  const copie = JSON.stringify(jetee)

  const plan = planifier(EXPORT, espace)
  expect(plan.corbeille).toEqual([{ cle: expect.stringContaining('Recettes/Soupes'), titre: 'Soupes', genre: 'page', exclue: false }])
  expect(plan.compte).toMatchObject({ enCorbeille: 1, exclues: 0, aCreer: 20, homonymes: 0 })

  const sans = planifier(EXPORT, espace, { exclure: new Set([plan.corbeille[0].cle]) })
  expect(sans.compte).toMatchObject({ enCorbeille: 1, exclues: 1, aCreer: 19 })
  expect(sans.corbeille[0].exclue).toBe(true)
  expect(sans.notes.some((n) => n.source.id === idNotion('Recettes/Soupes'))).toBe(false)
  // Il ne reste qu'une note « Soupes » : le lien n'est plus ambigu.
  expect(sans.compte.liensAmbigus).toBe(0)

  appliquerPlan(espace, plan)
  expect(JSON.stringify(jetee)).toBe(copie)
  expect(espace.notes.filter((n) => n.title === 'Soupes' && !n.deleted)).toHaveLength(2)
})

test('une note importée puis jetée : la page est proposée à nouveau, et décochable', () => {
  const espace = espaceVide()
  importer(EXPORT, espace)
  note(espace, 'Brouillon').deleted = true
  const plan = planifier(EXPORT, espace)
  expect(plan.compte).toMatchObject({ aCreer: 1, enCorbeille: 1, dejaImportees: 19 })
  expect(plan.corbeille.map((c) => c.titre)).toEqual(['Brouillon'])
  expect(planifier(EXPORT, espace, { exclure: new Set([plan.corbeille[0].cle]) }).notes).toEqual([])
})

test('une note verrouillée déjà importée est reconnue à sa source, sans connaître son code', () => {
  const a = idNotion('a')
  const espace = espaceVide()
  espace.notes.push({ id: 'd'.repeat(24), edited: 1, chat: false, salt: 's', iv: 'i', box: 'b', source: { type: 'notion', id: a } })
  const { plan } = importer([page('Secret', 'Texte.', a)], espace)
  expect(plan.compte).toMatchObject({ aCreer: 0, dejaImportees: 1 })
})

test('une page sans identifiant Notion est importée ; au second passage elle est reconnue à son titre et à son texte', () => {
  const espace = espaceVide()
  const fichiers = [{ chemin: 'Liste de courses.md', texte: 'Pain, lait, œufs.\n' }]
  expect(importer(fichiers, espace).bilan.creees).toBe(1)
  expect(espace.notes[0]).toMatchObject({ title: 'Liste de courses' })
  expect(espace.notes[0].source).toBeUndefined()
  expect(importer(fichiers, espace).bilan).toMatchObject({ creees: 0, reliees: 1 })
  expect(espace.notes).toHaveLength(1)
})

// --- Outil en ligne de commande ------------------------------------------------------------------------------

test('l’outil en ligne de commande ne rend que des nombres', () => {
  const nombres = compter(DOSSIER)
  expect(nombres).toMatchObject({ pages: 18, tableaux: 2, 'fichiers CSV': 3, 'sous-pages': 7, 'liens internes': 7, 'liens ambigus': 1, ignorés: 1 })
  for (const valeur of Object.values(nombres)) expect(Number.isInteger(valeur)).toBe(true)
})

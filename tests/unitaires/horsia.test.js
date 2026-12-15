// @vitest-environment jsdom
// « Hors IA » : une note en clair dans Lyra, chiffrée avec la clé d'appareil dans tout ce qui va sur le disque.
import { test, expect, beforeAll } from 'vitest'

let estHorsIA, chiffrerPourDisque, dechiffrerDepuisDisque, chiffrerSauvegarde, cleDepuisBase64
let lireEspace, verrouiller, deverrouiller, lots, creerSelection, appliquerDepot, lyraLire

beforeAll(async () => {
  document.body.innerHTML = '<aside></aside><main></main><div id="overlay"></div><div id="toast"></div><div id="error"></div>'
  ;({ estHorsIA, chiffrerPourDisque, dechiffrerDepuisDisque, chiffrerSauvegarde, cleDepuisBase64 } = await import('../../interface/src/horsia.js'))
  ;({ lireEspace } = await import('../../interface/src/donnees/format.js'))
  ;({ verrouiller, deverrouiller } = await import('../../interface/src/chiffrement.js'))
  lots = await import('../../interface/src/donnees/lots.js')
  ;({ creerSelection } = await import('../../interface/src/selection.js'))
  ;({ appliquerDepot } = await import('../../interface/src/ia/depot.js'))
  lyraLire = await import('../../outils/lyra-lire.mjs')
})

const ID = n => String(n).padStart(24, '0')
const CLE = Uint8Array.from({ length: 32 }, (_, i) => i * 7 + 1)
const AUTRE_CLE = Uint8Array.from({ length: 32 }, (_, i) => 255 - i)
const PREFS = { name: 'Essai' }

// Jeu synthétique : une note Hors IA, une note ordinaire, une collection Hors IA et une note dedans.
const COLLECTION_SECRETE = ID(10), COLLECTION_LIBRE = ID(11)
const secrete = () => ({
  id: ID(1), title: 'Girafe turquoise', tags: ['hippocampe', 'zèbre'], body: '<p>Le perroquet danse la valse.</p>', folder: COLLECTION_LIBRE,
  edited: 1700000000000, fav: true, props: { Statut: 'ornithorynque', Budget: 4321 }, noai: true,
  space: 'ia', project: 'p1', author: 'moi', kind: 'note', parent: ID(2), source: { type: 'notion', id: 'n1' }, seen: true,
})
const ordinaire = () => ({ id: ID(2), title: 'Liste de courses', tags: ['maison'], body: '<p>Pain, lait.</p>', folder: '', edited: 1700000000001 })
const rangee = () => ({ id: ID(3), title: 'Koala violet', tags: ['tapir'], body: '<p>Le lama joue du banjo.</p>', folder: COLLECTION_SECRETE, edited: 1700000000002 })
const espace = (...notes) => ({
  version: 2, projects: [], prefs: PREFS,
  folders: [{ id: COLLECTION_SECRETE, name: 'Coffre', color: '#123abc', noai: true }, { id: COLLECTION_LIBRE, name: 'Idées', color: '#abc123' }],
  notes,
})
const MOTS_SECRETS = ['Girafe', 'turquoise', 'hippocampe', 'zèbre', 'perroquet', 'valse', 'ornithorynque', '4321', 'Koala', 'tapir', 'lama', 'banjo']
const sansTrace = (texte, mots = MOTS_SECRETS) => { for (const mot of mots) expect(texte).not.toContain(mot) }

test('estHorsIA : la note elle-même, ou sa collection', () => {
  const e = espace(secrete(), ordinaire(), rangee())
  expect(estHorsIA(e.notes[0], e)).toBe(true)
  expect(estHorsIA(e.notes[1], e)).toBe(false)
  expect(estHorsIA(e.notes[2], e)).toBe(true)
  expect(estHorsIA({ ...ordinaire(), folder: ID(99) }, e)).toBe(false) // collection disparue
  expect(estHorsIA(chiffrerPourDisque(e, CLE).notes[2], e)).toBe(true) // forme chiffrée : toujours Hors IA
})

test('aller-retour exact : ce qui sort du disque est ce qui y est entré', () => {
  const e = espace(secrete(), ordinaire(), rangee())
  const disque = JSON.parse(JSON.stringify(chiffrerPourDisque(e, CLE)))
  expect(dechiffrerDepuisDisque(disque, CLE)).toEqual(e)
  expect(e).toEqual(espace(secrete(), ordinaire(), rangee())) // l'espace en mémoire n'est pas modifié
})

test('sur le disque : forme chiffrée, champs en clair conservés, aucune trace lisible', () => {
  const texte = JSON.stringify(chiffrerPourDisque(espace(secrete(), ordinaire(), rangee()), CLE))
  sansTrace(texte)
  const [n, autre] = JSON.parse(texte).notes
  expect(Object.keys(n).sort()).toEqual(['author', 'body', 'boxa', 'chat', 'edited', 'id', 'iv', 'kind', 'noai', 'parent', 'project', 'seen', 'source', 'space', 'tags', 'title'])
  expect([n.title, n.body, n.tags]).toEqual(['', '', []]) // champs vides, pour les interfaces d'avant « Hors IA »
  expect(n).toMatchObject({ id: ID(1), edited: 1700000000000, chat: false, noai: true, space: 'ia', project: 'p1', author: 'moi', kind: 'note',
                            parent: ID(2), source: { type: 'notion', id: 'n1' }, seen: true })
  expect(n.box).toBeUndefined() // `box` désigne une note verrouillée par code : jamais confondue avec `boxa`
  expect(autre).toEqual(ordinaire()) // une note ordinaire n'est pas touchée
})

test('une conversation Hors IA ne laisse pas lire ses messages', () => {
  const fil = { id: ID(4), title: 'Fil du pingouin', chat: true, msgs: [{ text: 'Le narval chuchote', time: 5 }], tags: [], body: '', folder: '', edited: 9, noai: true }
  const e = espace(fil)
  const texte = JSON.stringify(chiffrerPourDisque(e, CLE))
  sansTrace(texte, ['pingouin', 'narval', 'chuchote'])
  expect(JSON.parse(texte).notes[0].chat).toBe(true)
  expect(dechiffrerDepuisDisque(JSON.parse(texte), CLE)).toEqual(e)
})

test('collection Hors IA : ses notes présentes et futures sont chiffrées, sans que la note porte elle-même la marque', () => {
  const e = espace(ordinaire(), rangee())
  e.notes.unshift({ id: ID(5), title: 'Note du futur axolotl', tags: [], body: '', folder: COLLECTION_SECRETE, edited: 3 })
  const disque = JSON.parse(JSON.stringify(chiffrerPourDisque(e, CLE)))
  sansTrace(JSON.stringify(disque), ['axolotl', 'Koala', 'banjo'])
  expect(disque.notes.map(n => !!n.boxa)).toEqual([true, false, true])
  expect(disque.notes[0].noai).toBe(true)
  const relu = dechiffrerDepuisDisque(disque, CLE)
  expect(relu).toEqual(e)
  expect('noai' in relu.notes[0]).toBe(false) // retirer la collection de « Hors IA » suffit donc à libérer ses notes
  // La collection n'est plus Hors IA : à l'écriture suivante, ses notes reviennent en clair.
  delete relu.folders[0].noai
  expect(chiffrerPourDisque(relu, CLE).notes).toEqual(e.notes)
})

test('une note chiffrée dont la collection n’est plus Hors IA, ou a disparu, reste protégée : elle prend la marque', () => {
  const disque = JSON.parse(JSON.stringify(chiffrerPourDisque(espace(rangee(), ordinaire()), CLE)))
  // Pendant que la clé manquait, la collection a perdu sa marque (ou a été retirée) : rien n'a pu être déchiffré.
  const sansMarque = structuredClone(disque); delete sansMarque.folders[0].noai
  const sansCollection = structuredClone(disque); sansCollection.folders.shift()
  for (const cas of [sansMarque, sansCollection]) {
    const relu = dechiffrerDepuisDisque(cas, CLE)
    expect(relu.notes[0]).toEqual({ ...rangee(), noai: true })
    // À l'écriture suivante elle repart donc chiffrée, jamais en clair sans que quelqu'un l'ait décidé.
    sansTrace(JSON.stringify(chiffrerPourDisque(relu, CLE)), ['Koala', 'banjo'])
  }
})

test('retirer « Hors IA » redéchiffre la note à l’écriture suivante', () => {
  const relu = dechiffrerDepuisDisque(JSON.parse(JSON.stringify(chiffrerPourDisque(espace(secrete()), CLE))), CLE)
  delete relu.notes[0].noai
  const texte = JSON.stringify(chiffrerPourDisque(relu, CLE))
  expect(texte).toContain('Girafe turquoise')
  expect(JSON.parse(texte).notes[0].boxa).toBeUndefined()
  expect(JSON.parse(texte).notes[0].noai).toBeUndefined()
})

test('note verrouillée par code et Hors IA : le code est à l’intérieur, il s’ajoute par-dessus', async () => {
  const claire = secrete()
  const verrouillee = await verrouiller(claire, '1234')
  expect(verrouillee.noai).toBe(true) // champ en clair de la forme verrouillée : Lyra sait qu'elle est Hors IA sans le code
  const disque = JSON.parse(JSON.stringify(chiffrerPourDisque(espace(verrouillee), CLE)))
  const n = disque.notes[0]
  expect(n.boxa).toBeTruthy()
  expect(n.box).toBeUndefined()
  expect(n.salt).toBeUndefined()
  expect(JSON.stringify(disque)).not.toContain(verrouillee.box)
  expect(lireEspace(JSON.stringify(disque)).notes[0].boxa).toBe(n.boxa)
  const relu = dechiffrerDepuisDisque(disque, CLE).notes[0]
  expect(relu).toEqual(verrouillee)
  expect(await deverrouiller(relu, '1234')).toEqual(claire)
})

test('clé absente : les notes chiffrées restent telles quelles, à la lecture comme à la réécriture', () => {
  const disque = JSON.parse(JSON.stringify(chiffrerPourDisque(espace(secrete(), ordinaire(), rangee()), CLE)))
  const sansCle = dechiffrerDepuisDisque(structuredClone(disque), null)
  expect(sansCle).toEqual(disque)
  sansCle.notes[1].title = 'Liste de courses modifiée' // le reste de l'espace continue de vivre
  const reecrit = JSON.parse(JSON.stringify(chiffrerPourDisque(sansCle, null)))
  expect(reecrit.notes[0]).toEqual(disque.notes[0])
  expect(reecrit.notes[2]).toEqual(disque.notes[2])
  expect(reecrit.notes[1].title).toBe('Liste de courses modifiée')
  // La clé revient : rien n'a été perdu.
  expect(dechiffrerDepuisDisque(reecrit, CLE).notes[0]).toEqual(secrete())
})

test('mauvaise clé : la note reste chiffrée au lieu d’être perdue, les autres s’ouvrent', () => {
  const e = espace(secrete(), ordinaire())
  const disque = JSON.parse(JSON.stringify(chiffrerPourDisque(e, CLE)))
  const relu = dechiffrerDepuisDisque(structuredClone(disque), AUTRE_CLE)
  expect(relu.notes).toEqual(disque.notes)
  // Réécrit avec l'autre clé : la note illisible n'est pas touchée.
  expect(chiffrerPourDisque(relu, AUTRE_CLE).notes[0]).toEqual(disque.notes[0])
})

test('une forme chiffrée abîmée ne bloque pas l’ouverture', () => {
  const disque = JSON.parse(JSON.stringify(chiffrerPourDisque(espace(secrete(), rangee()), CLE)))
  disque.notes[0].boxa = disque.notes[0].boxa.slice(0, 40)
  disque.notes[0].iv = '***'
  const relu = dechiffrerDepuisDisque(disque, CLE)
  expect(relu.notes[0]).toEqual(disque.notes[0])
  expect(relu.notes[1]).toEqual(rangee())
})

test('une note inchangée est réécrite à l’identique, une note modifiée est rechiffrée', () => {
  const e = espace(secrete(), rangee())
  const premier = JSON.stringify(chiffrerPourDisque(e, CLE))
  expect(JSON.stringify(chiffrerPourDisque(e, CLE))).toBe(premier)
  // Après relecture du disque aussi : le fichier ne bouge pas tant que la note ne change pas.
  const relu = dechiffrerDepuisDisque(JSON.parse(premier), CLE)
  expect(JSON.stringify(chiffrerPourDisque(relu, CLE))).toBe(premier)
  relu.notes[0].body = '<p>Le perroquet danse le tango.</p>'
  const second = JSON.parse(JSON.stringify(chiffrerPourDisque(relu, CLE)))
  expect(second.notes[0].boxa).not.toBe(JSON.parse(premier).notes[0].boxa)
  expect(second.notes[0].iv).not.toBe(JSON.parse(premier).notes[0].iv) // jamais deux textes différents sous le même vecteur
  expect(second.notes[1]).toEqual(JSON.parse(premier).notes[1])
  sansTrace(JSON.stringify(second), ['tango'])
})

test('un champ en clair modifié sur le disque pendant que la note est chiffrée est repris à la lecture', () => {
  const disque = JSON.parse(JSON.stringify(chiffrerPourDisque(espace(secrete()), CLE)))
  disque.notes[0].project = 'p2'
  disque.notes[0].seen = false
  expect(dechiffrerDepuisDisque(disque, CLE).notes[0]).toEqual({ ...secrete(), project: 'p2', seen: false })
})

test('un champ en clair inconnu posé sur la forme chiffrée survit à ouvrir → modifier → réécrire', () => {
  // Une version plus récente de Lyra a ajouté un champ en clair à côté du chiffré : il doit ressortir tel quel.
  const disque = JSON.parse(JSON.stringify(chiffrerPourDisque(espace(secrete()), CLE)))
  disque.notes[0].champFutur = { a: 1 }
  const relu = dechiffrerDepuisDisque(lireEspace(JSON.stringify(disque)), CLE)
  expect(relu.notes[0].champFutur).toEqual({ a: 1 })
  relu.notes[0].title = 'Girafe turquoise, suite'
  const reecrit = JSON.parse(JSON.stringify(chiffrerPourDisque(relu, CLE))).notes[0]
  expect(reecrit.champFutur).toEqual({ a: 1 })
  expect(reecrit.space).toBe('ia')
  expect(dechiffrerDepuisDisque({ ...relu, notes: [reecrit] }, CLE).notes[0].title).toBe('Girafe turquoise, suite')
  sansTrace(JSON.stringify(reecrit))
})

// Sans la clé, une note Hors IA reste chiffrée en mémoire : aucune action, même groupée, ne doit la toucher.
test('actions groupées : une note Hors IA indisponible n’est ni modifiée, ni dupliquée, ni déplacée, ni jetée', () => {
  const e = dechiffrerDepuisDisque(JSON.parse(JSON.stringify(chiffrerPourDisque(espace(secrete(), ordinaire()), CLE))), null)
  const scellee = structuredClone(e.notes[0])
  const ids = [ID(1), ID(2)]
  expect(lots.etiqueter(e, ids, ['x'])).toEqual({ modifiees: [ID(2)], ignorees: [ID(1)] })
  expect(lots.basculerFavori(e, ids)).toMatchObject({ modifiees: [ID(2)], ignorees: [ID(1)] })
  expect(lots.dupliquer(e, [ID(1)], { nouvelId: () => ID(50) })).toEqual([])
  const selection = creerSelection()
  expect(selection.deplacer(e, ids, COLLECTION_LIBRE)).toEqual({ deplacees: [ID(2)], ignorees: [ID(1)] })
  expect(selection.corbeille(e, ids)).toEqual([ID(2)])
  expect(lots.purger(e, ids)).toEqual([ID(2)])
  expect(e.notes).toEqual([scellee])
  // Rien ne lui a été ajouté : réécrite, elle est identique à ce qu'elle était.
  expect(chiffrerPourDisque(e, null).notes[0]).toEqual(scellee)
})

// Espace IA : ce que Claude dépose et ce que Claude lit.
test('la boîte de dépôt ne modifie jamais une note Hors IA : par sa marque, par sa collection, ou restée chiffrée', () => {
  const versHtml = (md) => md.split('\n').filter(Boolean).map((l) => '<p>' + l + '</p>').join('')
  const depot = (corps) => '---\nid: atlas-cr-1\nprojet: Atlas\ntype: compte-rendu\ntitre: Compte-rendu\n---\n' + corps + '\n'
  const deposer = (e, corps) => appliquerDepot(e, depot(corps), { versHtml, maintenant: 5, nouvelId: () => ID(70 + e.notes.length + e.projects.length) })
  const depart = () => {
    const e = espace(ordinaire())
    expect(deposer(e, 'Version 1.').issue).toBe('traite')
    return e
  }
  // Rangée par l'utilisateur dans une collection Hors IA : la note ne porte pas la marque elle-même.
  const parCollection = depart()
  parCollection.notes.find((n) => n.source).folder = COLLECTION_SECRETE
  // Marquée Hors IA puis écrite sur le disque, et relue sans la clé : elle est restée chiffrée.
  const sansCle = depart()
  sansCle.notes.find((n) => n.source).noai = true
  const chiffre = dechiffrerDepuisDisque(JSON.parse(JSON.stringify(chiffrerPourDisque(sansCle, CLE))), null)
  expect(chiffre.notes.find((n) => n.source).boxa).toBeTruthy()
  for (const e of [parCollection, chiffre]) {
    const avant = structuredClone(e.notes)
    const r = deposer(e, 'Version 2.')
    expect(r.issue).toBe('refuse')
    expect(r.raison).toMatch(/Hors IA/)
    expect(e.notes).toEqual(avant)
  }
})

test('l’outil de lecture de Claude ne rend rien d’une note Hors IA telle qu’elle est sur le disque', () => {
  const texte = JSON.stringify(chiffrerPourDisque(espace(secrete(), ordinaire(), rangee()), CLE))
  const e = lyraLire.ouvrir(texte)
  expect(e.notes.map((n) => lyraLire.estInterdite(e, n))).toEqual([true, false, true])
  // Même si la marque en clair avait disparu, la forme chiffrée suffit à l'interdire.
  expect(lyraLire.estInterdite({ ...e, folders: [] }, { ...e.notes[2], noai: undefined })).toBe(true)
  const liste = lyraLire.notes(e)
  expect(liste.notes.map((n) => n.titre)).toEqual(['Liste de courses'])
  expect(liste.ignorees).toBe(2)
  for (const mot of ['Girafe', 'perroquet', 'Koala', 'lama']) expect(lyraLire.chercher(e, mot).notes).toEqual([])
  expect(lyraLire.lire(e, ID(1)).erreur).toMatch(/Hors IA/)
  sansTrace(JSON.stringify([liste, lyraLire.projets(e), lyraLire.lire(e, ID(1)), lyraLire.lire(e, ID(3))]))
})

test('clé d’appareil : 32 octets en base64, sinon pas de clé', () => {
  expect(cleDepuisBase64(btoa(String.fromCharCode(...CLE)))).toEqual(CLE)
  expect(cleDepuisBase64('ok')).toBe(null) // réponse du pont hors de l'app
  expect(cleDepuisBase64('')).toBe(null)
  expect(cleDepuisBase64(undefined)).toBe(null)
  expect(cleDepuisBase64(btoa('trop court'))).toBe(null)
})

test('lireEspace accepte un fichier contenant des notes `boxa` et les conserve telles quelles', () => {
  const disque = JSON.parse(JSON.stringify(chiffrerPourDisque(espace(secrete(), ordinaire(), rangee()), CLE)))
  const lu = lireEspace(JSON.stringify(disque))
  expect(lu.notes).toEqual(disque.notes)
  expect(JSON.parse(JSON.stringify(lu)).notes[0]).toEqual(disque.notes[0])
})

test('une note `boxa` dont le chiffré n’est pas du texte est mise de côté telle quelle : elle ne bloque plus l’ouverture', () => {
  const disque = JSON.parse(JSON.stringify(chiffrerPourDisque(espace(secrete()), CLE)))
  const avec = ajout => JSON.stringify({ ...disque, notes: [{ ...disque.notes[0], ...ajout }] })
  for (const ajout of [{ iv: 12 }, { boxa: { a: 1 } }]) {
    const lu = lireEspace(avec(ajout))
    expect(lu.notes).toEqual([])
    expect(lu.aRevoir.map(r => [r.sorte, r.trouve])).toEqual([['ecartee', { ...disque.notes[0], ...ajout }]])
  }
})

test('un champ posé par erreur à côté du chiffré ne bloque pas l’ouverture et n’écrase jamais le contenu', () => {
  // Un autre programme (ou une action mal gardée) a écrit un titre et des étiquettes sur la forme chiffrée.
  const disque = JSON.parse(JSON.stringify(chiffrerPourDisque(espace(secrete(), ordinaire()), CLE)))
  Object.assign(disque.notes[0], { title: 'Titre posé de l’extérieur', tags: ['intrus'], folder: 'ailleurs', deleted: true })
  const lu = lireEspace(JSON.stringify(disque))
  expect(lu.notes.length).toBe(2)
  // Sans clé, elle est réécrite telle quelle.
  expect(chiffrerPourDisque(lu, null).notes[0]).toEqual(disque.notes[0])
  // Avec la clé, c'est le contenu chiffré qui fait foi ; la forme réécrite est de nouveau propre.
  const relu = dechiffrerDepuisDisque(lu, CLE)
  expect(relu.notes[0]).toEqual(secrete())
  const reecrit = JSON.parse(JSON.stringify(chiffrerPourDisque(relu, CLE))).notes[0]
  expect(reecrit.title).toBe('') // le champ posé à côté n'est pas repris : la forme chiffrée ne porte que des champs vides
  expect(reecrit.tags).toEqual([])
  expect(reecrit.deleted).toBeUndefined()
})

// Sauvegardes : quand une note passe Hors IA, ses anciennes copies sont chiffrées elles aussi.
test('sauvegarde : la note devenue Hors IA y est chiffrée, avec son contenu de l’époque', () => {
  const ancienne = { ...secrete(), title: 'Girafe turquoise, premier jet', body: '<p>Le perroquet hésite.</p>' }
  delete ancienne.noai // à l'époque de la sauvegarde, elle n'était pas Hors IA
  const sauvegarde = { ...espace(ancienne, ordinaire()), futur: { a: 1 } }
  sauvegarde.folders = [{ id: COLLECTION_LIBRE, name: 'Idées', color: '#abc123' }]
  const r = chiffrerSauvegarde(JSON.stringify(sauvegarde), espace(secrete(), ordinaire()), CLE)
  expect(r.notes).toBe(1)
  sansTrace(r.texte)
  const reecrite = JSON.parse(r.texte)
  expect(reecrite.notes[1]).toEqual(ordinaire())
  expect(reecrite.futur).toEqual({ a: 1 })
  expect(reecrite.folders).toEqual(sauvegarde.folders)
  expect(reecrite.notes[0]).toMatchObject({ id: ID(1), noai: true, space: 'ia', project: 'p1' })
  // Restaurée dans Lyra, la sauvegarde rend la note telle qu'elle était, et Hors IA.
  expect(dechiffrerDepuisDisque(lireEspace(r.texte), CLE).notes[0]).toEqual({ ...ancienne, noai: true })
})

test('sauvegarde : rien à faire → rien à réécrire', () => {
  const actuel = espace(secrete(), ordinaire())
  expect(chiffrerSauvegarde(JSON.stringify(espace(ordinaire())), actuel, CLE)).toBe(null)
  const dejaChiffree = JSON.stringify(chiffrerPourDisque(actuel, CLE))
  expect(chiffrerSauvegarde(dejaChiffree, actuel, CLE)).toBe(null)
})

test('sauvegarde : les notes d’une collection devenue Hors IA sont chiffrées, même celles qui n’existent plus', () => {
  const disparue = { id: ID(7), title: 'Ancienne note du wombat', tags: [], body: '', folder: COLLECTION_SECRETE, edited: 1, deleted: true }
  const sauvegarde = espace(rangee(), disparue, ordinaire())
  sauvegarde.folders.forEach(f => delete f.noai) // la collection n'était pas encore Hors IA
  const r = chiffrerSauvegarde(JSON.stringify(sauvegarde), espace(rangee(), ordinaire()), CLE)
  expect(r.notes).toBe(2)
  sansTrace(r.texte, ['Koala', 'banjo', 'wombat'])
  expect(JSON.parse(r.texte).notes[2]).toEqual(ordinaire())
})

test('sauvegarde : une note verrouillée par code devenue Hors IA est chiffrée par-dessus', async () => {
  const verrouillee = await verrouiller(secrete(), '1234')
  const ancienne = { ...verrouillee }
  delete ancienne.noai
  const r = chiffrerSauvegarde(JSON.stringify(espace(ancienne)), espace(verrouillee), CLE)
  expect(r.notes).toBe(1)
  expect(r.texte).not.toContain(verrouillee.box)
  const rendue = dechiffrerDepuisDisque(JSON.parse(r.texte), CLE).notes[0]
  expect(rendue).toEqual({ ...ancienne, noai: true })
  expect(await deverrouiller(rendue, '1234')).toEqual(secrete())
})

test('sauvegarde : un fichier qui n’est pas un espace est signalé, jamais réécrit', () => {
  expect(() => chiffrerSauvegarde('pas du json', espace(secrete()), CLE)).toThrow()
  expect(() => chiffrerSauvegarde('{"notes":"non"}', espace(secrete()), CLE)).toThrow()
})

test('sauvegarde : sans clé, on ne touche à rien', () => {
  const ancienne = secrete(); delete ancienne.noai
  expect(() => chiffrerSauvegarde(JSON.stringify(espace(ancienne)), espace(secrete()), null)).toThrow()
})

// --- Relecture des étapes 2 à 5 : une note Hors IA par sa collection ne doit pas redevenir lisible en changeant de place ---
import { conserverProtection } from '../../interface/src/horsia.js'

const espaceProtege = () => ({
  version: 2, prefs: {}, projects: [],
  folders: [{ id: 'c1', name: 'Privé', color: '#ab8aff', noai: true }, { id: 'c2', name: 'Autre', color: '#5ec8ff' }],
  notes: [{ id: 'a'.repeat(24), title: 'Secret bien gardé', tags: [], body: '<p>texte confidentiel</p>', folder: 'c1', edited: 1 }],
})
const cleEssai = Uint8Array.from({ length: 32 }, (_, i) => i + 1)

test('sortir une note d’une collection Hors IA ne la rend pas lisible : elle prend la marque elle-même', () => {
  const espace = espaceProtege()
  let protegees = conserverProtection(espace, new Set())
  expect([...protegees]).toEqual(['a'.repeat(24)])
  espace.notes[0].folder = 'c2' // déplacement, glisser, action groupée, sous-page qui suit sa mère…
  protegees = conserverProtection(espace, protegees)
  expect(espace.notes[0].noai).toBe(true)
  const disque = JSON.stringify(chiffrerPourDisque(espace, cleEssai))
  expect(disque).not.toContain('Secret bien gardé')
  expect(disque).not.toContain('confidentiel')
})

test('déplacée vers un projet (plus aucune collection), la note reste protégée', () => {
  const espace = espaceProtege()
  const protegees = conserverProtection(espace, new Set())
  Object.assign(espace.notes[0], { folder: '', space: 'ia', project: 'p1' })
  conserverProtection(espace, protegees)
  expect(espace.notes[0].noai).toBe(true)
})

test('une note libérée explicitement (marque retirée par l’utilisateur) n’est pas re-marquée', () => {
  const espace = espaceProtege()
  const protegees = conserverProtection(espace, new Set())
  delete espace.folders[0].noai
  protegees.delete('a'.repeat(24)) // ce que fait « liberer » quand l'utilisateur retire Hors IA
  conserverProtection(espace, protegees)
  expect(espace.notes[0].noai).toBeUndefined()
})

test('une note jamais protégée n’est pas touchée', () => {
  const espace = espaceProtege()
  espace.notes[0].folder = 'c2'
  conserverProtection(espace, conserverProtection(espace, new Set()))
  expect(espace.notes[0].noai).toBeUndefined()
})

test('la forme chiffrée garde un titre, un texte et des étiquettes vides : une interface plus ancienne peut ouvrir l’espace', () => {
  const espace = espaceProtege()
  const disque = chiffrerPourDisque(espace, cleEssai)
  const scellee = disque.notes[0]
  expect(scellee.boxa).toBeTruthy()
  // Ce qu'exigeait le lecteur d'avant « Hors IA » pour toute note sans `box`.
  expect(scellee.title).toBe('')
  expect(scellee.body).toBe('')
  expect(scellee.tags).toEqual([])
  // Ces champs vides ne remplacent jamais le vrai contenu à la lecture.
  const relu = dechiffrerDepuisDisque(JSON.parse(JSON.stringify(disque)), cleEssai).notes[0]
  expect(relu.title).toBe('Secret bien gardé')
  expect(relu.body).toBe('<p>texte confidentiel</p>')
  // Même si une ancienne interface a écrit par-dessus les champs vides, le chiffré fait foi.
  const abime = JSON.parse(JSON.stringify(disque)); Object.assign(abime.notes[0], { title: 'Sans titre', body: '<p></p>', tags: ['x'] })
  expect(dechiffrerDepuisDisque(abime, cleEssai).notes[0].title).toBe('Secret bien gardé')
})

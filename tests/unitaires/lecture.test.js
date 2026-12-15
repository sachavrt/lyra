// @vitest-environment jsdom
// Lecture tolérante de l'espace (donnees/format.js) : ce qui est réparable est réparé, ce qui ne l'est pas est mis
// de côté dans `aRevoir`, rien n'est jeté. Seul un fichier qui n'est pas un espace du tout est refusé.
import { test, expect, beforeAll } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

let lireEspace, lireEspaceAvecBilan, EspaceIllisible, REGLAGES_DEFAUT
beforeAll(async () => {
  document.body.innerHTML = '<aside></aside><main></main><div id="overlay"></div><div id="toast"></div><div id="error"></div>'
  ;({ lireEspace, lireEspaceAvecBilan, EspaceIllisible } = await import('../../interface/src/donnees/format.js'))
  ;({ REGLAGES_DEFAUT } = await import('../../interface/src/donnees/exemples.js'))
})

const ID = (n) => n.toString(16).padStart(24, '0')
const MAINTENANT = 1_800_000_000_000
const note = (n, ajout = {}) => ({ id: ID(n), title: 'Note ' + n, body: '<p>texte ' + n + '</p>', tags: ['a'], folder: '', edited: 1000 + n, ...ajout })
const espace = (notes, ajout = {}) => ({ version: 2, folders: [{ id: ID(0xf1), name: 'Carnet', color: '#ab8aff' }], projects: [], prefs: { ...REGLAGES_DEFAUT, lang: 'fr', rotation23: true }, notes, ...ajout })
const lire = (e) => lireEspaceAvecBilan(JSON.stringify(e), { maintenant: MAINTENANT })
const exemples = () => fs.readFileSync(path.resolve(__dirname, '../../tests/jeux/espace-exemples.json'), 'utf8')

// --- Un espace sain ne change pas ---

test('un espace sain se lit sans rien réparer, sans champ `aRevoir`, et se réécrit au caractère près', () => {
  const sain = espace([note(1), note(2, { chat: true, msgs: [{ text: 'bonjour', time: 5 }] })])
  const { espace: lu, bilan } = lire(sain)
  expect(bilan).toMatchObject({ ecartees: 0, reparees: 0, version: 2 })
  expect('aRevoir' in lu).toBe(false)
  expect(JSON.stringify(lu)).toBe(JSON.stringify(sain))
  // Le jeu d'exemples (format 1) : une première lecture le met au format courant, les suivantes ne changent plus rien.
  const premiere = JSON.stringify(lireEspace(exemples()))
  expect(JSON.stringify(lireEspace(premiere))).toBe(premiere)
  expect(premiere).not.toContain('aRevoir')
  expect(lireEspaceAvecBilan(exemples()).bilan).toMatchObject({ ecartees: 0, reparees: 0, version: 1 })
  expect(JSON.parse(premiere).notes.length).toBe(35)
})

test('les champs inconnus survivent, y compris sur une note réparée et dans `aRevoir`', () => {
  const lu = lire(espace([note(1, { edited: 'hier', futur: { a: 1 } })], { ailleurs: [1, 2], aRevoir: [{ sorte: 'ecartee', trouve: 'ancienne' }] })).espace
  expect(lu.ailleurs).toEqual([1, 2])
  expect(lu.notes[0].futur).toEqual({ a: 1 })
  expect(lu.aRevoir[0]).toEqual({ sorte: 'ecartee', trouve: 'ancienne' })
})

// --- Réparations ---

test('`edited` absent ou non numérique : la date de création si elle existe, sinon l’instant présent', () => {
  const { espace: lu, bilan } = lire(espace([note(1, { edited: undefined, created: 4242 }), note(2, { edited: null }), note(3, { edited: 'mardi' }), note(4, { edited: NaN })]))
  expect(lu.notes.map((n) => n.edited)).toEqual([4242, MAINTENANT, MAINTENANT, MAINTENANT])
  expect(lu.notes.map((n) => n.title)).toEqual(['Note 1', 'Note 2', 'Note 3', 'Note 4'])
  expect(bilan.reparees).toBe(4)
  expect(bilan.ecartees).toBe(0)
  // Une date illisible mais présente (« mardi ») est une information : la note d'origine est gardée à côté.
  expect(lu.aRevoir.map((r) => [r.sorte, r.trouve.id, r.trouve.edited])).toEqual([['reparee', ID(3), 'mardi']])
})

test('titre, texte et étiquettes : un nombre devient du texte, le reste devient vide, et l’original est gardé s’il portait quelque chose', () => {
  const { espace: lu, bilan } = lire(
    espace([
      note(1, { title: 42, body: null, tags: 'voyage' }),
      note(2, { title: { fr: 'x' }, tags: ['a', 7, null, { b: 1 }] }),
      note(3, { tags: undefined, body: undefined }),
    ]),
  )
  expect(lu.notes[0]).toMatchObject({ title: '42', body: '', tags: ['voyage'] })
  expect(lu.notes[1]).toMatchObject({ title: '', tags: ['a', '7'] })
  expect(lu.notes[2]).toMatchObject({ title: 'Note 3', body: '', tags: [] })
  expect(bilan.reparees).toBe(3)
  // Rien n'est perdu : ce qui a été effacé ou transformé est dans `aRevoir`, tel que trouvé. Un champ simplement absent n'y va pas.
  expect(lu.aRevoir.map((r) => [r.sorte, r.quoi, r.trouve.id])).toEqual([['reparee', 'note', ID(1)], ['reparee', 'note', ID(2)]])
  expect(lu.aRevoir[1].trouve.title).toEqual({ fr: 'x' })
  expect(lu.aRevoir[1].trouve.tags).toEqual(['a', 7, null, { b: 1 }])
  expect(lu.aRevoir[0].quand).toBe(MAINTENANT)
})

test('conversation : des messages absents donnent une liste vide, un message illisible est retiré et l’original gardé', () => {
  const { espace: lu } = lire(espace([note(1, { chat: true, msgs: undefined }), note(2, { chat: true, msgs: [{ text: 'ok', time: 1 }, { text: 5, time: 2 }, 'x', { text: 'sans heure' }] })]))
  expect(lu.notes[0].msgs).toEqual([])
  expect(lu.notes[1].msgs).toEqual([{ text: 'ok', time: 1 }])
  expect(lu.aRevoir.length).toBe(1)
  expect(lu.aRevoir[0].trouve.msgs.length).toBe(4)
})

test('collections et réglages : une couleur ou un nom illisible est remplacé, des réglages absents reviennent aux valeurs par défaut', () => {
  const e = espace([note(1, { folder: ID(0xf2) })])
  e.folders = [{ id: ID(0xf1), name: 'Carnet', color: 'rouge' }, { id: ID(0xf2), name: 12, color: '#5ec8ff' }]
  delete e.prefs
  const { espace: lu, bilan } = lire(e)
  expect(lu.folders.map((c) => [c.id, c.name, /^#[0-9a-f]{6}$/i.test(c.color)])).toEqual([[ID(0xf1), 'Carnet', true], [ID(0xf2), '12', true]])
  expect(lu.prefs.theme).toBe(REGLAGES_DEFAUT.theme)
  expect(lu.prefs.lang).toBe('fr')
  expect(lu.notes[0].folder).toBe(ID(0xf2))
  expect(bilan.reparees).toBeGreaterThanOrEqual(2)
  // `folders` absent : aucune collection, les notes restent.
  const sans = espace([note(1)])
  delete sans.folders
  expect(lire(sans).espace).toMatchObject({ folders: [], notes: [{ id: ID(1) }] })
})

// --- Mises de côté ---

test('une note sans identifiant valide, en double, ou qui n’est pas un objet est mise de côté telle quelle ; les autres s’ouvrent', () => {
  const double = note(1, { title: 'Doublon' })
  const { espace: lu, bilan } = lire(espace([note(1), { title: 'Sans id', body: 'b', tags: [], edited: 1 }, double, null, 'texte', 7, [1], note(2, { id: 'XYZ' }), note(3)]))
  expect(lu.notes.map((n) => n.id)).toEqual([ID(1), ID(3)])
  expect(bilan.ecartees).toBe(7)
  expect(lu.aRevoir.map((r) => r.sorte)).toEqual(Array(7).fill('ecartee'))
  expect(lu.aRevoir.map((r) => r.trouve)).toEqual([{ title: 'Sans id', body: 'b', tags: [], edited: 1 }, double, null, 'texte', 7, [1], note(2, { id: 'XYZ' })])
  expect(lu.aRevoir.every((r) => r.quoi === 'note' && typeof r.raison === 'string' && r.quand === MAINTENANT)).toBe(true)
})

test('une collection sans identifiant valide ou en double est mise de côté ; ses notes restent', () => {
  const e = espace([note(1, { folder: 'abc' })])
  e.folders = [{ id: 'abc', name: 'Cassée', color: '#ab8aff' }, { id: ID(0xf1), name: 'Une', color: '#ab8aff' }, { id: ID(0xf1), name: 'Deux', color: '#ab8aff' }, 3]
  const { espace: lu, bilan } = lire(e)
  expect(lu.folders.map((c) => c.name)).toEqual(['Une'])
  expect(lu.notes.length).toBe(1)
  expect(bilan.ecartees).toBe(3)
  expect(lu.aRevoir.map((r) => r.quoi)).toEqual(['collection', 'collection', 'collection'])
})

test('un champ chiffré n’est jamais réparé : une note verrouillée ou Hors IA abîmée est mise de côté entière', () => {
  const verrouillee = { id: ID(1), box: 'chiffre', iv: 'iv', salt: 'sel', edited: 5 }
  const horsIA = { id: ID(2), boxa: 'chiffre', iv: 'iv', noai: true, edited: 6 }
  const { espace: lu, bilan } = lire(
    espace([
      verrouillee,
      horsIA,
      { ...verrouillee, id: ID(3), salt: 12 },
      { ...verrouillee, id: ID(4), title: 'du clair à côté du chiffré' },
      { ...horsIA, id: ID(5), iv: null },
      { ...horsIA, id: ID(6), boxa: { a: 1 } },
      { ...verrouillee, id: ID(7), edited: 'x' },
    ]),
  )
  // Les deux saines sont rendues telles quelles ; la date d'une note chiffrée, elle, est en clair et se répare.
  expect(lu.notes).toEqual([verrouillee, horsIA, { ...verrouillee, id: ID(7), edited: MAINTENANT }])
  expect(bilan.ecartees).toBe(4)
  expect(lu.aRevoir.filter((r) => r.sorte === 'ecartee').map((r) => r.trouve.id)).toEqual([ID(3), ID(4), ID(5), ID(6)])
  expect(lu.aRevoir.find((r) => r.trouve.id === ID(4)).trouve.box).toBe('chiffre')
})

test('relire un espace déjà réparé ne répare ni n’écarte plus rien, et garde ce qui avait été mis de côté', () => {
  const premiere = lire(espace([note(1, { title: 9 }), { sans: 'id' }, note(2)])).espace
  const { espace: seconde, bilan } = lireEspaceAvecBilan(JSON.stringify(premiere), { maintenant: MAINTENANT + 5 })
  expect(bilan).toMatchObject({ ecartees: 0, reparees: 0 })
  expect(JSON.stringify(seconde)).toBe(JSON.stringify(premiere))
  expect(seconde.aRevoir.length).toBe(2)
})

// --- Ce qui reste refusé ---

test('ce qui n’est pas un espace du tout est refusé, avec une erreur reconnaissable', () => {
  for (const texte of ['pas du json', '{"version":2,"notes":[{"id":"0000', '', 'null', '[]', '42', '{"version":2,"notes":"non"}', '{"notes":[]}', '{"version":0,"notes":[]}'])
    expect(() => lireEspace(texte), texte).toThrow(EspaceIllisible)
})

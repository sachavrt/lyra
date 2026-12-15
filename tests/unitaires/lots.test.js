import { test, expect } from 'vitest'
import {
  dupliquer,
  lireEtiquettes,
  etiqueter,
  basculerFavori,
  restaurer,
  purger,
  reordonner,
  trierFichiers,
  fichiersDesEntrees,
  enMarkdown,
} from '../../interface/src/donnees/lots.js'

const espace = () => ({
  folders: [{ id: 'un' }, { id: 'deux' }, { id: 'trois' }, { id: 'quatre' }],
  notes: [
    { id: 'a', title: 'Alpha', tags: ['x'], body: '<p>a</p>', folder: 'un', edited: 5, demo: true, source: { type: 'notion', id: 'n1' } },
    { id: 'b', title: '', tags: [], body: '', folder: '', edited: 4, day: '2026-12-01', fav: true },
    { id: 'c', box: 'chiffré', edited: 3 },
    { id: 'd', title: 'Fil', chat: true, msgs: [{ text: 'bonjour', time: 1 }], tags: [], folder: '', edited: 2 },
    { id: 'e', title: 'Jetée', tags: [], body: '', folder: '', edited: 1, deleted: true },
  ],
})
const note = (e, id) => e.notes.find((n) => n.id === id)

test('dupliquer copie les notes lisibles, en tête, dans le même ordre, sans toucher aux originaux', () => {
  const e = espace()
  let n = 0
  const copies = dupliquer(e, ['a', 'b', 'c', 'e'], { nouvelId: () => 'copie' + ++n, maintenant: 99 })
  expect(copies).toEqual(['copie1', 'copie2']) // ni la note verrouillée, ni celle de la corbeille
  expect(e.notes.map((x) => x.id)).toEqual(['copie1', 'copie2', 'a', 'b', 'c', 'd', 'e'])
  expect(e.notes[0]).toEqual({ id: 'copie1', title: 'Alpha · copie', tags: ['x'], body: '<p>a</p>', folder: 'un', edited: 99, created: 99, demo: false, day: '' })
  expect(e.notes[1]).toMatchObject({ title: 'Sans titre · copie', day: '', fav: true })
  e.notes[0].tags.push('y')
  expect(note(e, 'a').tags).toEqual(['x']) // copie profonde
  expect(note(e, 'a').source).toEqual({ type: 'notion', id: 'n1' })
})

test('une copie naît maintenant : elle ne reprend pas la date de création de l’original', () => {
  const e = espace()
  note(e, 'a').created = 5
  const [copie] = dupliquer(e, ['a'], { nouvelId: () => 'copie', maintenant: 99 })
  expect(note(e, copie).created).toBe(99)
  expect(note(e, 'a').created).toBe(5)
})

test('le double d’une note de Claude est une note de l’utilisateur : ni « Claude », ni « nouveau »', () => {
  const e = espace()
  e.notes.push(
    { id: 'f', title: 'Compte-rendu', tags: [], body: '<p>c</p>', folder: '', edited: 1, space: 'ia', project: 'p', author: 'claude', seen: false, kind: 'compte-rendu', source: { type: 'depot', id: 'x' } },
    { id: 'g', title: 'La mienne', tags: [], body: '', folder: '', edited: 1, space: 'ia', project: 'p', author: 'moi' },
  )
  let k = 0
  const [copieClaude, copieMoi] = dupliquer(e, ['f', 'g'], { nouvelId: () => 'copie' + ++k }).map((id) => note(e, id))
  expect(copieClaude.author).toBe('moi')
  expect('seen' in copieClaude).toBe(false)
  expect('source' in copieClaude).toBe(false)
  // Elle reste dans son projet, avec son genre.
  expect(copieClaude).toMatchObject({ space: 'ia', project: 'p', kind: 'compte-rendu' })
  expect(copieMoi.author).toBe('moi')
  // L'original n'a pas bougé.
  expect(note(e, 'f')).toMatchObject({ author: 'claude', seen: false })
})

test('lireEtiquettes : virgules, dièses et doublons, comme le champ d’une note', () => {
  expect(lireEtiquettes(' #idée, projet ,, idée ,#')).toEqual(['idée', 'projet'])
  expect(lireEtiquettes('   ')).toEqual([])
})

test('étiqueter ajoute sans doublon et laisse les notes verrouillées', () => {
  const e = espace()
  expect(etiqueter(e, ['a', 'b', 'c'], ['x', 'neuf'])).toEqual({ modifiees: ['a', 'b'], ignorees: ['c'] })
  expect(note(e, 'a').tags).toEqual(['x', 'neuf'])
  expect(note(e, 'b').tags).toEqual(['x', 'neuf'])
  expect('demo' in note(e, 'a')).toBe(false)
  expect(note(e, 'a').edited).toBe(5) // la date de modification est celle du contenu
  expect(note(e, 'c')).toEqual({ id: 'c', box: 'chiffré', edited: 3 })
})

test('favori : tout mettre en favori, ou tout retirer si tout l’est déjà', () => {
  const e = espace()
  expect(basculerFavori(e, ['a', 'b', 'c'])).toEqual({ favori: true, modifiees: ['a', 'b'], ignorees: ['c'] })
  expect([note(e, 'a').fav, note(e, 'b').fav]).toEqual([true, true])
  expect(basculerFavori(e, ['a', 'b'])).toEqual({ favori: false, modifiees: ['a', 'b'], ignorees: [] })
  expect([note(e, 'a').fav, note(e, 'b').fav]).toEqual([false, false])
})

test('corbeille : restaurer et supprimer définitivement ne touchent que des notes supprimées', () => {
  const e = espace()
  expect(restaurer(e, ['a', 'e'])).toEqual(['e'])
  expect('deleted' in note(e, 'e')).toBe(false)
  note(e, 'e').deleted = true
  expect(purger(e, ['a', 'e'])).toEqual(['e'])
  expect(e.notes.map((x) => x.id)).toEqual(['a', 'b', 'c', 'd'])
})

test('réordonner les collections : avant ou après la collection survolée', () => {
  const ordre = (c) => c.map((x) => x.id).join(' ')
  const { folders } = espace()
  expect(reordonner(folders, 'quatre', 'un', false)).toBe(true)
  expect(ordre(folders)).toBe('quatre un deux trois')
  reordonner(folders, 'quatre', 'deux', true)
  expect(ordre(folders)).toBe('un deux quatre trois')
  reordonner(folders, 'un', 'trois', true)
  expect(ordre(folders)).toBe('deux quatre trois un')
  expect(reordonner(folders, 'deux', 'deux', true)).toBe(false)
  expect(reordonner(folders, 'deux', 'quatre', false)).toBe(false) // déjà à cette place
  expect(reordonner(folders, 'absente', 'deux', true)).toBe(false)
  expect(ordre(folders)).toBe('deux quatre trois un')
})

test('trierFichiers garde les .md et .txt et compte le reste', () => {
  const f = (name) => ({ name })
  const tri = trierFichiers([f('Notes.MD'), f('liste.txt'), f('photo.png'), f('archive.zip'), f('.DS_Store'), f('sans-extension')])
  expect(tri.importables.map((x) => x.name)).toEqual(['Notes.MD', 'liste.txt'])
  expect(tri.ignores.map((x) => x.name)).toEqual(['photo.png', 'archive.zip', 'sans-extension']) // les fichiers cachés ne comptent pas
})

test('fichiersDesEntrees parcourt un dossier déposé, sous-dossiers compris', async () => {
  const fichier = (name) => ({ isFile: true, name, file: (ok) => ok({ name }) })
  // Comme WebKit : readEntries rend les entrées par paquets, puis un paquet vide.
  const dossier = (name, ...paquets) => ({
    isDirectory: true,
    name,
    createReader: () => ({ readEntries: (ok) => ok(paquets.shift() || []) }),
  })
  const illisible = { isFile: true, name: 'cassé.md', file: (ok, echec) => echec(new Error('illisible')) }
  const racine = dossier('export', [fichier('a.md'), dossier('sous', [fichier('b.txt')])], [fichier('c.png'), illisible])
  expect((await fichiersDesEntrees([racine, fichier('d.md')])).map((f) => f.name)).toEqual(['a.md', 'b.txt', 'c.png', 'd.md'])
  // Un dossier énorme : on s'arrête à la limite.
  const sansFin = { isDirectory: true, name: 'tout', createReader: () => ({ readEntries: (ok) => ok([fichier('x.md'), fichier('y.md')]) }) }
  expect(await fichiersDesEntrees([sansFin], 5)).toHaveLength(5)
})

test('enMarkdown : une note donne son fichier comme en 1.0, plusieurs un seul fichier qui les enchaîne', () => {
  const versMarkdown = (html) => html.replace(/<[^>]+>/g, '')
  const e = espace()
  expect(enMarkdown([note(e, 'a')], versMarkdown, '2026-12-13')).toEqual({ nom: 'Alpha.md', contenu: '# Alpha\n\na' })
  const deux = enMarkdown([note(e, 'a'), { title: 'Été : bilan/2', body: '<p>b</p>' }], versMarkdown, '2026-12-13')
  expect(deux).toEqual({ nom: 'Lyra-2-notes-2026-12-13.md', contenu: '# Alpha\n\na\n\n---\n\n# Été : bilan/2\n\nb\n' })
  expect(enMarkdown([{ title: 'Été : bilan/2', body: '' }], versMarkdown, '2026-12-13').nom).toBe('Été _ bilan_2.md')
})

import { test, expect, beforeEach } from 'vitest'
import { creerSelection } from '../../interface/src/selection.js'

const ORDRE = ['a', 'b', 'c', 'd', 'e', 'f']
const espace = () => ({
  folders: [{ id: 'idees' }, { id: 'projets' }],
  notes: [
    { id: 'a', title: 'A', folder: 'idees', demo: true },
    { id: 'b', title: 'B', folder: '' },
    { id: 'c', title: 'C', folder: 'projets' },
    { id: 'd', box: 'chiffré' },
    { id: 'e', title: 'Fil', chat: true, folder: '' },
    { id: 'f', title: 'F', folder: 'idees', deleted: true },
  ],
})
const note = (e, id) => e.notes.find((n) => n.id === id)

let s
beforeEach(() => {
  s = creerSelection()
})

test('⌘ + clic ajoute puis retire une note', () => {
  s.basculer('b')
  s.basculer('d')
  expect(s.liste(ORDRE)).toEqual(['b', 'd'])
  expect(s.a('b')).toBe(true)
  s.basculer('b')
  expect(s.liste(ORDRE)).toEqual(['d'])
  expect(s.taille).toBe(1)
})

test('⇧ + clic sélectionne la série depuis la dernière note cliquée, dans les deux sens', () => {
  s.basculer('b')
  s.etendre('e', ORDRE)
  expect(s.liste(ORDRE)).toEqual(['b', 'c', 'd', 'e'])
  // Un deuxième ⇧ + clic repart de la même ancre et remplace la série précédente.
  s.etendre('a', ORDRE)
  expect(s.liste(ORDRE)).toEqual(['a', 'b'])
})

test('⇧ + clic garde les notes ajoutées une à une avant la série', () => {
  s.basculer('a')
  s.basculer('d')
  s.etendre('f', ORDRE)
  expect(s.liste(ORDRE)).toEqual(['a', 'd', 'e', 'f'])
})

test('⇧ + clic sans ancre affichée ne sélectionne que la note cliquée', () => {
  s.etendre('c', ORDRE)
  expect(s.liste(ORDRE)).toEqual(['c'])
  s.etendre('e', ORDRE)
  expect(s.liste(ORDRE)).toEqual(['c', 'd', 'e'])
  s.etendre('absente', ORDRE)
  expect(s.liste(ORDRE)).toEqual(['c', 'd', 'e'])
})

test('⌘ A sélectionne toute la liste affichée, Échap la vide', () => {
  s.tout(['b', 'c', 'e'])
  expect(s.liste(ORDRE)).toEqual(['b', 'c', 'e'])
  s.vider()
  expect(s.taille).toBe(0)
  s.etendre('c', ORDRE)
  expect(s.liste(ORDRE)).toEqual(['c']) // l'ancre est oubliée avec la sélection
})

test('une note qui n’est plus affichée (filtre) sort de la sélection', () => {
  s.tout(ORDRE)
  s.garder(['a', 'c'])
  expect(s.liste(ORDRE)).toEqual(['a', 'c'])
})

test('la sélection est vidée quand on change de vue, pas quand on reste sur la même', () => {
  s.contexte('notes:')
  s.basculer('a')
  s.basculer('b')
  s.contexte('notes:')
  expect(s.taille).toBe(2)
  s.contexte('notes:idees')
  expect(s.taille).toBe(0)
  s.basculer('a')
  s.contexte('trash:')
  expect(s.taille).toBe(0)
})

test('mise à la corbeille puis annulation : les notes reviennent', () => {
  const e = espace()
  s.tout(['a', 'b', 'd'])
  expect(s.corbeille(e, ['a', 'b', 'd', 'f'])).toEqual(['a', 'b', 'd']) // f y était déjà
  expect(e.notes.filter((n) => n.deleted).map((n) => n.id)).toEqual(['a', 'b', 'd', 'f'])
  expect(s.taille).toBe(0)
  expect(s.annulable).toBe(true)
  expect(s.annuler(e)).toEqual({ type: 'suppression', ids: ['a', 'b', 'd'] })
  expect(e.notes.filter((n) => n.deleted).map((n) => n.id)).toEqual(['f']) // la corbeille d'avant n'a pas bougé
  expect('deleted' in note(e, 'a')).toBe(false)
  expect(s.annulable).toBe(false)
  expect(s.annuler(e)).toBeNull()
})

test('déplacement vers une collection puis annulation : chacune retrouve sa collection', () => {
  const e = espace()
  const fait = s.deplacer(e, ['a', 'b', 'c', 'd', 'e', 'f'], 'projets')
  // c y est déjà ; la note verrouillée et la conversation ne changent pas de collection ; f est à la corbeille.
  expect(fait).toEqual({ deplacees: ['a', 'b'], ignorees: ['d', 'e'] })
  expect(note(e, 'a').folder).toBe('projets')
  expect(note(e, 'b').folder).toBe('projets')
  expect('demo' in note(e, 'a')).toBe(false) // un exemple déplacé n'est plus un exemple intact
  expect(note(e, 'f').folder).toBe('idees')
  expect('folder' in note(e, 'd')).toBe(false)
  expect(s.annuler(e)).toEqual({ type: 'deplacement', ids: ['a', 'b'] })
  expect(note(e, 'a')).toEqual({ id: 'a', title: 'A', folder: 'idees', demo: true })
  expect(note(e, 'b').folder).toBe('')
})

test('un déplacement sans effet ne s’empile pas', () => {
  const e = espace()
  expect(s.deplacer(e, ['c', 'd'], 'projets')).toEqual({ deplacees: [], ignorees: ['d'] })
  expect(s.annulable).toBe(false)
})

test('annuler défait la dernière action d’abord', () => {
  const e = espace()
  s.corbeille(e, ['a'])
  s.deplacer(e, ['b'], 'idees')
  expect(s.annuler(e).type).toBe('deplacement')
  expect(note(e, 'b').folder).toBe('')
  expect(note(e, 'a').deleted).toBe(true)
  expect(s.annuler(e).type).toBe('suppression')
  expect(note(e, 'a').deleted).toBeUndefined()
})

test('annuler saute ce qui n’existe plus : note supprimée définitivement, collection retirée', () => {
  const e = espace()
  s.corbeille(e, ['b'])
  s.deplacer(e, ['a'], 'projets')
  s.corbeille(e, ['c'])
  e.notes = e.notes.filter((n) => n.id !== 'c') // purgée depuis
  e.folders = e.folders.filter((c) => c.id !== 'idees') // collection d'origine retirée depuis
  expect(s.annuler(e)).toEqual({ type: 'deplacement', ids: ['a'] }) // la suppression de c n'a plus rien à rendre
  expect(note(e, 'a').folder).toBe('')
  expect(s.annuler(e)).toEqual({ type: 'suppression', ids: ['b'] })
})

test('une suppression faite ailleurs (options de la note) peut être retenue pour ⌘ Z', () => {
  const e = espace()
  note(e, 'b').deleted = true
  s.retenirSuppression(['b'])
  expect(s.annuler(e)).toEqual({ type: 'suppression', ids: ['b'] })
  expect(note(e, 'b').deleted).toBeUndefined()
})

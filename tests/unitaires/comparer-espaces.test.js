import { test, expect } from 'vitest'
import { comparerEspaces } from '../../outils/comparer-espaces.mjs'

const note = (id, plus = {}) => ({ id, title: 't' + id, tags: [], body: '<p>x</p>', folder: '', edited: 1, ...plus })
const espace = (notes, plus = {}) => ({ version: 1, folders: [{ id: 'f', name: 'F', color: '#ab8aff' }], notes, prefs: { theme: 'Nuit' }, ...plus })

test('une migration qui n’ajoute que des champs est sans écart', () => {
  const avant = espace([note('a'), note('b', { fav: true })])
  const apres = { ...espace([note('b', { fav: true, space: 'notes' }), note('a')]), version: 2, projects: [] }
  expect(comparerEspaces(avant, apres)).toEqual([])
})

test('note disparue, champ modifié, collection ou réglage changés : chaque écart est nommé sans contenu', () => {
  const avant = espace([note('a'), note('b'), note('c', { deleted: true })])
  const apres = espace([note('a', { body: '<p>y</p>' }), note('c')])
  apres.folders[0].name = 'G'; apres.prefs.theme = 'Papier'
  const ecarts = comparerEspaces(avant, apres)
  expect(ecarts).toEqual(['note a : champ body différent', 'note b : absente', 'note c : champ deleted différent', 'collections différentes', 'réglage theme différent'])
  expect(ecarts.join(' ')).not.toContain('<p>')
})

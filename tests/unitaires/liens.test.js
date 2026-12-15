// @vitest-environment jsdom
// « Lier une note » : la note qui porte le titre saisi passe avant celles qui ne font que le contenir.
import { test, expect } from 'vitest'
import { classerParTitre } from '../../interface/src/donnees/acces.js'

const notes = [
  { id: '1', title: 'Vacances d’été' },
  { id: '2', title: 'Mon budget 2027' },
  { id: '3', title: 'Budget' },
  { id: '4', title: 'Budgets comparés' },
  { id: '5', title: 'Réunion' },
  { id: '6', title: 'BUDGET' },
]

test('titre identique d’abord, puis titre qui commence par la saisie, puis titre qui la contient, puis le reste', () => {
  expect(classerParTitre(notes, 'Budget').map((n) => n.id)).toEqual(['3', '6', '4', '2', '1', '5'])
  // Sans accents ni majuscules, comme la recherche.
  expect(classerParTitre(notes, 'reunion').map((n) => n.id)[0]).toBe('5')
})

test('sans saisie, ou sans rien de mieux, l’ordre d’origine est gardé', () => {
  expect(classerParTitre(notes, '').map((n) => n.id)).toEqual(['1', '2', '3', '4', '5', '6'])
  expect(classerParTitre(notes, 'zzz').map((n) => n.id)).toEqual(['1', '2', '3', '4', '5', '6'])
  expect(classerParTitre([], 'a')).toEqual([])
})

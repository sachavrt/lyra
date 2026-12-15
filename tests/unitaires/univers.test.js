// Ce que montre l'Univers : les notes des deux espaces, rangées par collection puis par projet.
import { test, expect } from 'vitest'
import { rangementUnivers, groupesUnivers, filtreUniversValide, filtrerUnivers } from '../../interface/src/donnees/univers.js'

const espace = () => ({
  folders: [{ id: 'c1', name: 'Carnet', color: '#56dfbc' }],
  projects: [{ id: 'p1', name: 'Atlas', color: '#5ec8ff' }],
  notes: [],
})
const notes = [
  { id: 'n1', title: 'Courses', folder: 'c1' },
  { id: 'n2', title: 'Lecture', folder: '' },
  { id: 'n3', title: 'Plan', space: 'ia', project: 'p1', folder: '' },
  { id: 'n4', title: 'Idée en vrac', space: 'ia', project: '', folder: '' },
  { id: 'n5', title: 'Projet supprimé', space: 'ia', project: 'disparu', folder: '' },
]

test('une note de l’espace Notes est rangée par sa collection, une note IA par son projet', () => {
  expect(rangementUnivers(notes[0], espace())).toEqual({ id: 'c1', name: 'Carnet', color: '#56dfbc' })
  expect(rangementUnivers(notes[1], espace())).toEqual({ id: 'none', name: 'Sans collection', color: '#b8b9cf' })
  expect(rangementUnivers(notes[2], espace())).toEqual({ id: 'p1', name: 'Atlas', color: '#5ec8ff' })
})

test('une note IA sans projet, ou dont le projet n’existe plus, est rangée dans « Espace IA »', () => {
  expect(rangementUnivers(notes[3], espace())).toEqual({ id: 'ia', name: 'Espace IA', color: '#b8b9cf' })
  expect(rangementUnivers(notes[4], espace())).toEqual({ id: 'ia', name: 'Espace IA', color: '#b8b9cf' })
})

test('les groupes de l’Univers couvrent les deux espaces : collections, sans collection, projets, IA sans projet', () => {
  const groupes = groupesUnivers(espace(), notes)
  expect(groupes.map((g) => [g.name, g.notes.map((n) => n.id)])).toEqual([
    ['Carnet', ['n1']],
    ['Sans collection', ['n2']],
    ['Atlas', ['n3']],
    ['Espace IA', ['n4', 'n5']],
  ])
  expect(groupes.map((g) => g.color)).toEqual(['#56dfbc', '#b8b9cf', '#5ec8ff', '#b8b9cf'])
})

test('un groupe sans note n’apparaît pas', () => {
  expect(groupesUnivers(espace(), notes.slice(0, 1)).map((g) => g.name)).toEqual(['Carnet'])
})

test('le filtre de l’Univers accepte une collection, un projet, « sans collection » et « IA sans projet »', () => {
  for (const filtre of ['', 'c1', 'p1', 'none', 'ia']) expect(filtreUniversValide(espace(), filtre)).toBe(true)
  expect(filtreUniversValide(espace(), 'disparu')).toBe(false)
  expect(filtrerUnivers(espace(), notes, '').length).toBe(5)
  expect(filtrerUnivers(espace(), notes, 'p1').map((n) => n.id)).toEqual(['n3'])
  expect(filtrerUnivers(espace(), notes, 'none').map((n) => n.id)).toEqual(['n2'])
  expect(filtrerUnivers(espace(), notes, 'ia').map((n) => n.id)).toEqual(['n4', 'n5'])
})

test('un espace sans projets (ancien format) se comporte comme avant', () => {
  const ancien = { folders: [{ id: 'c1', name: 'Carnet', color: '#56dfbc' }], notes: [] }
  expect(groupesUnivers(ancien, notes.slice(0, 2)).map((g) => g.name)).toEqual(['Carnet', 'Sans collection'])
})

test('une couleur de projet ou de collection invalide ne passe jamais : l’Univers reçoit la couleur neutre', () => {
  const e = espace()
  e.projects = [
    { id: 'p1', name: 'Atlas', color: '"><button data-a="trash" style="position:fixed;inset:0">' },
    { id: 'p2', name: 'Sans couleur' },
    { id: 'p3', name: 'Court', color: '#abc' },
    { id: 'p4', name: 'Bonne', color: '#5EC8FF' },
  ]
  e.folders[0].color = 'rouge'
  const jeu = [
    { id: 'a', space: 'ia', project: 'p1' },
    { id: 'b', space: 'ia', project: 'p2' },
    { id: 'c', space: 'ia', project: 'p3' },
    { id: 'd', space: 'ia', project: 'p4' },
    { id: 'f', folder: 'c1' },
  ]
  expect(jeu.map((n) => rangementUnivers(n, e).color)).toEqual(['#b8b9cf', '#b8b9cf', '#b8b9cf', '#5EC8FF', '#b8b9cf'])
  // La galaxie ajoute « 88 » à la couleur pour ses dégradés : seules six positions hexadécimales conviennent.
  for (const groupe of groupesUnivers(e, jeu)) expect(groupe.color).toMatch(/^#[0-9a-f]{6}$/i)
})

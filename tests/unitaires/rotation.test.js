// @vitest-environment jsdom
// 2.3 : la rotation de l'Univers démarre à l'arrivée. Le réglage « Rotation à l'ouverture » valait « non » par défaut
// jusqu'à la 2.2 ; il passe à « oui » une seule fois pour un espace existant, puis l'utilisateur en fait ce qu'il veut.
import { test, expect } from 'vitest'
import fs from 'node:fs'
import { lireEspace } from '../../interface/src/donnees/format.js'
import { espaceVide, REGLAGES_DEFAUT } from '../../interface/src/donnees/exemples.js'
import { migrer } from '../../interface/src/donnees/version.js'

const jeu = () => fs.readFileSync('tests/jeux/espace-exemples.json', 'utf8')

test('un espace neuf tourne à l’arrivée', () => {
  expect(REGLAGES_DEFAUT.automatic).toBe(true)
  expect(migrer(espaceVide()).prefs.automatic).toBe(true)
})

test('un espace d’avant la 2.3, rotation décochée par défaut, passe à « oui » à sa première ouverture', () => {
  expect(JSON.parse(jeu()).prefs.automatic).toBe(false)
  const lu = lireEspace(jeu())
  expect(lu.prefs.automatic).toBe(true)
  expect(lu.prefs.rotation23).toBe(true)
})

test('la bascule ne se fait qu’une fois : décochée ensuite par l’utilisateur, la rotation reste décochée', () => {
  const lu = lireEspace(jeu())
  lu.prefs.automatic = false
  const relu = lireEspace(JSON.stringify(lu))
  expect(relu.prefs.automatic).toBe(false)
  expect(relu.prefs.rotation23).toBe(true)
})

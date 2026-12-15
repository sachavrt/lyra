// @vitest-environment jsdom
// Les notes d'exemple d'un espace neuf : en anglais par défaut, en français sur demande.
import { test, expect } from 'vitest'
import { createHash } from 'node:crypto'
import { espaceVide, COULEURS } from '../../interface/src/donnees/exemples.js'
import { lireEspace } from '../../interface/src/donnees/format.js'
import { liensDe } from '../../interface/src/donnees/acces.js'
import { normaliser } from '../../interface/src/outils.js'
import EXEMPLES_EN from '../../interface/src/i18n/en/exemples.js'

// Empreinte des notes d'exemple françaises, calculée sur le code d'avant la traduction (commit 8a3f0a0) :
// collections, titres, corps, étiquettes, favoris et rangement de chaque note, nom de l'univers.
const EMPREINTE_FR = 'ecb537d53f952e21b80ec95f6b4eda77eadca49a02679a43b868ce232208d19f'

const empreinte = (espace) =>
  createHash('sha256')
    .update(
      JSON.stringify({
        collections: espace.folders.map((f) => [f.name, f.color]),
        notes: espace.notes.map((n) => [n.title, n.body, n.tags, n.fav, n.demo, espace.folders.findIndex((f) => f.id === n.folder)]),
        nom: espace.prefs.name,
      }),
    )
    .digest('hex')

const ACCENTS = /[àâäçéèêëîïôöùûüÿœæÀÂÄÇÉÈÊËÎÏÔÖÙÛÜŸŒÆ]/
const LANGUES = [
  ['en', espaceVide('en')],
  ['fr', espaceVide('fr')],
]
// Les liens de chaque note, sous forme de positions dans la liste des notes (-1 : lien vers un titre absent).
const liensParPosition = (espace) => {
  const position = new Map(espace.notes.map((n, i) => [normaliser(n.title), i]))
  return espace.notes.map((n) => liensDe(n).map((titre) => position.get(normaliser(titre)) ?? -1))
}
const taches = (note) => [...note.body.matchAll(/data-checked="(true|false)"/g)].map((m) => m[1])

test('sans argument, l’espace neuf est en anglais', () => {
  const espace = espaceVide()
  expect(espace.prefs.lang).toBe('en')
  expect(espace.prefs.name).toBe('My universe')
  expect(espace.notes.map((n) => n.title)).toEqual(LANGUES[0][1].notes.map((n) => n.title))
  expect(espace.folders.map((f) => f.name)).toEqual(LANGUES[0][1].folders.map((f) => f.name))
})

test.each(LANGUES)('%s : 6 collections aux couleurs de la palette, 35 notes d’exemple', (lang, espace) => {
  expect(espace.prefs.lang).toBe(lang)
  expect(espace.folders.length).toBe(6)
  expect(espace.folders.map((f) => f.color)).toEqual(COULEURS.slice(0, 6))
  expect(espace.notes.length).toBe(35)
  expect(espace.notes.every((n) => n.demo === true)).toBe(true)
  expect(espace.notes.every((n) => espace.folders.some((f) => f.id === n.folder))).toBe(true)
  expect(new Set(espace.notes.map((n) => normaliser(n.title))).size).toBe(35)
  expect(espace.notes.every((n) => n.title.trim() && n.tags.length === 1)).toBe(true)
})

test.each(LANGUES)('%s : l’espace neuf est un espace valide', (lang, espace) => {
  const relu = lireEspace(JSON.stringify(espace))
  expect(relu.notes.length).toBe(35)
  expect(relu.prefs.lang).toBe(lang)
  expect(relu.prefs.name).toBe(espace.prefs.name)
})

test.each(LANGUES)('%s : tous les liens [[…]] pointent sur une note qui existe', (lang, espace) => {
  const liens = liensParPosition(espace)
  expect(liens.flat().includes(-1)).toBe(false)
  expect(liens.every((l) => l.length >= 2)).toBe(true)
})

test('la version française est exactement celle d’avant la traduction', () => {
  const espace = espaceVide('fr')
  expect(espace.prefs.name).toBe('Mon univers')
  expect(espace.notes[0].title).toBe('Jardin numérique')
  expect(empreinte(espace)).toBe(EMPREINTE_FR)
})

test('les deux langues ont la même structure : liens, favoris, listes de tâches, rangement', () => {
  const [en, fr] = LANGUES.map((l) => l[1])
  expect(liensParPosition(en)).toEqual(liensParPosition(fr))
  expect(en.notes.map((n) => !!n.fav)).toEqual(fr.notes.map((n) => !!n.fav))
  expect(en.notes.filter((n) => n.fav).length).toBe(3)
  expect(en.notes.map(taches)).toEqual(fr.notes.map(taches))
  expect(en.notes.filter((n) => taches(n).length).length).toBe(3)
  expect(en.notes.map((n) => en.folders.findIndex((f) => f.id === n.folder))).toEqual(
    fr.notes.map((n) => fr.folders.findIndex((f) => f.id === n.folder)),
  )
  expect(en.notes.map((n) => (n.body.match(/<h2>/g) || []).length)).toEqual(fr.notes.map((n) => (n.body.match(/<h2>/g) || []).length))
})

test('l’espace anglais ne contient aucun texte français', () => {
  const [en, fr] = LANGUES.map((l) => l[1])
  const texte = JSON.stringify([en.folders.map((f) => f.name), en.notes.map((n) => [n.title, n.body, n.tags]), en.prefs.name])
  expect(texte.match(ACCENTS)).toBe(null)
  // Chaque texte français des exemples a sa version anglaise : aucun paragraphe, titre ou tâche ne reste tel quel.
  const morceaux = (espace) =>
    espace.notes.flatMap((n) => [n.title, ...n.tags, ...n.body.split(/<[^>]+>/).filter((t) => t.trim() && !t.includes('[['))])
  const anglais = new Set(morceaux(en))
  const restes = [...new Set(morceaux(fr))].filter((t) => anglais.has(t) && EXEMPLES_EN['exemple|' + t] !== t)
  expect(restes).toEqual([])
  expect(en.folders.map((f) => f.name).filter((nom) => fr.folders.some((f) => f.name === nom))).toEqual([])
})

test('les dates de modification s’étalent en arrière à partir de maintenant', () => {
  const espace = espaceVide()
  expect(Math.abs(espace.notes[0].edited - Date.now())).toBeLessThan(5000)
  expect(espace.notes.every((n, i) => !i || n.edited < espace.notes[i - 1].edited)).toBe(true)
})

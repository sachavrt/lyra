// @vitest-environment jsdom
// Les deux espaces : une note est dans « Notes » (défaut) ou dans « IA ». Ce que chaque vue montre.
import { test, expect, beforeAll, beforeEach } from 'vitest'

let etat, acces, liste, volet, recherche, base
const ID = (n) => String(n).padStart(24, '0')
const note = (n, plus = {}) => ({ id: ID(n), title: 'Note ' + n, tags: [], body: '<p>texte ' + n + '</p>', folder: '', edited: n, ...plus })

beforeAll(async () => {
  document.body.innerHTML = '<aside></aside><main></main><div id="overlay"></div><div id="toast"></div><div id="error"></div>'
  ;({ etat } = await import('../../interface/src/etat.js'))
  acces = await import('../../interface/src/donnees/acces.js')
  liste = await import('../../interface/src/vues/liste.js')
  volet = await import('../../interface/src/vues/volet.js')
  recherche = await import('../../interface/src/vues/recherche.js')
  base = await import('../../interface/src/ia/base.js')
  const { REGLAGES_DEFAUT } = await import('../../interface/src/donnees/exemples.js')
  etat.prefs = { ...REGLAGES_DEFAUT, lang: 'fr' }
})

beforeEach(() => {
  etat.note = null
  etat.vue = 'notes'
  etat.collectionOuverte = ''
  etat.filtreTexte = ''
  etat.filtreEtiquette = ''
  delete etat.prefs.espaceActif
  base.ia.projet = ''
  etat.espace = {
    version: 2,
    folders: [{ id: ID(900), name: 'Idées', color: '#ab8aff' }],
    projects: [{ id: ID(800), name: 'Projet Alpha', color: '#5ec8ff', status: 'en-cours', summary: '', links: [], roots: {}, editedFields: [] }],
    prefs: etat.prefs,
    notes: [
      note(1, { folder: ID(900) }),
      note(2),
      note(3, { space: 'ia', project: ID(800), author: 'claude', seen: false }),
      note(4, { space: 'ia', project: ID(800), fav: true }),
      note(5, { fav: true }),
      note(6, { space: 'ia', project: ID(800), deleted: true }),
      note(7, { deleted: true }),
      note(8, { space: 'notes', day: '2026-12-13' }),
    ],
  }
})

const titres = (racine = document.querySelector('main')) => [...racine.querySelectorAll('article h3')].map((h) => h.textContent)

test('une note sans champ space est dans l’espace Notes', () => {
  expect(acces.espaceDe({})).toBe('notes')
  expect(acces.espaceDe({ space: 'notes' })).toBe('notes')
  expect(acces.espaceDe({ space: 'ia' })).toBe('ia')
  expect(acces.espaceDe({ space: 'autre-chose' })).toBe('notes')
})

test('notesDeNotes ne rend que les notes lisibles de l’espace Notes', () => {
  expect(acces.notesDeNotes().map((n) => n.id)).toEqual([ID(1), ID(2), ID(5), ID(8)])
})

test('notesLisibles reste commune aux deux espaces (liens entre notes)', () => {
  expect(acces.notesLisibles().length).toBe(6)
  expect(acces.noteParTitre('note 3').id).toBe(ID(3))
})

test('« Toutes les notes » ne montre que l’espace Notes', () => {
  liste.dessinerListe()
  expect(titres().sort()).toEqual(['Note 1', 'Note 2', 'Note 5', 'Note 8'])
  expect(document.querySelector('main .top small').textContent).toBe('4 notes')
})

test('une collection et le Journal ne montrent que l’espace Notes', () => {
  etat.espace.notes[2].folder = ID(900) // note IA restée par erreur dans une collection
  etat.collectionOuverte = ID(900)
  liste.dessinerListe()
  expect(titres()).toEqual(['Note 1'])
  etat.collectionOuverte = ''
  etat.espace.notes[3].day = '2026-12-12'
  etat.vue = 'daily'
  liste.dessinerListe()
  expect(titres()).toEqual(['Note 8'])
})

test('la corbeille est commune, avec la mention « IA »', () => {
  etat.vue = 'trash'
  liste.dessinerListe()
  expect(titres().sort()).toEqual(['Note 6', 'Note 7'])
  const cartes = [...document.querySelectorAll('main article')]
  expect(cartes.find((c) => c.textContent.includes('Note 6')).querySelector('.mentionIA').textContent).toBe('IA')
  expect(cartes.find((c) => c.textContent.includes('Note 7')).querySelector('.mentionIA')).toBeNull()
})

test('la recherche est commune, avec la mention « IA »', () => {
  recherche.ouvrirRecherche()
  const lignes = [...document.querySelectorAll('#overlay .results button')]
  expect(lignes.length).toBe(6)
  const ia = lignes.filter((l) => l.querySelector('.mentionIA'))
  expect(ia.map((l) => l.querySelector('b').textContent).sort()).toEqual(['Note 3', 'Note 4'])
  document.querySelector('#overlay').innerHTML = ''
})

test('le sélecteur a deux positions ; « Notes » montre les vues et collections d’aujourd’hui', () => {
  volet.dessinerVolet()
  const boutons = [...document.querySelectorAll('aside .espaces button')]
  expect(boutons.map((b) => [b.firstChild.textContent, b.dataset.a, b.classList.contains('chosen')])).toEqual([
    ['Notes', 'espace:notes', true],
    ['IA', 'espace:ia', false],
  ])
  // Une note de Claude pas encore ouverte : son nombre suit « IA ». Sans nouveauté, rien.
  expect(boutons[1].querySelector('small').textContent).toBe('1')
  etat.espace.notes[2].seen = true
  volet.dessinerVolet()
  expect(document.querySelector('aside .espaces').innerHTML).toBe(
    '<button type="button" class="chosen" data-a="espace:notes">Notes</button><button type="button" class="" data-a="espace:ia">IA</button>',
  )
  expect(document.querySelector('aside [data-a="space"]')).not.toBeNull()
  expect(document.querySelector('aside [data-a="folder:' + ID(900) + '"] small').textContent).toBe('1')
  expect(document.querySelector('aside [data-a="ia"]')).toBeNull()
})

test('les favoris sont communs, avec la mention « IA »', () => {
  volet.dessinerVolet()
  const favoris = [...document.querySelectorAll('aside .fav')]
  expect(favoris.map((f) => [f.querySelector('.cut').textContent, !!f.querySelector('.mentionIA')])).toEqual([
    ['Note 4', true],
    ['Note 5', false],
  ])
})

test('en position « IA », la barre latérale montre la vue d’ensemble et les projets', () => {
  etat.vue = 'ia'
  volet.dessinerVolet()
  expect(document.querySelector('aside .espaces .chosen').dataset.a).toBe('espace:ia')
  expect(document.querySelector('aside [data-a="space"]')).toBeNull()
  expect(document.querySelector('aside [data-a="ia"]').classList.contains('chosen')).toBe(true)
  expect(document.querySelector('aside [data-a="iaNotes"]')).not.toBeNull()
  const projet = document.querySelector('aside [data-a="iaProjet:' + ID(800) + '"]')
  expect(projet.querySelector('.cut').textContent).toBe('Projet Alpha')
  expect(projet.querySelector('small').textContent).toBe('2')
  // Corbeille, réglages et recherche restent là.
  for (const a of ['search', 'trash', 'prefs', 'new']) expect(document.querySelector('aside [data-a="' + a + '"]')).not.toBeNull()
})

test('la position suit la note ouverte, et la corbeille garde la dernière position', () => {
  etat.note = etat.espace.notes[2]
  etat.vue = 'editor'
  expect(acces.positionEspace()).toBe('ia')
  etat.note = etat.espace.notes[0]
  expect(acces.positionEspace()).toBe('notes')
  etat.note = null
  etat.vue = 'trash'
  etat.prefs.espaceActif = 'ia'
  expect(acces.positionEspace()).toBe('ia')
  etat.prefs.espaceActif = 'notes'
  expect(acces.positionEspace()).toBe('notes')
})

// @vitest-environment jsdom
// Sous-pages et propriétés à l'affichage (structure 5.6).
import { test, expect, beforeAll, beforeEach } from 'vitest'

let etat, sp, executer, dessinerCartes
beforeAll(async () => {
  document.body.innerHTML = '<aside></aside><main></main><div id="overlay"></div><div id="toast"></div><div id="error"></div>'
  ;({ etat } = await import('../../interface/src/etat.js'))
  ;({ executer } = await import('../../interface/src/vues/navigation.js'))
  ;({ dessinerCartes } = await import('../../interface/src/vues/liste.js'))
  sp = await import('../../interface/src/import/souspages.js')
})

const id = (c) => c.repeat(24)
const note = (c, title, plus = {}) => ({ id: id(c), title, body: '<p>Texte</p>', tags: [], folder: '', edited: 10, ...plus })

beforeEach(() => {
  localStorage.clear()
  etat.espace = {
    version: 2,
    folders: [{ id: id('f'), name: 'Cuisine', color: '#ab8aff' }],
    notes: [
      note('a', 'Recettes'),
      note('b', 'Desserts', { parent: id('a') }),
      note('c', 'Tarte <aux> pommes', { parent: id('b'), folder: id('f') }),
      note('d', 'Soupes', { parent: id('a'), deleted: true }),
      note('e', 'Fiche', { props: { Statut: 'Lu', Note: 5, Vide: '', 'A<b>': 'x & y' } }),
    ],
    // Cet espace est écrit à la main, sans passer par lireEspace : on dit sa langue (sans `lang`, l'interface parle anglais).
    prefs: { sort: 'date', lang: 'fr' },
    projects: [],
  }
  etat.prefs = etat.espace.prefs
  etat.vue = 'notes'
  etat.collectionOuverte = ''
  etat.filtreTexte = ''
  etat.filtreEtiquette = ''
  etat.presentation = 'grid'
})

const n = (c) => etat.espace.notes.find((x) => x.id === id(c))

test('la carte d’une sous-page porte « ↳ nom de la mère », celle d’une note ordinaire rien', () => {
  expect(sp.mentionMere(n('b'))).toBe('<small class="cut mere">↳ Recettes</small>')
  expect(sp.mentionMere(n('a'))).toBe('')
  expect(sp.mentionMere(n('e'))).toBe('')
})

test('la mention apparaît dans la grille de cartes, qui garde son ordre par date', () => {
  n('c').edited = 30
  n('a').edited = 20
  document.querySelector('main').innerHTML = '<section id="items"></section>'
  dessinerCartes()
  const cartes = [...document.querySelectorAll('#items article')]
  expect(cartes.map((c) => c.querySelector('h3').textContent)).toEqual(['Tarte <aux> pommes', 'Recettes', 'Desserts', 'Fiche'])
  expect(cartes.map((c) => c.querySelector('.mere')?.textContent ?? '')).toEqual(['↳ Desserts', '', '↳ Recettes', ''])
})

test('mère à la corbeille ou supprimée définitivement : la sous-page reste en place, sans mention ni fil', () => {
  n('a').deleted = true
  expect(sp.mentionMere(n('b'))).toBe('')
  expect(sp.filAriane(n('b'))).toBe('')
  expect(n('b').parent).toBe(id('a'))
  etat.espace.notes = etat.espace.notes.filter((x) => x.id !== id('a'))
  expect(sp.mentionMere(n('b'))).toBe('')
  expect(sp.filAriane(n('c'))).toContain('Desserts')
})

test('une mère verrouillée garde sa place sans montrer son titre', () => {
  etat.espace.notes[0] = { id: id('a'), edited: 1, chat: false, salt: 's', iv: 'i', box: 'b' }
  expect(sp.mentionMere(n('b'))).toBe('<small class="cut mere">↳ Note privée</small>')
})

test('le fil d’Ariane remonte jusqu’à la note la plus haute, chaque étape ouvre la note', () => {
  const fil = document.createElement('div')
  fil.innerHTML = sp.filAriane(n('c'))
  expect([...fil.querySelectorAll('button')].map((b) => [b.dataset.a, b.textContent])).toEqual([
    ['open:' + id('a'), 'Recettes'],
    ['open:' + id('b'), 'Desserts'],
  ])
  expect(fil.querySelector('nav > span').textContent).toBe('Tarte <aux> pommes')
  expect(sp.filAriane(n('a'))).toBe('')
})

test('une boucle dans les parents ne fait pas tourner en rond', () => {
  n('a').parent = id('c')
  expect(sp.ancetresDe(n('c')).map((x) => x.title)).toEqual(['Recettes', 'Desserts'])
  expect(sp.descendanceDe(n('a')).map((x) => x.title)).toEqual(['Desserts', 'Tarte <aux> pommes'])
})

test('la note mère liste ses sous-pages hors corbeille', () => {
  const liste = document.createElement('div')
  liste.innerHTML = sp.listeSousPages(n('a'))
  expect(liste.querySelector('h5').textContent).toBe('Sous-pages · 1')
  expect([...liste.querySelectorAll('button')].map((b) => [b.dataset.a, b.textContent])).toEqual([['open:' + id('b'), 'Desserts']])
  expect(sp.listeSousPages(n('c'))).toBe('')
})

test('les propriétés s’affichent en tête de note, valeurs vides sautées, texte échappé', () => {
  const html = sp.proprietes(n('e'))
  const dl = document.createElement('div')
  dl.innerHTML = html
  expect([...dl.querySelectorAll('dt')].map((x) => x.textContent)).toEqual(['Statut', 'Note', 'A<b>'])
  expect([...dl.querySelectorAll('dd')].map((x) => x.textContent)).toEqual(['Lu', '5', 'x & y'])
  expect(html).not.toContain('<b>')
  expect(sp.proprietes(n('a'))).toBe('')
  expect(sp.proprietes({ props: 'pas un objet' })).toBe('')
})

test('déplacer une mère propose d’emmener ses sous-pages ; accepter les déplace, refuser les laisse', () => {
  n('a').folder = id('f')
  sp.proposerDeplacement(n('a'))
  const fenetre = document.querySelector('#overlay')
  expect(fenetre.textContent).toContain('Déplacer aussi sa sous-page\xA0?') // « Tarte » y est déjà, « Soupes » est à la corbeille
  executer('close')
  expect(n('b').folder).toBe('')

  n('c').folder = ''
  sp.proposerDeplacement(n('a'))
  expect(fenetre.textContent).toContain('Déplacer aussi ses 2 sous-pages\xA0?')
  expect(fenetre.textContent).toContain('dans «\xA0Cuisine\xA0»')
  executer('accept')
  expect([n('b').folder, n('c').folder, n('d').folder]).toEqual([id('f'), id('f'), ''])
  expect(n('b').edited).toBe(10)

  // Plus rien à emmener : aucune question.
  sp.proposerDeplacement(n('a'))
  expect(fenetre.innerHTML).toBe('')
})

// @vitest-environment jsdom
// Exploration de l'Univers, côté écran : ce que les quatre accroches de vues/univers.js rendent, et le temps qui
// passe par `etat.galaxie.montrer(ids)` quand la galaxie sait le faire, sinon par un nouveau dessin de l'Univers.
import { test, expect, beforeEach, afterEach, vi } from 'vitest'

document.body.innerHTML = '<aside></aside><main></main><div id="overlay"></div><div id="toast"></div><div id="error"></div>'

// L'Univers lui-même (canvas) et le répartiteur d'actions ne sont pas chargés : ils sont remplacés par le strict nécessaire.
vi.mock('../../interface/src/vues/univers.js', () => ({ afficherUnivers: vi.fn(), apercuNote: vi.fn() }))
vi.mock('../../interface/src/vues/navigation.js', () => ({ ACTIONS: {} }))

const { etat } = await import('../../interface/src/etat.js')
const { explorer, barreExploration, brancherExploration, actionsApercu } = await import('../../interface/src/vues/exploration.js')
const { afficherUnivers, apercuNote } = await import('../../interface/src/vues/univers.js')
const { ACTIONS } = await import('../../interface/src/vues/navigation.js')
const { filtresVides, DUREE_LECTURE, PAS_TEMPS } = await import('../../interface/src/univers/filtres.js')

const JOUR = 864e5
const MAINTENANT = new Date(2026, 11, 13, 12).getTime()
const ID = (n) => n.toString(16).padStart(24, '0')
const note = (n, champs) => ({ id: ID(n), title: 'Note ' + n, tags: [], body: '', folder: '', edited: MAINTENANT, ...champs })
// Cinq notes créées à cent jours d'écart ; 1 ↔ 2, 2 → 3 ; 4 et 5 sont isolées.
const espace = () => ({
  version: 2,
  folders: [],
  projects: [],
  prefs: { lang: 'fr', name: 'Mon univers' },
  notes: [
    note(1, { body: '<p>Voir [[Note 2]]</p>', tags: ['idee'], fav: true, created: MAINTENANT - 400 * JOUR }),
    note(2, { body: '<p>[[Note 1]] et [[Note 3]]</p>', tags: ['projet'], created: MAINTENANT - 300 * JOUR }),
    note(3, { tags: ['projet'], created: MAINTENANT - 200 * JOUR }),
    note(4, { title: 'Fleurs & <jardins>', created: MAINTENANT - 100 * JOUR }),
    note(5, { edited: MAINTENANT - 500 * JOUR }),
  ],
})
const main = document.querySelector('main')
const un = (selecteur) => main.querySelector(selecteur)
const numeros = (liste) => [...liste].map((x) => parseInt(x.id ?? x, 16)).sort()

// Ce que fait vues/univers.js à chaque dessin : demander les notes, poser l'en-tête, créer une galaxie, brancher.
let galaxieSaitMontrer = false
let appelsMontrer = []
let dessinees = []
function dessiner() {
  const toutes = etat.espace.notes
  dessinees = explorer(toutes, toutes)
  main.innerHTML =
    '<div class="top"><div class="grow"><h1>Mon univers</h1><small>' + dessinees.length + ' notes</small></div>' +
    barreExploration() +
    '</div><div id="panel"></div>' +
    (dessinees.length ? '' : '<div class="noStars"><h2>Ta première étoile</h2></div>')
  etat.galaxie = galaxieSaitMontrer ? { montrer: (ids) => appelsMontrer.push(ids) } : {}
  brancherExploration()
}
const cliquer = (action, argument) => ACTIONS[action](argument)
const curseur = () => un('#temps input[type=range]')
const glisser = (position) => {
  curseur().value = position
  curseur().dispatchEvent(new Event('input', { bubbles: true }))
}
const lacher = () => curseur().dispatchEvent(new Event('change', { bubbles: true }))

beforeEach(() => {
  vi.useFakeTimers({ now: MAINTENANT })
  etat.espace = espace()
  etat.prefs = etat.espace.prefs
  Object.assign(etat.exploration, filtresVides())
  galaxieSaitMontrer = false
  appelsMontrer = []
  vi.mocked(afficherUnivers).mockReset().mockImplementation(dessiner)
  vi.mocked(apercuNote).mockReset().mockImplementation(() => (un('#panel').innerHTML = ''))
  dessiner()
  vi.mocked(afficherUnivers).mockClear()
})
afterEach(() => vi.useRealTimers())

test('les filtres sont un état de l’écran, vide au départ', () => {
  expect(etat.exploration).toEqual(filtresVides())
})

test('sans filtre, toutes les notes sont montrées et l’en-tête ne gagne qu’un bouton « Explorer »', () => {
  expect(dessinees).toEqual(etat.espace.notes)
  const ajout = document.createElement('div')
  ajout.innerHTML = barreExploration()
  expect(ajout.children.length).toBe(1)
  const bouton = ajout.firstElementChild
  expect(bouton.dataset.a).toBe('explorer')
  expect(bouton.className).toBe('glass')
  expect(bouton.textContent).toBe('Explorer')
  expect(un('#temps')).toBeNull()
})

test('le bouton « Explorer » ouvre le panneau des filtres, et le referme', () => {
  cliquer('explorer')
  expect(un('#panel .popover h2').textContent).toBe('Explorer')
  expect([...main.querySelectorAll('#panel [data-explo]')].map((c) => c.dataset.explo)).toEqual(['periode', 'etiquette', 'favoris', 'isolees'])
  expect([...un('[data-explo=periode]').options].map((o) => o.textContent)).toEqual(['Tout', '7 derniers jours', '30 derniers jours', 'Cette année'])
  expect([...un('[data-explo=etiquette]').options].map((o) => o.textContent)).toEqual(['Toutes', 'idee', 'projet'])
  expect(un('#panel [data-a=exploTemps]').textContent).toBe('Remonter le temps')
  // Aucun réglage enregistré : rien ne porte data-pref, que les Réglages écoutent.
  expect(un('#panel [data-pref]')).toBeNull()
  cliquer('explorer')
  expect(apercuNote).toHaveBeenCalled()
  expect(un('#panel').innerHTML).toBe('')
})

test('choisir un filtre redessine l’Univers avec les notes qui restent, et le panneau reste ouvert', () => {
  cliquer('explorer')
  const choix = un('[data-explo=etiquette]')
  choix.value = 'projet'
  choix.dispatchEvent(new Event('change', { bubbles: true }))
  expect(etat.exploration.etiquette).toBe('projet')
  expect(afficherUnivers).toHaveBeenCalledTimes(1)
  expect(numeros(dessinees)).toEqual([2, 3])
  expect(un('[data-explo=etiquette]').value).toBe('projet')
  const favoris = un('[data-explo=favoris]')
  favoris.checked = true
  favoris.dispatchEvent(new Event('change', { bubbles: true }))
  expect(numeros(dessinees)).toEqual([])
  expect(un('[data-explo=favoris]').checked).toBe(true)
})

test('un filtre actif allume le bouton « Explorer » et fait apparaître de quoi tout effacer d’un clic', () => {
  expect(un('.top [data-a=exploRaz]')).toBeNull()
  etat.exploration.favoris = true
  dessiner()
  expect(un('.top [data-a=explorer]').className).toBe('glass on')
  expect(un('.top [data-a=exploRaz]').getAttribute('aria-label')).toBe('Effacer les filtres')
  etat.exploration.centre = ID(2)
  cliquer('exploRaz')
  expect(etat.exploration).toEqual(filtresVides())
  expect(dessinees.length).toBe(5)
  expect(un('.top [data-a=explorer]').className).toBe('glass')
  expect(un('.top [data-a=exploRaz]')).toBeNull()
})

test('« Notes isolées » ne garde que les notes sans lien, entrant ou sortant', () => {
  etat.exploration.isolees = true
  dessiner()
  expect(numeros(dessinees)).toEqual([4, 5])
})

test('quand aucun filtre ne laisse de note, l’écran le dit et propose d’effacer les filtres', () => {
  Object.assign(etat.exploration, { favoris: true, etiquette: 'projet' })
  dessiner()
  expect(un('.noStars h2').textContent).toBe('Aucune note ne correspond')
  expect(un('.noStars [data-a=exploRaz]').textContent).toBe('Effacer les filtres')
})

test('l’aperçu d’une note propose « Voir ses liens » si elle en a', () => {
  const [n1, , , n4] = etat.espace.notes
  expect(actionsApercu(n4)).toBe('')
  const ajout = document.createElement('div')
  ajout.innerHTML = actionsApercu(n1)
  expect(ajout.firstElementChild.dataset.a).toBe('exploCentre:' + n1.id)
  expect(ajout.textContent).toBe('Voir ses liens')
})

test('« Voir ses liens » ne garde que la note et ses voisines ; la pastille de l’en-tête la nomme et en sort', () => {
  cliquer('exploCentre', ID(2))
  expect(numeros(dessinees)).toEqual([1, 2, 3])
  const pastille = un('.top [data-a=exploCentre]')
  expect(pastille.textContent).toBe('Note 2')
  expect(pastille.getAttribute('aria-label')).toBe('Revenir à tout l’univers')
  // Centré sur une note, son aperçu ne repropose pas ses liens ; celui d'une voisine permet de sauter vers elle.
  expect(actionsApercu(etat.espace.notes[1])).toBe('')
  expect(actionsApercu(etat.espace.notes[2])).toContain('exploCentre:' + ID(3))
  cliquer('exploCentre')
  expect(etat.exploration.centre).toBe('')
  expect(dessinees.length).toBe(5)
  expect(un('.top [data-a=exploCentre]')).toBeNull()
})

test('le titre de la note centrée est échappé dans la pastille', () => {
  etat.espace.notes[3].body = '<p>[[Note 5]]</p>'
  cliquer('exploCentre', ID(4))
  expect(un('.top [data-a=exploCentre] .cut').innerHTML).toBe('Fleurs &amp; &lt;jardins&gt;')
})

test('si la note centrée n’est plus lisible (supprimée, verrouillée), le centre est oublié', () => {
  cliquer('exploCentre', ID(2))
  etat.espace.notes.splice(1, 1)
  dessiner()
  expect(etat.exploration.centre).toBe('')
  expect(dessinees.length).toBe(4)
})

test('si l’étiquette choisie n’existe plus, le filtre est oublié', () => {
  etat.exploration.etiquette = 'disparue'
  dessiner()
  expect(etat.exploration.etiquette).toBe('')
  expect(dessinees.length).toBe(5)
})

// --- Le temps

test('« Remonter le temps » pose le curseur sur aujourd’hui, sans rien changer aux notes montrées', () => {
  cliquer('explorer')
  cliquer('exploTemps')
  expect(un('#panel').innerHTML).toBe('')
  expect(etat.exploration.temps).toMatchObject({ debut: MAINTENANT - 500 * JOUR, fin: MAINTENANT, date: MAINTENANT, lecture: false })
  expect(curseur().value).toBe(String(PAS_TEMPS))
  expect(un('#temps b').textContent).toBe('13 déc. 2026')
  expect(un('#temps small').textContent).toBe('5 notes')
  expect(dessinees.length).toBe(5)
  // La barre du temps est placée avant le panneau : elle ne le recouvre pas.
  expect(un('#temps').nextElementSibling.id).toBe('panel')
})

test('sans `montrer`, déplacer le curseur redessine l’Univers au lâcher, avec les notes créées jusque-là', () => {
  cliquer('exploTemps')
  vi.mocked(afficherUnivers).mockClear()
  glisser(PAS_TEMPS / 2)
  // Pendant le glissement : la date et le compte suivent, l'Univers n'est pas redessiné (le curseur serait détruit).
  expect(un('#temps small').textContent).toBe('3 notes')
  expect(un('#temps b').textContent).toBe('7 avr. 2026')
  expect(afficherUnivers).not.toHaveBeenCalled()
  lacher()
  expect(afficherUnivers).toHaveBeenCalledTimes(1)
  expect(numeros(dessinees)).toEqual([1, 2, 5])
  expect(curseur().value).toBe(String(PAS_TEMPS / 2))
  // Lâcher sans que rien n'ait changé ne redessine pas.
  lacher()
  expect(afficherUnivers).toHaveBeenCalledTimes(1)
})

test('avec `montrer`, déplacer le curseur montre les notes sans redessiner l’Univers', () => {
  galaxieSaitMontrer = true
  dessiner()
  cliquer('exploTemps')
  // La galaxie garde toutes les notes (les positions ne bougent pas) ; seul `montrer` dit lesquelles se voient.
  expect(dessinees.length).toBe(5)
  expect(appelsMontrer.at(-1)).toBeNull()
  vi.mocked(afficherUnivers).mockClear()
  appelsMontrer = []
  glisser(PAS_TEMPS / 2)
  expect(afficherUnivers).not.toHaveBeenCalled()
  expect(appelsMontrer.length).toBe(1)
  expect(appelsMontrer[0]).toBeInstanceOf(Set)
  expect(numeros(appelsMontrer[0])).toEqual([1, 2, 5])
  expect(un('#temps small').textContent).toBe('3 notes')
  // Le compteur de l'en-tête suit ce qui est montré.
  expect(un('.top small').textContent).toBe('3 notes   ·   1 lien')
  // Un pas de curseur qui ne change pas les notes montrées n'appelle pas `montrer`.
  glisser(PAS_TEMPS / 2 + 1)
  expect(appelsMontrer.length).toBe(1)
  glisser(0)
  expect(numeros(appelsMontrer.at(-1))).toEqual([5])
  glisser(PAS_TEMPS)
  expect(appelsMontrer.at(-1)).toBeNull()
  expect(afficherUnivers).not.toHaveBeenCalled()
})

test('avec `montrer`, un nouveau dessin en cours de route (autre forme, autre filtre) remontre les mêmes notes', () => {
  galaxieSaitMontrer = true
  dessiner()
  cliquer('exploTemps')
  glisser(PAS_TEMPS / 2)
  appelsMontrer = []
  dessiner()
  expect(dessinees.length).toBe(5)
  expect(numeros(appelsMontrer.at(-1))).toEqual([1, 2, 5])
  expect(un('.top small').textContent).toBe('3 notes   ·   1 lien')
})

test('la lecture rejoue la création de l’univers en quinze secondes, puis s’arrête (avec `montrer`)', () => {
  galaxieSaitMontrer = true
  dessiner()
  cliquer('exploTemps')
  appelsMontrer = []
  vi.mocked(afficherUnivers).mockClear()
  expect(un('#temps [data-a=exploLecture]').getAttribute('aria-label')).toBe('Lecture')
  cliquer('exploLecture')
  // Lancée depuis aujourd'hui, la lecture repart de la première note.
  expect(etat.exploration.temps.lecture).toBe(true)
  expect(un('#temps [data-a=exploLecture]').getAttribute('aria-label')).toBe('Pause')
  expect(numeros(appelsMontrer.at(-1))).toEqual([5])
  expect(un('#temps small').textContent).toBe('1 note')
  vi.advanceTimersByTime(DUREE_LECTURE * 0.3)
  expect(numeros(appelsMontrer.at(-1))).toEqual([1, 5])
  vi.advanceTimersByTime(DUREE_LECTURE * 0.35)
  expect(numeros(appelsMontrer.at(-1))).toEqual([1, 2, 3, 5])
  expect(Number(curseur().value)).toBeGreaterThan(PAS_TEMPS * 0.6)
  expect(Number(curseur().value)).toBeLessThan(PAS_TEMPS * 0.7)
  vi.advanceTimersByTime(DUREE_LECTURE * 0.5)
  expect(appelsMontrer.at(-1)).toBeNull()
  expect(etat.exploration.temps).toMatchObject({ lecture: false, date: MAINTENANT })
  expect(un('#temps [data-a=exploLecture]').getAttribute('aria-label')).toBe('Lecture')
  expect(un('#temps small').textContent).toBe('5 notes')
  // Une note de plus à chaque étape, jamais de dessin complet.
  expect(appelsMontrer.map((ids) => (ids ? ids.size : 5))).toEqual([1, 2, 3, 4, 5])
  expect(afficherUnivers).not.toHaveBeenCalled()
  expect(vi.getTimerCount()).toBe(0)
})

test('la lecture marche aussi sans `montrer` : l’Univers est redessiné à chaque note qui apparaît', () => {
  cliquer('exploTemps')
  vi.mocked(afficherUnivers).mockClear()
  cliquer('exploLecture')
  expect(numeros(dessinees)).toEqual([5])
  vi.advanceTimersByTime(DUREE_LECTURE * 0.3)
  expect(numeros(dessinees)).toEqual([1, 5])
  expect(un('#temps [data-a=exploLecture]').getAttribute('aria-label')).toBe('Pause')
  vi.advanceTimersByTime(DUREE_LECTURE)
  expect(dessinees.length).toBe(5)
  expect(etat.exploration.temps.lecture).toBe(false)
  // Un dessin par note apparue (cinq), pas un par tic d'horloge.
  expect(afficherUnivers).toHaveBeenCalledTimes(5)
  expect(vi.getTimerCount()).toBe(0)
})

test('pause arrête la lecture là où elle est ; déplacer le curseur aussi', () => {
  galaxieSaitMontrer = true
  dessiner()
  cliquer('exploTemps')
  cliquer('exploLecture')
  vi.advanceTimersByTime(DUREE_LECTURE * 0.3)
  cliquer('exploLecture')
  const date = etat.exploration.temps.date
  expect(etat.exploration.temps.lecture).toBe(false)
  vi.advanceTimersByTime(DUREE_LECTURE)
  expect(etat.exploration.temps.date).toBe(date)
  expect(vi.getTimerCount()).toBe(0)
  cliquer('exploLecture')
  vi.advanceTimersByTime(1000)
  glisser(10)
  expect(etat.exploration.temps.lecture).toBe(false)
  expect(un('#temps [data-a=exploLecture]').getAttribute('aria-label')).toBe('Lecture')
  expect(vi.getTimerCount()).toBe(0)
})

test('fermer le temps revient à l’état normal', () => {
  for (const saitMontrer of [false, true]) {
    galaxieSaitMontrer = saitMontrer
    dessiner()
    cliquer('exploTemps')
    cliquer('exploLecture')
    vi.advanceTimersByTime(2000)
    cliquer('exploTempsFermer')
    expect(etat.exploration.temps).toBeNull()
    expect(un('#temps')).toBeNull()
    expect(dessinees.length).toBe(5)
    expect(un('.top small').textContent).toBe('5 notes')
    expect(vi.getTimerCount()).toBe(0)
  }
})

test('quitter l’Univers pendant la lecture la met en pause', () => {
  cliquer('exploTemps')
  cliquer('exploLecture')
  vi.advanceTimersByTime(1000)
  // Une autre vue remplace l'Univers : plus de galaxie, plus de barre du temps.
  etat.galaxie = null
  main.innerHTML = ''
  vi.advanceTimersByTime(1000)
  expect(etat.exploration.temps.lecture).toBe(false)
  expect(vi.getTimerCount()).toBe(0)
})

test('effacer les filtres ne ferme pas le temps : il a sa propre fermeture', () => {
  etat.exploration.etiquette = 'projet'
  dessiner()
  cliquer('exploTemps')
  glisser(0)
  lacher()
  expect(numeros(dessinees)).toEqual([2])
  cliquer('exploRaz')
  expect(etat.exploration.etiquette).toBe('')
  // Le temps reste ouvert, recadré sur la première de toutes les notes.
  expect(etat.exploration.temps).toMatchObject({ debut: MAINTENANT - 500 * JOUR, date: MAINTENANT - 300 * JOUR })
  expect(un('#temps')).not.toBeNull()
  expect(numeros(dessinees)).toEqual([1, 2, 5])
})

test('une fenêtre ouverte par-dessus l’Univers (réglages, recherche, aide) met la lecture en pause', () => {
  cliquer('exploTemps')
  cliquer('exploLecture')
  vi.advanceTimersByTime(1000)
  etat.genreFenetre = 'prefs'
  vi.mocked(afficherUnivers).mockClear()
  vi.advanceTimersByTime(DUREE_LECTURE)
  etat.genreFenetre = ''
  expect(etat.exploration.temps.lecture).toBe(false)
  // Aucun dessin de l'Univers pendant ce temps : il refermerait la fenêtre.
  expect(afficherUnivers).not.toHaveBeenCalled()
  expect(vi.getTimerCount()).toBe(0)
})

test('le temps se combine aux filtres : le curseur part de la première note qui reste', () => {
  etat.exploration.etiquette = 'projet'
  dessiner()
  cliquer('exploTemps')
  expect(etat.exploration.temps.debut).toBe(MAINTENANT - 300 * JOUR)
  glisser(0)
  lacher()
  expect(numeros(dessinees)).toEqual([2])
})

test('en anglais, l’exploration parle anglais', () => {
  etat.prefs.lang = 'en'
  etat.exploration.favoris = true
  dessiner()
  expect(un('.top [data-a=explorer]').textContent).toBe('Explore')
  expect(un('.top [data-a=exploRaz]').getAttribute('aria-label')).toBe('Clear filters')
  cliquer('explorer')
  expect(un('#panel h2').textContent).toBe('Explore')
  expect([...main.querySelectorAll('#panel label')].map((l) => l.firstChild.textContent)).toEqual(['Period', 'Tag', 'Favorites only', 'Unlinked notes'])
  expect([...un('[data-explo=periode]').options].map((o) => o.textContent)).toEqual(['Any time', 'Last 7 days', 'Last 30 days', 'This year'])
  expect(un('[data-explo=etiquette]').options[0].textContent).toBe('All')
  expect(un('#panel [data-a=exploTemps]').textContent).toBe('Go back in time')
  etat.exploration.favoris = false
  const ajout = document.createElement('div')
  ajout.innerHTML = actionsApercu(etat.espace.notes[0])
  expect(ajout.textContent).toBe('Show links')
  cliquer('exploCentre', ID(2))
  expect(un('.top [data-a=exploCentre]').getAttribute('aria-label')).toBe('Back to the whole universe')
  cliquer('exploCentre')
  cliquer('exploTemps')
  expect(un('#temps b').textContent).toBe('Dec 13, 2026')
  expect(un('#temps small').textContent).toBe('5 notes')
  expect(un('#temps [data-a=exploLecture]').getAttribute('aria-label')).toBe('Play')
  expect(un('#temps [data-a=exploTempsFermer]').getAttribute('aria-label')).toBe('Close')
  glisser(0)
  expect(un('#temps small').textContent).toBe('1 note')
})

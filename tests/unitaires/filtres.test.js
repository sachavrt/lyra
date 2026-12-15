// Exploration de l'Univers : filtres, notes isolées, voisinage d'une note, croissance dans le temps, date de création.
import { test, expect } from 'vitest'
import {
  creeLe,
  dater,
  liensEntre,
  voisinage,
  etiquettesDe,
  debutPeriode,
  filtresVides,
  filtresActifs,
  filtrer,
  ouvrirTemps,
  recadrerTemps,
  positionTemps,
  placerTemps,
  notesAu,
  lire,
  mettreEnPause,
  avancer,
  PAS_TEMPS,
  DUREE_LECTURE,
} from '../../interface/src/univers/filtres.js'
import { chiffrerNote, dechiffrerNote } from '../../interface/src/chiffrement.js'

const JOUR = 864e5
// Un dimanche de décembre, à midi (heure locale) : loin de tout changement de jour ou d'année.
const MAINTENANT = new Date(2026, 11, 13, 12).getTime()
const note = (id, champs = {}) => ({ id, title: id, tags: [], body: '', folder: '', edited: MAINTENANT, ...champs })
const ids = (notes) => notes.map((n) => n.id)

// Un petit univers : a ↔ b, b → c, d cite un titre inconnu, e n'a aucun lien.
const UNIVERS = [
  note('a', { cite: ['b'], tags: ['idee'], fav: true, edited: MAINTENANT - 2 * JOUR, created: MAINTENANT - 400 * JOUR }),
  note('b', { cite: ['a', 'c'], tags: ['idee', 'projet'], edited: MAINTENANT - 20 * JOUR, created: MAINTENANT - 300 * JOUR }),
  note('c', { cite: [], tags: ['projet'], fav: true, edited: MAINTENANT - 200 * JOUR, created: MAINTENANT - 200 * JOUR }),
  note('d', { cite: ['inconnu'], tags: [], edited: MAINTENANT - 3 * JOUR }),
  note('e', { cite: [], tags: ['idee'], fav: true, edited: MAINTENANT - 500 * JOUR }),
]
const cites = (n) => n.cite || []
const LIENS = liensEntre(UNIVERS, cites)
const avec = (filtres) => ({ ...filtresVides(), ...filtres })
const filtre = (filtres, notes = UNIVERS) => ids(filtrer(notes, avec(filtres), { liens: LIENS, maintenant: MAINTENANT }))

// --- Date de création

test('la date de création d’une note est `created`, et à défaut sa dernière modification', () => {
  expect(creeLe({ edited: 50, created: 20 })).toBe(20)
  expect(creeLe({ edited: 50 })).toBe(50)
  expect(creeLe({ edited: 50, created: 'hier' })).toBe(50)
  expect(creeLe({ edited: 50, created: null })).toBe(50)
})

test('à l’enregistrement, une note sans date de création prend sa dernière modification, une fois pour toutes', () => {
  const notes = [{ id: 'a', edited: 100 }, { id: 'b', edited: 200, created: 150 }, { id: 'c', edited: 300, deleted: true }]
  expect(dater(notes)).toBe(notes)
  expect(notes.map((n) => n.created)).toEqual([100, 150, 300])
  // La note est modifiée plus tard : sa date de création ne bouge plus.
  notes[0].edited = 900
  dater(notes)
  expect(notes[0].created).toBe(100)
})

test('une note chiffrée (verrouillée ou Hors IA) n’est pas datée : sa date est peut-être dans le chiffré', () => {
  const notes = [{ id: 'a', edited: 100, box: 'chiffré', iv: 'x', salt: 'y' }, { id: 'b', edited: 200, boxa: 'chiffré', iv: 'x' }]
  dater(notes)
  expect(notes.some((n) => 'created' in n)).toBe(false)
})

test('une note verrouillée garde sa date de création : elle revient telle quelle au déverrouillage', () => {
  const cle = { key: new Uint8Array(32).fill(7), salt: 'c2Vs' }
  const claire = { id: 'a'.repeat(24), title: 'Secret', body: '<p>texte</p>', tags: [], folder: '', edited: 900, created: 100 }
  const enveloppe = chiffrerNote(claire, cle)
  dater([enveloppe])
  expect(dechiffrerNote(enveloppe, cle).created).toBe(100)
  expect(creeLe(dechiffrerNote(enveloppe, cle))).toBe(100)
})

// --- Liens

test('les liens relient deux notes par leur titre, sans doublon ni lien d’une note vers elle-même', () => {
  expect(LIENS).toEqual([['a', 'b'], ['b', 'c']])
  const notes = [note('x', { cite: ['x', 'y', 'y'] }), note('y', { cite: ['x'] })]
  expect(liensEntre(notes, cites)).toEqual([['x', 'y']])
})

test('les titres se comparent avec la clé donnée (accents, casse)', () => {
  const notes = [note('1', { title: 'Été', cite: [] }), note('2', { title: 'Lecture', cite: ['ETE'] })]
  const cle = (titre) => titre.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
  expect(liensEntre(notes, cites)).toEqual([])
  expect(liensEntre(notes, cites, cle)).toEqual([['2', '1']])
})

test('le voisinage d’une note : elle-même et ses voisines directes, liens sortants et entrants', () => {
  expect([...voisinage('b', LIENS)].sort()).toEqual(['a', 'b', 'c'])
  expect([...voisinage('c', LIENS)].sort()).toEqual(['b', 'c'])
  expect([...voisinage('e', LIENS)]).toEqual(['e'])
})

// --- Filtres

test('sans filtre, toutes les notes sont rendues, dans le même ordre', () => {
  expect(filtrer(UNIVERS, filtresVides(), { liens: LIENS, maintenant: MAINTENANT })).toEqual(UNIVERS)
  expect(filtresActifs(filtresVides())).toBe(false)
})

test('la période garde les notes modifiées depuis 7 jours, 30 jours, ou depuis le début de l’année', () => {
  expect(filtre({ periode: '7j' })).toEqual(['a', 'd'])
  expect(filtre({ periode: '30j' })).toEqual(['a', 'b', 'd'])
  expect(filtre({ periode: 'annee' })).toEqual(['a', 'b', 'c', 'd'])
  expect(debutPeriode('', MAINTENANT)).toBe(-Infinity)
  expect(debutPeriode('7j', MAINTENANT)).toBe(MAINTENANT - 7 * JOUR)
  expect(debutPeriode('annee', MAINTENANT)).toBe(new Date(2026, 0, 1).getTime())
  // Une période inconnue (état venu d'ailleurs) ne filtre rien.
  expect(filtre({ periode: 'siecle' })).toEqual(['a', 'b', 'c', 'd', 'e'])
})

test('l’étiquette garde les notes qui la portent', () => {
  expect(filtre({ etiquette: 'projet' })).toEqual(['b', 'c'])
  expect(filtre({ etiquette: 'absente' })).toEqual([])
  expect(filtre({ etiquette: 'idee' }, [...UNIVERS, { id: 'z', edited: 1 }])).toEqual(['a', 'b', 'e'])
})

test('les étiquettes présentes sont listées une fois chacune, dans l’ordre alphabétique', () => {
  expect(etiquettesDe(UNIVERS)).toEqual(['idee', 'projet'])
  expect(etiquettesDe([note('1', { tags: ['Zèbre', 'été', 'atelier'] }), { id: '2' }])).toEqual(['atelier', 'été', 'Zèbre'])
})

test('« Favoris seulement » garde les favoris', () => {
  expect(filtre({ favoris: true })).toEqual(['a', 'c', 'e'])
})

test('« Notes isolées » garde celles qui n’ont aucun lien, entrant ou sortant', () => {
  // c ne cite personne mais b la cite : elle n'est pas isolée. d cite un titre qui n'existe pas : elle l'est.
  expect(filtre({ isolees: true })).toEqual(['d', 'e'])
})

test('une note isolée le reste même si ses voisines sont masquées par un autre filtre', () => {
  // Les liens se comptent parmi toutes les notes lisibles, pas parmi les notes affichées.
  expect(filtre({ isolees: true }, UNIVERS.filter((n) => n.id !== 'b'))).toEqual(['d', 'e'])
})

test('les filtres se combinent', () => {
  expect(filtre({ periode: '30j', etiquette: 'idee' })).toEqual(['a', 'b'])
  expect(filtre({ favoris: true, etiquette: 'idee' })).toEqual(['a', 'e'])
  expect(filtre({ favoris: true, isolees: true })).toEqual(['e'])
  expect(filtre({ periode: '7j', isolees: true })).toEqual(['d'])
  expect(filtre({ periode: '7j', etiquette: 'projet', favoris: true, isolees: true })).toEqual([])
  for (const f of [{ periode: '7j' }, { etiquette: 'idee' }, { favoris: true }, { isolees: true }]) expect(filtresActifs(avec(f))).toBe(true)
})

test('centré sur une note, il ne reste qu’elle et ses voisines directes', () => {
  expect(filtre({ centre: 'b' })).toEqual(['a', 'b', 'c'])
  expect(filtre({ centre: 'c' })).toEqual(['b', 'c'])
  expect(filtre({ centre: 'e' })).toEqual(['e'])
  // Le centre se combine aux autres filtres.
  expect(filtre({ centre: 'b', favoris: true })).toEqual(['a', 'c'])
  // Être centré sur une note n'est pas un filtre du panneau : le bouton « Explorer » ne s'allume pas pour ça.
  expect(filtresActifs(avec({ centre: 'b' }))).toBe(false)
})

// --- Le temps

test('le temps s’ouvre sur aujourd’hui, de la première note créée à maintenant', () => {
  const temps = ouvrirTemps(UNIVERS, MAINTENANT)
  expect(temps).toEqual({ debut: MAINTENANT - 500 * JOUR, fin: MAINTENANT, date: MAINTENANT, lecture: false })
  expect(positionTemps(temps)).toBe(PAS_TEMPS)
  expect(ids(notesAu(UNIVERS, temps))).toEqual(['a', 'b', 'c', 'd', 'e'])
})

test('sans aucune note, le temps tient en un point', () => {
  const temps = ouvrirTemps([], MAINTENANT)
  expect(temps).toMatchObject({ debut: MAINTENANT, fin: MAINTENANT, date: MAINTENANT })
  expect(positionTemps(temps)).toBe(PAS_TEMPS)
  expect(placerTemps(temps, 0).date).toBe(MAINTENANT)
})

test('le curseur va de la première note à aujourd’hui ; à chaque position, les notes créées jusque-là', () => {
  const temps = ouvrirTemps(UNIVERS, MAINTENANT)
  const debut = placerTemps(temps, 0)
  expect(debut.date).toBe(temps.debut)
  expect(ids(notesAu(UNIVERS, debut))).toEqual(['e'])
  const milieu = placerTemps(temps, PAS_TEMPS / 2)
  expect(milieu.date).toBe(MAINTENANT - 250 * JOUR)
  expect(positionTemps(milieu)).toBe(PAS_TEMPS / 2)
  // a (créée il y a 400 jours), b (300) et e (500) existent ; c (200) et d (3, sans `created`) pas encore.
  expect(ids(notesAu(UNIVERS, milieu))).toEqual(['a', 'b', 'e'])
  expect(placerTemps(temps, PAS_TEMPS).date).toBe(MAINTENANT)
  // Hors des bornes, le curseur reste aux extrémités.
  expect(placerTemps(temps, -5).date).toBe(temps.debut)
  expect(placerTemps(temps, PAS_TEMPS * 3).date).toBe(MAINTENANT)
})

test('au bout du curseur, tout se voit : même une note créée après l’ouverture du temps', () => {
  const temps = ouvrirTemps(UNIVERS, MAINTENANT)
  const notes = [...UNIVERS, note('f', { created: MAINTENANT + 5000, edited: MAINTENANT + 5000 })]
  expect(ids(notesAu(notes, temps))).toEqual(['a', 'b', 'c', 'd', 'e', 'f'])
  expect(filtre({ temps }, notes)).toEqual(['a', 'b', 'c', 'd', 'e', 'f'])
  // Un cran avant le bout, elle n'existe pas encore.
  expect(ids(notesAu(notes, placerTemps(temps, PAS_TEMPS - 1)))).toEqual(['a', 'b', 'c', 'd', 'e'])
})

test('la date du temps se combine aux filtres', () => {
  const temps = placerTemps(ouvrirTemps(UNIVERS, MAINTENANT), PAS_TEMPS / 2)
  expect(filtre({ temps })).toEqual(['a', 'b', 'e'])
  expect(filtre({ temps, favoris: true })).toEqual(['a', 'e'])
})

test('la lecture rejoue toute la durée en une quinzaine de secondes, que l’univers ait dix jours ou dix ans', () => {
  expect(DUREE_LECTURE).toBe(15000)
  for (const jours of [10, 3650]) {
    let temps = lire(ouvrirTemps([note('n', { created: MAINTENANT - jours * JOUR })], MAINTENANT))
    // Lancée depuis la fin, la lecture repart du début.
    expect(temps).toMatchObject({ lecture: true, date: MAINTENANT - jours * JOUR })
    temps = avancer(temps, DUREE_LECTURE / 2)
    expect(temps.date).toBe(MAINTENANT - (jours / 2) * JOUR)
    expect(temps.lecture).toBe(true)
    temps = avancer(temps, DUREE_LECTURE / 2)
    // Arrivée à aujourd'hui, elle s'arrête.
    expect(temps).toMatchObject({ lecture: false, date: MAINTENANT })
  }
})

test('la lecture reprend là où le curseur est posé, se met en pause, et ne dépasse jamais aujourd’hui', () => {
  const ouvert = ouvrirTemps(UNIVERS, MAINTENANT)
  let temps = lire(placerTemps(ouvert, PAS_TEMPS / 2))
  expect(temps.date).toBe(MAINTENANT - 250 * JOUR)
  temps = mettreEnPause(avancer(temps, DUREE_LECTURE / 10))
  expect(temps).toMatchObject({ lecture: false, date: MAINTENANT - 200 * JOUR })
  // En pause, le temps n'avance pas.
  expect(avancer(temps, 5000)).toEqual(temps)
  expect(avancer(lire(temps), 60000)).toMatchObject({ lecture: false, date: MAINTENANT })
  // Déplacer le curseur arrête la lecture.
  expect(placerTemps(lire(temps), 10).lecture).toBe(false)
})

test('quand les notes affichées changent, le temps se recadre sur la première d’entre elles', () => {
  const temps = placerTemps(ouvrirTemps(UNIVERS, MAINTENANT), 0)
  // Sans la note e (la plus ancienne), le début avance à la note a ; la date suit pour rester dans les bornes.
  const recadre = recadrerTemps(temps, UNIVERS.filter((n) => n.id !== 'e'))
  expect(recadre).toMatchObject({ debut: MAINTENANT - 400 * JOUR, fin: MAINTENANT, date: MAINTENANT - 400 * JOUR })
  expect(recadrerTemps(ouvrirTemps(UNIVERS, MAINTENANT), UNIVERS).date).toBe(MAINTENANT)
})

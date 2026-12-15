// Exploration de l'Univers : filtres, notes isolées, voisinage d'une note, croissance dans le temps.
// Fonctions pures, sans état ni écran (ce fichier ne dépend de rien). L'écran est dans vues/exploration.js.

const JOUR = 864e5

// --- La date de création d'une note

// `created` (millisecondes) est facultatif : une note d'avant la 2.3 n'a que `edited`, sa dernière modification.
export const creeLe = (note) => (Number.isFinite(note.created) ? note.created : note.edited)

// À l'enregistrement : toute note qui n'a pas de date de création prend sa dernière modification, une fois pour toutes.
// Une note chiffrée (verrouillée par code, ou Hors IA sans la clé d'appareil) est laissée telle quelle : sa date de
// création est peut-être dans le chiffré, et un champ posé à côté la remplacerait au déverrouillage.
export function dater(notes) {
  for (const note of notes) if (note.created === undefined && !note.box && !note.boxa) note.created = note.edited
  return notes
}

// --- Les liens entre notes

// Les liens entre ces notes : paires [source, cible] d'identifiants, sans doublon ni lien d'une note vers elle-même
// (a → b et b → a ne font qu'un lien). `titresCites(note)` rend les titres que la note cite ([[Titre]]) ;
// `cle(titre)` rend deux titres comparables (accents, casse). Même règle que le dessin de l'Univers.
export function liensEntre(notes, titresCites, cle = (titre) => titre) {
  const parTitre = new Map(notes.map((note) => [cle(note.title), note.id]))
  const vus = new Set()
  const liens = []
  for (const note of notes)
    for (const titre of titresCites(note)) {
      const cible = parTitre.get(cle(titre))
      const paire = [note.id, cible].sort().join(':')
      if (!cible || cible === note.id || vus.has(paire)) continue
      vus.add(paire)
      liens.push([note.id, cible])
    }
  return liens
}

// Une note et ses voisines directes (liens sortants et entrants) : un ensemble d'identifiants.
export function voisinage(id, liens) {
  const voisines = new Set([id])
  for (const [source, cible] of liens) {
    if (source === id) voisines.add(cible)
    if (cible === id) voisines.add(source)
  }
  return voisines
}

// --- Les filtres

// `periode` : '' (tout), '7j', '30j' ou 'annee'. `centre` : identifiant de la note dont on regarde les liens.
// `temps` : l'état du temps (voir plus bas) quand on remonte le temps, sinon null.
export const filtresVides = () => ({
  periode: '',
  etiquette: '',
  favoris: false,
  isolees: false,
  centre: '',
  temps: null,
})

// Un des filtres du panneau « Explorer » est-il actif ? (Le centre et le temps ont leur propre commande à l'écran.)
export const filtresActifs = (filtres) => !!(filtres.periode || filtres.etiquette || filtres.favoris || filtres.isolees)

// Le début d'une période : les notes modifiées depuis sont gardées.
export function debutPeriode(periode, maintenant) {
  if (periode === '7j') return maintenant - 7 * JOUR
  if (periode === '30j') return maintenant - 30 * JOUR
  if (periode === 'annee') return new Date(new Date(maintenant).getFullYear(), 0, 1).getTime()
  return -Infinity
}

// Les étiquettes portées par ces notes, une fois chacune, dans l'ordre alphabétique.
export const etiquettesDe = (notes) =>
  [...new Set(notes.flatMap((note) => note.tags || []))].sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: 'base' }),
  )

// Les notes à montrer. `liens` : les liens entre toutes les notes lisibles (une note reste isolée, ou voisine,
// même si l'autre bout du lien est masqué par un filtre). Tous les filtres se combinent.
export function filtrer(notes, filtres, { liens = [], maintenant = Date.now() } = {}) {
  const depuis = debutPeriode(filtres.periode, maintenant)
  const liees = filtres.isolees ? new Set(liens.flat()) : null
  const voisines = filtres.centre ? voisinage(filtres.centre, liens) : null
  return notes.filter(
    (note) =>
      note.edited >= depuis &&
      (!filtres.etiquette || !!note.tags?.includes(filtres.etiquette)) &&
      (!filtres.favoris || !!note.fav) &&
      (!liees || !liees.has(note.id)) &&
      (!voisines || voisines.has(note.id)) &&
      (!filtres.temps || existeAu(note, filtres.temps)),
  )
}

// --- Le temps : l'univers tel qu'il était à une date

// Le curseur a PAS_TEMPS positions, de la première note créée (0) à aujourd'hui (PAS_TEMPS).
export const PAS_TEMPS = 1000
// La lecture rejoue toute la durée en quinze secondes, quelle que soit cette durée.
export const DUREE_LECTURE = 15000

// La note existe-t-elle à la date du temps ? Au bout du curseur (aujourd'hui), toutes existent, même une note
// créée depuis que le temps est ouvert ou datée par une horloge en avance.
const existeAu = (note, temps) => temps.date >= temps.fin || creeLe(note) <= temps.date

// L'univers tel qu'il était à la date du temps : les notes créées jusque-là.
export const notesAu = (notes, temps) => notes.filter((note) => existeAu(note, temps))

const premiereCreation = (notes, fin) => notes.reduce((debut, note) => Math.min(debut, creeLe(note)), fin)

// L'état du temps : { debut, fin, date, lecture }. Il s'ouvre sur aujourd'hui : rien ne change à l'écran.
export const ouvrirTemps = (notes, maintenant) => ({
  debut: premiereCreation(notes, maintenant),
  fin: maintenant,
  date: maintenant,
  lecture: false,
})

// Les notes à montrer ont changé (autre collection, autre filtre) : le début suit, la date reste dans les bornes.
export function recadrerTemps(temps, notes) {
  const debut = premiereCreation(notes, temps.fin)
  return { ...temps, debut, date: Math.max(debut, Math.min(temps.fin, temps.date)) }
}

export const positionTemps = ({ debut, fin, date }) =>
  fin > debut ? Math.round(((date - debut) / (fin - debut)) * PAS_TEMPS) : PAS_TEMPS

// Poser le curseur à une position arrête la lecture.
export function placerTemps(temps, position) {
  const part = Math.max(0, Math.min(PAS_TEMPS, position)) / PAS_TEMPS
  return { ...temps, lecture: false, date: Math.round(temps.debut + (temps.fin - temps.debut) * part) }
}

// Lancée depuis la fin, la lecture repart du début.
export const lire = (temps) => ({ ...temps, lecture: true, date: temps.date >= temps.fin ? temps.debut : temps.date })

export const mettreEnPause = (temps) => ({ ...temps, lecture: false })

// `ms` millisecondes de lecture plus tard. Arrivée à aujourd'hui, la lecture s'arrête.
export function avancer(temps, ms) {
  if (!temps.lecture) return temps
  const date = Math.round(temps.date + ((temps.fin - temps.debut) * ms) / DUREE_LECTURE)
  return date >= temps.fin ? { ...temps, date: temps.fin, lecture: false } : { ...temps, date }
}

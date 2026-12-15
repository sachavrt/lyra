// Exploration de l'Univers : filtres (période, étiquette, favoris), notes isolées, liens d'une note, croissance dans le temps.
// vues/univers.js appelle les quatre fonctions exportées ; tant que rien n'est actif, elles n'ajoutent à l'écran
// que le bouton « Explorer » de l'en-tête. Les règles (qui est montré, où en est le temps) sont dans univers/filtres.js.
import { etat } from '../etat.js'
import { un, echapper, icone, bouton, boutonIcone, option, pluriel, zonePrincipale, normaliser } from '../outils.js'
import { tr, localeDates } from '../i18n.js'
import { liensDe, titreDe } from '../donnees/acces.js'
import { ACTIONS } from './navigation.js'
import { afficherUnivers, apercuNote } from './univers.js'
import {
  filtresVides,
  filtresActifs,
  filtrer,
  liensEntre,
  voisinage,
  etiquettesDe,
  notesAu,
  ouvrirTemps,
  recadrerTemps,
  positionTemps,
  placerTemps,
  lire,
  mettreEnPause,
  avancer,
  PAS_TEMPS,
} from '../univers/filtres.js'

// Un état de l'écran, pas un réglage : rien de tout cela n'est enregistré.
etat.exploration ??= filtresVides()

// Le dernier dessin de l'Univers : `choisies` (collection ou projet du sélecteur), `toutes` (toutes les notes lisibles),
// `base` (ce que les filtres laissent, sans tenir compte du temps), `affichees` (ce que la galaxie a reçu),
// `montrees` (combien de notes la galaxie montre quand on remonte le temps).
let dessin = { choisies: [], toutes: [], base: [], affichees: [], montrees: 0, liens: null, liensBase: null }
// La galaxie sait-elle montrer une partie des notes sans tout redessiner (`montrer(ids)`) ? Relevé à chaque dessin.
let saitMontrer = false
let minuterie = 0

// Les liens entre toutes les notes lisibles. Calculés au besoin seulement : sans filtre, le dessin ne coûte rien de plus.
const liens = () => (dessin.liens ??= liensEntre(dessin.toutes, liensDe, normaliser))
const identifiants = (notes) => new Set(notes.map((note) => note.id))

// --- Les quatre accroches de vues/univers.js

// Les notes à montrer, parmi `notes` (déjà filtrées par collection ou projet). `toutes` : toutes les notes lisibles.
export function explorer(notes, toutes) {
  const e = etat.exploration
  // Une note centrée devenue illisible (supprimée, verrouillée) ou une étiquette disparue ne valent plus rien.
  if (e.centre && !toutes.some((note) => note.id === e.centre)) e.centre = ''
  if (e.etiquette && !toutes.some((note) => note.tags?.includes(e.etiquette))) e.etiquette = ''
  dessin = { choisies: notes, toutes, base: notes, affichees: notes, montrees: 0, liens: null, liensBase: null }
  dessin.base = filtrer(
    notes,
    { ...e, temps: null },
    { liens: e.isolees || e.centre ? liens() : [], maintenant: Date.now() },
  )
  if (e.temps) e.temps = recadrerTemps(e.temps, dessin.base)
  // Quand la galaxie sait montrer une partie des notes, elle les reçoit toutes : les positions ne bougent pas.
  dessin.affichees = e.temps && !saitMontrer ? notesAu(dessin.base, e.temps) : dessin.base
  return dessin.affichees
}

// HTML ajouté dans l'en-tête de l'Univers, juste avant le bouton « Personnaliser ».
export function barreExploration() {
  installer()
  const e = etat.exploration
  const centre = e.centre && dessin.toutes.find((note) => note.id === e.centre)
  return (
    (centre
      ? bouton(
          'exploCentre',
          'Network',
          '<span class="cut">' + echapper(titreDe(centre)) + '</span>' + icone('X', 14),
          'glass centre',
          tr('Revenir à tout l’univers'),
        )
      : '') +
    bouton('explorer', 'Compass', tr('Explorer'), 'glass' + (filtresActifs(e) ? ' on' : '')) +
    (filtresActifs(e) ? boutonIcone('exploRaz', 'X', tr('Effacer les filtres'), 'glass') : '')
  )
}

// Appelée après chaque dessin de l'Univers.
export function brancherExploration() {
  const e = etat.exploration
  saitMontrer = typeof etat.galaxie?.montrer === 'function'
  // Les filtres ne laissent aucune note : le message « Ta première étoile » ne convient pas.
  const vide = !dessin.affichees.length && (filtresActifs(e) || e.centre) && un('.noStars', zonePrincipale)
  if (vide)
    vide.innerHTML =
      '<h2>' +
      tr('Aucune note ne correspond') +
      '</h2><p>' +
      tr('Change les filtres ou efface-les pour revoir tout ton univers.') +
      '</p>' +
      bouton('exploRaz', '', tr('Effacer les filtres'), 'primary')
  if (!e.temps?.lecture) arreterLecture()
  if (!e.temps) return
  const visibles = notesAu(dessin.base, e.temps)
  // La galaxie vient de changer de savoir-faire (cas d'école) : on redessine avec ce qu'elle attend.
  if (dessin.affichees.length !== (saitMontrer ? dessin.base : visibles).length) return afficherUnivers()
  un('#panel', zonePrincipale).insertAdjacentHTML('beforebegin', barreTemps(visibles.length))
  const curseur = un('#temps input', zonePrincipale)
  curseur.oninput = () => {
    arreterLecture()
    e.temps = placerTemps(e.temps, Number(curseur.value))
    suivreTemps(true)
  }
  curseur.onchange = () => suivreTemps()
  if (saitMontrer) montrerDansLaGalaxie(visibles)
  dessin.montrees = visibles.length
}

// HTML ajouté dans l'aperçu d'une note, après « Ouvrir la note » : « Voir ses liens », si elle en a.
export const actionsApercu = (note) =>
  note.id !== etat.exploration.centre && voisinage(note.id, liens()).size > 1
    ? bouton('exploCentre:' + note.id, '', tr('Voir ses liens'), 'soft')
    : ''

// --- Le panneau « Explorer »

const ligneChoix = (champ, libelle, choix) =>
  '<label class="pref">' +
  libelle +
  '<select data-explo="' +
  champ +
  '">' +
  choix.map(([valeur, texte]) => option(valeur, texte, etat.exploration[champ])).join('') +
  '</select></label>'

const ligneCase = (champ, libelle) =>
  '<label class="pref">' +
  libelle +
  '<input type="checkbox" ' +
  (etat.exploration[champ] ? 'checked' : '') +
  ' data-explo="' +
  champ +
  '"></label>'

const panneauOuvert = () => !!un('#panel [data-explo]', zonePrincipale)

function panneauExplorer() {
  const e = etat.exploration
  un('#panel', zonePrincipale).innerHTML =
    '<div class="popover explo"><header><h2>' +
    tr('Explorer') +
    '</h2>' +
    boutonIcone('dismiss', 'X', tr('Fermer'), 'push') +
    '</header>' +
    ligneChoix('periode', tr('Période'), [
      ['', tr('Tout', null, 'periode')],
      ['7j', tr('7 derniers jours')],
      ['30j', tr('30 derniers jours')],
      ['annee', tr('Cette année')],
    ]) +
    // Les étiquettes présentes dans la collection ou le projet choisi (ce que l'utilisateur a écrit ne se traduit pas).
    ligneChoix('etiquette', tr('Étiquette'), [
      ['', tr('Toutes', null, 'etiquettes')],
      ...etiquettesDe(e.etiquette ? [...dessin.choisies, { tags: [e.etiquette] }] : dessin.choisies).map((nom) => [
        nom,
        nom,
      ]),
    ]) +
    ligneCase('favoris', tr('Favoris seulement')) +
    ligneCase('isolees', tr('Notes isolées')) +
    '<div class="actions">' +
    bouton('exploTemps', 'Clock', tr('Remonter le temps'), 'soft' + (e.temps ? ' on' : '')) +
    (filtresActifs(e) ? bouton('exploRaz', '', tr('Effacer les filtres'), 'soft') : '') +
    '</div></div>'
}

// Redessine l'Univers en gardant le panneau ouvert s'il l'était, et le clavier là où il était.
function redessiner(aFocaliser = '') {
  const ouvert = panneauOuvert()
  afficherUnivers()
  ouvert && panneauExplorer()
  aFocaliser && un(aFocaliser, zonePrincipale)?.focus()
}

// Un filtre du panneau a changé.
document.addEventListener('change', (evenement) => {
  const champ = evenement.target.dataset?.explo
  if (!champ || !(champ in etat.exploration)) return
  etat.exploration[champ] = evenement.target.type === 'checkbox' ? evenement.target.checked : evenement.target.value
  redessiner('[data-explo="' + champ + '"]')
})

// « Personnaliser » referme son panneau s'il voit une ligne de réglage dans #panel : sans ceci, il prendrait
// le panneau « Explorer » pour le sien et il faudrait cliquer deux fois. On lui laisse la place avant qu'il regarde.
document.addEventListener(
  'click',
  (evenement) => {
    evenement.target.closest?.('[data-a="custom"]') && panneauOuvert() && (un('#panel', zonePrincipale).innerHTML = '')
  },
  true,
)

// --- Le temps

const dateDuTemps = (date) =>
  new Date(date).toLocaleDateString(localeDates(), { day: 'numeric', month: 'short', year: 'numeric' })

const libelleLecture = (lecture) => (lecture ? tr('Pause') : tr('Lecture', null, 'temps'))

const boutonLecture = (lecture) => boutonIcone('exploLecture', lecture ? 'Pause' : 'Play', libelleLecture(lecture))

// La barre du temps, au-dessus de la barre du bas : lecture, curseur, date, nombre de notes, fermeture.
const barreTemps = (nombre) =>
  '<div id="temps" class="glass">' +
  boutonLecture(etat.exploration.temps.lecture) +
  '<input type="range" min="0" max="' +
  PAS_TEMPS +
  '" step="1" value="' +
  positionTemps(etat.exploration.temps) +
  '" aria-label="' +
  echapper(tr('Remonter le temps')) +
  '" aria-valuetext="' +
  echapper(dateDuTemps(etat.exploration.temps.date)) +
  '"><b>' +
  dateDuTemps(etat.exploration.temps.date) +
  '</b><i></i><small>' +
  pluriel(nombre, 'note') +
  '</small>' +
  boutonIcone('exploTempsFermer', 'X', tr('Fermer')) +
  '</div>'

// Montre ces notes dans la galaxie sans la redessiner, et met le compteur de l'en-tête à jour (même texte que
// vues/univers.js : notes montrées, liens entre elles).
function montrerDansLaGalaxie(visibles) {
  const ids = identifiants(visibles)
  etat.galaxie.montrer(visibles.length === dessin.base.length ? null : ids)
  dessin.montrees = visibles.length
  dessin.liensBase ??= liensEntre(dessin.base, liensDe, normaliser)
  const nombreLiens = dessin.liensBase.filter(([source, cible]) => ids.has(source) && ids.has(cible)).length
  const compteur = un('.top small', zonePrincipale)
  if (compteur) compteur.textContent = pluriel(visibles.length, 'note') + '   \xB7   ' + pluriel(nombreLiens, 'lien')
}

// Le temps a bougé (curseur ou lecture) : la barre suit toujours ; la galaxie seulement si d'autres notes se voient.
// Sans `montrer`, il faut redessiner l'Univers : on attend que le curseur soit lâché (`enGlissant`), car redessiner
// le remplacerait sous le doigt.
function suivreTemps(enGlissant = false) {
  const temps = etat.exploration.temps
  const visibles = notesAu(dessin.base, temps)
  const barre = un('#temps', zonePrincipale)
  if (barre) {
    un('input', barre).value = positionTemps(temps)
    un('input', barre).setAttribute('aria-valuetext', dateDuTemps(temps.date))
    un('b', barre).textContent = dateDuTemps(temps.date)
    un('small', barre).textContent = pluriel(visibles.length, 'note')
    // Le bouton lecture ne change que d'icône et de nom : il reste en place, le clavier ne le perd pas.
    const lecture = un('[data-a=exploLecture]', barre)
    const libelle = libelleLecture(temps.lecture)
    if (lecture.getAttribute('aria-label') !== libelle) {
      lecture.innerHTML = icone(temps.lecture ? 'Pause' : 'Play')
      lecture.setAttribute('aria-label', libelle)
      lecture.title = libelle
    }
  }
  if (visibles.length === dessin.montrees) return
  if (saitMontrer && typeof etat.galaxie?.montrer === 'function') return montrerDansLaGalaxie(visibles)
  if (enGlissant) return
  const actif = document.activeElement?.closest?.('#temps') && document.activeElement
  redessiner(actif ? '#temps ' + (actif.dataset.a ? '[data-a="' + actif.dataset.a + '"]' : 'input') : '')
}

function arreterLecture() {
  clearInterval(minuterie)
  minuterie = 0
}

function lancerLecture() {
  arreterLecture()
  let dernier = Date.now()
  minuterie = setInterval(() => {
    const e = etat.exploration
    // L'Univers a été quitté, le temps fermé, ou une fenêtre ouverte par-dessus : la lecture se met en pause.
    if (!e.temps?.lecture || !etat.galaxie || etat.genreFenetre || !un('#temps', zonePrincipale)) {
      if (e.temps) e.temps = mettreEnPause(e.temps)
      return arreterLecture()
    }
    const maintenant = Date.now()
    e.temps = avancer(e.temps, maintenant - dernier)
    dernier = maintenant
    if (!e.temps.lecture) arreterLecture()
    suivreTemps()
  }, 50)
}

// --- Les actions (attributs data-a)

// Déclarées au premier dessin : ce module est chargé avant vues/navigation.js, ACTIONS n'existe pas encore à l'import.
let installe = false
function installer() {
  if (installe) return
  installe = true
  Object.assign(ACTIONS, {
    explorer: () => (panneauOuvert() ? apercuNote() : panneauExplorer()),
    // Tout remettre à zéro : les filtres du panneau et la note centrée. Le temps a sa propre fermeture, sur sa barre.
    exploRaz() {
      Object.assign(etat.exploration, filtresVides(), { temps: etat.exploration.temps })
      redessiner()
    },
    // « Voir ses liens » (avec l'identifiant de la note) ; sans identifiant, la pastille de l'en-tête : on en sort.
    exploCentre(id = '') {
      etat.exploration.centre = id
      afficherUnivers()
    },
    // « Remonter le temps » : ouvre la barre du temps (et la referme si elle est ouverte).
    exploTemps() {
      const e = etat.exploration
      arreterLecture()
      e.temps = e.temps ? null : ouvrirTemps(dessin.base, Date.now())
      afficherUnivers()
    },
    exploLecture() {
      const e = etat.exploration
      if (!e.temps) return
      e.temps = e.temps.lecture ? mettreEnPause(e.temps) : lire(e.temps)
      e.temps.lecture ? lancerLecture() : arreterLecture()
      suivreTemps()
    },
    exploTempsFermer() {
      arreterLecture()
      etat.exploration.temps = null
      afficherUnivers()
    },
  })
}

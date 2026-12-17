// Fenêtre des réglages et application de l'apparence.
import { etat } from './etat.js'
import { option, icone, bouton, un, champ, pluriel, zonePrincipale, zoneFenetre } from './outils.js'
import { COULEURS, REGLAGES_DEFAUT } from './donnees/exemples.js'
import { appeler, pontNatif } from './pont.js'
import { tr, trv, langue, LANGUES } from './i18n.js'
import { lignePoids } from './vues/poids.js'
import { enregistrer } from './donnees/enregistrement.js'
import { VUES } from './vues/volet.js'
import { ouvrirFenetre } from './vues/fenetre.js'
import { allerA, rouvrirNote } from './vues/navigation.js'
import { afficherUnivers } from './vues/univers.js'
import { dessinerCartes } from './vues/liste.js'
import { etatMisesAJour, sectionMisesAJour, chercherEnLigne } from './misesajour.js'
import { remplirSecours } from './vues/secours.js'
import { ligneARevoir } from './vues/recuperation.js'

// La langue de l'espace : la page l'annonce (attribut lang) et la coque est prévenue, pour refaire ses menus.
// La coque 2.1.0 ne connaît pas l'acte « lang » : son refus est ignoré, sans message ni erreur.
export function appliquerLangue() {
  document.documentElement.lang = langue()
  appeler('lang', langue()).catch(() => {})
}

// Le nom donné à l'univers tant que l'utilisateur n'en a pas choisi un.
export const nomUniversParDefaut = () => tr('Mon univers')

export function appliquerApparence() {
  let t = document.documentElement
  t.dataset.theme = etat.prefs.theme
  for (let e of ['accent', 'font', 'size', 'width', 'leading'])
    t.style.setProperty('--' + e, etat.prefs[e] + (['size', 'width'].includes(e) ? 'px' : ''))
  document.body.classList.toggle('hiddenSide', !etat.prefs.sidebar || etat.immersif)
}

export const reglageCurseur = (t, e, n, r, s = 1) =>
  '<label class="pref">' +
  e +
  '<output>' +
  etat.prefs[t] +
  '</output><input type="range" min="' +
  n +
  '" max="' +
  r +
  '" step="' +
  s +
  '" value="' +
  etat.prefs[t] +
  '" data-pref="' +
  t +
  '"></label>'

export const reglageCase = (t, e) =>
  '<label class="pref">' +
  e +
  '<input type="checkbox" ' +
  (etat.prefs[t] ? 'checked' : '') +
  ' data-pref="' +
  t +
  '"></label>'

export const reglageChoix = (t, e, n) =>
  '<label class="pref">' +
  e +
  '<select data-pref="' +
  t +
  '">' +
  n.map((r) => (Array.isArray(r) ? option(r[0], r[1], etat.prefs[t]) : option(r, r, etat.prefs[t]))).join('') +
  '</select></label>'

export const pastilles = (t) =>
  '<div class="swatches">' +
  COULEURS.map((e) =>
    bouton(
      'color:' + e,
      '',
      '<span style="background:' + e + '">' + (t === e ? icone('Check', 14) : '') + '</span>',
      '',
      e,
    ),
  ).join('') +
  '</div>'

// Les noms français des onglets sont des identifiants (data-a="tab:…", etat.ongletReglages) : seul le libellé est traduit.
const ONGLETS = ['Apparence', '\xC9criture', 'Confidentialit\xE9', 'Donn\xE9es', 'Mises \xE0 jour']

export function dessinerReglages() {
  let t = [
    reglageChoix('lang', tr('Langue'), LANGUES) +
      '<label class="pref">' +
      tr('Nom de l’univers') +
      ' ' +
      champ('universe', nomUniversParDefaut(), etat.prefs.name, 'maxlength="36"') +
      '</label>' +
      // Le thème enregistré reste « Nuit », « Graphite » ou « Papier ».
      reglageChoix(
        'theme',
        tr('Thème'),
        ['Nuit', 'Graphite', 'Papier'].map((e) => [e, trv(e)]),
      ) +
      '<div class="pref">' +
      tr('Accent') +
      pastilles(etat.prefs.accent) +
      '</div>' +
      reglageChoix(
        'start',
        tr('Au lancement'),
        VUES.map(([e, n, r]) => [e, trv(r)]),
      ) +
      reglageCase('sidebar', tr('Barre latérale')) +
      bouton('default', '', tr('Réinitialiser les réglages'), 'soft'),
    reglageChoix('font', tr('Police'), ['Inter', 'Georgia', 'Menlo', 'Helvetica']) +
      reglageCurseur('size', tr('Taille du texte'), 13, 26) +
      reglageCurseur('width', tr('Largeur de page'), 520, 1050, 10) +
      reglageCurseur('leading', tr('Interligne'), 1.2, 2.4, 0.1) +
      reglageCase('spell', tr('Correction orthographique')) +
      '<div class="sample">' +
      tr('Les meilleures idées commencent souvent par une question.') +
      '</div>',
    reglageCase('blur', tr('Verrouiller en quittant Lyra')) +
      reglageChoix('delay', tr('Inactivité avant verrouillage'), [
        [1, '1 minute'],
        [3, '3 minutes'],
        [5, '5 minutes'],
        [15, '15 minutes'],
        [30, '30 minutes'],
      ]) +
      '<p>' +
      tr(
        'Le cadenas protège chaque note ou conversation séparément. Quitter la page la verrouille immédiatement. Le contenu privé est exclu des recherches et de la carte. Les références dans les autres notes restent visibles.',
      ) +
      '</p><p>' +
      tr(
        'Un code à quatre chiffres offre une protection limitée contre une attaque sur une copie du fichier. Active FileVault sur ton Mac.',
      ) +
      '</p>',
    '<p>' +
      tr(
        '{elements} dans cet espace local, corbeille comprise. La sauvegarde inclut les images et conserve le chiffrement des éléments privés.',
        { elements: pluriel(etat.espace.notes.length, '\xE9l\xE9ment') },
      ) +
      '</p>' +
      lignePoids() +
      [
        ['backup', 'Download', tr('Sauvegarder tout l’espace')],
        ['load', 'Upload', tr('Restaurer une sauvegarde')],
        ['import', 'FilePlus2', tr('Importer des fichiers Markdown ou texte')],
        ['importNotion', 'Database', tr('Importer un export Notion')],
        ...(pontNatif ? [['finder', 'Folder', tr('Afficher le fichier dans le Finder')]] : []),
        ...(etat.espace.notes.some((e) => e.demo && !e.deleted)
          ? [['clearDemo', 'Trash2', tr('Retirer les notes d’exemple')]]
          : []),
      ]
        .map(([e, n, r]) => bouton(e, n, r, 'nav'))
        .join('') +
      // Ce que la lecture du fichier a dû mettre de côté (vues/recuperation.js) ; rien dans un espace sain.
      ligneARevoir() +
      // Le dossier de secours (vues/secours.js) : rempli après coup, et seulement si la coque le connaît.
      (pontNatif ? '<div id="secours"></div>' : ''),
    '<div id="maj" class="maj"><p>' + tr('Recherche…', null, 'maj') + '</p></div>',
  ][ONGLETS.indexOf(etat.ongletReglages)]
  ;(ouvrirFenetre(
    tr('Réglages'),
    '<div class="tabs">' +
      ONGLETS.map((e) => bouton('tab:' + e, '', trv(e), e === etat.ongletReglages ? 'chosen' : '')).join('') +
      '</div><div class="options">' +
      t +
      '</div>',
    'wide',
    'prefs',
  ),
    un('#universe') &&
      (un('#universe').oninput = (e) => {
        ;((etat.prefs.name = e.target.value || nomUniversParDefaut()),
          etat.galaxie && (un('h1', zonePrincipale).textContent = etat.prefs.name),
          enregistrer())
      }))
  remplirMisesAJour()
  remplirSecours()
}

// Ce que la coque a dit des versions à la dernière lecture, et où en est la recherche en ligne :
// rien, { etat: 'recherche' } pendant l'attente, puis la réponse (voir misesajour.js).
let etatMaj = null,
  rechercheEnLigne = null

const afficherMaj = () => un('#maj') && etatMaj && (un('#maj').innerHTML = sectionMisesAJour(etatMaj, rechercheEnLigne))

// L'onglet « Mises à jour » se remplit après coup : il faut interroger la coque.
function remplirMisesAJour() {
  if (etat.ongletReglages !== 'Mises \xE0 jour') return Promise.resolve()
  return etatMisesAJour()
    .then((e) => ((etatMaj = e), afficherMaj()))
    .catch(
      () => un('#maj') && (un('#maj').innerHTML = '<p>' + tr('Impossible de lire les versions installées.') + '</p>'),
    )
}

// « Rechercher en ligne » : la coque interroge github.com, et télécharge le paquet s'il y en a un plus récent.
// Seulement sur ce clic : rien ne lance cette recherche d'office.
export async function rechercherEnLigne() {
  if (rechercheEnLigne?.etat === 'recherche') return
  rechercheEnLigne = { etat: 'recherche' }
  afficherMaj()
  const reponse = await chercherEnLigne()
  if (reponse.etat !== 'disponible') return ((rechercheEnLigne = reponse), afficherMaj())
  // Le paquet est rangé sur le Mac : la lecture habituelle le trouve et propose de l'installer.
  rechercheEnLigne = null
  await remplirMisesAJour()
  etatMaj?.disponible || ((rechercheEnLigne = { etat: 'erreur' }), afficherMaj())
}

// En changeant d'onglet, la réponse d'une recherche terminée s'efface ; une recherche en cours continue.
export function oublierRechercheEnLigne() {
  rechercheEnLigne?.etat === 'recherche' || (rechercheEnLigne = null)
}

// La vue courante est redessinée, et la fenêtre des Réglages rouverte sur le même onglet.
function redessinerTout() {
  let n = etat.ongletReglages
  ;(etat.galaxie ? afficherUnivers() : etat.note ? rouvrirNote() : allerA(etat.vue, etat.collectionOuverte),
    (etat.ongletReglages = n),
    dessinerReglages())
}

// Changement de langue : toute l'interface se redessine tout de suite, et la coque est prévenue.
function changerLangue(nouvelle) {
  // Un univers qui porte encore son nom par défaut le garde, dit dans la nouvelle langue. Un nom saisi ne bouge pas.
  let parDefaut = etat.prefs.name === nomUniversParDefaut()
  etat.prefs.lang = nouvelle
  parDefaut && (etat.prefs.name = nomUniversParDefaut())
  ;(enregistrer(), appliquerLangue(), redessinerTout(), un('[data-pref="lang"]', zoneFenetre)?.focus())
}

export function reglageChange(t) {
  let e = t.dataset.pref
  if (e === 'lang') return changerLangue(t.value)
  ;((etat.prefs[e] =
    t.type === 'checkbox' ? t.checked : typeof REGLAGES_DEFAUT[e] == 'number' ? Number(t.value) : t.value),
    t.type === 'range' && (un('output', t.parentElement).textContent = etat.prefs[e]),
    appliquerApparence(),
    enregistrer(),
    e === 'sort' && dessinerCartes(),
    e === 'sidebar' && redessinerTout(),
    e === 'spell' && etat.editeur && (un('.tiptap').spellcheck = etat.prefs.spell && !etat.cleNote),
    etat.galaxie && etat.galaxie.refresh())
}

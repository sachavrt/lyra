// Les menus déroulants de Lyra. Chaque <select> de l'app garde son HTML et reste la source de vérité (valeur,
// événements `input` et `change`) : ce module remplace seulement le menu natif de macOS par un menu dessiné dans
// le style de l'app. Il n'y a rien à appeler : il suffit de l'importer, il écoute le document.
import { echapper, icone } from './outils.js'

// Le menu ouvert : { select, menu, lignes: [{ bouton, option }], actif, observateur, clavier }, ou null.
// `clavier` : ouvert au clavier (le focus reviendra au sélecteur) ou à la souris (le clavier reviendra à la page).
let ouvert = null
// Où la souris a appuyé pour ouvrir le menu : relâcher ailleurs, sur une ligne, la choisit (appuyer-glisser-relâcher).
let appui = null
// Un appui hors du menu le referme et s'arrête là, comme avec un menu natif : la suite du geste est avalée.
let avaler = !1
// La saisie de lettres : les touches tapées à la suite forment un début de libellé.
let saisie = ''
let finDeSaisie = 0

const MARGE = 8
const ECART = 6
// Au-delà (une quinzaine de lignes), le menu défile.
const HAUTEUR_MAX = 520
// Ouvert à la souris, le sélecteur prend le focus sans anneau, comme avec le menu natif ; le clavier le remontre.
const SOURIS = 'menuSouris'
const oublierSouris = () => document.body.classList.remove(SOURIS)

// Le <select> visé par un événement, si c'est une liste déroulante simple et utilisable.
const selectDe = (cible) => {
  const select = cible instanceof Element ? cible.closest('select') : null
  return select && !select.disabled && !select.multiple && select.size <= 1 ? select : null
}

const ligne = (option, rang) =>
  '<button type="button" role="option" tabindex="-1" data-i="' +
  rang +
  '" data-v="' +
  echapper(option.value) +
  '" aria-selected="' +
  option.selected +
  '"' +
  (option.disabled || option.parentElement.disabled ? ' aria-disabled="true"' : '') +
  '>' +
  (option.selected ? icone('Check', 14) : '<i></i>') +
  '<span class="cut">' +
  echapper(option.label) +
  '</span></button>'

function ouvrir(select, clavier = !1) {
  fermer()
  const options = [...select.options].filter((o) => !o.hidden)
  if (!options.length) return
  const menu = document.createElement('div')
  // Dans l'Univers (toujours sombre, quel que soit le thème), le menu prend les couleurs des panneaux de l'Univers.
  menu.className = 'menu' + (select.closest('.sky') ? ' ciel' : '')
  menu.setAttribute('role', 'listbox')
  let html = '',
    groupe = null
  options.forEach((option, rang) => {
    const parent = option.parentElement.tagName === 'OPTGROUP' ? option.parentElement : null
    parent && parent !== groupe && (html += '<h5>' + echapper(parent.label) + '</h5>')
    groupe = parent
    html += ligne(option, rang)
  })
  menu.innerHTML = html
  document.body.append(menu)
  const boutons = [...menu.querySelectorAll('[role=option]')]
  // Le sélecteur disparaît (changement de vue, écran redessiné) : son menu aussi.
  const observateur = new MutationObserver(() => select.isConnected || fermer())
  observateur.observe(document.body, { childList: !0, subtree: !0 })
  ouvert = { select, menu, lignes: options.map((option, rang) => ({ option, bouton: boutons[rang] })), actif: -1, observateur, clavier }
  placer()
  activer(
    options.findIndex((o) => o.selected),
    !0,
  )
  select.focus({ preventScroll: !0 })
}

// Sous le déclencheur (le bouton entier quand le <select> est posé dessus, invisible), au moins aussi large que lui ;
// au-dessus s'il manque de place en bas ; jamais hors de la fenêtre.
function placer() {
  const { select, menu } = ouvert
  const cadre = (select.closest('label.picker') || select).getBoundingClientRect()
  menu.style.minWidth = Math.max(180, Math.round(cadre.width)) + 'px'
  menu.style.maxHeight = Math.min(HAUTEUR_MAX, innerHeight - 2 * MARGE) + 'px'
  const { width: largeur, height: hauteur } = menu.getBoundingClientRect()
  // Dans une ligne de réglage, le sélecteur est calé à droite : le menu aussi.
  let gauche = select.closest('.pref') ? cadre.right - largeur : cadre.left,
    haut = cadre.bottom + ECART
  if (haut + hauteur > innerHeight - MARGE) {
    const auDessus = cadre.top - ECART - hauteur
    auDessus >= MARGE ? ((haut = auDessus), menu.classList.add('haut')) : (haut = innerHeight - MARGE - hauteur)
  }
  menu.style.left = Math.max(MARGE, Math.min(gauche, innerWidth - MARGE - largeur)) + 'px'
  menu.style.top = Math.max(MARGE, haut) + 'px'
}

export function fermer() {
  if (!ouvert) return
  const { select, clavier } = ouvert
  ouvert.observateur.disconnect()
  ouvert.menu.remove()
  ouvert = null
  saisie = ''
  // Ouvert à la souris : le sélecteur ne garde pas le focus. Sinon les raccourcis de la page (⌘A, ⌘Z…) ne
  // répondraient plus, et une lettre tapée ensuite changerait le choix sans rien dire.
  clavier || (document.activeElement === select && select.blur())
}

// La ligne active : celle que montre le clavier ou la souris. `centrer` la met en vue à l'ouverture.
function activer(rang, centrer) {
  const { lignes, menu } = ouvert
  lignes[ouvert.actif]?.bouton.classList.remove('actif')
  ouvert.actif = rang
  const bouton = lignes[rang]?.bouton
  if (!bouton) return
  bouton.classList.add('actif')
  const haut = bouton.offsetTop,
    bas = haut + bouton.offsetHeight
  if (centrer) menu.scrollTop = haut - (menu.clientHeight - bouton.offsetHeight) / 2
  else if (haut < menu.scrollTop) menu.scrollTop = haut - 6
  else if (bas > menu.scrollTop + menu.clientHeight) menu.scrollTop = bas - menu.clientHeight + 6
}

const utilisable = (rang) => !!ouvert.lignes[rang] && !ouvert.lignes[rang].bouton.hasAttribute('aria-disabled')

// La première ligne utilisable à partir de `rang`, dans le sens `pas` ; si aucune, la ligne active ne bouge pas.
function versLigne(rang, pas) {
  for (; rang >= 0 && rang < ouvert.lignes.length; rang += pas) if (utilisable(rang)) return activer(rang)
}

function choisir(rang) {
  if (!utilisable(rang)) return
  const { select, lignes, clavier } = ouvert
  const option = lignes[rang].option
  fermer()
  if (!option.selected) {
    option.selected = !0
    // Comme le menu natif : `input` puis `change`, qui remontent jusqu'au document.
    select.dispatchEvent(new Event('input', { bubbles: !0 }))
    select.dispatchEvent(new Event('change', { bubbles: !0 }))
  }
  // Au clavier, le focus revient au sélecteur, sauf si le choix vient d'ouvrir une fenêtre : le focus est à elle.
  clavier && select.isConnected && !document.querySelector('#overlay .modal') && select.focus({ preventScroll: !0 })
}

function sauterA(lettre) {
  const maintenant = Date.now()
  saisie = (maintenant > finDeSaisie ? '' : saisie) + lettre.toLowerCase()
  finDeSaisie = maintenant + 700
  const commence = (rang) => utilisable(rang) && ouvert.lignes[rang].option.label.trim().toLowerCase().startsWith(saisie)
  const rangs = ouvert.lignes.map((l, rang) => rang)
  // Une seule lettre répétée fait défiler les lignes qui commencent par elle.
  const depart = saisie.length === 1 ? ouvert.actif + 1 : 0
  const trouve = [...rangs.slice(depart), ...rangs.slice(0, depart)].find(commence)
  trouve !== undefined && activer(trouve)
}

// Le geste s'arrête ici : ni la suite du document, ni les autres écouteurs du document (ceux des listes) ne le voient.
const arreter = (e) => (e.preventDefault(), e.stopImmediatePropagation())

// --- Souris ---

// Un appui : hors du menu ouvert, il le referme et le geste s'arrête là (rien d'autre ne réagit en dessous).
document.addEventListener(
  'pointerdown',
  (e) => {
    avaler = !1
    ouvert || selectDe(e.target) || oublierSouris()
    if (!ouvert || ouvert.menu.contains(e.target)) return
    const select = selectDe(e.target)
    if (select === ouvert.select) return // rappuyer sur le sélecteur : c'est `mousedown` qui referme
    fermer()
    select || ((avaler = !0), arreter(e))
  },
  !0,
)

document.addEventListener(
  'mousedown',
  (e) => {
    if (avaler) return arreter(e)
    // Dans le menu : le focus reste sur le sélecteur.
    if (ouvert?.menu.contains(e.target)) return e.preventDefault()
    const select = e.button === 0 && selectDe(e.target)
    if (!select) return
    // Empêche le menu natif.
    e.preventDefault()
    document.body.classList.add(SOURIS)
    select.addEventListener('blur', oublierSouris, { once: !0 })
    ouvert?.select === select ? fermer() : (ouvrir(select), (appui = { x: e.clientX, y: e.clientY }))
  },
  !0,
)

for (const nom of ['pointerup', 'mouseup', 'click'])
  document.addEventListener(
    nom,
    (e) => {
      if (avaler) {
        arreter(e)
        nom === 'click' && (avaler = !1)
        return
      }
      if (!ouvert) return
      const bouton = e.target.closest?.('.menu [role=option]')
      // Appuyer sur le sélecteur, glisser jusqu'à une ligne, relâcher : la ligne est choisie, comme dans un menu de macOS.
      const glisse = nom === 'mouseup' && appui && Math.hypot(e.clientX - appui.x, e.clientY - appui.y) > 4
      nom === 'mouseup' && (appui = null)
      if ((nom === 'click' || glisse) && bouton && ouvert.menu.contains(bouton)) (arreter(e), choisir(Number(bouton.dataset.i)))
    },
    !0,
  )

// La souris et le clavier partagent la même ligne active.
document.addEventListener('mousemove', (e) => {
  const bouton = ouvert && e.target.closest?.('.menu [role=option]')
  bouton && Number(bouton.dataset.i) !== ouvert.actif && utilisable(Number(bouton.dataset.i)) && activer(Number(bouton.dataset.i))
})

// --- Clavier ---

document.addEventListener(
  'keydown',
  (e) => {
    if (e.isComposing) return
    if (!ouvert) {
      oublierSouris()
      // Sur un sélecteur fermé : ↓, ↑ et Espace ouvrent le menu (Entrée garde son rôle dans les fenêtres : valider).
      const select = selectDe(e.target)
      if (select && !e.metaKey && !e.ctrlKey && !e.altKey && ['ArrowDown', 'ArrowUp', ' '].includes(e.key)) (arreter(e), ouvrir(select, !0))
      return
    }
    if (e.key === 'Tab') return fermer()
    if (e.metaKey || e.ctrlKey) return fermer()
    arreter(e)
    const { actif, lignes } = ouvert
    if (e.key === 'Escape') fermer()
    else if (e.key === 'ArrowDown') versLigne(actif + 1, 1)
    else if (e.key === 'ArrowUp') versLigne(actif - 1, -1)
    else if (e.key === 'Home' || e.key === 'PageUp') versLigne(0, 1)
    else if (e.key === 'End' || e.key === 'PageDown') versLigne(lignes.length - 1, -1)
    else if (e.key === 'Enter' || (e.key === ' ' && !(saisie && Date.now() <= finDeSaisie))) actif < 0 ? fermer() : choisir(actif)
    else if (e.key.length === 1) sauterA(e.key)
  },
  !0,
)

// --- Ce qui referme le menu sans rien choisir ---

window.addEventListener('blur', fermer)
window.addEventListener('resize', fermer)
document.addEventListener('wheel', (e) => ouvert && !ouvert.menu.contains(e.target) && fermer(), { capture: !0, passive: !0 })

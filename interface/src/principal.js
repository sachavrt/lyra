// Point d'entrée : écouteurs globaux et démarrage.
// Le menu déroulant est chargé en premier : ses écouteurs passent avant ceux des listes (Échap referme le menu, rien d'autre).
import './menu.js'
import { appeler } from './pont.js'
import { ecrireMaintenant, enregistrer } from './donnees/enregistrement.js'
import { etat } from './etat.js'
import { fermerFenetre } from './vues/fenetre.js'
import { verrouillerNoteOuverte } from './vues/verrou.js'
import { executer, allerA, AVANT_DE_QUITTER } from './vues/navigation.js'
import { reglageChange, appliquerLangue, nomUniversParDefaut } from './reglages.js'
import { basculerTache } from './vues/taches.js'
import { un, tous, zoneFenetre, afficherErreur } from './outils.js'
import { apercuNote } from './vues/univers.js'
import { espaceVide, REGLAGES_DEFAUT } from './donnees/exemples.js'
import { lireEspace } from './donnees/format.js'
import { migrer } from './donnees/version.js'
import { dater } from './univers/filtres.js'
import './vues/gestion.js'
import './import/ecran.js'
import { demarrerEspaceIA } from './ia/pages.js'
import { ouvrirHorsIA, resteAChiffrer, suivreSauvegardes } from './donnees/horsia.js'
import './vues/horsia.js'
import { tr } from './i18n.js'

window.quitLyra = () => {
  // Un travail non enregistré hors des notes (un fichier de Structure modifié) retient la fermeture.
  if (AVANT_DE_QUITTER.some((retient) => retient())) return (appeler('stay'), !0)
  ecrireMaintenant().then((t) => {
    appeler(t !== !1 ? 'quit' : 'stay')
  })
  return !0
}

// La coque appelle ceci avant de recharger la fenêtre (mise à jour, retour arrière).
window.enregistrerLyra = () => ecrireMaintenant()

window.addEventListener('pagehide', () => {
  etat.espace && ecrireMaintenant()
})

// Lyra passe au second plan ou est masquée : l'Univers se met en veille (il ne dessine plus rien), puis se réveille
// au retour. Sans cela, la galaxie tournerait derrière les autres apps et occuperait le processeur pour rien.
const veiller = (oui) => ((etat.arrierePlan = oui), etat.galaxie?.veille?.(oui))
window.onHideLyra = () => {
  veiller(!0)
  etat.prefs?.blur && (verrouillerNoteOuverte(), etat.genreFenetre === 'pin' && fermerFenetre())
}
window.onLyraActive = () => veiller(!1)
// Filet : tout geste dans la fenêtre prouve que Lyra est devant, même si l'appel de la coque a manqué.
for (const geste of ['focus', 'pointerdown', 'keydown']) window.addEventListener(geste, () => etat.arrierePlan && veiller(!1), !0)

document.addEventListener('visibilitychange', () => {
  document.hidden && window.onHideLyra()
})

for (let t of ['pointerdown', 'keydown', 'input', 'wheel'])
  document.addEventListener(t, () => (etat.derniereActivite = Date.now()), { passive: !0 })

setInterval(() => {
  etat.cleNote && Date.now() - etat.derniereActivite > etat.prefs.delay * 6e4 && verrouillerNoteOuverte()
}, 4e3)

document.addEventListener('click', (t) => {
  if (t.target.classList.contains('veil')) return fermerFenetre()
  let e = t.target.closest('[data-a]')
  e && (t.preventDefault(), executer(...e.dataset.a.split(':')))
})

document.addEventListener('input', (t) => {
  t.target.dataset.pref && reglageChange(t.target)
})

document.addEventListener('change', (t) => {
  t.target.dataset.task && basculerTache(t.target)
})

document.addEventListener('keydown', (t) => {
  if (!(!etat.espace || t.isComposing)) {
    if (t.key === 'Escape') {
      etat.genreFenetre
        ? fermerFenetre()
        : etat.immersif
          ? executer('focus')
          : etat.cleNote
            ? verrouillerNoteOuverte()
            : etat.galaxie && apercuNote()
      return
    }
    if (etat.genreFenetre && t.key === 'Tab') {
      let e = tous('input,button,select', zoneFenetre),
        n = e.indexOf(document.activeElement)
      ;((t.shiftKey && n <= 0) || (!t.shiftKey && n === e.length - 1)) &&
        (t.preventDefault(), e[t.shiftKey ? e.length - 1 : 0]?.focus())
      return
    }
    if (t.key === 'Enter' && t.target.tagName !== 'BUTTON') {
      let e = { pin: 'validate', folder: 'folderSave', search: 'open', link: 'insert' }[etat.genreFenetre]
      if (e) {
        ;(t.preventDefault(),
          ['search', 'link'].includes(etat.genreFenetre) ? un('.results button')?.click() : executer(e))
        return
      }
      t.target.tagName === 'ARTICLE' && t.target.click()
    }
    if ((t.metaKey || t.ctrlKey) && !t.altKey) {
      let e = { n: 'new', k: 'search', ',': 'prefs', s: 'save' }[t.key.toLowerCase()]
      if (e) {
        if ((t.preventDefault(), e === 'save')) {
          enregistrer(!0)
          return
        }
        etat.genreFenetre || executer(e)
      }
    }
  }
})

async function demarrer() {
  try {
    const texte = await appeler('read')
    const versionLue = texte ? JSON.parse(texte).version : 0
    // Les notes « Hors IA » sont chiffrées dans le fichier : elles sont rendues en clair ici, si la clé d'appareil est là.
    etat.espace = texte ? await ouvrirHorsIA(lireEspace(texte)) : migrer(espaceVide())
    etat.prefs = etat.espace.prefs
    // Les notes d'avant la 2.3 reçoivent leur date de création dès la lecture (leur dernière modification) :
    // sinon la première note modifiée serait datée d'aujourd'hui.
    dater(etat.espace.notes)
    // Espace neuf : l'univers porte son nom par défaut dans la langue de l'espace.
    if (!texte && etat.prefs.name === REGLAGES_DEFAUT.name) etat.prefs.name = nomUniversParDefaut()
    // La page et la coque suivent la langue de l'espace.
    appliquerLangue()
    // Espace neuf, ou venu d'un format plus ancien : on l'écrit tout de suite au format courant.
    if (etat.espace.version !== versionLue || resteAChiffrer()) enregistrer(!0)
    allerA(etat.prefs.start)
    // Espace IA : lit la boîte de dépôt, maintenant puis à chaque retour de l'app au premier plan.
    demarrerEspaceIA()
    // La coque attend ce signal : sans lui, elle considère que l'interface n'a pas démarré.
    appeler('ready', VERSION_INTERFACE)
    suivreSauvegardes()
  } catch (t) {
    ;(afficherErreur(
      tr('Impossible d’ouvrir l’espace Lyra. Le fichier existant est conservé. {erreur}', { erreur: String(t) }),
    ),
      console.error(t))
  }
}

demarrer()

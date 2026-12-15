// Fenêtres modales et confirmations.
import { zoneFenetre, un, echapper, boutonIcone, bouton } from '../outils.js'
import { etat } from '../etat.js'
import { tr } from '../i18n.js'

export function fermerFenetre() {
  ;((zoneFenetre.innerHTML = ''), (etat.genreFenetre = ''), (etat.cibleCode = null), (actionConfirmee = null))
}

export function ouvrirFenetre(t, e, n = '', r = 'dialog') {
  ;((etat.genreFenetre = r),
    (zoneFenetre.innerHTML =
      '<section class="veil"><section role="dialog" aria-modal="true" class="modal ' +
      n +
      '"><header><h2>' +
      echapper(t) +
      '</h2>' +
      boutonIcone('close', 'X', tr('Fermer'), 'push') +
      '</header>' +
      e +
      '</section></section>'))
  let s = un('input:not([type=checkbox]):not([type=range])', zoneFenetre)
  s && r !== 'prefs' ? s.focus() : un('header button', zoneFenetre)?.focus()
}

export let actionConfirmee

export function confirmer(t, e, n, r, s = !1) {
  ;((actionConfirmee = r),
    ouvrirFenetre(
      t,
      '<p>' +
        echapper(e) +
        '</p><div class="actions">' +
        bouton('close', '', tr('Annuler'), 'soft') +
        bouton('accept', '', n, s ? 'danger' : 'primary') +
        '</div>',
    ))
}

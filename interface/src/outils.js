// Petites fonctions d'usage général : accès au DOM, fabrication de HTML, texte, dates, toast.
import { ICONES } from './icones.js'
import { langue, localeDates, trv } from './i18n.js'

export const un = (t, e = document) => e.querySelector(t)

export const tous = (t, e = document) => [...e.querySelectorAll(t)]

export const echapper = (t) =>
  String(t ?? '').replace(
    /[&<>"']/g,
    (e) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[e],
  )

export const icone = (t, e = 17) =>
  '<svg width="' +
  e +
  '" height="' +
  e +
  '" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true">' +
  ICONES[t] +
  '</svg>'

export const bouton = (t, e, n = '', r = '', s = '') =>
  '<button type="button" class="' +
  r +
  '" data-a="' +
  t +
  '" ' +
  (s ? 'aria-label="' + echapper(s) + '" title="' + echapper(s) + '"' : '') +
  '>' +
  (e ? icone(e) : '') +
  n +
  '</button>'

export const boutonIcone = (t, e, n, r = '') => bouton(t, e, '', 'ib ' + r, n)

// Une couleur qui entre dans du HTML ou un style : « #rrggbb » exactement, sinon le repli. Les couleurs des projets
// ne sont pas vérifiées à la lecture de l'espace : elles le sont ici, à l'affichage.
export const couleurHex = (couleur, repli) => (typeof couleur == 'string' && /^#[0-9a-f]{6}$/i.test(couleur) ? couleur : repli)

export const option = (t, e, n) =>
  '<option value="' + echapper(t) + '" ' + (n === t ? 'selected' : '') + '>' + echapper(e) + '</option>'

export const champ = (t, e, n = '', r = '') =>
  '<input id="' + t + '" placeholder="' + echapper(e) + '" value="' + echapper(n) + '" autocomplete="off" ' + r + '>'

// Compte un nom : « 0 note, 2 notes » en français, « 0 notes, 1 note » en anglais. Le nom se donne en français, au singulier.
export const pluriel = (t, e) =>
  langue() === 'fr' ? t + ' ' + e + (t > 1 ? 's' : '') : t + ' ' + trv(e) + (t === 1 ? '' : 's')

export const zoneVolet = un('aside')

export const zonePrincipale = un('main')

export const zoneFenetre = un('#overlay')

let minuterieToast

export const normaliser = (t) =>
  String(t)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()

export const texteDuHtml = (t) => {
  let e = document.createElement('template')
  return ((e.innerHTML = (t || '').replace(/<\/(p|h.|li|pre|td|th)>/g, ' ')), e.content.textContent.trim())
}

export const aujourdhui = () => {
  let t = new Date()
  return new Date(+t - t.getTimezoneOffset() * 6e4).toISOString().slice(0, 10)
}

export const dateCourte = (t) =>
  new Date(t).toLocaleDateString(localeDates(), {
    day: 'numeric',
    month: 'short',
    year: new Date(t).getFullYear() === new Date().getFullYear() ? void 0 : 'numeric',
  })

export const dateHeure = (t) =>
  new Date(t).toLocaleString(localeDates(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

export const toast = (t) => {
  ;(clearTimeout(minuterieToast),
    (un('#toast').textContent = t),
    (un('#toast').className = 'show'),
    (minuterieToast = setTimeout(() => (un('#toast').className = ''), 2600)))
}

export function afficherErreur(t) {
  un('#error').textContent = t
}

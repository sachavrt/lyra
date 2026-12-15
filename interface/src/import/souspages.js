// Sous-pages et propriétés d'une note (champs `parent` et `props`, arrivés avec l'import Notion) :
// la mention « ↳ mère » d'une carte, le fil d'Ariane, la liste des sous-pages, les propriétés en tête de note.
// Une note sans mère, sans sous-page et sans propriété ne reçoit rien : l'écran reste celui de la 1.0.
import { etat } from '../etat.js'
import { noteParId, collectionParId, titreDe, iconeDe } from '../donnees/acces.js'
import { bouton, echapper, icone } from '../outils.js'
import { tr } from '../i18n.js'
import { enregistrer } from '../donnees/enregistrement.js'
import { confirmer } from '../vues/fenetre.js'
import { dessinerVolet } from '../vues/volet.js'
import { entreeRefusee } from '../donnees/horsia.js'

// La mère d'une note, si elle existe encore et n'est pas à la corbeille.
export function mereDe(note) {
  const mere = note?.parent ? noteParId(note.parent) : undefined
  return mere && !mere.deleted && mere.id !== note.id ? mere : undefined
}

// Les ancêtres d'une note, de la plus lointaine à la mère. Une boucle dans les données ne fait pas tourner en rond.
export function ancetresDe(note) {
  const ancetres = []
  const vus = new Set([note.id])
  for (let mere = mereDe(note); mere && !vus.has(mere.id); mere = mereDe(mere)) {
    vus.add(mere.id)
    ancetres.unshift(mere)
  }
  return ancetres
}

// Les sous-pages directes d'une note, hors corbeille, dans l'ordre de l'espace.
export const sousPagesDe = (note) => etat.espace.notes.filter((n) => n.parent === note.id && n.id !== note.id && !n.deleted)

// Toute la descendance d'une note.
export function descendanceDe(note) {
  const toutes = []
  const vus = new Set([note.id])
  const descendre = (mere) => {
    for (const fille of sousPagesDe(mere)) {
      if (vus.has(fille.id)) continue
      vus.add(fille.id)
      toutes.push(fille)
      descendre(fille)
    }
  }
  descendre(note)
  return toutes
}

// Sur la carte d'une sous-page : « ↳ nom de la mère ».
export function mentionMere(note) {
  const mere = mereDe(note)
  return mere ? '<small class="cut mere">↳ ' + echapper(titreDe(mere)) + '</small>' : ''
}

// En haut d'une sous-page : le chemin depuis la note la plus haute, chaque étape ouvre la note.
export function filAriane(note) {
  const ancetres = ancetresDe(note)
  if (!ancetres.length) return ''
  return (
    '<nav class="ariane" aria-label="' +
    tr('Fil d’Ariane') +
    '">' +
    ancetres.map((a) => bouton('open:' + a.id, '', '<span class="cut">' + echapper(titreDe(a)) + '</span>') + icone('ChevronRight', 14)).join('') +
    '<span class="cut">' +
    echapper(titreDe(note)) +
    '</span></nav>'
  )
}

// En tête de note : les propriétés venues d'une ligne de base Notion.
export function proprietes(note) {
  const props = note?.props && typeof note.props === 'object' ? Object.entries(note.props) : []
  const lignes = props.filter(([, valeur]) => valeur !== '' && valeur != null && typeof valeur !== 'object')
  if (!lignes.length) return ''
  return (
    '<dl class="props">' +
    lignes.map(([nom, valeur]) => '<dt class="cut">' + echapper(nom) + '</dt><dd>' + echapper(valeur) + '</dd>').join('') +
    '</dl>'
  )
}

// Sous le texte de la note mère : ses sous-pages.
export function listeSousPages(note) {
  const filles = sousPagesDe(note)
  if (!filles.length) return ''
  return (
    '<section id="souspages"><h5>' +
    tr('Sous-pages') +
    ' · ' +
    filles.length +
    '</h5>' +
    filles.map((f) => bouton('open:' + f.id, iconeDe(f), echapper(titreDe(f)), 'nav')).join('') +
    '</section>'
  )
}

// Quand une note mère vient de changer de collection : propose d'emmener ses sous-pages. Refuser les laisse où elles sont.
// Une sous-page verrouillée ne peut pas suivre (sa collection est chiffrée avec elle).
export function proposerDeplacement(note) {
  const filles = descendanceDe(note).filter((f) => !f.box && !f.boxa && (f.folder || '') !== (note.folder || ''))
  if (!filles.length) return
  // La mère est dans une collection Hors IA et la clé d'appareil manque : ses sous-pages ne peuvent pas l'y suivre.
  if (entreeRefusee(note.folder)) return
  const collection = collectionParId(note.folder)?.name
  const n = filles.length
  // Une phrase par cas (une ou plusieurs sous-pages, vers une collection ou hors de toute collection) :
  // l'ordre des mots et les accords changent d'une langue à l'autre.
  const suite =
    n > 1
      ? collection
        ? tr('Ses {n} sous-pages peuvent la suivre dans «\xA0{collection}\xA0», ou rester où elles sont.', { n, collection })
        : tr('Ses {n} sous-pages peuvent la suivre hors de toute collection, ou rester où elles sont.', { n })
      : collection
        ? tr('Sa sous-page peut la suivre dans «\xA0{collection}\xA0», ou rester où elle est.', { collection })
        : tr('Sa sous-page peut la suivre hors de toute collection, ou rester où elle est.')
  confirmer(
    n > 1 ? tr('Déplacer aussi ses {n} sous-pages\xA0?', { n }) : tr('Déplacer aussi sa sous-page\xA0?'),
    tr('La note est déplacée.') + ' ' + suite,
    tr('Déplacer aussi'),
    () => {
      for (const fille of filles) fille.folder = note.folder || ''
      enregistrer()
      dessinerVolet()
    },
  )
}

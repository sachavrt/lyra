// Fenêtre de recherche.
import { echapper, icone, bouton, normaliser, un, champ } from '../outils.js'
import { titreDe, iconeDe, texteDe, collectionParId, notesActives } from '../donnees/acces.js'
import { ouvrirFenetre } from './fenetre.js'
import { mentionsDe } from '../ia/base.js'
import { pastilleHorsIA } from './horsia.js'
import { tr } from '../i18n.js'

export function ligneResultat(t) {
  return bouton(
    'open:' + t.id,
    iconeDe(t),
    '<div class="grow"><b class="cut">' +
      echapper(titreDe(t)) +
      '</b><small class="cut">' +
      echapper(t.box ? tr('Code requis') : t.boxa ? tr('Clé indisponible') : texteDe(t).slice(0, 100) || tr('Page vide', null, 'apercu')) +
      '</small></div>' +
      pastilleHorsIA(t) +
      mentionsDe(t) +
      icone('ChevronRight'),
    'row',
  )
}

export function correspond(t, e) {
  return normaliser(
    [titreDe(t), texteDe(t), ...(t.tags || []), collectionParId(t.folder)?.name || ''].join(' '),
  ).includes(normaliser(e))
}

export function ouvrirRecherche() {
  ouvrirFenetre(
    tr('Rechercher'),
    '<div class="search">' +
      icone('Search') +
      champ('query', tr('Note, conversation, mot-clé…')) +
      '</div><div class="results"></div>',
    'wide',
    'search',
  )
  let t = () => {
    un('.results').innerHTML =
      notesActives()
        .filter((e) => correspond(e, un('#query').value))
        .sort((e, n) => n.edited - e.edited)
        .slice(0, 80)
        .map(ligneResultat)
        .join('') || '<p>' + tr('Aucun résultat') + '</p>'
  }
  ;((un('#query').oninput = t), t())
}

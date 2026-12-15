// Barre latérale et en-têtes de page.
import { LOGO } from '../icones.js'
import { echapper, icone, bouton, boutonIcone, zoneVolet, option } from '../outils.js'
import { etat } from '../etat.js'
import { notesActives, notesDeNotes, positionEspace, titreDe, iconeDe } from '../donnees/acces.js'
import { selecteurEspaces, navigationIA, mentionIA } from '../ia/base.js'
import { tr, trv } from '../i18n.js'

// Le troisième élément est le libellé français : il s'affiche par trv(), dans la langue de l'espace.
export const VUES = [
  ['space', 'Orbit', 'Univers'],
  ['notes', 'Files', 'Toutes les notes'],
  ['daily', 'BookOpen', 'Journal'],
  ['tasks', 'SquareCheckBig', 'T\xE2ches'],
  ['chats', 'MessagesSquare', 'Conversations'],
]

export function dessinerVolet() {
  let t = etat.note ? (etat.note.chat ? 'chats' : etat.note.day ? 'daily' : 'notes') : etat.vue,
    e = notesActives().filter((n) => n.fav && !n.box),
    position = positionEspace()
  // La position est un réglage d'interface : elle est retenue pour le prochain lancement.
  etat.prefs.espaceActif = position
  zoneVolet.innerHTML =
    '<header>' +
    LOGO +
    'Lyra' +
    boutonIcone('sidebar', 'PanelLeft', tr('Masquer le volet'), 'push') +
    '</header>' +
    selecteurEspaces() +
    bouton('new', 'Plus', tr('Nouvelle note') + ' <kbd>\u2318 N</kbd>', 'primary new') +
    '<div class="scrollNav">' +
    bouton('search', 'Search', tr('Rechercher') + ' <kbd>\u2318 K</kbd>', 'nav') +
    (position === 'ia'
      ? navigationIA()
      : VUES.map(([n, r, s]) => bouton(n, r, trv(s), 'nav ' + (n === t && !etat.collectionOuverte ? 'chosen' : ''))).join('') +
        collectionsDuVolet()) +
    favorisDuVolet(e) +
    '</div><footer>' +
    bouton('trash', 'Trash2', tr('Corbeille'), 'nav ' + (etat.vue === 'trash' ? 'chosen' : '')) +
    bouton('prefs', 'Settings', tr('Réglages') + ' <kbd>\u2318 ,</kbd>', 'nav') +
    '</footer>'
}

function collectionsDuVolet() {
  return (
    '<h5>' +
    tr('Collections') +
    boutonIcone('addfolder', 'Plus', tr('Créer une collection')) +
    '</h5>' +
    etat.espace.folders
      .map(
        (n) =>
          '<div class="folder">' +
          bouton(
            'folder:' + n.id,
            '',
            '<span style="color:' +
              n.color +
              '">' +
              icone('Folder') +
              '</span><span class="cut">' +
              echapper(n.name) +
              '</span><small>' +
              notesDeNotes().filter((r) => r.folder === n.id).length +
              '</small>',
            'nav ' + (etat.collectionOuverte === n.id ? 'chosen' : ''),
          ) +
          boutonIcone('editfolder:' + n.id, 'Ellipsis', tr('Modifier la collection')) +
          '</div>',
      )
      .join('')
  )
}

function favorisDuVolet(e) {
  return (
    (e.length
      ? '<h5>' +
        tr('Favoris') +
        '</h5>' +
        e
          .map((n) =>
            bouton(
              'open:' + n.id,
              iconeDe(n),
              '<span class="cut">' + echapper(titreDe(n)) + '</span>' + mentionIA(n),
              'nav fav ' + (etat.note?.id === n.id ? 'chosen' : ''),
            ),
          )
          .join('')
      : '')
  )
}

export function boutonVolet() {
  return !etat.prefs.sidebar || etat.immersif ? boutonIcone('sidebar', 'PanelLeft', tr('Afficher le volet')) : ''
}

export function enTete(t, e = '', n = '') {
  return (
    '<div class="top">' +
    boutonVolet() +
    '<div class="grow"><h1>' +
    echapper(t) +
    '</h1>' +
    (n ? '<small>' + echapper(n) + '</small>' : '') +
    '</div>' +
    e +
    '</div>'
  )
}

export function optionsCollections(t, e = tr('Sans collection')) {
  return option('', e, t) + etat.espace.folders.map((n) => option(n.id, n.name, t)).join('')
}

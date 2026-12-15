// Listes de notes : toutes les notes, collection, journal, conversations, corbeille.
import { etat } from '../etat.js'
import { titreDe, collectionParId, iconeDe, texteDe, espaceDe, rangementDe } from '../donnees/acces.js'
import { mentionsDe } from '../ia/base.js'
import {
  un,
  icone,
  bouton,
  boutonIcone,
  option,
  champ,
  pluriel,
  zonePrincipale,
  aujourdhui,
  echapper,
  couleurHex,
  dateCourte,
} from '../outils.js'
import { enTete } from './volet.js'
import { ligneResultat, correspond } from './recherche.js'
import { mentionMere } from '../import/souspages.js'
import { pastilleHorsIA } from './horsia.js'
import { tr } from '../i18n.js'

// Point d'extension : une vue ajoutée en 2.0 déclare ici quelles notes sa liste montre.
//   FILTRES_DE_VUE['maVue'] = (note) => …
// Les vues de la 1.0 (toutes les notes, collection, journal, conversations) ne montrent que l'espace Notes ;
// la corbeille est commune aux deux espaces.
export const FILTRES_DE_VUE = {}

function notesDeLaVue() {
  return etat.espace.notes
    .filter((t) =>
      etat.vue === 'trash'
        ? t.deleted
        : !t.deleted &&
          (FILTRES_DE_VUE[etat.vue]
            ? FILTRES_DE_VUE[etat.vue](t)
            : espaceDe(t) === 'notes' &&
              (etat.vue === 'chats'
                ? t.chat
                : !t.chat &&
                  (etat.vue !== 'daily' || t.day || t.journal) &&
                  (!etat.collectionOuverte || etat.collectionOuverte === t.folder))),
    )
    .sort((t, e) => (etat.prefs.sort === 'name' ? titreDe(t).localeCompare(titreDe(e), 'fr') : e.edited - t.edited))
}

// Point d'extension : une vue ajoutée en 2.0 (espace IA…) dessine elle-même la zone principale.
//   PAGES['maVue'] = () => { … }
// `allerA` et tout ce qui redessine la liste courante (changement de présentation, action sur une sélection)
// passent par `dessinerListe` : la vue ajoutée est donc redessinée par sa propre fonction.
export const PAGES = {}

export function dessinerListe() {
  if (PAGES[etat.vue]) return PAGES[etat.vue]()
  let t = etat.vue === 'trash',
    e = etat.vue === 'chats',
    n = etat.vue === 'daily',
    r =
      collectionParId(etat.collectionOuverte)?.name ||
      (t ? tr('Corbeille') : e ? tr('Conversations') : n ? tr('Journal') : tr('Toutes les notes')),
    s = notesDeLaVue(),
    o = [...new Set(s.flatMap((i) => i.tags || []))]
  ;((zonePrincipale.innerHTML =
    enTete(
      r,
      t
        ? ''
        : (n ? '<input type="date" id="day" value="' + aujourdhui() + '">' : '') +
            bouton(
              e ? 'chat' : n ? 'today' : 'new',
              'Plus',
              e ? tr('Nouvelle conversation') : n ? tr('Écrire ce jour') : tr('Nouvelle note'),
              'primary',
            ),
      pluriel(s.length, e ? 'conversation' : t ? '\xE9l\xE9ment' : 'note'),
    ) +
    '<div class="tools"><div class="search">' +
    icone('Search') +
    champ('find', tr('Filtrer…'), etat.filtreTexte) +
    '</div>' +
    (o.length
      ? '<select id="tag">' +
        option('', tr('Toutes les étiquettes'), etat.filtreEtiquette) +
        o.map((i) => option(i, '#' + i, etat.filtreEtiquette)).join('') +
        '</select>'
      : '') +
    '<select data-pref="sort">' +
    option('date', tr('Dernière modification'), etat.prefs.sort) +
    option('name', tr('Titre A–Z'), etat.prefs.sort) +
    '</select>' +
    boutonIcone('view', etat.presentation === 'grid' ? 'Rows3' : 'LayoutGrid', tr('Changer de présentation'), 'soft') +
    '</div><section id="items"></section>'),
    (un('#find').oninput = (i) => {
      ;((etat.filtreTexte = i.target.value), dessinerCartes())
    }),
    un('#tag') &&
      (un('#tag').onchange = (i) => {
        ;((etat.filtreEtiquette = i.target.value), dessinerCartes())
      }),
    dessinerCartes())
}

export function dessinerCartes() {
  // L'étiquette filtrée n'existe plus dans cette vue (ses dernières notes sont parties) : le filtre tombe, au lieu
  // de laisser une liste vide dont on ne sort qu'en changeant de vue.
  etat.filtreEtiquette &&
    !notesDeLaVue().some((e) => e.tags?.includes(etat.filtreEtiquette)) &&
    ((etat.filtreEtiquette = ''), un('#tag') && (un('#tag').value = ''))
  let t = notesDeLaVue().filter(
    (e) => correspond(e, etat.filtreTexte) && (!etat.filtreEtiquette || e.tags?.includes(etat.filtreEtiquette)),
  )
  ;((un('#items').className = etat.presentation),
    (un('#items').innerHTML =
      t
        .map((e) => {
          let n = rangementDe(e),
            r = e.deleted
          return !r && etat.presentation === 'rows'
            ? ligneResultat(e)
            : '<article ' +
                (r ? '' : 'tabindex="0" role="button" data-a="open:' + e.id + '"') +
                '><header><span style="color:' +
                couleurHex(n?.color, 'var(--accent)') +
                '">' +
                icone(iconeDe(e), 19) +
                '</span><small class="cut">' +
                echapper(
                  n?.name || (e.chat ? tr('Conversation') : e.box ? tr('Privée') : e.day ? tr('Journal') : tr('Note')),
                ) +
                '</small>' +
                pastilleHorsIA(e) +
                mentionsDe(e) +
                (e.fav ? icone('Star', 14) : '') +
                '</header><h3>' +
                echapper(titreDe(e)) +
                '</h3>' +
                mentionMere(e) +
                '<p>' +
                echapper(
                  e.box
                    ? tr('Code requis')
                    : e.boxa
                      ? tr('Clé indisponible')
                      : texteDe(e).slice(0, 200) || tr('Page vide', null, 'apercu'),
                ) +
                '</p><footer>' +
                (r
                  ? bouton('restore:' + e.id, 'RotateCcw', tr('Restaurer'), 'soft') +
                    boutonIcone('purge:' + e.id, 'Trash2', tr('Supprimer définitivement'), 'push')
                  : dateCourte(e.edited) +
                    '<span class="cut push">' +
                    echapper(e.tags?.map((s) => '#' + s).join(' ') || '') +
                    '</span>') +
                '</footer></article>'
        })
        .join('') ||
      '<div class="empty">' +
        icone('Files', 32) +
        '<h2>' +
        (etat.filtreTexte || etat.filtreEtiquette
          ? tr('Aucun résultat')
          : etat.vue === 'trash'
            ? tr('Corbeille vide')
            : tr('Rien ici pour le moment')) +
        '</h2></div>'))
  // Point d'accroche : la liste vient d'être dessinée (vues/gestion.js y repose la sélection).
  document.dispatchEvent(new CustomEvent('lyra:liste'))
}

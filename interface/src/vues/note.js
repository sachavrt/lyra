// Ouverture, création et options d'une note.
import { listeDeTaches, nouvelId } from '../donnees/exemples.js'
import {
  un,
  aujourdhui,
  echapper,
  icone,
  bouton,
  boutonIcone,
  option,
  champ,
  zonePrincipale,
  normaliser,
  texteDuHtml,
  pluriel,
} from '../outils.js'
import { etat } from '../etat.js'
import { tr, localeDates } from '../i18n.js'
import {
  collectionParId,
  projetParId,
  notesActives,
  notesLisibles,
  noteParTitre,
  titreDe,
  texteDe,
  liensDe,
  espaceDe,
  rangementDe,
} from '../donnees/acces.js'
import { pastilleAuteur, projets, marquerVue } from '../ia/base.js'
import { enregistrer, ecrireMaintenant, noteModifiee, oublierCle } from '../donnees/enregistrement.js'
import { appliquerApparence } from '../reglages.js'
import { dessinerVolet, boutonVolet, optionsCollections } from './volet.js'
import { nettoyerVue, executer } from './navigation.js'
import { envoyerMessage, dessinerMessages } from './conversation.js'
import { dessinerBarreOutils } from '../editeur.js'
import { demanderCode } from './verrou.js'
import { ouvrirFenetre } from './fenetre.js'
import { filAriane, proprietes, listeSousPages, proposerDeplacement } from '../import/souspages.js'
import { pastilleHorsIA, interrupteurHorsIA, noteIndisponible } from './horsia.js'
import { entreeRefusee, direRefus } from '../donnees/horsia.js'

// Un modèle : [nom, icône, contenu]. Le nom et le contenu se lisent dans la langue courante au moment où on
// les demande : un modèle posé dans une note en anglais arrive en anglais.
const modele = (nom, dessin, contenu) =>
  Object.defineProperties(['', dessin, ''], {
    0: { get: nom, enumerable: !0 },
    2: { get: contenu, enumerable: !0 },
  })

const titre = (texte) => '<h2>' + texte + '</h2>'

// Où la note est rangée, tel que le dit sa liste : l'identifiant de sa collection ('' : aucune) dans l'espace Notes ;
// dans l'espace IA, « projet: » suivi de l'identifiant de son projet (rien après : aucun projet). Le préfixe sépare
// les deux familles d'identifiants.
const PROJET = 'projet:'
const rangementChoisi = (note) => (espaceDe(note) === 'ia' ? PROJET + (projetParId(note.project)?.id || '') : note.folder || '')

// La liste « où ranger la note » : les collections de l'espace Notes, puis les projets de l'espace IA.
// Sans aucun projet, elle ne montre que les collections, comme avant l'espace IA.
function optionsRangement(note) {
  let choisi = rangementChoisi(note),
    sansProjet = choisi === PROJET
  return (
    optionsCollections(choisi) +
    (projets().length || sansProjet
      ? '<optgroup label="' +
        tr('Projets') +
        '">' +
        projets()
          .map((p) => option(PROJET + p.id, p.name, choisi))
          .join('') +
        (sansProjet ? option(PROJET, tr('Sans projet'), choisi) : '') +
        '</optgroup>'
      : '')
  )
}

export const MODELES = [
  modele(
    () => tr('Page vide'),
    'FileText',
    () => '',
  ),
  modele(
    () => tr('R\xE9union'),
    'MessagesSquare',
    () =>
      titre(tr('Participants')) +
      '<p></p>' +
      titre(tr('Points abord\xE9s')) +
      '<ul><li><p></p></li></ul>' +
      titre(tr('D\xE9cisions')) +
      '<p></p>' +
      titre(tr('Prochaines \xE9tapes')) +
      listeDeTaches(['']),
  ),
  modele(
    () => tr('Projet'),
    'Compass',
    () =>
      titre(tr('Objectif')) +
      '<p></p>' +
      titre(tr('Ressources')) +
      '<p></p>' +
      titre(tr('\xC9tapes')) +
      listeDeTaches([tr('D\xE9finir les priorit\xE9s'), tr('Fixer une \xE9ch\xE9ance'), tr('Pr\xE9parer le bilan')]),
  ),
  modele(
    () => tr('Liste de t\xE2ches'),
    'SquareCheckBig',
    () => listeDeTaches(['']),
  ),
  modele(
    () => tr('Lecture'),
    'BookOpen',
    () =>
      titre(tr('Auteur')) +
      '<p></p>' +
      titre(tr('Id\xE9es cl\xE9s')) +
      '<p></p>' +
      titre(tr('Extrait')) +
      '<blockquote><p></p></blockquote>' +
      titre(tr('Liens avec mes notes')) +
      '<p></p>',
  ),
  modele(
    () => tr('Journal'),
    'NotebookPen',
    () =>
      titre(tr('Mon intention')) +
      '<p></p>' +
      titre(tr('Moments forts')) +
      '<p></p>' +
      titre(tr('Ce que je retiens')) +
      '<p></p>',
  ),
]

export function creerNote(t = !1, e = 0, n = '', r = '') {
  let s =
      etat.collectionOuverte || (etat.vue === 'space' && collectionParId(etat.filtreUnivers) ? etat.filtreUnivers : ''),
    o = {
      id: nouvelId(),
      title: n,
      body: MODELES[e][2],
      chat: t,
      msgs: [],
      tags: [],
      folder: t ? '' : s,
      edited: Date.now(),
      day: r,
    }
  // Une collection Hors IA ne reçoit rien tant que la clé d'appareil manque : la note n'est pas créée.
  if (entreeRefusee(o.folder)) return direRefus('creation')
  ;(etat.espace.notes.unshift(o), enregistrer(), ouvrirNote(o), n || un('#title').focus())
}

export function ouvrirJour() {
  let t = un('#day')?.value || aujourdhui(),
    e = notesActives().find((n) => n.day === t)
  e
    ? ouvrirNote(e)
    : creerNote(
        !1,
        5,
        new Date(t + 'T12:00:00').toLocaleDateString(localeDates(), {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        }),
        t,
      )
}

export function ouvrirNote(t, e = null) {
  if (!t || t.deleted) return
  if (t.boxa) return noteIndisponible(t)
  if (t.box) return demanderCode(t, 'unlock')
  // Ouvrir une note déposée par Claude la marque vue.
  marquerVue(t)
  ;(t.folder && !collectionParId(t.folder) && (t.folder = ''),
    etat.note || (etat.vueRetour = etat.vue),
    etat.note && ecrireMaintenant(),
    oublierCle(),
    nettoyerVue(),
    (etat.note = t),
    (etat.cleNote = e),
    (etat.derniereActivite = Date.now()),
    e && ((etat.vueRetour = t.chat ? 'chats' : 'notes'), (etat.collectionOuverte = '')),
    (etat.vue = 'editor'),
    appliquerApparence(),
    dessinerVolet(),
    (zonePrincipale.className = 'edit'),
    (zonePrincipale.innerHTML =
      '<div class="bar">' +
      boutonVolet() +
      boutonIcone('back', 'ArrowLeft', tr('Retour')) +
      '<span class="cut">' +
      echapper(
        etat.cleNote
          ? tr('Espace priv\xE9')
          : t.chat
            ? tr('Conversations')
            : rangementDe(t)?.name || (espaceDe(t) === 'ia' ? tr('Espace IA') : tr('Toutes les notes')),
      ) +
      '</span>' +
      pastilleHorsIA(t) +
      '<small class="push" id="saved">' +
      tr('Enregistr\xE9 sur ce Mac') +
      '</small>' +
      (etat.cleNote
        ? bouton('relock', 'LockKeyhole', tr('Verrouiller'), 'soft')
        : boutonIcone('fav', 'Star', tr('Favori'), t.fav ? 'lit' : '') +
          boutonIcone('secure', 'LockKeyholeOpen', tr('Prot\xE9ger par code'))) +
      boutonIcone('focus', etat.immersif ? 'Minimize' : 'Maximize', tr('Mode concentration')) +
      boutonIcone('more', 'Ellipsis', tr('Options')) +
      '</div><section class="page ' +
      (t.chat ? 'chat' : '') +
      '">' +
      filAriane(t) +
      champ('title', t.chat ? tr('Nouvelle conversation') : tr('Sans titre'), t.title, 'maxlength="160"') +
      (t.chat
        ? '<small>' +
          (etat.cleNote ? tr('Chiffr\xE9e sur ce Mac') : tr('Fil personnel sur ce Mac')) +
          '</small><div class="messages"></div><form id="send"><textarea placeholder="' +
          tr('\xC9crire un message\u2026   \u21E7 Entr\xE9e pour une nouvelle ligne') +
          '" rows="2"></textarea>' +
          boutonIcone('send', 'Send', tr('Envoyer'), 'primary') +
          '</form>'
        : '<div class="meta">' +
          pastilleAuteur(t) +
          '<select id="category">' +
          optionsRangement(t) +
          '</select>' +
          icone('Tag', 15) +
          champ(
            'tags',
            tr('Ajouter des \xE9tiquettes\u2026'),
            t.tags.join(', '),
            'title="' + tr('S\xE9parer par des virgules') + '"',
          ) +
          '</div>' +
          proprietes(t) +
          '<div class="toolbar"></div><div id="editor"></div>' +
          listeSousPages(t) +
          '<section id="links"></section><div id="stats"></div>') +
      '</section>'),
    etat.cleNote && ((un('#title').spellcheck = !1), un('#tags')?.setAttribute('spellcheck', 'false')))
  let n = t.title
  if (
    ((un('#title').oninput = (r) => {
      ;((t.title = r.target.value), noteModifiee())
    }),
    (un('#title').onchange = () => {
      if (!etat.cleNote && !t.chat && n.trim() && t.title.trim() && t.title !== n && !noteParTitre(n)) {
        for (let r of notesLisibles()) {
          let s = r.body.replace(/\[\[([^\[\]\n]+)\]\]/g, (o, i) =>
            normaliser(texteDuHtml(i)) === normaliser(n) ? '[[' + echapper(t.title) + ']]' : o,
          )
          s !== r.body && ((r.body = s), delete r.demo, r === t && etat.editeur && etat.editeur.commands.setContent(s))
        }
        enregistrer()
      }
      ;((n = t.title), dessinerVolet(), etat.editeur && majCompteur())
    }),
    (un('#title').onkeydown = (r) => {
      r.key === 'Enter' && (r.preventDefault(), t.chat ? un('textarea').focus() : etat.editeur.commands.focus('start'))
    }),
    t.chat)
  ) {
    ;((un('textarea').spellcheck = !etat.cleNote && etat.prefs.spell),
      dessinerMessages(),
      (un('textarea').onkeydown = (r) => {
        r.key === 'Enter' && !r.shiftKey && !r.isComposing && (r.preventDefault(), envoyerMessage())
      }))
    return
  }
  ;((un('#category').onchange = (r) => {
    let valeur = r.target.value,
      versProjet = valeur.startsWith(PROJET)
    if (versProjet || espaceDe(t) === 'ia') {
      // Vers un projet, ou de l'espace IA vers une collection : le même chemin que « Déplacer vers un projet… »
      // et « Renvoyer dans Notes » (ia/pages.js), qui demande d'abord quoi faire des sous-pages et rouvre la note.
      versProjet ? valeur !== PROJET && executer('iaRangerProjet', valeur.slice(PROJET.length)) : executer('iaRangerCollection', valeur)
      // Une question est posée, ou rien n'a bougé : la liste revient sur le rangement réel de la note.
      r.target.isConnected && (r.target.value = rangementChoisi(t))
      return
    }
    // Vers une collection Hors IA sans la clé d'appareil : refusé, la note reste où elle est.
    if (entreeRefusee(valeur)) return ((r.target.value = rangementChoisi(t)), direRefus())
    // Dans l'espace Notes, d'une collection à l'autre.
    ;((t.folder = valeur),
      noteModifiee(),
      dessinerVolet(),
      (un('.bar span').textContent = etat.cleNote ? tr('Espace priv\xE9') : rangementDe(t)?.name || tr('Toutes les notes')),
      proposerDeplacement(t))
  }),
    (un('#tags').oninput = (r) => {
      ;((t.tags = [
        ...new Set(
          r.target.value
            .split(',')
            .map((s) => s.trim().replace(/^#/, ''))
            .filter(Boolean),
        ),
      ]),
        noteModifiee())
    }),
    dessinerBarreOutils())
}

export function majCompteur() {
  let t = texteDe(etat.note).split(/\s+/).filter(Boolean).length
  if (
    ((un('#stats').textContent = tr('{mots}   \xB7   {n} min de lecture', {
      mots: pluriel(t, 'mot'),
      n: Math.max(1, Math.ceil(t / 220)),
    })),
    etat.cleNote || !etat.note.title)
  ) {
    un('#links').innerHTML = ''
    return
  }
  let e = notesLisibles().filter(
    (n) => n !== etat.note && liensDe(n).some((r) => normaliser(r) === normaliser(etat.note.title)),
  )
  un('#links').innerHTML = e.length
    ? '<h5>' +
      tr('Liens entrants \xB7 {n}', { n: e.length }) +
      '</h5>' +
      e.map((n) => bouton('open:' + n.id, 'Link2', echapper(titreDe(n)), 'nav')).join('')
    : ''
}

export function ouvrirOptions() {
  ouvrirFenetre(
    tr('Options'),
    [
      ...(etat.cleNote
        ? [
            ['removePin', 'LockKeyholeOpen', tr('Retirer le code')],
            ['changePin', 'KeyRound', tr('Changer le code')],
          ]
        : [
            ['secure', 'LockKeyhole', tr('Verrouiller avec un code')],
            ['duplicate', 'Copy', tr('Dupliquer')],
          ]),
      ...(etat.note.chat
        ? []
        : [
            ['templates', 'LayoutGrid', tr('Ajouter un mod\xE8le')],
            ['export', 'Download', tr('Exporter en Markdown')],
            // Passage d'un espace à l'autre (espace IA).
            espaceDe(etat.note) === 'ia'
              ? ['iaRenvoyer', 'CornerDownLeft', tr('Renvoyer dans Notes')]
              : ['iaDeplacer', 'MoveRight', tr('D\xE9placer vers un projet\u2026')],
          ]),
      ['delete', 'Trash2', tr('D\xE9placer dans la corbeille')],
    ]
      .map(([t, e, n]) => bouton(t, e, n, 'nav'))
      .join('') + interrupteurHorsIA(etat.note),
  )
}

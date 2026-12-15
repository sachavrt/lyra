// Configuration de l'éditeur TipTap : extensions, liens [[…]], barre d'outils, menu de blocs.
import { Extension, Editor } from '@tiptap/core'
import { Plugin } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { StarterKit } from '@tiptap/starter-kit'
import { TaskList } from '@tiptap/extension-task-list'
import { TaskItem } from '@tiptap/extension-task-item'
import { TableKit } from '@tiptap/extension-table'
import { Highlight } from '@tiptap/extension-highlight'
import { Image } from '@tiptap/extension-image'
import { Markdown } from '@tiptap/markdown'
import { Placeholder } from '@tiptap/extension-placeholder'
import { un, boutonIcone, bouton, echapper, champ, toast } from './outils.js'
import { etat } from './etat.js'
import { tr } from './i18n.js'
import { noteParTitre, notesLisibles, classerParTitre } from './donnees/acces.js'
import { allegerFichier } from './images.js'
import { noteModifiee } from './donnees/enregistrement.js'
import { confirmer, ouvrirFenetre, fermerFenetre } from './vues/fenetre.js'
import { creerNote, ouvrirNote, majCompteur } from './vues/note.js'
import { nettoyerHtml } from './donnees/format.js'
import { correspond } from './vues/recherche.js'

const LiensWiki = Extension.create({
  name: 'wiki',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        props: {
          decorations(t) {
            let e = []
            return (
              t.doc.descendants((n, r) => {
                if (n.isText)
                  for (let s of n.text.matchAll(/\[\[([^\[\]\n]+)\]\]/g))
                    e.push(
                      Decoration.inline(r + s.index, r + s.index + s[0].length, { class: 'wiki', 'data-link': s[1] }),
                    )
              }),
              DecorationSet.create(t.doc, e)
            )
          },
        },
      }),
    ]
  },
})

export const EXTENSIONS = [
  StarterKit.configure({ link: !1, heading: { levels: [1, 2, 3] } }),
  TaskList,
  TaskItem,
  TableKit,
  Highlight,
  Image.configure({ allowBase64: !0 }),
  Markdown,
  LiensWiki,
  // Une fonction : le texte d'invite se lit dans la langue courante à chaque affichage.
  Placeholder.configure({ placeholder: () => tr('\xC9cris ici ou tape / pour ins\xE9rer un bloc\u2026') }),
]

// [commande, icône, libellé]. Le libellé est une fonction : il se lit dans la langue courante à l'affichage.
const COMMANDES = [
  ['bold', 'Bold', () => tr('Gras \xB7 \u2318 B')],
  ['italic', 'Italic', () => tr('Italique \xB7 \u2318 I')],
  ['strike', 'Strikethrough', () => tr('Barrer')],
  ['highlight', 'Highlighter', () => tr('Surligner')],
  ['h1', 'Heading1', () => tr('Titre', null, 'editeur')],
  ['h2', 'Heading2', () => tr('Sous-titre')],
  ['bulletList', 'List', () => tr('Liste \xE0 puces')],
  ['orderedList', 'ListOrdered', () => tr('Liste num\xE9rot\xE9e')],
  ['taskList', 'SquareCheckBig', () => tr('Liste de t\xE2ches')],
  ['blockquote', 'Quote', () => tr('Citation')],
  ['codeBlock', 'Code', () => tr('Bloc de code')],
  ['table', 'Table2', () => tr('Tableau')],
  ['link', 'Link2', () => tr('Lier une note')],
  ['image', 'Image', () => tr('Image locale')],
  ['rule', 'SeparatorHorizontal', () => tr('S\xE9parateur')],
  ['undo', 'Undo2', () => tr('Annuler', null, 'editeur')],
  ['redo', 'Redo2', () => tr('R\xE9tablir')],
]

export function dessinerBarreOutils() {
  ;((un('.toolbar').innerHTML = COMMANDES.map(([t, e, n]) => boutonIcone('cmd:' + t, e, n())).join('')),
    (un('.toolbar').onmousedown = (t) => t.preventDefault()),
    (etat.editeur = new Editor({
      element: un('#editor'),
      content: etat.note.body,
      extensions: EXTENSIONS,
      enableInputRules: !0,
      editorProps: {
        attributes: { spellcheck: String(etat.prefs.spell && !etat.cleNote), 'aria-label': tr('Contenu de la note') },
        handleClick(t, e, n) {
          let r = n.target.closest('[data-link]')?.dataset.link
          if (!r) return !1
          let s = noteParTitre(r)
          return (
            s
              ? ouvrirNote(s)
              : confirmer(
                  tr('Nouvelle note'),
                  tr('Cr\xE9er \xAB {titre} \xBB dans ton espace non verrouill\xE9 ?', { titre: r }),
                  tr('Cr\xE9er'),
                  () => creerNote(!1, 0, r),
                ),
            !0
          )
        },
        handleKeyDown(t, e) {
          return e.key === '/' && t.state.selection.$from.parent.content.size === 0 && !e.metaKey
            ? (e.preventDefault(), ouvrirMenuBlocs(), !0)
            : !1
        },
        handlePaste(t, e) {
          let n = Array.from(e.clipboardData.files).find((r) => r.type.startsWith('image/'))
          return n ? (insererImage(n), !0) : !1
        },
        handleDrop(t, e) {
          return e.dataTransfer?.files.length ? (insererImage(e.dataTransfer.files[0]), !0) : !1
        },
        transformPastedHTML: (t) => nettoyerHtml(t),
      },
      onUpdate: ({ editor: t }) => {
        ;((etat.note.body = t.getHTML()), noteModifiee(), majCompteur())
      },
      onTransaction: ({ editor: t }) => {
        for (let [e] of COMMANDES)
          un('[data-a="cmd:' + e + '"]')?.classList.toggle(
            'lit',
            e[0] === 'h' && e.length === 2 ? t.isActive('heading', { level: +e[1] }) : t.isActive(e),
          )
      },
    })),
    majCompteur())
}

function ouvrirMenuBlocs() {
  ouvrirFenetre(
    tr('Ins\xE9rer un bloc'),
    COMMANDES.slice(4, 15)
      .map(([t, e, n]) => bouton('cmd:' + t, e, n(), 'nav'))
      .join(''),
    '',
    'blocks',
  )
}

export function executerCommande(t) {
  if ((fermerFenetre(), t === 'image'))
    return choisirFichier('image/png,image/jpeg,image/gif,image/webp', !1, (r) => insererImage(r[0]))
  if (t === 'link') {
    ouvrirFenetre(
      tr('Lier une note'),
      champ('word', tr('Rechercher ou cr\xE9er\u2026')) + '<div class="results"></div>',
      '',
      'link',
    )
    let r = () => {
      // La note qui porte le titre saisi vient en tête : c'est elle qu'Entrée insère.
      un('.results').innerHTML =
        classerParTitre(
          notesLisibles().filter((s) => s !== etat.note && s.title && correspond(s, un('#word').value)),
          un('#word').value,
        )
          .map((s) => bouton('insert:' + s.id, 'FileText', echapper(s.title), 'nav'))
          .join('') + bouton('insert:', 'Plus', tr('Ins\xE9rer le titre saisi'), 'nav')
    }
    return ((un('#word').oninput = r), r())
  }
  if (t === 'table' && etat.editeur.isActive('table'))
    return ouvrirFenetre(
      tr('Tableau'),
      [
        ['addRowAfter', tr('Ajouter une ligne')],
        ['addColumnAfter', tr('Ajouter une colonne')],
        ['deleteRow', tr('Retirer la ligne')],
        ['deleteColumn', tr('Retirer la colonne')],
        ['deleteTable', tr('Supprimer le tableau')],
      ]
        .map(([r, s]) => bouton('cmd:' + r, 'Table2', s, 'nav'))
        .join(''),
    )
  let e = etat.editeur.chain().focus(),
    n = {
      h1: () => e.toggleHeading({ level: 1 }),
      h2: () => e.toggleHeading({ level: 2 }),
      table: () => e.insertTable({ rows: 3, cols: 3, withHeaderRow: !0 }),
      rule: () => e.setHorizontalRule(),
    }
  n[t]
    ? n[t]().run()
    : ['undo', 'redo', 'addRowAfter', 'addColumnAfter', 'deleteRow', 'deleteColumn', 'deleteTable'].includes(t)
      ? e[t]().run()
      : e['toggle' + t[0].toUpperCase() + t.slice(1)]().run()
}

export function choisirFichier(t, e, n) {
  let r = document.createElement('input')
  ;((r.type = 'file'),
    (r.accept = t),
    (r.multiple = e),
    (r.onchange = async () => {
      if (r.files.length)
        try {
          await n([...r.files])
        } catch {
          toast(tr('Import impossible. V\xE9rifie le format du fichier.'))
        }
    }),
    r.click())
}

// Une image entre dans la note allégée (images.js) : elle vit dans le texte de la note, donc dans le fichier de
// l'espace, réécrit à chaque frappe. La limite de 3 Mo porte sur le fichier d'origine.
export async function insererImage(t) {
  if (!/^image\/(png|jpeg|gif|webp)$/.test(t.type) || t.size > 3e6)
    return toast(tr('Image PNG, JPEG, GIF ou WebP de 3 Mo maximum'))
  let n = etat.editeur
  try {
    let { src } = await allegerFichier(t)
    n === etat.editeur && n.chain().focus().setImage({ src }).run()
  } catch {
    toast(tr('Image PNG, JPEG, GIF ou WebP de 3 Mo maximum'))
  }
}

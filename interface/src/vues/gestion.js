// Gestion des notes « façon Finder » : sélection multiple dans les listes, barre flottante,
// actions sur toute la sélection, annulation (⌘ Z). L'état vit dans selection.js, les actions dans donnees/lots.js.
import { Editor } from '@tiptap/core'
import { etat } from '../etat.js'
import { tr, trv } from '../i18n.js'
import { selection } from '../selection.js'
import { dupliquer, lireEtiquettes, etiqueter, basculerFavori, restaurer, purger, enMarkdown } from '../donnees/lots.js'
import {
  un,
  tous,
  bouton,
  boutonIcone,
  icone,
  champ,
  echapper,
  pluriel,
  toast,
  zonePrincipale,
  aujourdhui,
} from '../outils.js'
import { noteParId, collectionParId } from '../donnees/acces.js'
import { nouvelId } from '../donnees/exemples.js'
import { enregistrer } from '../donnees/enregistrement.js'
import { verrouiller } from '../chiffrement.js'
import { estHorsIA } from '../horsia.js'
import { marquerAvantVerrou, entreeRefusee, copieRefusee, direRefus } from '../donnees/horsia.js'
import { appeler } from '../pont.js'
import { EXTENSIONS } from '../editeur.js'
import { ACTIONS, allerA } from './navigation.js'
import { ouvrirFenetre, fermerFenetre, confirmer } from './fenetre.js'
import { dessinerVolet } from './volet.js'
import { dessinerListe } from './liste.js'
import { installerGlisser } from './glisser.js'

// ——— Lecture de la liste affichée ———

const CARTES = '#items > article, #items > .row'

const cartes = () => tous(CARTES)

// Une carte porte l'identifiant de sa note dans son action ; dans la corbeille, dans celle de « Restaurer ».
export const idDeCarte = (carte) =>
  (carte.dataset.a || un('[data-a^="restore:"]', carte)?.dataset.a || '').split(':')[1]

export const ordreAffiche = () => cartes().map(idDeCarte)

const idsSelectionnes = () => selection.liste(ordreAffiche())

// Les notes sélectionnées, dans l'ordre de la liste.
export const notesSelectionnees = () => idsSelectionnes().map(noteParId)

const supprimerSelection = () => jeterNotes(idsSelectionnes())

const enSaisie = (cible) => !!cible.closest?.('input, textarea, select, [contenteditable]')

// ——— Libellés ———

const FEMININ = { note: 'e', conversation: 'e', élément: '' }

// Ce qu'une phrase dit de `nombre` choses : compte(3, 'note') → { compte: « 3 notes », accord: « es » }.
// L'accord est celui du participe français (« 3 notes déplacées ») ; une traduction s'en passe.
const compte = (nombre, nom) => ({ compte: pluriel(nombre, nom), accord: FEMININ[nom] + (nombre > 1 ? 's' : '') })

const nomDeLaVue = () => (etat.vue === 'trash' ? 'élément' : etat.vue === 'chats' ? 'conversation' : 'note')

const nomDes = (ids) => {
  const fils = ids.filter((id) => noteParId(id)?.chat).length
  return fils === ids.length ? 'conversation' : fils ? 'élément' : 'note'
}

// Les notes verrouillées ne se modifient pas sans leur code : on dit combien ont été laissées.
const laissees = (ids) =>
  ids.length > 1
    ? tr('{n} notes verrouillées laissées telles quelles', { n: ids.length })
    : tr('1 note verrouillée laissée telle quelle')

const etLaissees = (ids) => (ids.length ? '  ·  ' + laissees(ids) : '')

// Le message d'une action que ⌘ Z défait.
const annulable = (texte) => tr('{texte} — Annuler (⌘ Z)', { texte })

// ——— Affichage : cartes marquées, barre flottante ———

// Exporté : une vue ajoutée (espace IA) y déclare les actions de sa barre.
// Les libellés restent en français ici : ils sont traduits à l'affichage (trv), et doivent figurer dans le dictionnaire.
export const ACTIONS_DE_LA_BARRE = {
  trash: [
    ['selRestaurer', 'RotateCcw', 'Restaurer'],
    ['selPurger', 'Trash2', 'Supprimer définitivement'],
  ],
  chats: [
    ['selFavori', 'Star', 'Favori'],
    ['selVerrouiller', 'LockKeyhole', 'Verrouiller'],
    ['selSupprimer', 'Trash2', 'Supprimer'],
  ],
  notes: [
    ['selCollection', 'Folder', 'Collection'],
    ['selEtiqueter', 'Tag', 'Étiqueter'],
    ['selFavori', 'Star', 'Favori'],
    ['selVerrouiller', 'LockKeyhole', 'Verrouiller'],
    ['selExporter', 'Download', 'Exporter'],
    ['selSupprimer', 'Trash2', 'Supprimer'],
  ],
}

// Mode « Sélectionner » : la sélection multiple sans raccourci clavier. Tant qu'il est actif, un clic simple
// sur une note la coche ou la décoche au lieu de l'ouvrir, et la barre apparaît dès la première note.
let modeSelection = false

// Les boutons du mode, dans la barre d'outils de la liste, à gauche du bouton de présentation :
// « Sélectionner » (une à une) et « Tout sélectionner » (toute la liste affichée, par exemple pour vider la corbeille).
function poserBoutonMode() {
  const outils = un('.tools')
  if (!outils || !un('#items')) return
  if (!un('[data-a="selMode"]', outils))
    un('[data-a="view"]', outils)?.insertAdjacentHTML(
      'beforebegin',
      boutonIcone('selMode', 'CheckCheck', tr('Sélectionner des notes'), 'soft') +
        boutonIcone('selTout', 'ListChecks', tr('Tout sélectionner'), 'soft'),
    )
  un('[data-a="selMode"]', outils)?.setAttribute('aria-pressed', String(modeSelection))
}

function quitterMode() {
  modeSelection = false
  ;(selection.vider(), marquer(), poserBoutonMode())
}

function dessinerBarre() {
  un('#selection')?.remove()
  if (selection.taille < (modeSelection ? 1 : 2)) return
  const barre = document.createElement('div')
  barre.id = 'selection'
  barre.innerHTML =
    '<div class="glass" role="toolbar" aria-label="' +
    tr('Actions sur la sélection') +
    '"><b>' +
    tr('{compte} sélectionné{accord}', compte(selection.taille, nomDeLaVue())) +
    '</b><i></i>' +
    (ACTIONS_DE_LA_BARRE[etat.vue] || ACTIONS_DE_LA_BARRE.notes)
      .map(([action, dessin, libelle]) => bouton(action, dessin, '<span>' + trv(libelle) + '</span>', '', trv(libelle)))
      .join('') +
    '<i></i>' +
    boutonIcone('selVider', 'X', tr('Désélectionner (Échap)')) +
    '</div>'
  zonePrincipale.prepend(barre)
}

// Pose sur les cartes ce que la liste ne sait pas : lesquelles sont sélectionnées.
function marquer() {
  for (const carte of cartes()) {
    selection.a(idDeCarte(carte)) ? carte.setAttribute('aria-selected', 'true') : carte.removeAttribute('aria-selected')
  }
  dessinerBarre()
}

// La liste vient d'être dessinée (vues/liste.js) : nouvelle vue → sélection vidée ; filtre → sélection réduite.
let contexteListe = ''
document.addEventListener('lyra:liste', () => {
  const contexte = etat.vue + ':' + etat.collectionOuverte
  if (contexte !== contexteListe) modeSelection = false // autre liste : on repart du comportement normal
  contexteListe = contexte
  selection.contexte(contexte)
  selection.garder(ordreAffiche())
  marquer()
  poserBoutonMode()
})

// Dès que la zone principale montre autre chose qu'une liste (note, Univers, tâches), la sélection est oubliée.
new MutationObserver(() => {
  if (un('#items')) return
  modeSelection = false
  contexteListe = ''
  selection.vider()
}).observe(zonePrincipale, { childList: true })

// Redessine l'écran courant après une action, sans perdre filtres, sélection ni défilement.
export function rafraichir() {
  if (un('#items')) {
    const hauteur = zonePrincipale.scrollTop
    ;(dessinerVolet(), dessinerListe(), (zonePrincipale.scrollTop = hauteur))
  } else if (etat.vue === 'editor') dessinerVolet()
  else allerA(etat.vue, etat.collectionOuverte)
}

// ——— Souris ———

let supprimeeParLaNote // note ouverte au moment d'un clic sur « Déplacer dans la corbeille »

// En phase de capture : ⌘ + clic et ⇧ + clic n'ouvrent pas la note.
document.addEventListener(
  'click',
  (e) => {
    supprimeeParLaNote = e.target.closest?.('[data-a="delete"]') && etat.note ? etat.note.id : null
    const carte = e.target.closest?.(CARTES)
    const boutonDeCarte = carte?.tagName === 'ARTICLE' && e.target.closest('button')
    if (carte && !boutonDeCarte && (e.metaKey || e.ctrlKey || e.shiftKey || modeSelection)) {
      ;(e.preventDefault(), e.stopPropagation())
      e.shiftKey ? selection.etendre(idDeCarte(carte), ordreAffiche()) : selection.basculer(idDeCarte(carte))
      marquer()
    } else if (
      selection.taille &&
      e.target.closest?.('main') &&
      !e.target.closest('button, input, select, article, #selection')
    ) {
      // Clic dans le vide de la liste, comme dans le Finder.
      ;(selection.vider(), marquer())
    }
  },
  true,
)

// Après le répartiteur de la 1.0 : la mise à la corbeille depuis les options d'une note devient annulable.
window.addEventListener('click', () => {
  if (supprimeeParLaNote && noteParId(supprimeeParLaNote)?.deleted) {
    selection.retenirSuppression([supprimeeParLaNote])
    toast(annulable(tr('Déplacé dans la corbeille')))
  }
  supprimeeParLaNote = null
})

// ——— Clavier ———

// En phase de capture, avant l'écouteur de la 1.0. Rien ici quand une fenêtre est ouverte ou qu'on écrit.
document.addEventListener(
  'keydown',
  (e) => {
    if (!etat.espace || e.isComposing || etat.genreFenetre) return
    const pris = () => (e.preventDefault(), e.stopPropagation())
    if (e.key === 'Escape') {
      // Une première fois : on désélectionne. Une seconde : on quitte le mode « Sélectionner ».
      if (selection.taille) (pris(), selection.vider(), marquer())
      else if (modeSelection) (pris(), quitterMode())
      return
    }
    if (!(e.metaKey || e.ctrlKey) || e.altKey || enSaisie(e.target)) return
    const touche = e.key.toLowerCase()
    if (touche === 'z') {
      // L'éditeur d'une note ouverte garde son propre ⌘ Z.
      !e.shiftKey && etat.vue !== 'editor' && selection.annulable && (pris(), annuler())
      return
    }
    if (!un('#items')) return
    if (touche === 'a') return (pris(), selection.tout(ordreAffiche()), marquer())
    if (!selection.taille || etat.vue === 'trash') return
    if (touche === 'd') (pris(), dupliquerSelection())
    else if (touche === 'backspace' || touche === 'delete') (pris(), supprimerSelection())
  },
  true,
)

// ——— Actions ———

function annuler() {
  const fait = selection.annuler(etat.espace)
  if (!fait) return toast(tr('Rien à annuler'))
  const nombre = fait.ids.length
  ;(enregistrer(true), rafraichir())
  toast(
    fait.type === 'suppression'
      ? tr('{compte} restauré{accord}', compte(nombre, nomDes(fait.ids)))
      : nombre > 1
        ? tr('{compte} remises à leur place', compte(nombre, 'note'))
        : tr('{compte} remise à sa place', compte(nombre, 'note')),
  )
}

function dupliquerSelection() {
  // Sans la clé d'appareil, une note Hors IA restée lisible ne se copie pas : la copie serait en clair sous Hors IA.
  if (notesSelectionnees().some((note) => note && copieRefusee(note))) return direRefus('copie')
  const copies = dupliquer(etat.espace, idsSelectionnes(), {
    nouvelId,
    sansTitre: tr('Sans titre'),
    titreCopie: (titre) => tr('{titre} · copie', { titre }),
  })
  if (!copies.length) return toast(tr('Une note verrouillée ne se duplique pas'))
  ;(enregistrer(), rafraichir())
  // Comme dans le Finder, ce sont les copies qui restent sélectionnées.
  ;(selection.remplacer(copies), selection.garder(ordreAffiche()), marquer())
  toast(tr('{compte} dupliqué{accord}', compte(copies.length, nomDes(copies))))
}

// Déplace des notes vers une collection ('' : aucune). Sert à la barre et au glisser-déposer.
export function deplacerNotes(ids, idCollection) {
  // Vers une collection Hors IA sans la clé d'appareil : refusé, les notes restent où elles sont.
  if (entreeRefusee(idCollection)) return direRefus(ids.length)
  const { deplacees, ignorees } = selection.deplacer(etat.espace, ids, idCollection)
  const nombre = deplacees.length
  if (!nombre) return toast(ignorees.length ? laissees(ignorees) : tr('Déjà dans cette collection'))
  ;(enregistrer(), rafraichir())
  toast(
    annulable(
      (idCollection
        ? tr('{compte} déplacé{accord} vers « {nom} »', {
            ...compte(nombre, 'note'),
            nom: collectionParId(idCollection).name,
          })
        : nombre > 1
          ? tr('{compte} retirées de leur collection', compte(nombre, 'note'))
          : tr('{compte} retirée de sa collection', compte(nombre, 'note'))) + etLaissees(ignorees),
    ),
  )
}

// Met des notes à la corbeille : ⌘ ⌫, « Supprimer » de la barre, ou glisser sur « Corbeille ».
export function jeterNotes(ids) {
  const faites = selection.corbeille(etat.espace, ids)
  if (!faites.length) return
  ;(enregistrer(true), rafraichir())
  toast(annulable(tr('{compte} déplacé{accord} dans la corbeille', compte(faites.length, nomDes(faites)))))
}

Object.assign(ACTIONS, {
  selVider() {
    quitterMode()
  },

  selMode() {
    if (modeSelection) return quitterMode()
    modeSelection = true
    poserBoutonMode()
    toast(tr('Clique sur les notes à sélectionner. Échap pour terminer.'))
  },

  // Toute la liste affichée d'un clic ; si tout l'est déjà, on décoche tout. On reste en mode « Sélectionner ».
  selTout() {
    const affichees = ordreAffiche()
    if (!affichees.length) return
    modeSelection = true
    affichees.every((id) => selection.a(id)) ? selection.vider() : selection.tout(affichees)
    ;(marquer(), poserBoutonMode())
  },

  selSupprimer: supprimerSelection,

  selCollection() {
    ouvrirFenetre(
      tr('Déplacer vers une collection'),
      etat.espace.folders
        .map((c) =>
          bouton(
            'selVers:' + c.id,
            '',
            '<span style="color:' +
              c.color +
              '">' +
              icone('Folder') +
              '</span><span class="cut">' +
              echapper(c.name) +
              '</span>',
            'nav',
          ),
        )
        .join('') + bouton('selVers:', 'Files', tr('Sans collection'), 'nav'),
    )
  },
  selVers(idCollection = '') {
    const ids = idsSelectionnes()
    ;(fermerFenetre(), deplacerNotes(ids, idCollection))
  },

  selEtiqueter() {
    ouvrirFenetre(
      tr('Étiqueter'),
      champ(
        'etiquette',
        tr('Ajouter des étiquettes…'),
        '',
        'maxlength="80" title="' + tr('Séparer par des virgules') + '"',
      ) +
        '<div class="actions">' +
        bouton('close', '', tr('Annuler'), 'soft') +
        bouton('selEtiqueterOk', '', tr('Ajouter'), 'primary') +
        '</div>',
    )
    un('#etiquette').onkeydown = (e) => {
      e.key === 'Enter' && !e.isComposing && (e.preventDefault(), ACTIONS.selEtiqueterOk())
    }
  },
  selEtiqueterOk() {
    const etiquettes = lireEtiquettes(un('#etiquette').value)
    if (!etiquettes.length) return toast(tr('Saisis une étiquette'))
    const { modifiees, ignorees } = etiqueter(etat.espace, idsSelectionnes(), etiquettes)
    fermerFenetre()
    if (!modifiees.length) return toast(laissees(ignorees))
    ;(enregistrer(), rafraichir())
    const dit = { liste: etiquettes.map((e) => '#' + e).join(' '), compte: pluriel(modifiees.length, 'note') }
    toast(
      (etiquettes.length > 1
        ? tr('Étiquettes {liste} ajoutées à {compte}', dit)
        : tr('Étiquette {liste} ajoutée à {compte}', dit)) + etLaissees(ignorees),
    )
  },

  selFavori() {
    const { favori, modifiees, ignorees } = basculerFavori(etat.espace, idsSelectionnes())
    if (!modifiees.length) return toast(laissees(ignorees))
    ;(enregistrer(), rafraichir())
    const dit = compte(modifiees.length, nomDes(modifiees))
    toast(
      (favori ? tr('{compte} ajouté{accord} aux favoris', dit) : tr('{compte} retiré{accord} des favoris', dit)) +
        etLaissees(ignorees),
    )
  },

  selVerrouiller() {
    const nombre = notesSelectionnees().filter((n) => !n.box && !n.boxa).length
    if (!nombre) return toast(tr('Déjà verrouillé'))
    const nom = nomDeLaVue()
    // Les mêmes champs que « Protéger par code » d'une note ; le code est demandé une fois pour toutes.
    const code = (id) => champ(id, '••••', '', 'class="pin" type="password" maxlength="4" inputmode="numeric"')
    ouvrirFenetre(
      tr('Protéger par code'),
      '<p>' +
        (nombre > 1
          ? tr('Choisis quatre chiffres pour ces {compte}.', { compte: pluriel(nombre, nom) })
          : nom === 'conversation'
            ? tr('Choisis quatre chiffres pour cette conversation.')
            : tr('Choisis quatre chiffres pour cette note.')) +
        ' ' +
        tr('Sans ce code, le contenu chiffré ne pourra pas être récupéré. Les anciennes copies restent inchangées.') +
        '</p>' +
        code('pin') +
        '<small>' +
        tr('Confirme ton code') +
        '</small>' +
        code('again') +
        '<p class="bad"></p>' +
        bouton('selVerrouillerOk', 'LockKeyhole', tr('Enregistrer et verrouiller'), 'primary widebtn'),
    )
    for (const saisie of tous('.pin')) {
      saisie.oninput = () => {
        saisie.value = saisie.value.replace(/\D/g, '')
        saisie.id === 'pin' && saisie.value.length === 4 && un('#again').focus()
      }
      saisie.onkeydown = (e) => {
        e.key === 'Enter' && (e.preventDefault(), ACTIONS.selVerrouillerOk())
      }
    }
  },
  async selVerrouillerOk() {
    const code = un('#pin'),
      message = un('.bad'),
      valider = un('[data-a=selVerrouillerOk]')
    if (valider.disabled) return
    if (!/^\d{4}$/.test(code.value)) return (message.textContent = tr('Saisis exactement quatre chiffres.'))
    if (code.value !== un('#again').value) return (message.textContent = tr('Les codes diffèrent.'))
    valider.disabled = true
    // Les notes déjà verrouillées restent telles quelles. Tout est chiffré avant de toucher à l'espace :
    // si la fenêtre est fermée en route, rien ne change.
    const notes = notesSelectionnees().filter((n) => !n.box && !n.boxa)
    const chiffrees = []
    try {
      for (const note of notes) {
        message.textContent = tr('Chiffrement… {n} / {total}', { n: chiffrees.length + 1, total: notes.length })
        chiffrees.push(await verrouiller(marquerAvantVerrou(note), code.value))
        if (!code.isConnected) return
      }
    } catch {
      ;((message.textContent = tr('Chiffrement impossible.')), (valider.disabled = false))
      return
    }
    notes.forEach((note, rang) => {
      const place = etat.espace.notes.indexOf(note)
      place >= 0 && (etat.espace.notes[place] = chiffrees[rang])
    })
    const nom = nomDeLaVue()
    ;(fermerFenetre(), selection.vider(), enregistrer(true), rafraichir())
    toast(
      notes.length > 1
        ? tr('{compte} chiffrées et verrouillées', { compte: pluriel(notes.length, nom) })
        : tr('{compte} chiffrée et verrouillée', { compte: pluriel(notes.length, nom) }),
    )
  },

  selExporter() {
    const choisies = notesSelectionnees()
    const notes = choisies.filter((n) => !n.box && !n.boxa && !n.chat)
    if (!notes.length) return toast(tr('Une note verrouillée ne s’exporte pas'))
    const exporter = () => {
      // Le même Markdown que l'export d'une note ouverte : celui de l'éditeur.
      const editeur = new Editor({ extensions: EXTENSIONS, content: '' })
      const { nom, contenu } = enMarkdown(
        notes,
        (html) => (editeur.commands.setContent(html), editeur.getMarkdown()),
        aujourdhui(),
        tr('Sans titre'),
      )
      editeur.destroy()
      appeler('export', contenu, nom)
        .then(
          (fait) =>
            fait &&
            toast(
              (notes.length > 1
                ? tr('{n} notes exportées dans un seul fichier Markdown', { n: notes.length })
                : tr('1 note exportée')) +
                etLaissees(choisies.filter((n) => n.box || n.boxa)),
            ),
        )
        .catch(() => toast(tr('Échec de l’export')))
    }
    // Comme pour l'export d'une note Hors IA ouverte : le fichier sort en clair, on le dit d'abord.
    notes.some((n) => estHorsIA(n, etat.espace))
      ? confirmer(tr('Export en clair'), tr('Le fichier Markdown ne sera pas chiffré.'), tr('Exporter'), exporter)
      : exporter()
  },

  selRestaurer() {
    const rendues = restaurer(etat.espace, idsSelectionnes())
    if (!rendues.length) return
    ;(selection.vider(), enregistrer(), rafraichir())
    toast(tr('{compte} restauré{accord}', compte(rendues.length, 'élément')))
  },
  selPurger() {
    const ids = idsSelectionnes()
    confirmer(
      tr('Suppression définitive'),
      ids.length > 1
        ? tr('Ces {n} éléments seront supprimés. Cette action est irréversible.', { n: ids.length })
        : tr('Cet élément sera supprimé. Cette action est irréversible.'),
      tr('Supprimer'),
      () => {
        const parties = purger(etat.espace, ids)
        ;(selection.vider(), enregistrer(true), rafraichir())
        toast(tr('{compte} supprimé{accord} définitivement', compte(parties.length, 'élément')))
      },
      true,
    )
  },
})

installerGlisser({
  // On emporte toute la sélection si la carte attrapée en fait partie, sinon cette carte seule.
  idsAGlisser: (carte) => (selection.a(idDeCarte(carte)) ? idsSelectionnes() : [idDeCarte(carte)]),
  deplacerNotes,
  jeterNotes,
  // L'espace IA sait ranger des notes dans un projet (sous-pages, note verrouillée…) : on passe par lui.
  rangerDansProjet: (ids, projet) => ACTIONS['iaGlisserVersProjet']?.({ ids, projet }),
})

// Changement de vue et répartiteur des actions (attributs data-a).
import { un, zonePrincipale, icone, bouton, aujourdhui, toast } from '../outils.js'
import { etat } from '../etat.js'
import { fermerFenetre, ouvrirFenetre, actionConfirmee, confirmer } from './fenetre.js'
import { ecrireMaintenant, oublierCle, enregistrer, noteModifiee } from '../donnees/enregistrement.js'
import {
  appliquerApparence,
  appliquerLangue,
  nomUniversParDefaut,
  pastilles,
  dessinerReglages,
  rechercherEnLigne,
  oublierRechercheEnLigne,
} from '../reglages.js'
import { actionSecours } from './secours.js'
import { dessinerVolet, VUES } from './volet.js'
import { dessinerUnivers, afficherUnivers, apercuNote, panneauPersonnaliser, aideUnivers } from './univers.js'
import { dessinerListe } from './liste.js'
import { dessinerTaches } from './taches.js'
import { REGLAGES_DEFAUT, nouvelId } from '../donnees/exemples.js'
import { noteParId, collectionParId, titreDe } from '../donnees/acces.js'
import { appeler } from '../pont.js'
import { ouvrirRecherche } from './recherche.js'
import { MODELES, creerNote, ouvrirJour, ouvrirNote, ouvrirOptions } from './note.js'
import { envoyerMessage, dessinerMessages } from './conversation.js'
import { executerCommande, choisirFichier } from '../editeur.js'
import { demanderCode, validerCode, verrouillerNoteOuverte } from './verrou.js'
import { lireEspace } from '../donnees/format.js'
import { importerFichiers } from '../donnees/import.js'
import { collectionEditee, ouvrirCollection } from './collections.js'
import { estHorsIA } from '../horsia.js'
import { ouvrirHorsIA, texteSauvegarde, copieRefusee, direRefus } from '../donnees/horsia.js'
import { collectionEnregistree, garderHorsIA } from './horsia.js'
import { tr, trv } from '../i18n.js'

export function nettoyerVue() {
  ;(fermerFenetre(),
    etat.galaxie?.dispose(),
    (etat.galaxie = null),
    etat.editeur?.destroy(),
    (etat.editeur = null),
    un('#slash')?.remove(),
    (zonePrincipale.className = ''),
    (zonePrincipale.innerHTML = ''),
    (zonePrincipale.scrollTop = 0))
}

// Point d'extension : une fonction peut remplacer la vue demandée à `allerA` (ne rien rendre pour la garder).
//   REDIRECTIONS.push((vue) => autreVue)
// Une vue ajoutée en 2.0 se dessine par `PAGES`, dans vues/liste.js.
export const REDIRECTIONS = []

export function allerA(t, e = '') {
  for (const rediriger of REDIRECTIONS) t = rediriger(t) || t
  ;(etat.note && !etat.cleNote && ecrireMaintenant(),
    oublierCle(),
    (etat.note = null),
    (etat.collectionOuverte = e),
    (etat.vue = t),
    (etat.filtreTexte = ''),
    (etat.filtreEtiquette = ''),
    (etat.immersif = !1),
    nettoyerVue(),
    appliquerApparence(),
    dessinerVolet(),
    t === 'space' ? dessinerUnivers() : t === 'tasks' ? dessinerTaches() : dessinerListe())
}

// Point d'extension : un module ajoute ses propres actions (attributs data-a) sans toucher au répartiteur.
//   ACTIONS['monAction'] = (argument) => { … }
export const ACTIONS = Object.create(null)

// Les gardes : un écran qui tient un travail non enregistré (un fichier de Structure modifié) peut retenir une
// action, le temps de demander. Une garde reçoit (action, argument, poursuivre) et rend vrai si elle a retenu
// l'action ; `poursuivre` la rejoue plus tard, sans repasser par les gardes.
export const GARDES = []
// Même idée avant de quitter Lyra : une fonction qui rend vrai retient la fermeture (et dit pourquoi à l'écran).
export const AVANT_DE_QUITTER = []

export function executer(t, e) {
  if (GARDES.some((garde) => garde(t, e, () => executerSansGarde(t, e)))) return
  return executerSansGarde(t, e)
}

function executerSansGarde(t, e) {
  if (ACTIONS[t]) return ACTIONS[t](e)
  if (VUES.some((n) => n[0] === t) || t === 'trash') return allerA(t)
  switch (t) {
    case 'close':
      fermerFenetre()
      break
    case 'accept': {
      let n = actionConfirmee
      ;(fermerFenetre(), n())
      break
    }
    case 'sidebar':
      ;((etat.prefs.sidebar = etat.immersif ? !0 : !etat.prefs.sidebar),
        (etat.immersif = !1),
        appliquerApparence(),
        enregistrer(),
        etat.galaxie ? afficherUnivers() : etat.note ? rouvrirNote() : allerA(etat.vue, etat.collectionOuverte))
      break
    case 'focus':
      ;((etat.immersif = !etat.immersif), appliquerApparence(), etat.galaxie ? afficherUnivers() : rouvrirNote())
      break
    case 'new':
      creerNote()
      break
    case 'chat':
      creerNote(!0)
      break
    case 'open':
      ouvrirNote(noteParId(e))
      break
    case 'today':
      ouvrirJour()
      break
    case 'view':
      ;((etat.presentation = etat.presentation === 'grid' ? 'rows' : 'grid'), dessinerListe())
      break
    case 'search':
      ouvrirRecherche()
      break
    case 'help':
      aideUnivers()
      break
    case 'custom':
      un('#panel .pref') ? apercuNote() : panneauPersonnaliser()
      break
    case 'dismiss':
      apercuNote()
      break
    case 'shape':
      ;((etat.prefs.shape = Number(e)), enregistrer(), afficherUnivers())
      break
    case 'play':
      un('[data-a=play]').innerHTML = icone(etat.galaxie.play() ? 'Pause' : 'Play')
      break
    case 'in':
      etat.galaxie.scale(1.2)
      break
    case 'out':
      etat.galaxie.scale(1 / 1.2)
      break
    case 'reset':
      etat.galaxie.reset()
      break
    case 'folder':
      allerA('notes', e)
      break
    case 'addfolder':
      ouvrirCollection()
      break
    case 'editfolder':
      ouvrirCollection(collectionParId(e))
      break
    case 'color':
      etat.genreFenetre === 'prefs'
        ? ((etat.prefs.accent = e), appliquerApparence(), enregistrer(), dessinerReglages())
        : ((etat.couleurChoisie = e), (un('.swatches').outerHTML = pastilles(e)))
      break
    case 'folderSave': {
      let n = un('#fname').value.trim()
      if (!n) return toast(tr('Choisis un nom'))
      let r = collectionParId(collectionEditee)
      ;(r || ((r = { id: nouvelId() }), etat.espace.folders.push(r)),
        Object.assign(r, { name: n, color: etat.couleurChoisie }),
        collectionEnregistree(r),
        enregistrer(),
        fermerFenetre(),
        dessinerVolet(),
        etat.galaxie ? afficherUnivers() : etat.note ? rouvrirNote() : allerA(etat.vue, etat.collectionOuverte))
      break
    }
    case 'dropfolder':
      confirmer(
        tr('Retirer la collection'),
        tr('Les notes resteront dans Toutes les notes.'),
        tr('Retirer'),
        () => {
          ;(garderHorsIA(collectionEditee),
            (etat.espace.folders = etat.espace.folders.filter((n) => n.id !== collectionEditee)),
            etat.espace.notes.forEach((n) => {
              n.folder === collectionEditee && (n.folder = '')
            }),
            enregistrer(),
            allerA('notes'))
        },
        !0,
      )
      break
    case 'restore':
      ;(delete noteParId(e).deleted, enregistrer(), allerA('trash'))
      break
    case 'purge':
      confirmer(
        tr('Suppression définitive'),
        tr('Cette action est irréversible.'),
        tr('Supprimer'),
        () => {
          ;((etat.espace.notes = etat.espace.notes.filter((n) => n.id !== e)), enregistrer(!0), allerA('trash'))
        },
        !0,
      )
      break
    case 'back':
      allerA(etat.vueRetour, etat.collectionOuverte)
      break
    case 'fav':
      ;((etat.note.fav = !etat.note.fav),
        noteModifiee(),
        dessinerVolet(),
        un('[data-a=fav]').classList.toggle('lit', etat.note.fav))
      break
    case 'secure':
      demanderCode(etat.note, 'set')
      break
    case 'changePin':
      demanderCode(etat.note, 'change')
      break
    case 'removePin':
      confirmer(
        tr('Retirer la protection'),
        tr('Le contenu sera enregistré en clair et accessible sans code.'),
        tr('Retirer'),
        () => {
          let n = etat.note
          ;((etat.espace.notes[etat.espace.notes.findIndex((r) => r.id === n.id)] = n), enregistrer(!0), ouvrirNote(n))
        },
      )
      break
    case 'relock':
      verrouillerNoteOuverte()
      break
    case 'validate':
      validerCode()
      break
    case 'more':
      ouvrirOptions()
      break
    case 'send':
      envoyerMessage()
      break
    case 'delmsg':
      confirmer(
        tr('Supprimer ce message'),
        tr('Le message sera supprimé de ce fil.'),
        tr('Supprimer'),
        () => {
          ;(etat.note.msgs.splice(+e, 1), noteModifiee(), dessinerMessages())
        },
        !0,
      )
      break
    case 'duplicate': {
      // Sans la clé d'appareil, une note Hors IA restée lisible ne se copie pas : la copie serait en clair sous Hors IA.
      if (copieRefusee(etat.note)) return direRefus('copie')
      let n = JSON.parse(JSON.stringify(etat.note))
      ;(Object.assign(n, {
        id: nouvelId(),
        title: tr('{titre} · copie', { titre: titreDe(n) }),
        day: '',
        demo: !1,
        edited: Date.now(),
        created: Date.now(), // une copie naît maintenant
      }),
        etat.espace.notes.unshift(n),
        enregistrer(),
        ouvrirNote(n))
      break
    }
    case 'delete':
      ;((noteParId(etat.note.id).deleted = !0),
        enregistrer(!0),
        allerA(etat.note.chat ? 'chats' : 'notes'),
        toast(tr('Déplacé dans la corbeille')))
      break
    case 'cmd':
      executerCommande(e)
      break
    case 'insert': {
      let n = e ? noteParId(e).title : un('#word').value.trim()
      ;(fermerFenetre(),
        n &&
          etat.editeur
            .chain()
            .focus()
            .insertContent({ type: 'text', text: '[[' + n + ']]' })
            .run())
      break
    }
    case 'templates':
      ouvrirFenetre(
        tr('Ajouter en fin de note'),
        MODELES.slice(1)
          .map(([n, r], s) => bouton('append:' + (s + 1), r, trv(n), 'nav'))
          .join(''),
      )
      break
    case 'append':
      ;(fermerFenetre(), etat.editeur.chain().focus('end').insertContent(MODELES[e][2]).run())
      break
    case 'template':
      creerNote(!1, +e)
      break
    case 'export': {
      let n = () => {
        let r =
          '# ' +
          titreDe(etat.note) +
          `

` +
          etat.editeur.getMarkdown()
        appeler('export', r, titreDe(etat.note).replace(/[^\p{L}\d _-]/gu, '_') + '.md').catch(() =>
          toast(tr('Échec de l’export')),
        )
      }
      ;(fermerFenetre(),
        etat.cleNote || estHorsIA(etat.note, etat.espace)
          ? confirmer(tr('Export en clair'), tr('Le fichier Markdown ne sera pas chiffré.'), tr('Exporter'), n)
          : n())
      break
    }
    case 'prefs':
      dessinerReglages()
      break
    case 'tab':
      ;(oublierRechercheEnLigne(), (etat.ongletReglages = e), dessinerReglages())
      break
    case 'default':
      // La langue n'est pas un réglage d'apparence : elle reste celle de l'espace, et le nom par défaut la suit.
      ;(Object.assign(etat.prefs, REGLAGES_DEFAUT, { lang: etat.prefs.lang, name: nomUniversParDefaut() }),
        appliquerApparence(),
        enregistrer(),
        allerA('space'),
        dessinerReglages())
      break
    case 'finder':
      appeler('folder')
      break
    case 'majChercher':
      dessinerReglages()
      break
    case 'majInstaller':
    case 'majRevenir':
      // En cas de succès la coque recharge la fenêtre ; sinon elle renvoie la raison.
      appeler(t).then((n) => n !== 'ok' && toast(n))
      break
    case 'majEnLigne':
      // Coque 2.4.0 : elle interroge github.com, sur ce clic seulement.
      rechercherEnLigne()
      break
    case 'majOuvrirPage':
      // La coque ouvre la page de téléchargement dans le navigateur ; l'adresse est fixée chez elle.
      appeler(t).catch(() => {})
      break
    case 'secoursChoisir':
    case 'secoursMaintenant':
    case 'secoursArreter':
      actionSecours(t)
      break
    case 'backup':
      appeler('export', texteSauvegarde(), 'Lyra-' + aujourdhui() + '.json')
        .then((n) => n && toast(tr('Sauvegarde créée')))
        .catch(() => toast(tr('Échec de la sauvegarde')))
      break
    case 'load':
      choisirFichier('.json', !1, async (n) => {
        let r = await ouvrirHorsIA(lireEspace(await n[0].text()))
        confirmer(
          tr('Remplacer cet espace'),
          tr(
            'Les données actuelles seront remplacées par les {n} éléments du fichier. Pense à les sauvegarder avant de continuer.',
            { n: r.notes.length },
          ),
          tr('Remplacer'),
          async () => {
            // Copie datée de l'espace actuel avant de le remplacer.
            await appeler('sauvegarder', '', 'avant-restauration')
            ;(oublierCle(),
              (etat.espace = r),
              (etat.prefs = etat.espace.prefs),
              enregistrer(!0),
              // L'espace restauré a sa propre langue.
              appliquerLangue(),
              allerA(etat.prefs.start))
          },
          !0,
        )
      })
      break
    case 'import':
      choisirFichier('.md,.txt', !0, importerFichiers)
      break
    case 'clearDemo':
      confirmer(
        tr('Retirer les exemples'),
        tr(
          'Les exemples non modifiés iront dans la corbeille. Tes notes et les exemples que tu as modifiés seront conservés.',
        ),
        tr('Retirer'),
        () => {
          ;(etat.espace.notes.forEach((n) => {
            n.demo && (n.deleted = !0)
          }),
            enregistrer(!0),
            allerA('space'))
        },
      )
      break
  }
}

export function rouvrirNote() {
  let t = etat.note,
    e = etat.cleNote
  ;((etat.cleNote = null), ouvrirNote(t, e))
}

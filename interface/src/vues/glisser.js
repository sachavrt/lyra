// Glisser-déposer : des notes vers une collection de la barre latérale (ou la corbeille), les collections
// entre elles pour les réordonner ; dans l'espace IA, des notes vers un projet et les projets entre eux ;
// des fichiers du Finder vers la fenêtre, une image dans la note ouverte.
// Tout passe par des écouteurs posés sur le document : les vues ne savent rien du glisser-déposer.
import { etat } from '../etat.js'
import { tr } from '../i18n.js'
import { tous, toast, pluriel, zoneVolet } from '../outils.js'
import { reordonner, trierFichiers, fichiersDesEntrees } from '../donnees/lots.js'
import { enregistrer } from '../donnees/enregistrement.js'
import { importerFichiers } from '../donnees/import.js'
import { insererImage } from '../editeur.js'
import { dessinerVolet } from './volet.js'

// Dans la barre latérale, les éléments se reconnaissent à leur action, pas à leur place.
const COLLECTION = '[data-a^="folder:"]'
// Dans l'espace IA, la barre latérale liste les projets : ils reçoivent des notes et se réordonnent, comme les collections.
const PROJET = '[data-a^="iaProjet:"]'
const CORBEILLE = '[data-a="trash"]'
// Une carte de note qui s'ouvre. Celles de la corbeille n'ont pas d'action : elles ne se déplacent pas.
const CARTE = '#items > [data-a]'

const pres = (e, selecteur) => (e.target?.nodeType === 1 ? e.target : e.target?.parentElement)?.closest(selecteur)

// La ligne d'une collection (bouton + « … ») quand elle existe, sinon le bouton seul.
const ligneDe = (bouton) => bouton.closest('.folder') || bouton

const aDesFichiers = (e) => [...(e.dataTransfer?.types || [])].includes('Files')

let glisse = null // ce qui est glissé depuis Lyra : { notes: [identifiants] }, { collection: identifiant } ou { projet: identifiant }
let interne = false // un glisser parti de la page (texte, image de l'éditeur) n'est pas un dépôt du Finder

// Ce qu'on peut attraper sous le pointeur : une carte de note (les conversations n'ont pas de collection)
// ou une collection (un projet, dans l'espace IA) de la barre latérale.
const prenable = (e) => (etat.vue !== 'chats' && pres(e, CARTE)) || pres(e, 'aside ' + COLLECTION) || pres(e, 'aside ' + PROJET)

// Ce que le pointeur survole et qui peut recevoir ce qui est glissé.
function cibleDe(e) {
  const bouton = pres(e, 'aside .folder')?.querySelector(COLLECTION) || pres(e, 'aside ' + COLLECTION)
  const collection = bouton?.dataset.a.split(':')[1]
  const boutonProjet = pres(e, 'aside .folder')?.querySelector(PROJET) || pres(e, 'aside ' + PROJET)
  const projet = boutonProjet?.dataset.a.split(':')[1]
  if (glisse.notes) {
    if (bouton) return { bouton, collection }
    if (boutonProjet) return { bouton: boutonProjet, projet }
    const corbeille = pres(e, 'aside ' + CORBEILLE)
    return corbeille ? { bouton: corbeille, corbeille: true } : null
  }
  // Une collection ne se pose qu'entre les collections, un projet qu'entre les projets.
  const [rang, id] = glisse.projet ? [boutonProjet, projet] : [bouton, collection]
  if (!rang || id === (glisse.projet || glisse.collection)) return null
  const cadre = ligneDe(rang).getBoundingClientRect()
  return { bouton: rang, [glisse.projet ? 'projet' : 'collection']: id, apres: e.clientY > cadre.top + cadre.height / 2 }
}

const effacer = () => {
  for (const marque of tous('.depot, .avant, .apres', zoneVolet)) marque.classList.remove('depot', 'avant', 'apres')
}

const montrer = (cible) => {
  glisse.notes
    ? cible.bouton.classList.add('depot')
    : ligneDe(cible.bouton).classList.add(cible.apres ? 'apres' : 'avant')
}

const fin = () => {
  ;((glisse = null), (interne = false), effacer())
}

// `idsAGlisser(carte)` : les notes emportées quand on attrape cette carte (elle seule, ou toute la sélection).
// `rangerDansProjet(ids, projet)` : les notes déposées sur un projet de l'espace IA.
export function installerGlisser({ idsAGlisser, deplacerNotes, jeterNotes, rangerDansProjet }) {
  // L'attribut `draggable` est posé au moment où l'on appuie, pas dans le HTML des vues : au repos,
  // les écrans restent ceux de la 1.0, à l'octet près.
  document.addEventListener(
    'mousedown',
    (e) => {
      const prise = prenable(e)
      prise && (prise.draggable = true)
    },
    true,
  )

  document.addEventListener('dragstart', (e) => {
    interne = true
    const prise = prenable(e)
    if (!prise) return
    const id = prise.dataset.a.split(':')[1]
    glisse = prise.matches(CARTE) ? { notes: idsAGlisser(prise) } : prise.matches(PROJET) ? { projet: id } : { collection: id }
    e.dataTransfer.effectAllowed = 'move'
    e.dataTransfer.setData('application/x-lyra', glisse.notes ? 'notes' : glisse.projet ? 'projet' : 'collection')
  })

  document.addEventListener('dragover', (e) => {
    if (glisse) {
      const cible = cibleDe(e)
      effacer()
      cible && (montrer(cible), e.preventDefault(), (e.dataTransfer.dropEffect = 'move'))
    } else if (!interne && aDesFichiers(e)) {
      // Sans cela, WebKit ouvrirait le fichier à la place de Lyra.
      ;(e.preventDefault(), (e.dataTransfer.dropEffect = 'copy'))
    }
  })

  document.addEventListener('dragend', fin)

  // En phase de capture : avant l'éditeur, qui ne sait recevoir que des images.
  document.addEventListener(
    'drop',
    (e) => {
      const depose = glisse,
        venuDeLyra = interne
      if (depose) {
        const cible = cibleDe(e)
        ;(e.preventDefault(), fin())
        if (!cible) return
        if (depose.notes)
          cible.corbeille ? jeterNotes(depose.notes) : cible.projet ? rangerDansProjet(depose.notes, cible.projet) : deplacerNotes(depose.notes, cible.collection)
        else if (
          depose.projet
            ? reordonner(etat.espace.projects || [], depose.projet, cible.projet, cible.apres)
            : reordonner(etat.espace.folders, depose.collection, cible.collection, cible.apres)
        )
          (enregistrer(), dessinerVolet())
        return
      }
      fin()
      if (venuDeLyra || !aDesFichiers(e)) return
      // Les fichiers et leurs entrées ne se lisent que pendant l'événement.
      const fichiers = [...e.dataTransfer.files]
      const entrees = [...(e.dataTransfer.items || [])].map((i) => i.webkitGetAsEntry?.()).filter(Boolean)
      const image = fichiers.find((f) => f.type.startsWith('image/'))
      if (etat.editeur && image) {
        // Sur le texte, l'éditeur l'insère lui-même (1.0) ; ailleurs dans la note, on le fait pour lui.
        pres(e, '.tiptap') || (e.preventDefault(), insererImage(image))
        return
      }
      ;(e.preventDefault(), e.stopPropagation())
      recevoirFichiers(fichiers, entrees)
    },
    true,
  )
}

// Fichiers déposés depuis le Finder. On les propose d'abord au reste de l'app (import Notion, étape 2) :
// qui les prend appelle preventDefault() sur l'événement. Sinon, import Markdown / texte de la 1.0.
export async function recevoirFichiers(fichiers, entrees = []) {
  const depot = new CustomEvent('lyra:depot-fichiers', { cancelable: true, detail: { fichiers, entrees } })
  if (!document.dispatchEvent(depot)) return
  try {
    const { importables, ignores } = trierFichiers(
      entrees.some((entree) => entree.isDirectory) ? await fichiersDesEntrees(entrees) : fichiers,
    )
    if (!importables.length) return toast(tr('Seuls les fichiers .md et .txt peuvent être importés'))
    await importerFichiers(importables)
    ignores.length &&
      toast(
        (importables.length > 1
          ? tr('{compte} importées', { compte: pluriel(importables.length, 'note') })
          : tr('{compte} importée', { compte: pluriel(importables.length, 'note') })) +
          '  ·  ' +
          (ignores.length > 1
            ? tr('{compte} ignorés (ni .md ni .txt)', { compte: pluriel(ignores.length, 'fichier') })
            : tr('{compte} ignoré (ni .md ni .txt)', { compte: pluriel(ignores.length, 'fichier') })),
      )
  } catch {
    toast(tr('Import impossible. Vérifie le format du fichier.'))
  }
}

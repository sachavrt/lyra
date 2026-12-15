// Lecture de la boîte de dépôt : au lancement, puis chaque fois que Lyra revient au premier plan.
// La coque liste, lit et range les fichiers ; `depot.js` décide de ce que chacun devient dans l'espace.
import { Editor } from '@tiptap/core'
import { etat } from '../etat.js'
import { appeler } from '../pont.js'
import { tr } from '../i18n.js'
import { enregistrer } from '../donnees/enregistrement.js'
import { nettoyerHtml } from '../donnees/format.js'
import { EXTENSIONS } from '../editeur.js'
import { appliquerDepot } from './depot.js'
import { modifierProjet } from './projets.js'
import { auPluriel } from './base.js'

// Markdown → HTML par les mêmes moyens que l'import de fichiers : l'éditeur, puis le nettoyage du HTML.
function convertisseur() {
  const editeur = new Editor({ extensions: EXTENSIONS, content: '' })
  const versHtml = (markdown) => {
    editeur.commands.setContent(markdown, { contentType: 'markdown' })
    return nettoyerHtml(editeur.getHTML())
  }
  versHtml.fermer = () => editeur.destroy()
  return versHtml
}

// Une fiche de projet déposée avec un dossier mais sans emplacements : la coque propose ceux qui existent
// (dossier du projet, .claude/skills, .claude/agents, docs, mémoire). Jamais si l'utilisateur les a réglés lui-même.
async function proposerEmplacements(projet, appel) {
  if (!projet.path || (projet.editedFields || []).includes('roots')) return
  if (Object.values(projet.roots || {}).some((r) => r.length)) return
  try {
    modifierProjet(projet, { roots: JSON.parse(await appel('projetEmplacements', projet.path)) }, { aLaMain: false })
  } catch {}
}

let enCours = false

// Rend {change, message, issues}. `change` : l'espace a été modifié.
// Hors de l'app (navigateur, banc sans coque), il n'y a pas de boîte : rien ne se passe.
export async function lireLaBoite({ appel = appeler } = {}) {
  const rien = { change: false, message: '', issues: [] }
  if (enCours || !etat.espace) return rien
  enCours = true
  try {
    let noms
    try {
      noms = JSON.parse(await appel('depotLister'))
    } catch {
      return rien
    }
    if (!Array.isArray(noms) || !noms.length) return rien
    const versHtml = convertisseur()
    const issues = []
    try {
      for (const nom of noms) {
        let resultat
        try {
          const texte = await appel('depotLire', '', nom)
          resultat = appliquerDepot(etat.espace, texte, { versHtml, noteOuverte: etat.note?.id || '' })
          if (resultat.effet === 'projet') await proposerEmplacements(resultat.projet, appel)
        } catch (erreur) {
          resultat = { issue: 'refuse', raison: tr('Fichier illisible : {raison}', { raison: erreur?.message || erreur }) }
        }
        issues.push({ nom, ...resultat })
      }
    } finally {
      versHtml.fermer()
    }
    const aRanger = issues.filter((i) => i.issue !== 'attente')
    if (!aRanger.length) return rien
    // L'espace est écrit avant de ranger les fichiers : si l'écriture échoue, ils restent dans la boîte
    // et seront relus (un dépôt déjà appliqué est reconnu à son identifiant, il ne crée pas de doublon).
    if ((await enregistrer(!0)) === !1) return { change: true, message: '', issues }
    for (const { nom, issue, raison } of aRanger)
      await appel('depotRanger', JSON.stringify({ nom, issue, raison: raison || '' })).catch(() => {})
    const notes = aRanger.filter((i) => ['creee', 'mise-a-jour', 'nouvelle-version'].includes(i.effet)).length
    const fiches = aRanger.filter((i) => i.effet === 'projet').length
    const refuses = aRanger.filter((i) => i.issue === 'refuse').length
    const message = [
      !notes ? '' : auPluriel(notes) ? tr('Claude a déposé {n} notes', { n: notes }) : tr('Claude a déposé {n} note', { n: notes }),
      !fiches ? '' : auPluriel(fiches) ? tr('{n} fiches de projet mises à jour', { n: fiches }) : tr('{n} fiche de projet mise à jour', { n: fiches }),
      !refuses ? '' : auPluriel(refuses) ? tr('{n} dépôts refusés', { n: refuses }) : tr('{n} dépôt refusé', { n: refuses }),
    ]
      .filter(Boolean)
      .join(' \xB7 ')
    return { change: true, message, issues }
  } finally {
    enCours = false
  }
}
